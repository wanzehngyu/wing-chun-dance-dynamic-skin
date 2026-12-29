#!/usr/bin/env node
/**
 * wcds-cue.mjs —— 「歌 → 视频」cue 的制作/管理命令行（Stage 3）。
 *
 * 用法（在项目根目录）：
 *   node plugin/tools/wcds-cue.mjs build --audio <歌.wav|mp3|m4a...> --video <跳舞视频.mp4> --id <id> [--title "名字"] [--start 0] [--dur 0] [--threshold 0.72]
 *   node plugin/tools/wcds-cue.mjs list
 *   node plugin/tools/wcds-cue.mjs remove --id <id>
 *
 * build 做的事：
 *   1. 用 ffmpeg 把歌解码成 48k 单声道 float32 PCM（需要系统里有 ffmpeg）
 *   2. 用和原生 helper 一样的 64 段对数频段算法逐帧算频谱（30fps）
 *   3. 降采样成 15fps × 32 维的去均值单位向量，量化为 int8 base64 → 写 <cues目录>/<id>.fp.json
 *   4. 在 <cues目录>/cues.json 里登记这条 cue（id / title / 指纹文件 / 视频绝对路径 / threshold）
 *
 * cues 目录默认 ~/.dsh/wcds-cues（可用 --dir 或环境变量 WCDS_CUES_DIR 覆盖）。
 * 宿主插件（lib/index.js）会在启动时读 cues.json，把实时频谱流和指纹做滑动匹配，命中就通过 SSE 通知客户端播视频。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FP_VERSION, FP_FPS, DIMS, bandFramesFromPcm, buildFingerprint } from "../lib/fp.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function defaultCuesDir() {
  return process.env.WCDS_CUES_DIR || path.join(os.homedir(), ".dsh", "wcds-cues");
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
  try { return JSON.parse(fs.readFileSync(path.join(dir, "cues.json"), "utf8")); }
  catch { return { cues: [] }; }
}

function decodeAudio(file, startSec = 0, durSec = 0) {
  const args = ["-v", "error"];
  if (startSec > 0) args.push("-ss", String(startSec));
  if (durSec > 0) args.push("-t", String(durSec));
  args.push("-i", file, "-ac", "1", "-ar", "48000", "-f", "f32le", "-");
  const r = spawnSync("ffmpeg", args, { maxBuffer: 1024 * 1024 * 512 });
  if (r.error) throw new Error("找不到 ffmpeg 或执行失败：" + r.error.message + "（macOS：brew install ffmpeg；Windows：winget install Gyan.FFmpeg）");
  if (r.status !== 0) throw new Error("ffmpeg 解码失败：" + String(r.stderr || "").slice(-300));
  const buf = r.stdout;
  const n = Math.floor(buf.length / 4);
  const pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) pcm[i] = buf.readFloatLE(i * 4);
  return pcm;
}

function cmdBuild(args) {
  const audio = args.audio;
  const video = args.video;
  const id = args.id || (audio ? path.basename(String(audio), path.extname(String(audio))) : "");
  if (!audio || !id) throw new Error("build 需要 --audio <文件>（--id 可选，默认取文件名）");
  const dir = args.dir || defaultCuesDir();
  fs.mkdirSync(dir, { recursive: true });

  const startSec = Number(args.start || 0) || 0;
  const durSec = Number(args.dur || 0) || 0;
  const t0 = Date.now();
  const pcm = decodeAudio(audio, startSec, durSec);
  if (pcm.length < 48000 * 2) throw new Error("音频太短（< 2 秒），没法做指纹");
  const band = bandFramesFromPcm(pcm, 48000);
  const fp = buildFingerprint(band.frames, 48000);
  const durationSec = pcm.length / 48000;
  const fpObj = {
    v: FP_VERSION,
    id,
    title: typeof args.title === "string" ? args.title : id,
    fps: fp.fps,
    dims: fp.dims,
    frames: fp.frames,
    durationSec: Number(durationSec.toFixed(2)),
    audio: path.resolve(String(audio)),
    feat: fp.feat,
  };
  const fpName = id + ".fp.json";
  fs.writeFileSync(path.join(dir, fpName), JSON.stringify(fpObj));

  const manifest = readManifest(dir);
  if (!Array.isArray(manifest.cues)) manifest.cues = [];
  const entry = {
    id,
    title: fpObj.title,
    fp: fpName,
    video: video ? path.resolve(String(video)) : "",
    threshold: args.threshold !== undefined ? Number(args.threshold) : 0.72,
  };
  const i = manifest.cues.findIndex((c) => c.id === id);
  if (i >= 0) manifest.cues[i] = entry; else manifest.cues.push(entry);
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify(manifest, null, 2) + "\n");

  if (entry.video && !fs.existsSync(entry.video)) {
    console.warn("⚠ 视频文件现在不存在：" + entry.video + "（记得补上，不然命中时客户端播不出来）");
  }
  console.log(`✔ cue "${id}" 建好：${fp.frames} 帧（${FP_FPS}fps，${durationSec.toFixed(1)}s），耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log("  指纹：" + path.join(dir, fpName));
  console.log("  清单：" + path.join(dir, "cues.json"));
  if (!entry.video) console.log("  ⚠ 没给 --video：命中也只会推送事件，不会播视频");
}

function cmdList(args) {
  const dir = args.dir || defaultCuesDir();
  const m = readManifest(dir);
  if (!m.cues || !m.cues.length) { console.log("（" + dir + " 里还没有 cue）"); return; }
  for (const c of m.cues) {
    let size = "?", frames = "?";
    try { const fp = JSON.parse(fs.readFileSync(path.join(dir, c.fp), "utf8")); frames = fp.frames; size = fp.durationSec + "s"; } catch {}
    let videoOk = "无视频";
    if (c.video) videoOk = fs.existsSync(c.video) ? "视频✓" : "视频✗(不存在)";
    console.log(`- ${c.id}  《${c.title || c.id}》  ${size} / ${frames}帧  threshold=${c.threshold}  ${videoOk}  → ${c.video || "-"}`);
  }
}

function cmdRemove(args) {
  const dir = args.dir || defaultCuesDir();
  const id = args.id;
  if (!id) throw new Error("remove 需要 --id");
  const m = readManifest(dir);
  const c = (m.cues || []).find((x) => x.id === id);
  m.cues = (m.cues || []).filter((x) => x.id !== id);
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify(m, null, 2) + "\n");
  if (c && c.fp) { try { fs.unlinkSync(path.join(dir, c.fp)); } catch {} }
  console.log("✔ 已移除 cue " + id);
}

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0] || "help";
try {
  if (cmd === "build") cmdBuild(args);
  else if (cmd === "list") cmdList(args);
  else if (cmd === "remove") cmdRemove(args);
  else {
    console.log("用法：node plugin/tools/wcds-cue.mjs <build|list|remove> ...（详见文件头注释）");
  }
} catch (e) {
  console.error("✘ " + (e && e.message ? e.message : e));
  process.exit(1);
}