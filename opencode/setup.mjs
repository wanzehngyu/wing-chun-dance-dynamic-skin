#!/usr/bin/env node
// 把 OpenCode 适配所需的运行文件安装到 ~/.config/opencode/wcds-dance/runtime，
// 并把仓库里的 opencode/ 目录登记进 ~/.config/opencode/opencode.json 的 plugins 列表。
// 不修改 DSH 的 ~/.dsh 数据，也不修改 plugin/ 下任何 DSH 插件文件。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const home = os.homedir();
const configDir = path.join(home, ".config", "opencode");
const dataDir = path.join(configDir, "wcds-dance");
const runtimeDir = path.join(dataDir, "runtime");

function copy(src, dst) {
  fs.cpSync(src, dst, { recursive: true, force: true });
}

fs.rmSync(runtimeDir, { recursive: true, force: true });
fs.mkdirSync(path.join(runtimeDir, "lib"), { recursive: true });
fs.mkdirSync(path.join(runtimeDir, "hud"), { recursive: true });
fs.mkdirSync(path.join(runtimeDir, "assets"), { recursive: true });
fs.mkdirSync(path.join(runtimeDir, "native", "macos"), { recursive: true });
fs.mkdirSync(path.join(runtimeDir, "tools"), { recursive: true });

// 1) 复用 DSH 插件里的宿主代码、素材、原生 helper（只复制，不改源文件）
for (const f of ["index.js", "fp.js", "tempo.js", "moves.json"]) {
  copy(path.join(repoRoot, "plugin", "lib", f), path.join(runtimeDir, "lib", f));
}
copy(path.join(repoRoot, "plugin", "assets", "dance"), path.join(runtimeDir, "assets", "dance"));
copy(path.join(repoRoot, "plugin", "native", "macos", "wcds-audio.swift"), path.join(runtimeDir, "native", "macos", "wcds-audio.swift"));
copy(path.join(repoRoot, "plugin", "native", "macos", "prebuilt"), path.join(runtimeDir, "native", "macos", "prebuilt"));
copy(path.join(repoRoot, "plugin", "tools"), path.join(runtimeDir, "tools"));
copy(path.join(repoRoot, "plugin", "package.json"), path.join(runtimeDir, "package.json"));

// 2) OpenCode 运行时脚本 + HUD 页面
copy(path.join(here, "runtime", "runner.mjs"), path.join(runtimeDir, "runner.mjs"));
copy(path.join(here, "runtime", "start.sh"), path.join(runtimeDir, "start.sh"));
fs.chmodSync(path.join(runtimeDir, "start.sh"), 0o755);
copy(path.join(repoRoot, "plugin", "lib", "client.js"), path.join(runtimeDir, "hud", "client.js"));
copy(path.join(here, "hud", "hud.html"), path.join(runtimeDir, "hud", "hud.html"));
copy(path.join(here, "hud", "hud-boot.js"), path.join(runtimeDir, "hud", "hud-boot.js"));

// 2.1) 原生透明点击穿透 HUD 窗口（OpenCode 的 embed WebView 不支持透明背景）
const hudBin = path.join(here, "native", "hud-window");
if (fs.existsSync(hudBin)) {
  fs.copyFileSync(hudBin, path.join(runtimeDir, "native", "hud-window"));
  fs.chmodSync(path.join(runtimeDir, "native", "hud-window"), 0o755);
} else {
  console.warn("缺少 opencode/native/hud-window，可运行：swiftc -O -framework Cocoa -framework WebKit opencode/native/hud-window.swift -o opencode/native/hud-window");
}

// 3) 把本目录登记进全局 opencode.json（保留用户已有 providers/model 等字段）
const cfgPath = path.join(configDir, "opencode.json");
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8")); } catch (e) {}
if (!Array.isArray(cfg.plugins)) cfg.plugins = [];
const pluginDir = path.join(repoRoot, "opencode");
cfg.plugins = cfg.plugins.filter((x) => {
  if (typeof x === "string") {
    if (x.startsWith("/tmp/oc-wcds-test")) return false;
    if (path.resolve(x) === pluginDir) return false;
  }
  return true;
});
cfg.plugins.push(pluginDir);
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + "\n");
fs.mkdirSync(dataDir, { recursive: true });
console.log("OpenCode 运行目录:", runtimeDir);
console.log("OpenCode 插件目录:", pluginDir);
console.log("全局配置已登记:", cfgPath);