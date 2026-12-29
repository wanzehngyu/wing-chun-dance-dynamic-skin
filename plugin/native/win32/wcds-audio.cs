// wcds-audio — Wing Chun Dance Dynamic Skin 的原生音频采集 helper（Windows 10/11，x64 / AnyCPU）
//
// 两路音源（WASAPI 共享模式）：
//   system —— 默认播放设备的 loopback（抓电脑/耳机正在放的所有声音），不需要屏幕共享弹窗
//   mic    —— 默认输入设备（麦克风），用于"手机外放"这种环境音
//
// 每 ~33ms 往 stdout 输出一行 JSON（与 macOS Swift helper 完全相同的协议）：
//   {"t":1700000000.123,"src":"system","rms":0.0123,"bands":[64 个 0..1 的 float]}
//
// stdin 接受简单命令（一行一条）：
//   source auto | source system | source mic
//   quit
//
// 参数：
//   --version          打印 "wcds-audio 1" 后退出（宿主自检用，不初始化音频）
//   --watch-pid <pid>  父进程退出后自动结束
//
// 只依赖系统自带的 .NET Framework 4.8（Windows 10/11 内置），无需安装任何运行库。
// 编译（在 Windows 上用系统自带的 C# 编译器，见 native/win32/build.ps1）：
//   csc.exe /nologo /optimize+ /target:exe /platform:anycpu /out:prebuilt\wcds-audio.exe wcds-audio.cs

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace WcdsAudio
{
    // ---------------------------------------------------------------- COM interop

    [StructLayout(LayoutKind.Sequential)]
    internal struct WAVEFORMATEX
    {
        public ushort wFormatTag;
        public ushort nChannels;
        public uint nSamplesPerSec;
        public uint nAvgBytesPerSec;
        public ushort nBlockAlign;
        public ushort wBitsPerSample;
        public ushort cbSize;
    }

    internal enum EDataFlow { eRender = 0, eCapture = 1, eAll = 2 }
    internal enum ERole { eConsole = 0, eMultimedia = 1, eCommunications = 2 }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(EDataFlow dataFlow, uint dwStateMask, out IntPtr ppDevices);
        [PreserveSig] int GetDefaultAudioEndpoint(EDataFlow dataFlow, ERole role, out IMMDevice ppEndpoint);
        [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice ppDevice);
        [PreserveSig] int RegisterEndpointNotificationCallback(IntPtr pClient);
        [PreserveSig] int UnregisterEndpointNotificationCallback(IntPtr pClient);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, uint dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        [PreserveSig] int OpenPropertyStore(uint stgmAccess, out IntPtr ppProperties);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
        [PreserveSig] int GetState(out uint pdwState);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioClient
    {
        [PreserveSig] int Initialize(int ShareMode, uint StreamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr pFormat, IntPtr AudioSessionGuid);
        [PreserveSig] int GetBufferSize(out uint pNumBufferFrames);
        [PreserveSig] int GetStreamLatency(out long phnsLatency);
        [PreserveSig] int GetCurrentPadding(out uint pNumPaddingFrames);
        [PreserveSig] int IsFormatSupported(int ShareMode, IntPtr pFormat, out IntPtr ppClosestMatch);
        [PreserveSig] int GetMixFormat(out IntPtr ppDeviceFormat);
        [PreserveSig] int GetDevicePeriod(out long phnsDefaultDevicePeriod, out long phnsMinimumDevicePeriod);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr eventHandle);
        [PreserveSig] int GetService(ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr ppData, out uint pNumFramesToRead, out uint pdwFlags, out ulong pu64DevicePosition, out ulong pu64QPCPosition);
        [PreserveSig] int ReleaseBuffer(uint NumFramesRead);
        [PreserveSig] int GetNextPacketSize(out uint pNumFramesInNextPacket);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioEndpointVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(IntPtr p);
        [PreserveSig] int UnregisterControlChangeNotify(IntPtr p);
        [PreserveSig] int GetChannelCount(out uint c);
        [PreserveSig] int SetMasterVolumeLevel(float l, ref Guid g);
        [PreserveSig] int SetMasterVolumeLevelScalar(float l, ref Guid g);
        [PreserveSig] int GetMasterVolumeLevel(out float l);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float l);
        [PreserveSig] int GetChannelVolumeLevel(uint ch, out float l);
        [PreserveSig] int GetChannelVolumeLevelScalar(uint ch, out float l);
        [PreserveSig] int SetMute(bool m, ref Guid g);
        [PreserveSig] int GetMute(out bool m);
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumeratorComObject { }

    internal static class Program
    {
        const int N = 2048;
        const int BANDS = 64;
        const uint AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000;
        const uint AUDCLNT_BUFFERFLAGS_SILENT = 0x2;
        const uint CLSCTX_ALL = 23;
        const int AUDCLNT_E_DEVICE_INVALIDATED = unchecked((int)0x88890004);
        static readonly Guid KSDATAFORMAT_SUBTYPE_IEEE_FLOAT = new Guid("00000003-0000-0010-8000-00aa00389b71");
        static readonly Guid KSDATAFORMAT_SUBTYPE_PCM = new Guid("00000001-0000-0010-8000-00aa00389b71");
        static readonly object logLock = new object();
        static readonly bool Debug = Environment.GetEnvironmentVariable("WCDS_DEBUG") == "1";

        [DllImport("ole32.dll")]
        static extern int CoInitializeEx(IntPtr pvReserved, uint dwCoInit);

        [DllImport("winmm.dll")]
        static extern uint timeBeginPeriod(uint uPeriod);

        internal static long NowMs()
        {
            return (long)(Stopwatch.GetTimestamp() / (Stopwatch.Frequency / 1000.0));
        }

        internal static void Log(string s)
        {
            try
            {
                lock (logLock)
                {
                    Console.Error.WriteLine("wcds-audio: " + s);
                    Console.Error.Flush();
                }
            }
            catch { }
        }

        // ------------------------------------------------------------ 频段引擎（与 macOS Swift 版算法一致）
        // 2048 点 Hann(归一化) + FFT → 64 段对数频段 30Hz–16kHz
        //   mags = 2|X_k|（对齐 vDSP_fft_zrip 的 2x 约定），amp = mags/(N/2)，db = 20log10(amp)，v=(db+70)/60
        internal sealed class BandEngine
        {
            readonly int sr;
            readonly double[] window = new double[N];
            readonly int hop;
            readonly int[] rev = new int[N];
            readonly double[] cosT = new double[N / 2];
            readonly double[] sinT = new double[N / 2];
            readonly List<double> acc = new List<double>(8192);
            readonly double[] xr = new double[N];
            readonly double[] xi = new double[N];
            readonly double[] mags = new double[N / 2];
            readonly float[] outBands = new float[BANDS];
            readonly int[] b0s = new int[BANDS];
            readonly int[] b1s = new int[BANDS];
            readonly Action<float[], float> onFrame;

            public BandEngine(int sampleRate, Action<float[], float> cb)
            {
                sr = sampleRate > 0 ? sampleRate : 48000;
                onFrame = cb;
                // vDSP_HANN_NORM：归一化 Hann，使窗口 RMS = 0.5（即 0.81649658 × 0.5 × (1 - cos(2πn/(N-1)))）
                for (int i = 0; i < N; i++)
                    window[i] = 0.816496580927726 * 0.5 * (1.0 - Math.Cos(2.0 * Math.PI * i / (N - 1)));
                hop = Math.Max(1, (int)(sr / 30.0));
                int bits = 11;
                for (int i = 0; i < N; i++)
                {
                    int r = 0;
                    for (int b = 0; b < bits; b++) if ((i & (1 << b)) != 0) r |= 1 << (bits - 1 - b);
                    rev[i] = r;
                }
                for (int i = 0; i < N / 2; i++)
                {
                    double a = -2.0 * Math.PI * i / N;
                    cosT[i] = Math.Cos(a);
                    sinT[i] = Math.Sin(a);
                }
                double nyq = sr / 2.0;
                for (int i = 0; i < BANDS; i++)
                {
                    double f0 = 30.0 * Math.Pow(16000.0 / 30.0, (double)i / BANDS);
                    double f1 = 30.0 * Math.Pow(16000.0 / 30.0, (double)(i + 1) / BANDS);
                    int b0 = Math.Max(1, (int)(f0 / nyq * (N / 2)));
                    int b1 = Math.Min(N / 2 - 1, Math.Max(b0, (int)(f1 / nyq * (N / 2))));
                    b0s[i] = b0;
                    b1s[i] = b1;
                }
            }

            public void Push(float[] mono, int count)
            {
                for (int i = 0; i < count; i++) acc.Add(mono[i]);
                while (acc.Count >= N)
                {
                    Compute();
                    acc.RemoveRange(0, hop);
                }
            }

            void Compute()
            {
                double sumSq = 0;
                for (int i = 0; i < N; i++) { double v = acc[i]; sumSq += v * v; }
                float rms = (float)Math.Sqrt(sumSq / N);
                for (int i = 0; i < N; i++)
                {
                    int j = rev[i];
                    xr[j] = acc[i] * window[i];
                    xi[j] = 0.0;
                }
                for (int len = 2; len <= N; len <<= 1)
                {
                    int half = len >> 1;
                    int step = N / len;
                    for (int i = 0; i < N; i += len)
                    {
                        for (int k = 0; k < half; k++)
                        {
                            double wr = cosT[k * step], wi = sinT[k * step];
                            int a = i + k, b = a + half;
                            double tr = xr[b] * wr - xi[b] * wi;
                            double ti = xr[b] * wi + xi[b] * wr;
                            xr[b] = xr[a] - tr;
                            xi[b] = xi[a] - ti;
                            xr[a] += tr;
                            xi[a] += ti;
                        }
                    }
                }
                for (int k = 0; k < N / 2; k++) mags[k] = Math.Sqrt(xr[k] * xr[k] + xi[k] * xi[k]);
                for (int i = 0; i < BANDS; i++)
                {
                    double sum = 0;
                    int b0 = b0s[i], b1 = b1s[i];
                    for (int b = b0; b <= b1; b++) sum += mags[b];
                    double m = sum / (b1 - b0 + 1);
                    double amp = m * 2.0 / (N / 2);          // vDSP zrip 的 2x 约定
                    double db = 20.0 * Math.Log10(Math.Max(amp, 1e-6));
                    double v = (db + 70.0) / 60.0;           // -70dB -> 0, -10dB -> 1
                    if (v < 0.0) v = 0.0;
                    if (v > 1.0) v = 1.0;
                    outBands[i] = (float)v;
                }
                float[] copy = new float[BANDS];
                Array.Copy(outBands, copy, BANDS);
                onFrame(copy, rms);
            }
        }

        // ------------------------------------------------------------ Emitter（与 Swift 版相同的选源/输出逻辑）

        internal sealed class Emitter
        {
            readonly object lockObj = new object();
            readonly object writeLock = new object();
            float[] sysBands = new float[BANDS];
            float[] micBands = new float[BANDS];
            float sysRms = 0, micRms = 0;
            long sysAt = 0, micAt = 0;      // NowMs()（ms）
            string mode = "auto";

            public void SetSystem(float[] b, float r) { lock (lockObj) { sysBands = b; sysRms = r; sysAt = NowMs(); } }
            public void SetMic(float[] b, float r) { lock (lockObj) { micBands = b; micRms = r; micAt = NowMs(); } }
            public void SetMode(string m) { lock (lockObj) { mode = m; } Log("source = " + m); }

            public void RunLoop()
            {
                Stopwatch sw = Stopwatch.StartNew();
                double next = 0;
                while (true)
                {
                    double t = sw.Elapsed.TotalSeconds;
                    if (t >= next)
                    {
                        next += 1.0 / 30.0; if (next < t) next = t + 1.0 / 30.0;
                        Emit();
                    }
                    Thread.Sleep(4);
                }
            }

            static float Level24to56(float[] b)
            {
                float s = 0;
                for (int i = 24; i < 56; i++) s += b[i];
                return s / 32f;
            }

            void Emit()
            {
                long nowMs = NowMs();
                double nowSec = (DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds;
                string line;
                lock (lockObj)
                {
                    // WASAPI loopback 在没有进程播放时不会送包；超过 250ms 没有新帧就当静音，避免把最后一帧电平一直挂着
                    bool sysFresh = sysAt > 0 && (nowMs - sysAt) <= 250;
                    bool micFresh = micAt > 0 && (nowMs - micAt) <= 250;
                    float[] sb = sysFresh ? sysBands : new float[BANDS];
                    float[] mb = micFresh ? micBands : new float[BANDS];
                    float sr = sysFresh ? sysRms : 0f;
                    float mr = micFresh ? micRms : 0f;
                    string src = "system";
                    float[] bands = sb;
                    float rms = sr;
                    if (mode == "mic")
                    {
                        src = "mic"; bands = mb; rms = mr;
                    }
                    else if (mode == "auto")
                    {
                        // 与 Swift 版一致：系统输出确实在放音乐 → system；系统只是零碎提示音/静音而麦克风有明确声音 → mic
                        float sysLvl = Level24to56(sb);
                        float micLvl = Level24to56(mb);
                        if ((sr < 0.02f || sysLvl < 0.06f) && micLvl > 0.075f) { src = "mic"; bands = mb; rms = mr; }
                    }
                    StringBuilder sbLine = new StringBuilder(720);
                    sbLine.Append("{\"t\":").Append(nowSec.ToString("0.000", CultureInfo.InvariantCulture));
                    sbLine.Append(",\"src\":\"").Append(src).Append("\",\"rms\":").Append(rms.ToString("0.0000", CultureInfo.InvariantCulture));
                    sbLine.Append(",\"bands\":[");
                    for (int i = 0; i < BANDS; i++)
                    {
                        if (i > 0) sbLine.Append(',');
                        sbLine.Append(bands[i].ToString("0.000", CultureInfo.InvariantCulture));
                    }
                    sbLine.Append("]}\n");
                    line = sbLine.ToString();
                }
                lock (writeLock)
                {
                    try
                    {
                        Console.Out.Write(line);
                        Console.Out.Flush();
                    }
                    catch { }
                }
            }
        }

        // ------------------------------------------------------------ WASAPI 采集会话

        internal sealed class CaptureSession : IDisposable
        {
            IMMDeviceEnumerator enumerator;
            IMMDevice device;
            IAudioClient client;
            public IAudioCaptureClient capture;
            IAudioEndpointVolume epVol;
            IntPtr fmtPtr = IntPtr.Zero;
            EDataFlow flow;
            ERole role;

            public string deviceId = "";
            public int channels, rate, bits, blockAlign;
            public bool isFloat, isPcm24, isPcm32, isPcm16;
            // WASAPI loopback 抓到的是「经过系统主音量衰减之后」的混音（音量 20% 时电平只有 1/5），
            // 而 macOS 的 process tap 拿的是衰减前的数字输出。这里按主音量反向补偿，让 Windows 的电平标定与 mac 版一致。
            public float gain = 1f;

            public void RefreshGain()
            {
                if (epVol == null) { gain = 1f; return; }
                try
                {
                    float v;
                    if (epVol.GetMasterVolumeLevelScalar(out v) >= 0)
                    {
                        if (v <= 0.02f) gain = 20f;                 // 静音/极低：最多按 5% 补偿，避免放大
                        else
                        {
                            float g = 1f / v;
                            if (g > 20f) g = 20f;
                            if (g < 1f) g = 1f;
                            gain = g;
                        }
                    }
                }
                catch { gain = 1f; }
            }

            public static bool Open(EDataFlow flow, ERole role, bool loopback, out CaptureSession s, out string err)
            {
                s = new CaptureSession();
                s.flow = flow; s.role = role;
                err = "";
                try
                {
                    s.enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
                    int hr = s.enumerator.GetDefaultAudioEndpoint(flow, role, out s.device);
                    if (hr < 0 || s.device == null) { err = "没有默认" + (flow == EDataFlow.eRender ? "播放" : "录音") + "设备 hr=0x" + hr.ToString("X8"); s.Dispose(); return false; }
                    hr = s.device.GetId(out s.deviceId);
                    if (loopback)
                    {
                        try
                        {
                            Guid iidV = typeof(IAudioEndpointVolume).GUID;
                            object vo;
                            if (s.device.Activate(ref iidV, CLSCTX_ALL, IntPtr.Zero, out vo) >= 0 && vo != null) { s.epVol = (IAudioEndpointVolume)vo; s.RefreshGain(); }
                        }
                        catch { s.epVol = null; }
                    }
                    Guid iid = typeof(IAudioClient).GUID;
                    object o;
                    hr = s.device.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o);
                    if (hr < 0 || o == null) { err = "Activate(IAudioClient) 失败 hr=0x" + hr.ToString("X8"); s.Dispose(); return false; }
                    s.client = (IAudioClient)o;
                    hr = s.client.GetMixFormat(out s.fmtPtr);
                    if (hr < 0 || s.fmtPtr == IntPtr.Zero) { err = "GetMixFormat 失败 hr=0x" + hr.ToString("X8"); s.Dispose(); return false; }
                    WAVEFORMATEX wf = (WAVEFORMATEX)Marshal.PtrToStructure(s.fmtPtr, typeof(WAVEFORMATEX));
                    s.channels = wf.nChannels;
                    s.rate = (int)wf.nSamplesPerSec;
                    s.bits = wf.wBitsPerSample;
                    s.blockAlign = wf.nBlockAlign;
                    ushort tag = wf.wFormatTag;
                    Guid sub = Guid.Empty;
                    if (tag == 0xFFFE && wf.cbSize >= 22)
                        sub = (Guid)Marshal.PtrToStructure(new IntPtr(s.fmtPtr.ToInt64() + 24), typeof(Guid));
                    if (tag == 3 || (tag == 0xFFFE && sub == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT)) s.isFloat = true;
                    else if (tag == 1 || (tag == 0xFFFE && sub == KSDATAFORMAT_SUBTYPE_PCM))
                    {
                        if (wf.wBitsPerSample == 16) s.isPcm16 = true;
                        else if (wf.wBitsPerSample == 24) s.isPcm24 = true;
                        else if (wf.wBitsPerSample == 32) s.isPcm32 = true;
                    }
                    if (!s.isFloat && !s.isPcm16 && !s.isPcm24 && !s.isPcm32)
                    {
                        err = "不支持的采样格式 tag=0x" + tag.ToString("X4") + " bits=" + wf.wBitsPerSample;
                        s.Dispose(); return false;
                    }
                    uint flags = loopback ? AUDCLNT_STREAMFLAGS_LOOPBACK : 0u;
                    hr = s.client.Initialize(0 /* AUDCLNT_SHAREMODE_SHARED */, flags, 10000000, 0, s.fmtPtr, IntPtr.Zero);
                    if (hr < 0) { err = "IAudioClient.Initialize 失败 hr=0x" + hr.ToString("X8"); s.Dispose(); return false; }
                    Guid iidCap = typeof(IAudioCaptureClient).GUID;
                    object co;
                    hr = s.client.GetService(ref iidCap, out co);
                    if (hr < 0 || co == null) { err = "GetService(IAudioCaptureClient) 失败 hr=0x" + hr.ToString("X8"); s.Dispose(); return false; }
                    s.capture = (IAudioCaptureClient)co;
                    hr = s.client.Start();
                    if (hr < 0) { err = "IAudioClient.Start 失败 hr=0x" + hr.ToString("X8"); s.Dispose(); return false; }
                    return true;
                }
                catch (Exception e)
                {
                    err = e.GetType().Name + ": " + e.Message;
                    s.Dispose();
                    return false;
                }
            }

            /** 当前默认设备是否还是打开时的那个（插拔耳机/切默认设备后需要重开）。 */
            public bool StillDefault()
            {
                try
                {
                    IMMDevice d;
                    int hr = enumerator.GetDefaultAudioEndpoint(flow, role, out d);
                    if (hr < 0 || d == null) return false;
                    string id;
                    d.GetId(out id);
                    Marshal.ReleaseComObject(d);
                    return id == deviceId;
                }
                catch { return false; }
            }

            public void Dispose()
            {
                try { if (client != null) client.Stop(); } catch { }
                try { if (capture != null) Marshal.ReleaseComObject(capture); } catch { }
                try { if (client != null) Marshal.ReleaseComObject(client); } catch { }
                try { if (epVol != null) Marshal.ReleaseComObject(epVol); } catch { }
                try { if (device != null) Marshal.ReleaseComObject(device); } catch { }
                try { if (enumerator != null) Marshal.ReleaseComObject(enumerator); } catch { }
                try { if (fmtPtr != IntPtr.Zero) Marshal.FreeCoTaskMem(fmtPtr); } catch { }
                capture = null; client = null; epVol = null; device = null; enumerator = null; fmtPtr = IntPtr.Zero;
            }
        }

        // ------------------------------------------------------------ 采集线程

        static string FormatError(int hr)
        {
            return "hr=0x" + hr.ToString("X8");
        }

        static void CaptureLoop(EDataFlow flow, bool loopback, Emitter em)
        {
            string name = loopback ? "system" : "mic";
            CoInitializeEx(IntPtr.Zero, 0);
            byte[] byteBuf = new byte[0];
            float[] floatBuf = new float[0];
            float[] mono = new float[0];
            while (true)
            {
                CaptureSession s = null;
                string err;
                if (!CaptureSession.Open(flow, flow == EDataFlow.eRender ? ERole.eConsole : ERole.eConsole, loopback, out s, out err))
                {
                    Log(name + " start failed: " + err);
                    Thread.Sleep(2500);
                    continue;
                }
                try
                {
                    BandEngine engine = loopback
                        ? new BandEngine(s.rate, delegate(float[] b, float r) { em.SetSystem(b, r); })
                        : new BandEngine(s.rate, delegate(float[] b, float r) { em.SetMic(b, r); });
                    Log(name + " started, sr=" + s.rate + " ch=" + s.channels + " bits=" + s.bits + " fmt=" + (s.isFloat ? "float" : "pcm") + (loopback ? " gain=" + s.gain.ToString("0.00", CultureInfo.InvariantCulture) : ""));
                    long lastCheck = NowMs();
                    long dbgAt = NowMs(); long dbgPkts = 0; long dbgFrames = 0; long dbgSilent = 0; int dbgCalls = 0; uint dbgLastPkt = 0;
                    while (true)
                    {
                        uint pkt;
                        int hr = s.capture.GetNextPacketSize(out pkt);
                        dbgCalls++; dbgLastPkt = pkt;
                        if (Debug && NowMs() - dbgAt >= 1000) { Log("dbg " + name + " calls=" + dbgCalls + " pkts=" + dbgPkts + " frames=" + dbgFrames + " silentPkts=" + dbgSilent + " lastPkt=" + dbgLastPkt); dbgAt = NowMs(); }
                        if (hr < 0)
                        {
                            Log(name + " GetNextPacketSize failed " + FormatError(hr));
                            break;
                        }
                        if (pkt == 0)
                        {
                            Thread.Sleep(10);
                            if (NowMs() - lastCheck >= 1500)
                            {
                                lastCheck = NowMs();
                                if (loopback) s.RefreshGain();
                                if (!s.StillDefault()) { Log(name + " default device changed, reopening"); break; }
                            }
                            continue;
                        }
                        while (pkt > 0)
                        {
                            IntPtr data;
                            uint frames, flags;
                            ulong devPos, qpcPos;
                            hr = s.capture.GetBuffer(out data, out frames, out flags, out devPos, out qpcPos);
                            if (hr < 0)
                            {
                                Log(name + " GetBuffer failed " + FormatError(hr));
                                goto reopen;
                            }
                            if (frames > 0)
                            {
                                dbgPkts++; dbgFrames += frames; if ((flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0) dbgSilent++;
                                int total = (int)frames * s.channels;
                                if (mono.Length < (int)frames) mono = new float[frames];
                                if ((flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || data == IntPtr.Zero)
                                {
                                    for (int i = 0; i < (int)frames; i++) mono[i] = 0f;
                                }
                                else if (s.isFloat)
                                {
                                    if (floatBuf.Length < total) floatBuf = new float[total];
                                    Marshal.Copy(data, floatBuf, 0, total);
                                    int ch = s.channels;
                                    for (int i = 0; i < (int)frames; i++)
                                    {
                                        float sum = 0f;
                                        int o = i * ch;
                                        for (int c = 0; c < ch; c++) sum += floatBuf[o + c];
                                        mono[i] = sum / ch;
                                    }
                                }
                                else
                                {
                                    int bytes = total * (s.bits / 8);
                                    if (byteBuf.Length < bytes) byteBuf = new byte[bytes];
                                    Marshal.Copy(data, byteBuf, 0, bytes);
                                    int ch = s.channels, bs = s.bits / 8, step = s.blockAlign;
                                    for (int i = 0; i < (int)frames; i++)
                                    {
                                        float sum = 0f;
                                        int baseOff = i * step;
                                        for (int c = 0; c < ch; c++)
                                        {
                                            int o = baseOff + c * bs;
                                            if (s.isPcm16) sum += BitConverter.ToInt16(byteBuf, o) / 32768f;
                                            else if (s.isPcm24)
                                            {
                                                int v = byteBuf[o] | (byteBuf[o + 1] << 8) | (byteBuf[o + 2] << 16);
                                                if ((v & 0x800000) != 0) v |= unchecked((int)0xFF000000);
                                                sum += v / 8388608f;
                                            }
                                            else sum += BitConverter.ToInt32(byteBuf, o) / 2147483648f;
                                        }
                                        mono[i] = sum / ch;
                                    }
                                }
                                if (s.gain != 1f)
                                {
                                    float g = s.gain;
                                    for (int i = 0; i < (int)frames; i++) mono[i] *= g;
                                }
                                engine.Push(mono, (int)frames);
                            }
                            hr = s.capture.ReleaseBuffer(frames);
                            if (hr < 0) { Log(name + " ReleaseBuffer failed " + FormatError(hr)); goto reopen; }
                            hr = s.capture.GetNextPacketSize(out pkt);
                            if (hr < 0) { Log(name + " GetNextPacketSize failed " + FormatError(hr)); goto reopen; }
                        }
                    }
                reopen:
                    s.Dispose();
                }
                catch (Exception e)
                {
                    Log(name + " capture error: " + e.GetType().Name + ": " + e.Message);
                    try { s.Dispose(); } catch { }
                }
                Thread.Sleep(1200);
            }
        }

        // ------------------------------------------------------------ 辅助线程

        static void StdinLoop(Emitter em)
        {
            try
            {
                while (true)
                {
                    string line = Console.In.ReadLine();
                    if (line == null) break;       // EOF 不退出，靠 --watch-pid 或 quit
                    string cmd = line.Trim();
                    if (cmd.StartsWith("source "))
                    {
                        string v = cmd.Substring(7).Trim();
                        if (v == "auto" || v == "system" || v == "mic") em.SetMode(v);
                    }
                    else if (cmd == "quit") { Environment.Exit(0); }
                }
            }
            catch { }
            Log("stdin closed");
        }

        static bool PidAlive(int pid)
        {
            try
            {
                Process p = Process.GetProcessById(pid);
                return !p.HasExited;
            }
            catch (ArgumentException) { return false; }
            catch { return true; }
        }

        static void WatchPidLoop(int pid)
        {
            Thread.Sleep(1000);
            while (true)
            {
                if (!PidAlive(pid)) Environment.Exit(0);
                Thread.Sleep(2000);
            }
        }

        // ------------------------------------------------------------ main

        static int Main(string[] args)
        {
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--version")
                {
                    Console.WriteLine("wcds-audio 1");
                    return 0;
                }
            }
            int watchPid = 0;
            for (int i = 0; i < args.Length - 1; i++)
            {
                if (args[i] == "--watch-pid") int.TryParse(args[i + 1], out watchPid);
            }
            try { timeBeginPeriod(1); } catch { }   // 1ms 定时器精度，保证 30Hz 输出
            try { Console.OutputEncoding = new UTF8Encoding(false); } catch { }
            Emitter em = new Emitter();
            Thread te = new Thread(new ThreadStart(em.RunLoop)); te.IsBackground = true; te.Start();
            Thread ts = new Thread(delegate() { CaptureLoop(EDataFlow.eRender, true, em); }); ts.IsBackground = true; ts.Start();
            Thread tm = new Thread(delegate() { CaptureLoop(EDataFlow.eCapture, false, em); }); tm.IsBackground = true; tm.Start();
            Thread ti = new Thread(delegate() { StdinLoop(em); }); ti.IsBackground = true; ti.Start();
            if (watchPid > 0)
            {
                Thread tw = new Thread(delegate() { WatchPidLoop(watchPid); });
                tw.IsBackground = true; tw.Start();
            }
            Log("ready");
            while (true) Thread.Sleep(1000);
        }
    }
}