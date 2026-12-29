# wcds-audio —— 原生音频采集 helper（macOS 14.2+）

「Wing Chun Dance Dynamic Skin」的原生采集小工具。仓库 `prebuilt/wcds-audio` 是随包分发的通用二进制（arm64 + x86_64，ad-hoc 签名，211KB）；插件宿主启动时优先把它装到 `~/.dsh/wcds-dance/bin/wcds-audio` 并用 `--version` 自检，**不依赖 Xcode Command Line Tools**。

仅开发模式下（`.swift` 比 `prebuilt/` 新 2 秒以上）且本机有 `/usr/bin/swiftc` 时，宿主会用源码现场编译；编译失败则回退预编译版本。没有预编译二进制时才会走 swiftc 兜底，两者都没有则宿主报明确错误、UI 常驻红条提示。

## 两路音源

| 源 | 实现 | 用途 |
|---|---|---|
| `system` | Core Audio process tap（`CATapDescription` → `AudioHardwareCreateProcessTap`，挂到 private aggregate device） | 抓电脑上所有进程送往输出设备的音频（耳机/外放均可），免屏幕共享弹窗、免虚拟声卡 |
| `mic` | `AVAudioEngine.inputNode` tap | 默认输入设备（麦克风），用于手机外放等环境音 |

`source auto`（默认）：按中高频段电平判断，`(sysRms < 0.02 或 sysLvl < 0.06) 且 micLvl > 0.075` → 用 `mic`，否则用 `system`。系统安静、麦克风明显有声时自动切到麦克风。

## 输出协议（stdout，每行一条 JSON，约 30Hz）

```json
{"t":1798355490.123,"src":"system","rms":0.0123,"bands":[0.00,0.12,...,0.00]}
```

- `bands`：64 个对数频段（30Hz–16kHz），0..1（-70dB→0，-10dB→1），2048 点 FFT + Hann 窗。
- `src`：本帧来源（`system` / `mic`）。

## 输入命令（stdin，一行一条）

```
source auto
source system
source mic
```

## 命令行参数

```
wcds-audio [--watch-pid <pid>]
wcds-audio --version        # 输出 "wcds-audio 1"（不初始化音频、不触发权限弹窗），供宿主自检
```

`--watch-pid` 每 2 秒检查父进程是否存活，退出时自动结束，避免孤儿进程。日志走 stderr。

## 权限（TCC）

- 首次创建 process tap 时，macOS 弹「录制系统音频」授权框，授权对象是启动它的 App（DeepSeek Harness 或终端）。
- 首次用麦克风时弹「麦克风」授权框。
- 被拒绝时 helper 仍运行，但对应音源为 0；到 系统设置 → 隐私与安全性 → 录屏与系统录音 / 麦克风 重新勾选。

## 本地开发编译 / 更新预编译二进制

改完 `wcds-audio.swift` 后需重新生成通用二进制并提交（否则新装用户拿不到改动）：

```bash
cd plugin/native/macos
swiftc -O -target arm64-apple-macos14.2 wcds-audio.swift -o /tmp/wcds-arm64
swiftc -O -target x86_64-apple-macos14.2 wcds-audio.swift -o /tmp/wcds-x86_64
lipo -create /tmp/wcds-arm64 /tmp/wcds-x86_64 -output prebuilt/wcds-audio
chmod 755 prebuilt/wcds-audio && codesign --force --sign - prebuilt/wcds-audio
prebuilt/wcds-audio --version
```

单独调试：`./prebuilt/wcds-audio | head -5`（另开窗口放歌）。发布正式版前仍需用 Developer ID 签名并公证（目前为 ad-hoc 签名）。

Windows 暂无 WASAPI helper（宿主在非 darwin 平台标记 `unsupported`，客户端回退 `getDisplayMedia`）。