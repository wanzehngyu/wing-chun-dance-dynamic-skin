# wing-chun-dance-dynamic-skin（dsh 插件）

给 DeepSeek Harness（dsh）的音频响应皮肤：Web UI 背后一层全屏 canvas 频谱，后续加"识别到某首歌就切跳舞视频"的 cue。

手写 bundle，**无构建步骤**（`lib/client.js` 直接按 `window.__ModuleLoader__.load({id, factory})` 格式写）。

## 安装（本地开发）

```bash
# 在 dsh 的 web profile 里加本地目录（会转发给 pnpm add）
dsh plugin --profile web add /Users/wanzhengyu/myclawd_app/wing-chun-dance-dynamic-skin/plugin
# 然后照常启动
dsh web
```

## 结构

| 文件 | 作用 |
|---|---|
| `lib/index.js` | 宿主（Node）入口，空的 `apply()`，只为让 Cordis 认它是个合法插件 |
| `lib/client.js` | 浏览器半边：`shell.overlay` 槽位注册浮层控件 + body 级 canvas 画频谱 |
| `cordis.patch.yml` | bundle 的 patch 层：一行 `insert` 把 `wingchun-dance-skin` 加进插件树 |
| `package.json` | `dsh.client` / `dsh.bundle` 声明 |

## 现在的状态

- [x] Stage 1：假数据 64 段频谱 + 右下角两个按钮（开/关、接入系统音频）
- [x] Stage 2（纯前端版）：`getDisplayMedia({video:true,audio:true})` → `AnalyserNode` → 64 对数频段
- [ ] Stage 2（原生版）：macOS Core Audio tap / Windows WASAPI loopback helper，免每次授权
- [ ] Stage 3：本地音频指纹 + cue 规则（歌 → 本地视频）

## 已知限制

- `getDisplayMedia` 的系统音频能力取决于浏览器/载体和系统：Chrome 上需要选"整个屏幕"并勾选"分享系统音频"；macOS 能不能拿到取决于版本。
- "让底色透明"的 CSS 覆盖（`--dsw-alias-bg-base: transparent !important`）会同时影响 app 的所有面板，这是照搬社区壁纸插件（dsh-client-ui-pet）的做法，关掉频谱会恢复。
- 依赖 dsh 的 `shell.overlay` 槽位与 `data-ds-dark-theme` 主题属性，dsh 预览版更新后可能要跟。