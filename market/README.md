# 插件市场索引（DSH「自定义插件索引」）

- `index.json`：插件市场索引（format 1），当前收录 `wing-chun-dance-dynamic-skin@0.6.0`，来源为 Git 仓库提交 `914754e` 的 `plugin/` 目录（含 macOS 与 Windows 原生采集支持）。
- `icons/wcds.svg`：插件图标（相对 `index.json` 解析）。

## 怎么用

1. 在 GitHub 仓库 **Settings → Pages** 中选择 `main` 分支 `/ (root)` 保存（或任意静态主机 / GitHub Pages 托管本仓库）。
2. 打开 DSH：插件 → 实验性插件 → 打开 **自定义插件索引** → **发现** → **添加索引源**，填入：
   `https://zhengyu-wan.github.io/wing-chun-dance-dynamic-skin/market/index.json`
3. 在「发现」里搜索「咏春 / Wing Chun」即可安装。

> 注意：索引通过 HTTPS 拉取；GitHub Pages 首次开启需要 1–2 分钟生效。
> 后续发版：更新 `plugin/package.json` 的 version，提交后把新 commit SHA 填到 `index.json` 的 `versions[0].source.commit`（或改为 `{ "type": "npm" }` 并发布到 npm）。
> 上架前请先看根目录 `NOTICE.md` 中关于角色参考图与 AI 素材的说明。
