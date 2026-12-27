# Wing Chun Dance Dynamic Skin

给 DeepSeek Harness（dsh）做的音频响应皮肤插件：电脑在放的音乐（系统输出 / 麦克风收到的外放）实时驱动界面里的频谱层；进阶玩法是识别到指定曲目（如《咏春 DJ 版》）时，淡入一段本地跳舞视频。

- 宿主：DeepSeek Harness（Web UI 客户端 UI 插件，`platform: 'web'`，注册 `shell.overlay` 槽位）
- npm 包名：`wing-chun-dance-dynamic-skin`
- 展示名：Wing Chun Dance Dynamic Skin

## 目录

```
wing-chun-dance-dynamic-skin/
├─ README.md              本文件
├─ .gitignore             忽略只读上游 deepseek-harness/
├─ plugin/                我们的 dsh 插件包（手写 bundle，无构建步骤）
│  ├─ package.json        name/exports + dsh.client / dsh.bundle 声明
│  ├─ cordis.patch.yml    bundle patch：insert 一行插件树条目
│  ├─ README.md           安装、结构、已知限制
│  └─ lib/
│     ├─ index.js          宿主（Node）入口：空 apply()
│     └─ client.js         浏览器半边：canvas 频谱层 + shell.overlay 控件
└─ deepseek-harness/      dsh 上游源码浅克隆（只读参考，本地保留、不进仓库）
```

## 进度

- [x] 2026-12-27：建项目目录，移入 dsh 源码浅克隆（87MB，commit a27af8b）
- [x] 2026-12-27：Stage 1 插件骨架 —— `shell.overlay` 注册按钮 + body 级全屏 canvas，假数据 64 段频谱
- [x] 2026-12-27：Stage 2 纯前端版 —— `getDisplayMedia` 抓系统音频 → `AnalyserNode` → 64 对数频段
- [x] 2026-12-27：装进 dsh web profile，`dsh web` 启动后在无头 Chrome 里确认 canvas / 按钮已挂载（见 `docs/stage1-screenshot.png`）
- [ ] Stage 2 原生版 —— macOS Core Audio tap / Windows WASAPI loopback helper（免每次授权）
- [ ] Stage 3 —— 本地音频指纹 + cue 规则（《咏春 DJ 版》→ 本地跳舞视频）

![Stage 1 截图](docs/stage1-screenshot.png)

> 截图：dsh Web UI 首次启动（预览版说明弹窗）时，背后底部就是假数据频谱，右下角是两个控件按钮。截图来自无头 Chrome，未登录模型。

## 安装（本地）

```bash
dsh plugin --profile web add ./plugin
dsh web
```

GitHub: <https://github.com/wanzehngyu/wing-chun-dance-dynamic-skin>