# wcds-audio —— 原生音频采集 helper（macOS 14.2+）

「Wing Chun Dance Dynamic Skin」的原生采集小工具。插件宿主 `lib/index.js` 启动时若 `bin/wcds-audio` 不存在或旧于 `.swift` 源码，会用 `swiftc -O` 自动编译（`bin/` 不进 git）。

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
```

`--watch-pid` 每 2 秒检查父进程是否存活，退出时自动结束，避免孤儿进程。日志走 stderr。

## 权限（TCC）

- 首次创建 process tap 时，macOS 弹「录制系统音频」授权框，授权对象是启动它的 App（DeepSeek Harness 或终端）。
- 首次用麦克风时弹「麦克风」授权框。
- 被拒绝时 helper 仍运行，但对应音源为 0；到 系统设置 → 隐私与安全性 → 录屏与系统录音 / 麦克风 重新勾选。

## 手动编译与测试

```bash
cd plugin/native/macos
swiftc -O wcds-audio.swift -o bin/wcds-audio
./bin/wcds-audio | head -5      # 另开窗口放歌
```

Windows 暂无 WASAPI helper（宿主在非 darwin 平台标记 `unsupported`，客户端回退 `getDisplayMedia`）。