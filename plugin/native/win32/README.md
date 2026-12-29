# wcds-audio（Windows 版）

Wing Chun Dance Dynamic Skin 的原生音频采集 helper，协议与 `native/macos/wcds-audio.swift` 完全一致：

- **system**：默认播放设备的 WASAPI loopback（电脑 / 耳机里放出来的所有声音，外放、耳机都算），**不需要屏幕共享弹窗**
- **mic**：默认录音设备（麦克风），用于"手机外放"这种环境音

每 ~33ms 往 stdout 输出一行 JSON：`{"t":...,"src":"system|mic","rms":...,"bands":[64 个 0..1]}`；stdin 接受 `source auto|system|mic` 与 `quit`；支持 `--version` 与 `--watch-pid <pid>`。

## 实现要点

- 只依赖 Windows 10/11 自带的 .NET Framework 4.8（`csc.exe` 编译出的 AnyCPU 托管 exe，约 20 KB），最终用户无需安装任何运行库。
- 频段算法对齐 macOS Swift 版：2048 点、vDSP_HANN_NORM 窗、`2|X_k|/(N/2)` 幅度、`-70dB→0 / -10dB→1` 映射、64 段 30Hz–16kHz 对数频段；选源（auto/system/mic）与 mac 版一致。
- WASAPI 没有进程播放时 loopback 不送包：超过 250ms 没新帧按静音处理，避免电平挂住。
- 每 1.5s 检查默认播放/录音设备是否变化（插拔耳机、切默认设备）→ 自动重开采集；设备失效（`AUDCLNT_E_DEVICE_INVALIDATED`）自动重试。
- 麦克风不可用（没有麦克风 / 关了隐私权限）只影响 mic 音源，system 仍照常工作。

## 重新编译

```powershell
powershell -ExecutionPolicy Bypass -File native/win32/build.ps1
```

修改 `wcds-audio.cs` 后请重新运行上面命令并提交更新后的 `prebuilt/wcds-audio.exe`；宿主每次启动会把 prebuilt 拷到 `%USERPROFILE%\.dsh\wcds-dance\bin\wcds-audio.exe` 并自检。