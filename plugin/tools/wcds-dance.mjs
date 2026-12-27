#!/usr/bin/env node
/**
 * wcds-dance.mjs —— 「随歌换节奏的跳舞层」素材管理命令行（Stage 4）。
 *
 * 和 Stage 3 的 cue 不同：cue 是「某首歌 → 某段专属视频」（精确指纹匹配）；
 * 这里是「一批通用舞段，各自标注节拍 BPM」——播放任何歌时，宿主实时估出歌的 BPM，
 * 客户端挑 BPM 最接近的舞段，并用 playbackRate 把舞步节奏对齐到歌的拍速（切歌就换节奏）。
 *
 * 用法（在项目根目录）：
 *   node plugin/tools/wcds-dance.mjs add --video <舞段.mp4> [--bpm <数字|auto>] [--id <id>] [--title "名字"] [--opacity 0.32]
 *   node plugin/tools/wcds-dance.mjs list
 *   node plugin/tools/wcds-dance.mjs remove --id <id>
 *
 * add 做的事：
 *   1. 没给 --bpm 或 --bpm auto 时：用 ffmpeg 抽出视频自带音轨 → 和宿主同一套 tempo.js 离线估 BPM
 *      （视频没音轨/估不出来时请手动 --bpm <数字>，即这段舞「几拍一步」对应的节拍速度）
 *   2. 把这条舞段登记进 <dance目录>/dance.json：{ id, title, file(绝对路径), bpm, opacity }
 *
 * dance 目录默认 ~/.dsh/wcds-dance（可用 --dir 或环境变量 WCDS_DANCE_DIR 覆盖）。
 * 宿主（lib/index.js）启动时读 dance.json，通过 /status 下发给客户端；视频走 /dance/<id>（支持 Range）。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bandFramesFromPcm } from "../lib/fp.js";
import { createTempoTracker } from "../lib/tempo.js";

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

function readManifest(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, "dance.json"), "utf8"));
    if (!Array.isArray(m.dances)) m.dances = [];
    return m;
  } catch { return { dances: [] }; }
}

function decodeAudio(file, maxSec = 90) {
  const args = ["-v", "error", "-t", String(maxSec), "-i", file, "-ac", "1", "-ar", "48000", "-f", "f32le", "-"];
  const r = spawnSync("ffmpeg", args, { maxBuffer: 1024 * 1024 * 256 });
  if (r.error || r.status !== 0) return null;
  const buf = r.stdout;
  const n = Math.floor(buf.length / 4);
  if (n < 48000 * 4) return null; // < 4 秒音轨，没法定节拍
  const pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) pcm[i] = buf.readFloatLE(i * 4);
  return pcm;
}

/** 用和宿主一样的 tempo.js 离线估一段音频的 BPM（返回 { bpm, conf } 或 null）。 */
export function detectBpmFromPcm(pcm, sr = 48000) {
  const { frames } = bandFramesFromPcm(pcm, sr);
  const hop = sr / 30;
  let cur = 0;
  const tr = createTempoTracker({ every: 15, isActive: () => true, clock: () => cur });
  const snaps = [];
  for (let i = 0; i < frames.length; i++) {
    const start = Math.round(i * hop);
    let sum = 0;
    const end = Math.min(pcm.length, start + Math.round(hop));
    for (let k = start; k < end; k++) sum += pcm[k] * pcm[k];
    const rms = Math.sqrt(sum / Math.max(1, end - start));
    const t = i / 30;
    cur = t * 1000 + 16;
    const s = tr.push({ t, rms, bands: Array.from(frames[i], (v) => v / 255) });
    if (s && s.conf >= 0.3 && s.bpm > 0) snaps.push(s);
  }
  if (!snaps.length) return null;
  // 取后半段（稳定后的）中位数
  const late = snaps.slice(Math.floor(snaps.length / 2));
  const bpms = late.map((s) => s.bpm).sort((a, b) => a - b);
  const confs = late.map((s) => s.conf).sort((a, b) => a - b);
  return { bpm: Math.round(bpms[bpms.length >> 1] * 10) / 10, conf: Math.round(confs[confs.length >> 1] * 1000) / 1000 };
}

function cmdAdd(args) {
  const video = args.video;
  if (!video || video === true) throw new Error("add 需要 --video <舞段视频文件>");
  const videoPath = path.resolve(String(video));
  if (!fs.existsSync(videoPath)) throw new Error("视频文件不存在：" + videoPath);
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  fs.mkdirSync(dir, { recursive: true });
  const id = typeof args.id === "string" ? args.id : path.basename(videoPath, path.extname(videoPath));
  const title = typeof args.title === "string" ? args.title : id;

  let bpm = Number(args.bpm);
  let how = "--bpm 指定";
  if (!isFinite(bpm) || bpm <= 0 || args.bpm === "auto" || args.bpm === undefined || args.bpm === true) {
    const pcm = decodeAudio(videoPath);
    if (!pcm) throw new Error("这条视频没有可用的音轨（或 <4 秒），请手动指定 --bpm <数字>（这段舞本身的节拍速度，比如 120）");
    const r = detectBpmFromPcm(pcm);
    if (!r) throw new Error("没能从视频音轨里估出节拍，请手动指定 --bpm <数字>");
    bpm = r.bpm;
    how = "从视频音轨自动估出（conf=" + r.conf + "）";
  }
  if (!(bpm >= 50 && bpm <= 200)) throw new Error("bpm=" + bpm + " 不像正常拍速（50..200），请检查 --bpm");

  const opacity = Number(args.opacity) > 0 ? Number(args.opacity) : 0.32;
  const manifest = readManifest(dir);
  const entry = { id, title, file: videoPath, bpm: Math.round(bpm * 10) / 10, opacity };
  const i = manifest.dances.findIndex((c) => c.id === id);
  if (i >= 0) manifest.dances[i] = entry; else manifest.dances.push(entry);
  fs.writeFileSync(path.join(dir, "dance.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`✔ 舞段 "${id}" 已登记：《${title}》  ${entry.bpm} BPM（${how}）  opacity=${opacity}`);
  console.log("  视频：" + videoPath);
  console.log("  清单：" + path.join(dir, "dance.json"));
  console.log("  已运行桌面端的话执行 curl 'http://127.0.0.1:7891/ctl?reload=1' 热重载即可");
}

function cmdList(args) {
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  const m = readManifest(dir);
  if (!m.dances.length) { console.log("（" + dir + " 里还没有舞段）"); return; }
  for (const c of m.dances) {
    const ok = c.file && fs.existsSync(path.resolve(dir, c.file)) ? "视频✓" : "视频✗";
    console.log(`- ${c.id}  《${c.title || c.id}》  ${c.bpm} BPM  opacity=${c.opacity || 0.32}  ${ok}  → ${c.file}`);
  }
}

function cmdRemove(args) {
  const dir = args.dir ? path.resolve(String(args.dir)) : defaultDanceDir();
  if (!args.id || args.id === true) throw new Error("remove 需要 --id");
  const m = readManifest(dir);
  const before = m.dances.length;
  m.dances = m.dances.filter((c) => c.id !== args.id);
  fs.writeFileSync(path.join(dir, "dance.json"), JSON.stringify(m, null, 2) + "\n");
  console.log(before === m.dances.length ? "没找到这条舞段：" + args.id : "✔ 已移除舞段 " + args.id);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || "help";
  try {
    if (cmd === "add") cmdAdd(args);
    else if (cmd === "list") cmdList(args);
    else if (cmd === "remove") cmdRemove(args);
    else {
      console.log("用法：node plugin/tools/wcds-dance.mjs <add|list|remove> ...（详见文件头注释）");
    }
  } catch (e) {
    console.error("✗ " + (e && e.message ? e.message : e));
    process.exit(1);
  }
}