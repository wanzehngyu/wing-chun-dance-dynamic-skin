// wcds-audio — Wing Chun Dance Dynamic Skin 的原生音频采集 helper（macOS 14.2+）
//
// 两路音源：
//   system —— Core Audio process tap（全局 tap，抓所有进程送出去的音频，耳机/外放都算），不需要屏幕共享弹窗
//   mic    —— 默认输入设备（AVAudioEngine inputNode），用于"手机外放"这种环境音
//
// 每 ~33ms 往 stdout 输出一行 JSON：
//   {"t":1700000000.123,"src":"system","rms":0.0123,"bands":[64 个 0..1 的 float]}
//
// stdin 接受简单命令（一行一条）：
//   source auto | source system | source mic
//
// 编译：swiftc -O wcds-audio.swift -o wcds-audio

import Foundation
import CoreAudio
import AudioToolbox
import Accelerate
import AVFoundation

let N = 2048
let BANDS = 64

func logErr(_ s: String) {
    let line = "wcds-audio: " + s + "\n"
    FileHandle.standardError.write(line.data(using: .utf8)!)
}

// MARK: - 每路音源各自的“PCM -> 64 段频段”引擎

final class BandEngine {
    let sr: Double
    let log2n: vDSP_Length = 11
    let fftSetup: FFTSetup
    let window: [Float]
    let hop: Int
    var acc: [Float] = []
    let onFrame: ([Float], Float) -> Void

    init(sr: Double, onFrame: @escaping ([Float], Float) -> Void) {
        self.sr = sr
        self.onFrame = onFrame
        self.fftSetup = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2))!
        var w = [Float](repeating: 0, count: N)
        vDSP_hann_window(&w, vDSP_Length(N), Int32(vDSP_HANN_NORM))
        self.window = w
        self.hop = max(1, Int(sr / 30.0))
    }

    deinit { vDSP_destroy_fftsetup(fftSetup) }

    func push(_ mono: [Float]) {
        acc.append(contentsOf: mono)
        while acc.count >= N {
            let frame = Array(acc[0..<N])
            compute(frame)
            acc.removeFirst(hop)
        }
    }

    private func compute(_ frame: [Float]) {
        var rms: Float = 0
        vDSP_rmsqv(frame, 1, &rms, vDSP_Length(N))

        var x = [Float](repeating: 0, count: N)
        vDSP_vmul(frame, 1, window, 1, &x, 1, vDSP_Length(N))

        var realp = [Float](repeating: 0, count: N / 2)
        var imagp = [Float](repeating: 0, count: N / 2)
        var mags = [Float](repeating: 0, count: N / 2)

        realp.withUnsafeMutableBufferPointer { rp in
            imagp.withUnsafeMutableBufferPointer { ip in
                var split = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
                x.withUnsafeBufferPointer { xp in
                    xp.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: N / 2) { cp in
                        vDSP_ctoz(cp, 2, &split, 1, vDSP_Length(N / 2))
                    }
                }
                vDSP_fft_zrip(fftSetup, &split, 1, log2n, FFTDirection(FFT_FORWARD))
                vDSP_zvabs(&split, 1, &mags, 1, vDSP_Length(N / 2))
            }
        }

        let nyq = sr / 2.0
        let fLo = 30.0, fHi = 16000.0
        var bands = [Float](repeating: 0, count: BANDS)
        for i in 0..<BANDS {
            let f0 = fLo * pow(fHi / fLo, Double(i) / Double(BANDS))
            let f1 = fLo * pow(fHi / fLo, Double(i + 1) / Double(BANDS))
            let b0 = max(1, Int(f0 / nyq * Double(N / 2)))
            let b1 = min(N / 2 - 1, max(b0, Int(f1 / nyq * Double(N / 2))))
            var sum: Float = 0
            for b in b0...b1 { sum += mags[b] }
            let m = sum / Float(b1 - b0 + 1)
            let amp = m / Float(N / 2)
            let db = 20.0 * log10(max(Double(amp), 1e-6))
            let v = (db + 70.0) / 60.0          // -70dB -> 0, -10dB -> 1
            bands[i] = Float(min(1.0, max(0.0, v)))
        }
        onFrame(bands, rms)
    }
}

// MARK: - 汇总 + 定时往 stdout 写一行

final class Emitter {
    private let lock = NSLock()
    private var sysBands = [Float](repeating: 0, count: BANDS)
    private var sysRms: Float = 0
    private var micBands = [Float](repeating: 0, count: BANDS)
    private var micRms: Float = 0
    private var mode = "auto"
    private var lastEmit: Double = 0
    private var timer: DispatchSourceTimer?
    private let writeLock = NSLock()   // system tap / mic tap / 心跳定时器三个线程都可能写 stdout，必须串行

    func setSystem(_ b: [Float], _ r: Float) {
        lock.lock(); sysBands = b; sysRms = r; lock.unlock()
        emit(minInterval: 0.020)   // 数据驱动：一有新频谱帧就发
    }
    func setMic(_ b: [Float], _ r: Float) {
        lock.lock(); micBands = b; micRms = r; lock.unlock()
        emit(minInterval: 0.020)
    }
    func setMode(_ m: String) {
        lock.lock(); mode = m; lock.unlock()
        logErr("source = \(m)")
    }

    func start() {
        let t = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "wcds.emit"))
        t.schedule(deadline: .now(), repeating: .milliseconds(33), leeway: .milliseconds(2))
        t.setEventHandler { [weak self] in self?.emit(minInterval: 0.050) }  // 静音心跳
        timer = t
        t.resume()
    }

    private func emit(minInterval: Double) {
        lock.lock()
        let now = Date().timeIntervalSince1970
        if now - lastEmit < minInterval { lock.unlock(); return }
        lastEmit = now
        let mode = self.mode
        var src = "system"
        var bands = sysBands
        var rms = sysRms
        if mode == "mic" {
            src = "mic"; bands = micBands; rms = micRms
        } else if mode == "auto" {
            // Stage 22.1：按「中高频段电平」判定自动切源，不再用极低的 sysRms<0.004。
            // 旧条件只要系统有零点几毫秒的提示音/残留，就会一直停在 system 源，导致停乐后宿主拿不到麦克风底噪、门控迟迟不关。
            var sysLvl: Float = 0, micLvl: Float = 0
            if sysBands.count >= 56 && micBands.count >= 56 {
                for i in 24..<56 { sysLvl += sysBands[i]; micLvl += micBands[i] }
                sysLvl /= 32; micLvl /= 32
            }
            // 系统输出确实在放音乐（rms 或段电平明显）→ system；否则系统只是零碎提示音/静音，而麦克风有明确声音 → mic
            if (sysRms < 0.02 || sysLvl < 0.06) && micLvl > 0.075 { src = "mic"; bands = micBands; rms = micRms }
        }
        lock.unlock()

        let bs = bands.map { String(format: "%.3f", $0) }.joined(separator: ",")
        let line = String(format: "{\"t\":%.3f,\"src\":\"%@\",\"rms\":%.4f,\"bands\":[%@]}\n",
                          now, src, rms, bs)
        writeLock.lock()
        FileHandle.standardOutput.write(line.data(using: .utf8)!)
        writeLock.unlock()
    }
}

// MARK: - 系统输出：Core Audio process tap

func defaultOutputDevice() -> AudioDeviceID {
    var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultOutputDevice,
                                          mScope: kAudioObjectPropertyScopeGlobal,
                                          mElement: kAudioObjectPropertyElementMain)
    var dev = AudioDeviceID(0)
    var size = UInt32(MemoryLayout<AudioDeviceID>.size)
    let st = AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &dev)
    return st == noErr ? dev : 0
}

func deviceUID(_ id: AudioDeviceID) -> String {
    var addr = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyDeviceUID,
                                          mScope: kAudioObjectPropertyScopeGlobal,
                                          mElement: kAudioObjectPropertyElementMain)
    var uid: CFString = "" as CFString
    var size = UInt32(MemoryLayout<CFString>.stride)
    withUnsafeMutablePointer(to: &uid) { ptr in
        _ = AudioObjectGetPropertyData(id, &addr, 0, nil, &size, ptr)
    }
    return uid as String
}

func downmixMono(_ inData: UnsafePointer<AudioBufferList>) -> [Float] {
    let abl = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inData))
    guard abl.count > 0 else { return [] }
    if abl.count == 1 {
        let buf = abl[0]
        guard let data = buf.mData else { return [] }
        let count = Int(buf.mDataByteSize) / MemoryLayout<Float>.size
        let p = data.bindMemory(to: Float.self, capacity: count)
        if buf.mNumberChannels >= 2 {
            var out = [Float](repeating: 0, count: count / 2)
            for i in 0..<(count / 2) { out[i] = (p[2 * i] + p[2 * i + 1]) * 0.5 }
            return out
        }
        return Array(UnsafeBufferPointer(start: p, count: count))
    }
    // planar：每个 buffer 一个声道
    let n = Int(abl[0].mDataByteSize) / MemoryLayout<Float>.size
    var out = [Float](repeating: 0, count: n)
    for b in abl {
        guard let data = b.mData else { continue }
        let cnt = Int(b.mDataByteSize) / MemoryLayout<Float>.size
        let p = data.bindMemory(to: Float.self, capacity: cnt)
        let k = Float(abl.count)
        for i in 0..<min(n, cnt) { out[i] += p[i] / k }
    }
    return out
}

@discardableResult
func startSystemTap(_ emitter: Emitter) -> Bool {
    let dev = defaultOutputDevice()
    guard dev != 0 else { logErr("没有默认输出设备"); return false }
    let outUID = deviceUID(dev)

    let desc = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
    desc.uuid = UUID()
    desc.name = "WingChunDanceTap"
    desc.isPrivate = true
    desc.muteBehavior = .unmuted

    var tapID = AudioObjectID(kAudioObjectUnknown)
    var st = AudioHardwareCreateProcessTap(desc, &tapID)
    guard st == noErr else { logErr("AudioHardwareCreateProcessTap 失败: \(st)"); return false }

    // tap 的流格式（采样率）
    var fa = AudioObjectPropertyAddress(mSelector: kAudioTapPropertyFormat,
                                        mScope: kAudioObjectPropertyScopeGlobal,
                                        mElement: kAudioObjectPropertyElementMain)
    var asbd = AudioStreamBasicDescription()
    var asize = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
    AudioObjectGetPropertyData(tapID, &fa, 0, nil, &asize, &asbd)
    let sr = asbd.mSampleRate > 0 ? asbd.mSampleRate : 48000

    let aggUID = "com.wanzhengyu.wcds.agg." + UUID().uuidString
    let dict: [String: Any] = [
        kAudioAggregateDeviceNameKey as String: "WingChunDanceAgg",
        kAudioAggregateDeviceUIDKey as String: aggUID,
        kAudioAggregateDeviceMainSubDeviceKey as String: outUID,
        kAudioAggregateDeviceIsPrivateKey as String: true,
        kAudioAggregateDeviceIsStackedKey as String: false,
        kAudioAggregateDeviceSubDeviceListKey as String: [[kAudioSubDeviceUIDKey as String: outUID]],
        kAudioAggregateDeviceTapListKey as String: [[
            kAudioSubTapUIDKey as String: desc.uuid.uuidString,
            kAudioSubTapDriftCompensationKey as String: true
        ]],
        kAudioAggregateDeviceTapAutoStartKey as String: true
    ]
    var aggID = AudioObjectID(0)
    st = AudioHardwareCreateAggregateDevice(dict as CFDictionary, &aggID)
    guard st == noErr else { logErr("AudioHardwareCreateAggregateDevice 失败: \(st)"); return false }

    let engine = BandEngine(sr: sr) { bands, rms in emitter.setSystem(bands, rms) }
    var procID: AudioDeviceIOProcID?
    st = AudioDeviceCreateIOProcIDWithBlock(&procID, aggID, DispatchQueue(label: "wcds.tap")) { _, inData, _, _, _ in
        let mono = downmixMono(inData)
        if !mono.isEmpty { engine.push(mono) }
    }
    guard st == noErr, let proc = procID else { logErr("AudioDeviceCreateIOProcIDWithBlock 失败: \(st)"); return false }

    st = AudioDeviceStart(aggID, proc)
    guard st == noErr else { logErr("AudioDeviceStart 失败: \(st)"); return false }

    logErr("system tap started, sr=\(Int(sr))")
    return true
}

// MARK: - 麦克风（手机外放）

var micEngine: AVAudioEngine?   // 必须强引用住，否则函数返回后引擎被释放，tap 全变 0

@discardableResult
func startMic(_ emitter: Emitter) -> Bool {
    AVCaptureDevice.requestAccess(for: .audio) { granted in
        logErr("mic permission: \(granted)")
    }
    let engine = AVAudioEngine()
    micEngine = engine
    let input = engine.inputNode
    let fmt = input.outputFormat(forBus: 0)
    guard fmt.sampleRate > 0, fmt.channelCount > 0 else { logErr("没有可用的麦克风输入格式"); return false }

    let bandEngine = BandEngine(sr: fmt.sampleRate) { bands, rms in emitter.setMic(bands, rms) }
    input.installTap(onBus: 0, bufferSize: 1024, format: fmt) { buf, _ in
        guard let ch = buf.floatChannelData else { return }
        let n = Int(buf.frameLength)
        let channels = Int(buf.format.channelCount)
        if n == 0 || channels == 0 { return }
        var mono = [Float](repeating: 0, count: n)
        for c in 0..<channels {
            let p = ch[c]
            for i in 0..<n { mono[i] += p[i] / Float(channels) }
        }
        bandEngine.push(mono)
    }
    engine.prepare()
    do {
        try engine.start()
        logErr("mic started, sr=\(Int(fmt.sampleRate)) ch=\(fmt.channelCount)")
        return true
    } catch {
        logErr("mic start 失败: \(error)")
        return false
    }
}

// MARK: - main

// --version：快速自检（不初始化音频，不触发权限弹窗），供宿主确认二进制可执行
if CommandLine.arguments.contains("--version") {
    print("wcds-audio 1")
    exit(0)
}

// 关掉 App Nap 的定时器节流，后台静默时也能稳定 30Hz 心跳
let activity = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "WCDS audio capture")

let emitter = Emitter()
emitter.start()

let sysOK = startSystemTap(emitter)
let micOK = startMic(emitter)
logErr("ready system=\(sysOK) mic=\(micOK)")

// stdin 命令（EOF 不退出，靠 --watch-pid 或父进程 SIGTERM 收尾）
DispatchQueue.global(qos: .utility).async {
    while let line = readLine() {
        let cmd = line.trimmingCharacters(in: .whitespacesAndNewlines)
        if cmd.hasPrefix("source ") {
            let v = String(cmd.dropFirst("source ".count))
            if v == "auto" || v == "system" || v == "mic" { emitter.setMode(v) }
        }
    }
    logErr("stdin closed")
}

// --watch-pid <pid>：父进程（dsh）没了就自动退出，避免孤儿进程
var pidWatch: DispatchSourceTimer?
let args = CommandLine.arguments
if let i = args.firstIndex(of: "--watch-pid"), i + 1 < args.count, let ppid = Int32(args[i + 1]), ppid > 0 {
    let t = DispatchSource.makeTimerSource(queue: .global(qos: .utility))
    t.schedule(deadline: .now() + 1, repeating: 2)
    t.setEventHandler { if kill(ppid, 0) != 0 { exit(0) } }
    t.resume()
    pidWatch = t
}

RunLoop.main.run()