#!/usr/bin/env node
/**
 * wcds-dance.mjs —— 「歌 → 舞段（跳舞层）」素材管理命令行。
 *
 * 模型：所有歌共用同一份舞段素材（比如「我俩天下第一好」陶俑视频切出来的几段不同舞步），
 * 每首歌绑定其中一段舞 —— 放 A 歌跳 A 舞步，切到 B 歌换成 B 舞步（背景里淡淡地循环、在频谱柱后面）。
 * 没绑定过的歌：宿主按 dance.json 的 default（某段舞 id，或默认 "rotate"）兜底 —— rotate 时每次换歌自动轮换下一段。
 *
 * 用法（在项目根目录）：
 *   node plugin/tools/wcds-dance.mjs add --video <舞步片段.mp4> [--id <id>] [--title "名字"] [--opacity 0.16] [--style hiphop|ballet] [--no-units]
 *     （--style：舞种标签；清单 default 设为 "auto" 时，宿主按实时 BPM 分档挑同舞种的片段：≥120 → hiphop，≤100 → ballet，中间档保持当前）
 *   node plugin/tools/wcds-dance.mjs analyze [--id <舞段id>]   # （重新）把舞段视频切成动作单元 units（add 时默认自动做）
 *   node plugin/tools/wcds-dance.mjs bind --song <歌.mp3> --dance <舞段id> [--id <songId>] [--title "歌名"] [--threshold 0.72]
 *   node plugin/tools/wcds-dance.mjs unbind --song <songId>
 *   node plugin/tools/wcds-dance.mjs list
 *   node plugin/tools/wcds-dance.mjs remove --id <舞段id>
 *   node plugin/tools/wcds-dance.mjs default [--id <舞段id|rotate>]
 *
 * bind 做的事（和 Stage 3 cue 的指纹同一套 fp.js）：
 *   1. ffmpeg 把歌解码成 48k 单声道 float32 PCM → 30fps 64 段对数频段 → 15fps×32 维单位向量指纹
 *   2. 存到 <dance目录>/songs/<songId>.fp.json
 *   3. 在 <dance目录>/dance.json 的 songs 里登记 { id, title, dance, fp, threshold }
 *
 * 清单格式（<dance目录>/dance.json，默认 ~/.dsh/wcds-dance）：
 *   { "default": "rotate", "dances": [{id,title,file,opacity}], "songs": [{id,title,dance,fp,threshold}] }
 * 改完执行 curl 'http://127.0.0.1:7891/ctl?reload=1' 热重载（不用重启 App）。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FP_VERSION, FP_FPS, bandFramesFromPcm, buildFingerprint } from "../lib/fp.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function defaultDanceDir() {
  return process.env.WCDS_DANCE_DIR || path.join(os.homedir(), ".dsh", "wcds-dance");
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

function manifestPath(dir) { return path.join(dir, "dance.json"); }

function readManifest(dir) {
  let m = {};
  try { m = JSON.parse(fs.readFileSync(manifestPath(dir), "utf8")); } catch {}
  if (m.schemaVersion !== 1) m.schemaVersion = 1;
  if (!Array.isArray(m.dances)) m.dances = m.clips || [];
  if (!Array.isArray(m.songs)) m.songs = [];
  if (typeof m.default !== "string" || !m.default) m.default = "rotate";
  return m;
}

function writeManifest(dir, m) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(manifestPath(dir), JSON.stringify(m, null, 2) + "\n");
}

function decodeAudio(file) {
  const args = ["-v", "error", "-i", file, "-ac", "1", "-ar", "48000", "-f", "f32le", "-"];
  const r = spawnSync("ffmpeg", args, { maxBuffer: 1024 * 1024 * 1024 });
  if (r.error) throw new Error("找不到 ffmpeg 或执行失败：" + r.error.message + "（macOS：brew install ffmpeg；Windows：winget install Gyan.FFmpeg）");
  if (r.status !== 0) throw new Error("ffmpeg 解码失败：" + String(r.stderr || "").slice(-300));
  const buf = r.stdout;
  const n = Math.floor(buf.length / 4);
  const pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) pcm[i] = buf.readFloatLE(i * 4);
  return pcm;
}

/**
 * 把舞段视频切成「动作单元」（Stage 7：细粒度 + 首尾姿态 + 拍数）：
 *   1) ffmpeg 抽 24fps 64×36 灰度帧 → 相邻帧差 = 运动曲线
 *   2) DP 在运动低谷处切段，每段 0.8–2.4s（比 Stage 6 的 1.8–4.0s 更细，可组合出更多动作变化）
 *   3) 每段带 energy（0..1，段内平均运动强度归一化）以及首/尾姿态描述子 p0 / p1
 *      —— 16×9 格子均值灰度（零均值单位向量，144 维）：剪影素材里就等于「两个人各在什么位置、什么姿势」，
 *         客户端用余弦相似度挑「起点姿态最接近当前终点姿态」的下一段，并用镜像翻转提高匹配度。
 */
const POSE_W = 16, POSE_H = 9;

function poseFeature(buf, frameIdx, FS, W, H) {
  const cols = W / POSE_W, rows = H / POSE_H;
  const out = new Float64Array(POSE_W * POSE_H);
  const off = frameIdx * FS;
  let sum = 0;
  for (let cy = 0; cy < POSE_H; cy++) {
    for (let cx = 0; cx < POSE_W; cx++) {
      let s = 0, c = 0;
      for (let y = cy * rows; y < (cy + 1) * rows; y++) {
        for (let x = cx * cols; x < (cx + 1) * cols; x++) { s += buf[off + y * W + x]; c++; }
      }
      const v = s / c; out[cy * POSE_W + cx] = v; sum += v;
    }
  }
  const mean = sum / out.length;
  let n2 = 0;
  for (let i = 0; i < out.length; i++) { out[i] -= mean; n2 += out[i] * out[i]; }
  const nrm = Math.sqrt(n2) || 1;
  const arr = new Array(out.length);
  for (let i = 0; i < out.length; i++) arr[i] = Math.round((out[i] / nrm) * 1000) / 1000;
  return arr;
}

export function analyzeUnits(videoPath) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", videoPath, "-vf", "fps=24,scale=64:36,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1024 * 1024 * 512 });
  if (r.error || r.status !== 0) return null;
  const buf = r.stdout;
  const W = 64, H = 36, FS = W * H, fps = 24, n = Math.floor(buf.length / FS);
  if (n < fps * 3) return null; // < 3s 不切（Stage 23：4s 左右的短片段也要能切出 2~3 个单元，否则进不了同舞种单元池）
  const diffs = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    let s = 0;
    for (let k = 0; k < FS; k++) s += Math.abs(buf[i * FS + k] - buf[(i - 1) * FS + k]);
    diffs[i] = s / FS;
  }
  const sm = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - 4); j <= Math.min(n - 1, i + 4); j++) { s += diffs[j]; c++; }
    sm[i] = s / c;
  }
  const a = Math.round(0.8 * fps), b = Math.round(2.4 * fps);
  const dp = new Array(n + 1).fill(Infinity), prev = new Int32Array(n + 1).fill(-1);
  dp[0] = 0;
  for (let j = 1; j <= n; j++) {
    for (let i = Math.max(0, j - b); i <= j - a; i++) {
      if (!isFinite(dp[i])) continue;
      const c = dp[i] + (j < n ? sm[Math.min(j, n - 1)] : 0);
      if (c < dp[j]) { dp[j] = c; prev[j] = i; }
    }
  }
  if (!isFinite(dp[n])) return null;
  const cuts = [n];
  let j = n;
  while (j > 0) { j = prev[j]; if (j < 0) return null; cuts.unshift(j); }
  const means = [];
  for (let k = 0; k < cuts.length - 1; k++) {
    let m = 0;
    for (let i = cuts[k]; i < cuts[k + 1]; i++) m += diffs[i];
    means.push(m / Math.max(1, cuts[k + 1] - cuts[k]));
  }
  const mn = Math.min(...means), mx = Math.max(...means);
  const units = [];
  for (let k = 0; k < cuts.length - 1; k++) {
    const s0 = cuts[k], s1 = cuts[k + 1];
    units.push({
      start: Math.round((s0 / fps) * 100) / 100,
      end: Math.round((s1 / fps) * 100) / 100,
      energy: mx > mn ? Math.round(((means[k] - mn) / (mx - mn)) * 100) / 100 : 0.5,
      p0: poseFeature(buf, Math.min(n - 1, s0), FS, W, H),
      p1: poseFeature(buf, Math.max(0, s1 - 1), FS, W, H),
    });
  }
  return units;
}

function cmdAnalyze(args) {
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  const m = readManifest(dir);
  const targets = m.dances.filter((d) => !args.id || d.id === args.id);
  if (!targets.length) { console.log("没找到舞段" + (args.id ? "：" + args.id : "")); return; }
  for (const d of targets) {
    const units = analyzeUnits(path.resolve(dir, d.file));
    if (!units) { console.log(`- ${d.id}: 分析失败（视频太短/ffmpeg 出错）`); continue; }
    d.units = units;
    console.log(`- ${d.id}：切成 ${units.length} 个动作单元 ` + units.map((u, i) => `#${i}[${u.start}-${u.end}s 能量${u.energy}]`).join(" "));
  }
  writeManifest(dir, m);
  console.log("清单已更新：" + manifestPath(dir) + "  → curl 'http://127.0.0.1:7891/ctl?reload=1' 热重载");
}

function cmdAdd(args) {
  const video = args.video;
  if (!video || video === true) throw new Error("add 需要 --video <舞步片段视频>");
  const videoPath = path.resolve(String(video));
  if (!fs.existsSync(videoPath)) throw new Error("视频文件不存在：" + videoPath);
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  const id = typeof args.id === "string" ? args.id : path.basename(videoPath, path.extname(videoPath));
  const title = typeof args.title === "string" ? args.title : id;
  const opacity = Number(args.opacity) > 0 ? Number(args.opacity) : 0.16;
  const style = typeof args.style === "string" ? args.style : "";
  const manifest = readManifest(dir);
  const entry = { id, title, file: videoPath, opacity };
  if (style) entry.style = style; // Stage 9：舞种（hiphop / ballet …），default:"auto" 时宿主按歌曲 BPM 分档挑同舞种的片段
  if (args.reuse) entry.reuse = true; // Stage 19：通用复用片段 —— 放任意歌（兜底舞段）时也能被编进动作池
  if (!args["no-units"]) {
    const units = analyzeUnits(videoPath);
    if (units && units.length > 1) {
      entry.units = units;
      console.log(`  动作单元：${units.length} 段 ` + units.map((u, i) => `#${i}[${u.start}-${u.end}s 能量${u.energy}]`).join(" "));
    }
  }
  const i = manifest.dances.findIndex((c) => c.id === id);
  if (i >= 0) manifest.dances[i] = entry; else manifest.dances.push(entry);
  writeManifest(dir, manifest);
  console.log(`✔ 舞段 "${id}" 已登记：《${title}》  opacity=${opacity}`);
  console.log("  视频：" + videoPath);
  console.log("  清单：" + manifestPath(dir));
  console.log("  已运行桌面端的话执行 curl 'http://127.0.0.1:7891/ctl?reload=1' 热重载即可");
}

function cmdBind(args) {
  const song = args.song;
  const dance = args.dance;
  if (!song || song === true) throw new Error("bind 需要 --song <歌的音频文件>");
  if (!dance || dance === true) throw new Error("bind 需要 --dance <舞段 id>（先用 list 看有哪些舞段）");
  const songPath = path.resolve(String(song));
  if (!fs.existsSync(songPath)) throw new Error("歌曲文件不存在：" + songPath);
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  const manifest = readManifest(dir);
  let hasDance = !!manifest.dances.find((d) => d.id === dance);
  if (!hasDance) {
    // 内置动作库（plugin/assets/dance/manifest.json）里的舞段也可以绑定
    try {
      const bMan = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "assets", "dance", "manifest.json"), "utf8"));
      hasDance = !!(bMan.dances || []).find((d) => d.id === dance);
    } catch {}
  }
  if (!hasDance) {
    throw new Error("舞段 id 不存在：" + dance + "（已有：" + (manifest.dances.map((d) => d.id).join(", ") || "无") + "）");
  }
  const id = typeof args.id === "string" ? args.id : path.basename(songPath, path.extname(songPath));
  const title = typeof args.title === "string" ? args.title : id;
  // Stage 19：mode=section → 指纹只是「歌里的那一段」（如 21s 的《咏春 DJ》副歌），实时流滑窗匹配到这一段才触发，
  // 并按匹配位置把舞段跳到对应秒数对齐；舞段播完（窗口滑到参考末尾）就释放回兜底舞段。默认 mode=song = 整首歌绑定。
  const mode = (args.mode === "section" || args.section === true) ? "section" : "song";
  const threshold = args.threshold !== undefined && isFinite(Number(args.threshold)) ? Number(args.threshold) : (mode === "section" ? 0.8 : 0.72);

  const t0 = Date.now();
  const pcm = decodeAudio(songPath);
  if (pcm.length < 48000 * 3) throw new Error("音频太短（< 3 秒），没法做指纹");
  const band = bandFramesFromPcm(pcm, 48000);
  const fp = buildFingerprint(band.frames, 48000);
  const durationSec = pcm.length / 48000;
  const fpObj = {
    v: FP_VERSION, id, title, fps: fp.fps, dims: fp.dims, frames: fp.frames,
    durationSec: Number(durationSec.toFixed(2)), audio: songPath, feat: fp.feat,
  };
  const songsDir = path.join(dir, "songs");
  fs.mkdirSync(songsDir, { recursive: true });
  const fpRel = path.join("songs", id + ".fp.json");
  fs.writeFileSync(path.join(dir, fpRel), JSON.stringify(fpObj));
  const entry = { id, title, dance, fp: fpRel, threshold };
  if (mode === "section") { entry.mode = "section"; entry.durationSec = Number(durationSec.toFixed(2)); }
  const i = manifest.songs.findIndex((s) => s.id === id);
  if (i >= 0) manifest.songs[i] = entry; else manifest.songs.push(entry);
  writeManifest(dir, manifest);
  console.log(`✔ 《${title}》(${id}) → 舞段 "${dance}" 绑定完成${mode === "section" ? "（片段绑定 mode=section：只在放这段音乐时对齐起播）" : ""}：${fp.frames} 帧（${FP_FPS}fps，${durationSec.toFixed(1)}s），threshold=${threshold}，耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log("  指纹：" + path.join(dir, fpRel));
  console.log("  清单：" + manifestPath(dir));
  console.log("  已运行桌面端的话执行 curl 'http://127.0.0.1:7891/ctl?reload=1' 热重载即可");
}

function cmdUnbind(args) {
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  const id = args.song || args.id;
  if (!id || id === true) throw new Error("unbind 需要 --song <songId>");
  const m = readManifest(dir);
  const s = m.songs.find((x) => x.id === id);
  m.songs = m.songs.filter((x) => x.id !== id);
  writeManifest(dir, m);
  if (s && s.fp) { try { fs.unlinkSync(path.join(dir, s.fp)); } catch {} }
  console.log(s ? "✔ 已解绑歌曲 " + id : "没找到这首歌的绑定：" + id);
}

function cmdDefault(args) {
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  const m = readManifest(dir);
  if (args.id === undefined) { console.log("兜底(default) = " + m.default); return; }
  const v = String(args.id);
  if (v !== "rotate" && v !== "auto" && v !== "rig" && !m.dances.find((d) => d.id === v)) {
    throw new Error("舞段 id 不存在：" + v + "（或用 rotate=未知歌轮换 / auto=按 BPM 分档挑舞种 / rig=程序化骨骼舞）");
  }
  m.default = v;
  writeManifest(dir, m);
  const hint = v === "rotate" ? "（识别不到的歌每次换歌自动轮换下一段舞）"
    : v === "auto" ? "（未知歌按实时 BPM 分档：≥120 挑 style=hiphop 的舞段，≤100 挑 style=ballet 的舞段）"
    : v === "rig" ? "（交给客户端程序化骨骼舞）" : "";
  console.log("✔ 兜底(default) 设为：" + v + hint);
}

function cmdList(args) {
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  const m = readManifest(dir);
  console.log("清单：" + manifestPath(dir));
  console.log("兜底(default)：" + m.default + (m.default === "rotate" ? "（未知歌轮换）" : ""));
  if (!m.dances.length) console.log("（还没有舞段）");
  for (const c of m.dances) {
    const ok = c.file && fs.existsSync(path.resolve(dir, c.file)) ? "视频✓" : "视频✗";
    const un = Array.isArray(c.units) && c.units.length ? `  动作单元=${c.units.length}（能量 ${c.units.map((u) => u.energy).join("/")}）` : "  （未切动作单元）";
    console.log(`- 舞段 ${c.id}  《${c.title || c.id}》  opacity=${c.opacity || 0.16}${c.style ? "  style=" + c.style : ""}${c.reuse ? "  reuse=通用复用" : ""}  ${ok}${un}  → ${c.file}`);
  }
  if (!m.songs.length) console.log("（还没有绑定歌曲）");
  for (const s of m.songs) {
    let info = "?";
    try { const fp = JSON.parse(fs.readFileSync(path.join(dir, s.fp), "utf8")); info = fp.frames + "帧/" + fp.durationSec + "s"; } catch { info = "指纹✗"; }
    console.log(`- 歌曲 ${s.id}  《${s.title || s.id}》 → 舞段 ${s.dance}  ${s.mode === "section" ? "mode=section(片段对齐)  " : ""}threshold=${s.threshold}  ${info}`);
  }
}

function cmdRemove(args) {
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  if (!args.id || args.id === true) throw new Error("remove 需要 --id <舞段 id>");
  const m = readManifest(dir);
  const before = m.dances.length;
  m.dances = m.dances.filter((c) => c.id !== args.id);
  const dropped = m.songs.filter((s) => s.dance === args.id);
  m.songs = m.songs.filter((s) => s.dance !== args.id);
  if (m.default === args.id) m.default = "rotate";
  writeManifest(dir, m);
  for (const s of dropped) { try { fs.unlinkSync(path.join(dir, s.fp)); } catch {} }
  console.log(before === m.dances.length ? "没找到这条舞段：" + args.id : "✔ 已移除舞段 " + args.id + (dropped.length ? "（同时解绑了 " + dropped.length + " 首绑定到它的歌）" : ""));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || "help";
  try {
    if (cmd === "add") cmdAdd(args);
    else if (cmd === "analyze") cmdAnalyze(args);
    else if (cmd === "bind") cmdBind(args);
    else if (cmd === "unbind") cmdUnbind(args);
    else if (cmd === "default") cmdDefault(args);
    else if (cmd === "list") cmdList(args);
    else if (cmd === "remove") cmdRemove(args);
    else {
      console.log("用法：node plugin/tools/wcds-dance.mjs <add|analyze|bind|unbind|default|list|remove> ...（详见文件头注释）");
    }
  } catch (e) {
    console.error("✗ " + (e && e.message ? e.message : e));
    process.exit(1);
  }
}