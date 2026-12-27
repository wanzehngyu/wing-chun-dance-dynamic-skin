#!/usr/bin/env node
/**
 * wcds-dance.mjs —— 「歌 → 舞段（跳舞层）」素材管理命令行。
 *
 * 模型：所有歌共用同一份舞段素材（比如「我俩天下第一好」陶俑视频切出来的几段不同舞步），
 * 每首歌绑定其中一段舞 —— 放 A 歌跳 A 舞步，切到 B 歌换成 B 舞步（背景里淡淡地循环、在频谱柱后面）。
 * 没绑定过的歌：宿主按 dance.json 的 default（某段舞 id，或默认 "rotate"）兜底 —— rotate 时每次换歌自动轮换下一段。
 *
 * 用法（在项目根目录）：
 *   node plugin/tools/wcds-dance.mjs add --video <舞步片段.mp4> [--id <id>] [--title "名字"] [--opacity 0.32]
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
  if (r.error) throw new Error("找不到 ffmpeg 或执行失败：" + r.error.message + "（brew install ffmpeg）");
  if (r.status !== 0) throw new Error("ffmpeg 解码失败：" + String(r.stderr || "").slice(-300));
  const buf = r.stdout;
  const n = Math.floor(buf.length / 4);
  const pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) pcm[i] = buf.readFloatLE(i * 4);
  return pcm;
}

function cmdAdd(args) {
  const video = args.video;
  if (!video || video === true) throw new Error("add 需要 --video <舞步片段视频>");
  const videoPath = path.resolve(String(video));
  if (!fs.existsSync(videoPath)) throw new Error("视频文件不存在：" + videoPath);
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  const id = typeof args.id === "string" ? args.id : path.basename(videoPath, path.extname(videoPath));
  const title = typeof args.title === "string" ? args.title : id;
  const opacity = Number(args.opacity) > 0 ? Number(args.opacity) : 0.32;
  const manifest = readManifest(dir);
  const entry = { id, title, file: videoPath, opacity };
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
  if (!manifest.dances.find((d) => d.id === dance)) {
    throw new Error("舞段 id 不存在：" + dance + "（已有：" + (manifest.dances.map((d) => d.id).join(", ") || "无") + "）");
  }
  const id = typeof args.id === "string" ? args.id : path.basename(songPath, path.extname(songPath));
  const title = typeof args.title === "string" ? args.title : id;
  const threshold = args.threshold !== undefined && isFinite(Number(args.threshold)) ? Number(args.threshold) : 0.72;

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
  const i = manifest.songs.findIndex((s) => s.id === id);
  if (i >= 0) manifest.songs[i] = entry; else manifest.songs.push(entry);
  writeManifest(dir, manifest);
  console.log(`✔ 《${title}》(${id}) → 舞段 "${dance}" 绑定完成：${fp.frames} 帧（${FP_FPS}fps，${durationSec.toFixed(1)}s），耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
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
  if (v !== "rotate" && !m.dances.find((d) => d.id === v)) {
    throw new Error("舞段 id 不存在：" + v + "（或用 rotate 表示未知歌自动轮换）");
  }
  m.default = v;
  writeManifest(dir, m);
  console.log("✔ 兜底(default) 设为：" + v + (v === "rotate" ? "（识别不到的歌每次换歌自动轮换下一段舞）" : ""));
}

function cmdList(args) {
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  const m = readManifest(dir);
  console.log("清单：" + manifestPath(dir));
  console.log("兜底(default)：" + m.default + (m.default === "rotate" ? "（未知歌轮换）" : ""));
  if (!m.dances.length) console.log("（还没有舞段）");
  for (const c of m.dances) {
    const ok = c.file && fs.existsSync(path.resolve(dir, c.file)) ? "视频✓" : "视频✗";
    console.log(`- 舞段 ${c.id}  《${c.title || c.id}》  opacity=${c.opacity || 0.32}  ${ok}  → ${c.file}`);
  }
  if (!m.songs.length) console.log("（还没有绑定歌曲）");
  for (const s of m.songs) {
    let info = "?";
    try { const fp = JSON.parse(fs.readFileSync(path.join(dir, s.fp), "utf8")); info = fp.frames + "帧/" + fp.durationSec + "s"; } catch { info = "指纹✗"; }
    console.log(`- 歌曲 ${s.id}  《${s.title || s.id}》 → 舞段 ${s.dance}  threshold=${s.threshold}  ${info}`);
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
    else if (cmd === "bind") cmdBind(args);
    else if (cmd === "unbind") cmdUnbind(args);
    else if (cmd === "default") cmdDefault(args);
    else if (cmd === "list") cmdList(args);
    else if (cmd === "remove") cmdRemove(args);
    else {
      console.log("用法：node plugin/tools/wcds-dance.mjs <add|bind|unbind|default|list|remove> ...（详见文件头注释）");
    }
  } catch (e) {
    console.error("✗ " + (e && e.message ? e.message : e));
    process.exit(1);
  }
}