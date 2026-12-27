# wcds-audio —— 原生音频采集 helper（macOS 14.2+）

`wcds-audio.swift` 是给「Wing Chun Dance Dynamic Skin」用的命令行小工具，由插件宿主侧（`lib/index.js`）在 `dsh` 启动时**自动用 `swiftc` 编译**到 `bin/wcds-audio`（`bin/` 不进 git；源码更新后会自动重编）。

## 两路音源

| 源 | 实现 | 用途 |
|---|---|---|
| `system` | Core Audio **process tap**（`CATapDescription(stereoGlobalTapButExcludeProcesses: [])` → `AudioHardwareCreateProcessTap` → 挂到一个 private aggregate device 上） | 抓电脑上**所有进程**送到输出设备的音频（耳机 / 外放都算），不需要屏幕共享弹窗、不需要装虚拟声卡 |
| `mic` | `AVAudioEngine.inputNode` 的 tap | 抓默认输入设备（麦克风），用于“手机外放”这类环境音 |

`source auto`（默认）时：系统输出安静（rms < 0.004）且麦克风明显更响（rms > 0.05）→ 自动切到 `mic`，否则用 `system`。
阈值故意留了余量，因为麦克风底噪常见 0.01~0.03；想让手机外放更灵敏可以把 `micRms > 0.05` 调小。

## 输出协议（stdout，每行一条 JSON，约 30Hz）

```json
{"t":1798355490.123,"src":"system","rms":0.0123,"bands":[0.00,0.12,...,0.00]}
```

- `bands`：64 个对数频段（30 Hz – 16 kHz），值域 0..1（-70 dB → 0，-10 dB → 1），由 2048 点 FFT + Hann 窗算出来。
- `src`：这一帧来自哪路音源（`system` / `mic`）。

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

- `--watch-pid <pid>`：每 2 秒检查一次父进程（dsh）是否还活着，没了就退出，避免留下孤儿进程。
- stderr 打日志（`wcds-audio: ...`），不会污染 stdout 的 JSON 流。

## 权限（TCC）

- 第一次创建 process tap 时，macOS 会弹“某某 App 想要录制系统音频”——授权对象是**启动 dsh 的那个进程所属的 App**（终端 / 豆包 / Electron 桌面端）。
- 第一次用麦克风时会弹“麦克风权限”，同理。
- 如果拒绝了：helper 仍然能跑，但对应音源全是 0；系统设置 → 隐私与安全性 → 录屏与系统录音 / 麦克风 里重新勾选即可。

## 手动测试

```bash
cd plugin/native/macos
swiftc -O wcds-audio.swift -o bin/wcds-audio
./bin/wcds-audio | head -5            # 另开窗口放首歌
```

## 未完成

- Windows：还没有 WASAPI loopback / 默认设备采集的 helper（宿主侧 `lib/index.js` 目前遇到 `process.platform !== 'darwin'` 会直接标记 `unsupported`，客户端回退到 `getDisplayMedia`）。