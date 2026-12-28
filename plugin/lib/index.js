/**
 * wing-chun-dance-dynamic-skin — 宿主（Node）入口。
 *
 * 职责：把“原生音频采集”跑起来，并把频谱帧通过本机 HTTP 推给浏览器半边（lib/client.js）。
 *
 *   1. 找到 / 编译原生 helper（native/macos/wcds-audio，Swift 编写）：
 *        - system：Core Audio process tap（全局 tap，抓所有进程送到输出设备的音频，耳机/外放都算）
 *        - mic   ：AVAudioEngine 抓默认输入设备（手机外放这种环境音）
 *      helper 约 30Hz 往 stdout 写一行 JSON：{"t":..,"src":"system|mic","rms":..,"bands":[64 个 0..1]}
 *   2. 起一个本机 HTTP 服务（默认 127.0.0.1:7891）：
 *        GET /stream            → SSE，每来一帧推一条 data: <json>；cue 事件是 event: cue
 *        GET /status            → 当前状态 JSON（helper 是否在跑、采样源、rms、cue 命中情况）
 *        GET /ctl?source=auto|system|mic → 切换音源（转成 helper stdin 的 "source xxx"）
 *        GET /ctl?reload=1      → 重新读 cues 清单（~/.dsh/wcds-cues/cues.json）
 *        GET /ctl?cue=<id>|stop → 手动触发/停止某条 cue（调试用）
 *        GET /video/<id>        → 按 Range 流式返回 cue 配的本地视频
 *   3. Stage 3 cue：把实时频谱帧降采样成 15fps × 32 维特征，和 ~/.dsh/wcds-cues 里每条指纹
 *      做滑动余弦匹配；连续命中 → SSE 通知客户端播视频；分数掉下去/静音持续几秒 → 发 stop。
 *   4. Stage 5「歌 → 舞段」：把 ~/.dsh/wcds-dance/dance.json 里绑定到某首歌的舞段（同一素材的不同舞步片段）
 *      用同一套指纹匹配识别；命中 → SSE `event: dance` {type:"play", id, url, ...}；识别不到的歌 → 兜底轮换舞段；
 *      停歌 → {type:"stop"}。
 *   5. 插件卸载时（ctx.effect 的 disposer）关服务、杀 helper。
 *
 * 目前原生采集只在 macOS 上启用（Windows 需要另写 WASAPI loopback helper）。
 */
import { spawn, execFile } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bestMatch, decodeFingerprint, featureFromBands, DIMS } from "./fp.js";
import { createTempoTracker } from "./tempo.js";

const PLUGIN_ID = "wing-chun-dance-dynamic-skin";
const DEFAULT_PORT = 7891;
const MAX_PORT_TRIES = 10;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, "..");
const HELPER_DIR = path.join(PLUGIN_ROOT, "native", "macos");
const HELPER_SRC = path.join(HELPER_DIR, "wcds-audio.swift");
const HELPER_BIN = path.join(HELPER_DIR, "bin", "wcds-audio");
const CUES_DIR = process.env.WCDS_CUES_DIR || path.join(os.homedir(), ".dsh", "wcds-cues");
// Stage 4：随歌换节奏的跳舞层素材目录（dance.json 登记若干条「舞段 → 自身节拍 BPM」）
const DANCE_DIR = process.env.WCDS_DANCE_DIR || path.join(os.homedir(), ".dsh", "wcds-dance");
// cue 匹配参数：live 特征 15fps（每 2 帧取 1），窗口 3s，至少 2s 数据才开始匹配，每 1s 匹配一次
const CUE_WINDOW_FRAMES = 45;
const CUE_MIN_FRAMES = 30;
const CUE_CHECK_EVERY = 15;
const CUE_HIT_NEEDED = 2;     // 连续 2 次命中才算
const CUE_STOP_MISS = 4;      // 连续 4 次掉分/静音（约 4s）才算停
const CUE_STOP_DELTA = 0.12;  // 分数比阈值低这么多才记 miss
const CUE_COOLDOWN_MS = 12000;

function log(...args) {
  console.log("[wcds]", ...args);
}

function originAllowed(origin) {
  if (!origin) return true; // curl / 同源
  if (origin === "null") return true; // file:// / 沙箱 iframe
  // Web 版：http://127.0.0.1:<web 端口> 或 http://localhost:<端口>
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  // 桌面端（Electron）打包页面的自定义 scheme：实测是 dsh-app://app
  if (/^dsh-app:\/\//i.test(origin)) return true;
  // 其它自定义壳/内嵌页
  if (/^(app|file|dsh|electron|vscode-webview):/i.test(origin)) return true;
  return false;
}

/** 二进制不存在或比源码旧 → 用 swiftc 重新编译（异步，不阻塞插件加载）。 */
function ensureHelperBinary() {
  return new Promise((resolve, reject) => {
    try {
      if (fs.existsSync(HELPER_BIN) && fs.existsSync(HELPER_SRC)) {
        const binM = fs.statSync(HELPER_BIN).mtimeMs;
        const srcM = fs.statSync(HELPER_SRC).mtimeMs;
        if (binM >= srcM) return resolve(HELPER_BIN);
      }
    } catch {}
    try {
      fs.mkdirSync(path.dirname(HELPER_BIN), { recursive: true });
    } catch {}
    const swiftc = fs.existsSync("/usr/bin/swiftc") ? "/usr/bin/swiftc" : "swiftc";
    log("compiling native helper with", swiftc);
    execFile(swiftc, ["-O", HELPER_SRC, "-o", HELPER_BIN], { timeout: 180000 }, (err, _stdout, stderr) => {
      if (err) {
        reject(new Error("swiftc 编译失败：" + (stderr ? String(stderr).slice(-400) : err.message)));
      } else {
        log("native helper compiled ->", HELPER_BIN);
        resolve(HELPER_BIN);
      }
    });
  });
}

export function apply(ctx) {
  ctx.effect(() => {
    /** 插件级共享状态 */
    const state = {
      status: "starting", // starting | building | running | error | unsupported
      error: "",
      source: "system", // helper 实际在用的源（帧里带的 src）
      desiredSource: "auto", // 用户选的源：auto | system | mic
      rms: 0,
      lastFrameAt: 0,
      disposed: false,
      child: null,
      restartTimer: null,
      restartCount: 0,
      server: null,
      port: DEFAULT_PORT,
      cueActive: null, // { id, title, since }
      cueScores: {},
      tempo: { bpm: 0, conf: 0, active: false, energy: 0, nextBeatInMs: 0, at: 0 }, // 实时节拍快照（给跳舞层做拍点脉动）
      dances: [], // 舞段清单（status 里给客户端）
      danceSongs: [], // 歌 → 舞段 绑定清单
      danceActive: null, // 当前在放的舞段
      danceSongScores: {},
    };
    /** SSE 客户端集合 */
    const clients = new Set();

    // ---------- cue（歌 → 视频）运行时 ----------
    let cues = [];
    let liveFeats = [];      // 环形缓冲：每 2 帧一个 Float32Array(32) 或 null（静音）
    let liveSkip = false;
    let framesSinceCheck = 0;
    let activeCue = null;
    let activeMisses = 0;
    const cueRuntime = new Map(); // id -> { hit, cooldownUntil }

    // ---------- Stage 5：歌 → 舞段 运行时 ----------
    let dances = [];        // [{ id, title, opacity, file, url }]
    let danceSongs = [];    // [{ id, title, dance, threshold, ref, refFrames }]
    let danceDefault = "rotate"; // 兜底：某个舞段 id，或 "rotate"（未知歌时轮换）
    let activeDanceSong = null;
    let danceSongMisses = 0;
    let danceActive = null; // { dance, title, url, opacity, songId, songTitle, fallback, since }
    let fallbackArmed = false;
    let rotateIdx = 0;
    let styleRotateIdx = 0; // Stage 9：同舞种多段素材时的轮换指针
    let lastDanceId = null; // 上一段放过的舞（兜底轮换时避开它，保证换歌换舞步）
    let lastLoudAt = 0;
    // Stage 14：舞种换档的滞回（别被 BPM 抖动带着来回切）：新舞种要持续稳定一段时间才切，两次切换之间也有冷却
    let pendingStyle = null; // { style, since }
    let lastStyleSwitchAt = 0;
    const STYLE_SWITCH_STABLE_MS = 3500;
    const STYLE_SWITCH_COOLDOWN_MS = 8000;
    // Stage 16：「一首歌一个舞种」—— 舞种按最近 12s 的 BPM **中位数**判档（不用瞬时 BPM）：
    // 真实歌曲的 BPM 估计常在三连音/半拍/倍拍之间跳（实测某首歌在同一段里 92 ↔ 122 ↔ 153 来回），
    // 瞬时值一跨 100/120 阈值就换舞种 → 同一首歌里一会儿芭蕾一会儿街舞。中位数对少数拍跳不敏感。
    let bpmHist = []; // { t, bpm }（仅 conf>=0.45 的快照）
    const BPM_HIST_MS = 12000;
    const BPM_HIST_MIN = 8; // 至少 8 个快照（约 4s）才出中位数
    const danceSongRuntime = new Map(); // songId -> { hit, cooldownUntil }
    const tempoTracker = createTempoTracker({
      every: 15, // 30Hz 帧 → 每 0.5s 出一次节拍快照
      // 静音门限和 helper 的 自动切源 规则一致：mic 源的底噪 ~0.033，要高一点才算真的有声音
      isActive: (rms) => rms >= (state.source === "mic" ? 0.05 : 0.008),
    });
    function tempoOnFrame(frame) {
      let snap = null;
      try { snap = tempoTracker.push(frame); } catch (e) { return; }
      if (!snap) return;
      state.tempo = snap;
      if (snap.active && snap.conf >= 0.45 && snap.bpm > 0) {
        const t = Number(snap.at) || Date.now();
        bpmHist.push({ t, bpm: snap.bpm });
        while (bpmHist.length && bpmHist[0].t < t - BPM_HIST_MS) bpmHist.shift();
      }
      broadcastEvent("tempo", snap);
    }

    // ---------- 1. 原生 helper 管理 ----------
    function killHelper() {
      const c = state.child;
      state.child = null;
      if (!c) return;
      try { c.stdin.write("quit\n"); } catch {}
      try { c.stdin.end(); } catch {}
      try { c.kill("SIGTERM"); } catch {}
      setTimeout(() => { try { if (c.exitCode === null) c.kill("SIGKILL"); } catch {} }, 800);
    }

    function startHelper() {
      if (state.disposed) return;
      state.status = "starting";
      state.error = "";
      const c = spawn(HELPER_BIN, ["--watch-pid", String(process.pid)], { stdio: ["pipe", "pipe", "pipe"] });
      state.child = c;

      let buf = "";
      c.stdout.setEncoding("utf8");
      c.stdout.on("data", (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;
          let frame;
          try { frame = JSON.parse(line); } catch { continue; }
          if (!frame || !Array.isArray(frame.bands)) continue;
          state.status = "running";
          state.error = "";
          state.source = frame.src || "system";
          state.rms = typeof frame.rms === "number" ? frame.rms : 0;
          state.lastFrameAt = Date.now();
          state.restartCount = 0;
          if (state.rms >= (state.source === "mic" ? 0.05 : 0.008)) lastLoudAt = Date.now();
          broadcast(line);
          matchOnFrame(frame);
          tempoOnFrame(frame);
        }
      });
      let errBuf = "";
      c.stderr.setEncoding("utf8");
      c.stderr.on("data", (d) => {
        errBuf += d;
        const lines = errBuf.split("\n");
        errBuf = lines.pop() || "";
        for (const l of lines) if (l.trim()) log("helper:", l.trim());
      });
      c.on("error", (e) => {
        state.status = "error";
        state.error = "helper 启动失败：" + e.message;
        log(state.error);
      });
      c.on("exit", (code, sig) => {
        if (state.child === c) state.child = null;
        if (state.disposed) return;
        log("helper exited", code, sig);
        state.status = "error";
        state.error = "helper 退出了（code=" + code + " signal=" + sig + "），稍后重试…";
        if (state.restartCount < 5) {
          state.restartCount += 1;
          state.restartTimer = setTimeout(() => { state.restartTimer = null; startHelper(); }, 1500);
        }
      });
      try { c.stdin.write("source " + state.desiredSource + "\n"); } catch {}
      log("native helper spawned, pid =", c.pid);
    }

    function bootNative() {
      if (process.platform !== "darwin") {
        state.status = "unsupported";
        state.error = "原生采集目前只支持 macOS（Windows 还没写 WASAPI helper）；可用“接入系统音频”回退";
        return;
      }
      state.status = "building";
      ensureHelperBinary()
        .then(() => { if (!state.disposed) startHelper(); })
        .catch((e) => {
          state.status = "error";
          state.error = String(e && e.message ? e.message : e);
          log("build failed:", state.error);
        });
    }

    // ---------- 1.5 cue：歌 → 视频 ----------
    function cueVideoUrl(cue) {
      let v = 0;
      try { v = Math.floor(fs.statSync(cue.videoPath).mtimeMs); } catch {}
      return "http://127.0.0.1:" + state.port + "/video/" + encodeURIComponent(cue.id) + "?v=" + v;
    }
    function videoMime(p) {
      const ext = path.extname(p).toLowerCase();
      if (ext === ".webm") return "video/webm";
      if (ext === ".mov") return "video/quicktime";
      if (ext === ".ogv") return "video/ogg";
      return "video/mp4";
    }
    function loadCues() {
      let manifest = { cues: [] };
      try { manifest = JSON.parse(fs.readFileSync(path.join(CUES_DIR, "cues.json"), "utf8")); } catch {}
      const list = [];
      for (const c of manifest.cues || []) {
        try {
          const fp = JSON.parse(fs.readFileSync(path.join(CUES_DIR, c.fp), "utf8"));
          if (!fp || !fp.feat) continue;
          const ref = decodeFingerprint(fp);
          const refFrames = Math.floor(ref.length / DIMS);
          if (refFrames < CUE_MIN_FRAMES) continue;
          list.push({
            id: String(c.id),
            title: c.title || fp.title || String(c.id),
            videoPath: c.video ? path.resolve(CUES_DIR, c.video) : "",
            threshold: Number(c.threshold) > 0 ? Number(c.threshold) : 0.72,
            ref, refFrames,
          });
        } catch (e) { log("cue 加载失败", c && c.id, e && e.message); }
      }
      cues = list;
      state.cueScores = {};
      liveFeats = []; framesSinceCheck = 0;
      state.cues = cues.map((c) => ({ id: c.id, title: c.title, video: c.videoPath, threshold: c.threshold, frames: c.refFrames }));
      log("cues loaded:", cues.map((c) => c.id).join(", ") || "(none)", "from", CUES_DIR);
    }
    function cueStartPayload(cue, score) {
      return { type: "start", id: cue.id, title: cue.title, video: cue.videoPath ? cueVideoUrl(cue) : "", score: Math.round(score * 1000) / 1000 };
    }
    function startCue(cue, score) {
      activeCue = cue; activeMisses = 0;
      state.cueActive = { id: cue.id, title: cue.title, since: Date.now() };
      broadcastEvent("cue", cueStartPayload(cue, score));
      log("cue START:", cue.id, "score=" + score.toFixed(3));
    }
    function stopCue(reason) {
      if (!activeCue) return;
      const rt = cueRuntime.get(activeCue.id) || { hit: 0, cooldownUntil: 0 };
      rt.cooldownUntil = Date.now() + CUE_COOLDOWN_MS; rt.hit = 0; cueRuntime.set(activeCue.id, rt);
      log("cue STOP:", activeCue.id, "(" + reason + ")");
      activeCue = null; state.cueActive = null;
      broadcastEvent("cue", { type: "stop" });
    }
    /** 最近 3s 的实时特征窗口（cue 与 dance 歌指纹共用；不够 2s 返回 null）。 */
    function liveWindow() {
      const w = Math.min(liveFeats.length, CUE_WINDOW_FRAMES);
      if (w < CUE_MIN_FRAMES) return null;
      const start = liveFeats.length - w;
      let valid = 0;
      for (let i = start; i < liveFeats.length; i++) if (liveFeats[i]) valid++;
      const silent = valid < w * 0.6;
      const flat = new Float32Array(w * DIMS);
      if (!silent) {
        for (let t = 0; t < w; t++) { const f = liveFeats[start + t]; if (f) flat.set(f, t * DIMS); }
      }
      return { w, flat, silent };
    }
    function runCueMatch() {
      if (!cues.length) return;
      const win = liveWindow();
      if (!win) return;
      const w = win.w, flat = win.flat, silent = win.silent;
      const now = Date.now();
      for (const cue of cues) {
        let score = 0;
        if (!silent) {
          try { score = bestMatch(flat, w, cue.ref, cue.refFrames).score; } catch { score = 0; }
        }
        state.cueScores[cue.id] = Math.round(score * 1000) / 1000;
        let rt = cueRuntime.get(cue.id);
        if (!rt) { rt = { hit: 0, cooldownUntil: 0 }; cueRuntime.set(cue.id, rt); }
        if (activeCue === cue) {
          if (silent || score < cue.threshold - CUE_STOP_DELTA) activeMisses++; else activeMisses = 0;
          if (activeMisses >= CUE_STOP_MISS) stopCue(silent ? "silence" : "score_drop");
        } else if (!activeCue) {
          if (!silent && score >= cue.threshold && now >= rt.cooldownUntil) {
            rt.hit += 1;
            if (rt.hit >= CUE_HIT_NEEDED) { rt.hit = 0; startCue(cue, score); }
          } else rt.hit = 0;
        }
      }
    }
    function matchOnFrame(frame) {
      liveSkip = !liveSkip;
      if (liveSkip) return; // 30fps → 15fps
      let feat = null;
      if (state.rms >= 0.008) feat = featureFromBands(frame.bands);
      liveFeats.push(feat);
      if (liveFeats.length > 600) liveFeats.shift();
      framesSinceCheck += 1;
      if (framesSinceCheck >= CUE_CHECK_EVERY) { framesSinceCheck = 0; runCueMatch(); runDanceMatch(); }
    }

    // ---------- 1.6 歌 → 舞段：清单（dance.json）+ 指纹匹配 + 兜底轮换 ----------
    function loadDances() {
      let manifest = { dances: [], songs: [] };
      try { manifest = JSON.parse(fs.readFileSync(path.join(DANCE_DIR, "dance.json"), "utf8")); } catch {}
      const list = [];
      for (const c of manifest.dances || manifest.clips || []) {
        try {
          const file = c.file ? path.resolve(DANCE_DIR, c.file) : "";
          if (!file || !fs.existsSync(file)) continue;
          const id = String(c.id || path.basename(file));
          let v = 0; try { v = Math.floor(fs.statSync(file).mtimeMs); } catch {}
          const units = Array.isArray(c.units) ? c.units
            .filter((u) => u && Number(u.end) > Number(u.start))
            .map((u) => {
              const o = { start: Number(u.start), end: Number(u.end), energy: Number(u.energy) || 0 };
              if (Array.isArray(u.p0) && u.p0.length) o.p0 = u.p0;
              if (Array.isArray(u.p1) && u.p1.length) o.p1 = u.p1;
              return o;
            }) : [];
          list.push({
            id,
            title: c.title || id,
            opacity: Number(c.opacity) > 0 ? Number(c.opacity) : 0.16,
            style: c.style ? String(c.style) : "",
            file,
            units,
            url: "http://127.0.0.1:" + state.port + "/dance/" + encodeURIComponent(id) + "?v=" + v,
          });
        } catch (e) { log("dance 加载失败", c && c.id, e && e.message); }
      }
      dances = list;
      const songsList = [];
      for (const s of manifest.songs || []) {
        try {
          const dance = String(s.dance || "");
          if (!dances.find((d) => d.id === dance)) { log("dance song 跳过（舞段 id 不存在）", s.id, "->", dance); continue; }
          const fpPath = path.join(DANCE_DIR, s.fp || path.join("songs", String(s.id) + ".fp.json"));
          const fp = JSON.parse(fs.readFileSync(fpPath, "utf8"));
          if (!fp || !fp.feat) continue;
          const ref = decodeFingerprint(fp);
          const refFrames = Math.floor(ref.length / DIMS);
          if (refFrames < CUE_MIN_FRAMES) continue;
          songsList.push({
            id: String(s.id),
            title: s.title || fp.title || String(s.id),
            dance,
            threshold: Number(s.threshold) > 0 ? Number(s.threshold) : 0.72,
            ref, refFrames,
          });
        } catch (e) { log("dance song 加载失败", s && s.id, e && e.message); }
      }
      danceSongs = songsList;
      danceDefault = typeof manifest.default === "string" && manifest.default ? manifest.default : "rotate";
      state.dances = dances.map((d) => ({ id: d.id, title: d.title, opacity: d.opacity, style: d.style, url: d.url, units: d.units }));
      state.danceSongs = danceSongs.map((s) => ({ id: s.id, title: s.title, dance: s.dance, threshold: s.threshold }));
      danceSongRuntime.clear();
      activeDanceSong = null; danceSongMisses = 0; fallbackArmed = false; pendingStyle = null; lastStyleSwitchAt = 0; bpmHist = [];
      if (danceActive && !dances.find((d) => d.id === danceActive.dance)) clearDance("reload");
      log("dances loaded:", dances.map((d) => d.id).join(", ") || "(none)",
        "| songs:", danceSongs.map((s) => s.id + "->" + s.dance).join(", ") || "(none)", "from", DANCE_DIR);
    }
    /** 最近 12s 有效 BPM 快照的中位数（不足 ~4s 返回 0）。 */
    function medianBpm() {
      if (bpmHist.length < BPM_HIST_MIN) return 0;
      const arr = bpmHist.map((x) => x.bpm).sort((a, b) => a - b);
      return arr[arr.length >> 1];
    }
    /**
     * Stage 9 / 16：按「BPM 中位数」判定舞种（不再用瞬时 BPM）：
     *   ≥120 → hiphop；≤100 → ballet；中间档 → 维持当前舞种（curStyle）；还没定过又正好落在 100–120 → ≥110 选街舞、否则芭蕾。
     * 一首歌里通常只会在「整首歌的节奏真的偏向另一边」且持续一段时间后才换一次舞种。
     */
    function tempoStyle(curStyle) {
      const m = medianBpm();
      if (!m) return curStyle || "";
      if (m >= 120) return "hiphop";
      if (m <= 100) return "ballet";
      if (!curStyle) return m >= 110 ? "hiphop" : "ballet";
      return curStyle;
    }
    /** 在带 style 的舞段里挑一段属于 style 的（多段时避开 prevId 轮换）；没有就返回 null。 */
    function pickStyleDance(style, prevId) {
      if (!style) return null;
      const cands = dances.filter((d) => d.style === style);
      if (!cands.length) return null;
      for (let i = 0; i < cands.length; i++) {
        const d = cands[(styleRotateIdx + i) % cands.length];
        if (d.id !== prevId) { styleRotateIdx = (styleRotateIdx + i + 1) % cands.length; return d; }
      }
      return cands[0];
    }
    function pickFallbackDance(prevId) {
      if (danceDefault === "rig") return null; // 默认交给客户端的程序化双人骨骼舞（/moves 动作库），不再下放兜底视频
      if (!dances.length) return null;
      if (danceDefault === "auto") {
        // 按舞种选：当前已放的是带 style 的舞段时以它的舞种作为滞回基准
        const prev = prevId ? dances.find((x) => x.id === prevId) : null;
        const want = tempoStyle(prev && prev.style);
        const d = pickStyleDance(want, prevId);
        if (d) return d;
        // 舞种还没判定（BPM 未测准）：先保持上一段带 style 的舞段，等 BPM 测准后再切；没有才在带 style 的舞段里轮换
        const styled = dances.filter((x) => x.style);
        if (styled.length) {
          if (prev && prev.style) return prev;
          const pick = styled[styleRotateIdx % styled.length];
          styleRotateIdx = (styleRotateIdx + 1) % styled.length;
          return pick;
        }
      } else if (danceDefault && danceDefault !== "rotate") {
        const d = dances.find((x) => x.id === danceDefault);
        if (d) return d;
      }
      for (let i = 0; i < dances.length; i++) {
        const d = dances[(rotateIdx + i) % dances.length];
        if (d.id !== prevId) { rotateIdx = (rotateIdx + i + 1) % dances.length; return d; }
      }
      return dances[0];
    }
    function dancePlayPayload(d) {
      const clip = dances.find((x) => x.id === d.dance);
      return {
        type: "play", id: d.dance, title: d.title, url: d.url, opacity: d.opacity, units: d.units || [],
        style: (clip && clip.style) || "",
        songId: d.songId, songTitle: d.songTitle, fallback: !!d.fallback, since: d.since,
      };
    }
    function showDanceClip(danceId, meta) {
      const clip = dances.find((d) => d.id === danceId) || pickFallbackDance(null);
      if (!clip) { clearDance("no-clip"); return; }
      if (danceActive && danceActive.dance === clip.id && danceActive.songId === (meta.songId || null)) return;
      danceActive = {
        dance: clip.id, title: clip.title, url: clip.url, opacity: clip.opacity, units: clip.units || [],
        style: clip.style || "",
        songId: meta.songId || null, songTitle: meta.title || "", fallback: !!meta.fallback, since: Date.now(),
      };
      state.danceActive = danceActive;
      lastDanceId = clip.id;
      broadcastEvent("dance", dancePlayPayload(danceActive));
      log("dance PLAY:", clip.id, meta.songId ? "song=" + meta.songId : (meta.fallback ? "fallback" : "manual"),
        clip.style ? "style=" + clip.style : "");
    }
    function clearDance(reason) {
      if (!danceActive) return;
      log("dance STOP:", danceActive.dance, "(" + reason + ")");
      danceActive = null; state.danceActive = null;
      broadcastEvent("dance", { type: "stop", reason: reason || "" });
    }
    /** 每 ~1s 跑一次：先看有没有命中「绑定了舞段的歌」，没有就用兜底舞段（未知歌轮换/指定 default），停歌就停。 */
    function runDanceMatch() {
      const now = Date.now();
      let win = null;
      const scores = {};
      if (danceSongs.length) {
        win = liveWindow();
        if (win && !win.silent) {
          for (const s of danceSongs) {
            let sc = 0;
            try { sc = bestMatch(win.flat, win.w, s.ref, s.refFrames).score; } catch { sc = 0; }
            scores[s.id] = Math.round(sc * 1000) / 1000;
          }
        }
      }
      state.danceSongScores = scores;
      // 采集停摆（静默时系统 tap 可能不再送帧）也算“没声音”，不然会卡在上一次的状态里
      const stalled = now - state.lastFrameAt > 1500;
      const silent = stalled || !win || win.silent;

      if (activeDanceSong) {
        const sc = scores[activeDanceSong.id] || 0;
        if (silent || sc < activeDanceSong.threshold - CUE_STOP_DELTA) danceSongMisses++; else danceSongMisses = 0;
        if (danceSongMisses >= CUE_STOP_MISS) {
          const rt = danceSongRuntime.get(activeDanceSong.id) || { hit: 0, cooldownUntil: 0 };
          rt.cooldownUntil = now + CUE_COOLDOWN_MS; rt.hit = 0; danceSongRuntime.set(activeDanceSong.id, rt);
          log("dance song lost:", activeDanceSong.id);
          activeDanceSong = null; danceSongMisses = 0; fallbackArmed = false;
        }
      } else if (!silent) {
        for (const s of danceSongs) {
          const sc = scores[s.id] || 0;
          let rt = danceSongRuntime.get(s.id);
          if (!rt) { rt = { hit: 0, cooldownUntil: 0 }; danceSongRuntime.set(s.id, rt); }
          if (sc >= s.threshold && now >= rt.cooldownUntil) {
            rt.hit += 1;
            if (rt.hit >= CUE_HIT_NEEDED) {
              rt.hit = 0;
              activeDanceSong = s; danceSongMisses = 0; fallbackArmed = false;
              log("dance song hit:", s.id, "score=" + sc.toFixed(3));
              break;
            }
          } else rt.hit = 0;
        }
      }

      const musicOn = !stalled && now - lastLoudAt < 4500;
      if (activeDanceSong) {
        fallbackArmed = false;
        showDanceClip(activeDanceSong.dance, { songId: activeDanceSong.id, title: activeDanceSong.title, fallback: false });
      } else if (danceActive && danceActive.songId === "manual") {
        if (!musicOn) { fallbackArmed = false; clearDance("silence"); }
      } else if (musicOn && dances.length) {
        if (!fallbackArmed) {
          fallbackArmed = true;
          const clip = pickFallbackDance(lastDanceId);
          if (clip) showDanceClip(clip.id, { songId: null, title: "", fallback: true });
          pendingStyle = null; lastStyleSwitchAt = now - 4000; // 起播后约 7–8s（中位数成形 + 稳定 3.5s）即可按本歌节奏纠一次舞种
        } else if (danceDefault === "auto") {
          // Stage 9：播放途中歌曲节拍换档（慢歌 → 快歌，或测准了 BPM）→ 换成对应舞种的舞段
          // Stage 14：新舞种要持续稳定 STYLE_SWITCH_STABLE_MS 且过了冷却才切（避免 BPM 抖动时来回换）；
          //           客户端收到新舞段后也会等当前动作单元跳完再在边界上换（不腰斩）
          const cur = danceActive ? dances.find((d) => d.id === danceActive.dance) : null;
          const want = tempoStyle(cur && cur.style);
          if (want && (!cur || cur.style !== want)) {
            if (!pendingStyle || pendingStyle.style !== want) pendingStyle = { style: want, since: now };
            const stable = now - pendingStyle.since >= STYLE_SWITCH_STABLE_MS;
            const cool = now - lastStyleSwitchAt >= STYLE_SWITCH_COOLDOWN_MS;
            if (stable && cool) {
              const clip = pickStyleDance(want, cur && cur.id);
              if (clip) {
                const stableMs = now - pendingStyle.since;
                showDanceClip(clip.id, { songId: null, title: "", fallback: true });
                lastStyleSwitchAt = now; pendingStyle = null;
                log("dance style switch ->", want, "(stable " + stableMs + "ms)");
              }
            }
          } else pendingStyle = null;
        }
      } else {
        fallbackArmed = false;
        pendingStyle = null;
        bpmHist = []; // 停歌 → 历史清空，下一首歌重新按其中位数判舞种
        clearDance("silence");
      }
    }
    /** 按 Range 流式返回一个本地视频文件（/video/<id> 和 /dance/<id> 共用）。 */
    function serveFileRange(req, res, filePath, notFound) {
      let st;
      try { st = fs.statSync(filePath); } catch { res.writeHead(404, { "Content-Type": "text/plain" }); res.end(notFound || "file not found"); return; }
      const type = videoMime(filePath);
      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(String(range));
        let start = m && m[1] ? parseInt(m[1], 10) : 0;
        let end = m && m[2] ? Math.min(parseInt(m[2], 10), st.size - 1) : st.size - 1;
        if (!isFinite(start) || !isFinite(end) || start > end || start >= st.size) {
          res.writeHead(416, { "Content-Range": "bytes */" + st.size });
          res.end();
          return;
        }
        res.writeHead(206, {
          "Content-Type": type,
          "Content-Length": end - start + 1,
          "Content-Range": "bytes " + start + "-" + end + "/" + st.size,
          "Accept-Ranges": "bytes",
          "Cache-Control": "no-store",
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, { "Content-Type": type, "Content-Length": st.size, "Accept-Ranges": "bytes", "Cache-Control": "no-store" });
        fs.createReadStream(filePath).pipe(res);
      }
    }

    // ---------- 2. SSE 广播 ----------
    function sseWrite(res, line) {
      try { res.write("data: " + line + "\n\n"); } catch {}
    }
    function broadcast(line) {
      for (const res of clients) sseWrite(res, line);
    }
    function broadcastEvent(event, obj) {
      const payload = "event: " + event + "\ndata: " + JSON.stringify(obj) + "\n\n";
      for (const res of clients) { try { res.write(payload); } catch {} }
    }
    function statusJson() {
      return JSON.stringify({
        plugin: PLUGIN_ID,
        ok: state.status === "running",
        status: state.status,
        error: state.error,
        source: state.source,
        desiredSource: state.desiredSource,
        rms: state.rms,
        lastFrameAt: state.lastFrameAt,
        port: state.port,
        cues: cues.length,
        cueActive: state.cueActive ? state.cueActive.id : null,
        cueScores: state.cueScores,
        tempo: state.tempo,
        bpmMedian: medianBpm(),
        bpmHistN: bpmHist.length,
        dances: state.dances,
        danceSongs: state.danceSongs,
        dance: state.danceActive,
        danceSongScores: state.danceSongScores || {},
      });
    }

    // ---------- 3. HTTP 服务 ----------
    function handleRequest(req, res) {
      const origin = req.headers.origin || "";
      const allow = originAllowed(origin);
      if (allow && origin) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
      }
      res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }
      if (!allow) {
        res.writeHead(403, { "Content-Type": "text/plain" });
        res.end("origin not allowed");
        return;
      }
      let url;
      try { url = new URL(req.url || "/", "http://127.0.0.1"); } catch { res.writeHead(400); res.end(); return; }

      if (url.pathname === "/moves") {
        // Stage 8：程序化双人骨骼舞动作库（随插件目录分发，所有用户同一套）
        try {
          const raw = fs.readFileSync(path.join(__dirname, "moves.json"), "utf-8");
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
          res.end(raw);
        } catch (e) {
          res.writeHead(404, { "Content-Type": "text/plain" });
          res.end("moves.json not found");
        }
        return;
      }
      if (url.pathname === "/status") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(statusJson());
        return;
      }
      if (url.pathname === "/ctl") {
        const src = url.searchParams.get("source");
        if (src === "auto" || src === "system" || src === "mic") {
          state.desiredSource = src;
          try { if (state.child && state.child.stdin.writable) state.child.stdin.write("source " + src + "\n"); } catch {}
        }
        if (url.searchParams.get("reload") === "1") { loadCues(); loadDances(); }
        const cueArg = url.searchParams.get("cue");
        if (cueArg === "stop") stopCue("manual");
        else if (cueArg) { const c = cues.find((x) => x.id === cueArg); if (c) startCue(c, 1); }
        const danceArg = url.searchParams.get("dance");
        if (danceArg === "stop") { fallbackArmed = false; clearDance("manual"); }
        else if (danceArg && dances.find((x) => x.id === danceArg)) {
          activeDanceSong = null; danceSongMisses = 0; fallbackArmed = false;
          showDanceClip(danceArg, { songId: "manual", title: "手动", fallback: false });
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ ok: true, desiredSource: state.desiredSource, cueActive: state.cueActive ? state.cueActive.id : null, dance: state.danceActive ? state.danceActive.dance : null }));
        return;
      }
      if (url.pathname.startsWith("/video/")) {
        let id = "";
        try { id = decodeURIComponent(url.pathname.slice("/video/".length)); } catch {}
        const cue = cues.find((c) => c.id === id);
        if (!cue || !cue.videoPath) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("no video for this cue"); return; }
        serveFileRange(req, res, cue.videoPath, "video file not found");
        return;
      }
      if (url.pathname.startsWith("/dance/")) {
        let id = "";
        try { id = decodeURIComponent(url.pathname.slice("/dance/".length)); } catch {}
        const d = dances.find((x) => x.id === id);
        if (!d) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("dance clip not found"); return; }
        serveFileRange(req, res, d.file, "dance video file not found");
        return;
      }
      if (url.pathname === "/stream") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no",
        });
        if (typeof res.flushHeaders === "function") res.flushHeaders();
        clients.add(res);
        // 连上先给一个心跳注释，浏览器 EventSource 立即 onopen
        try { res.write(": connected\n\n"); } catch {}
        // 如果此刻正有 cue 在播（比如页面刚刷新），补发一次 start
        if (activeCue) {
          try { res.write("event: cue\ndata: " + JSON.stringify(cueStartPayload(activeCue, state.cueScores[activeCue.id] || 0)) + "\n\n"); } catch {}
        }
        if (danceActive) {
          try { res.write("event: dance\ndata: " + JSON.stringify(dancePlayPayload(danceActive)) + "\n\n"); } catch {}
        }
        const ping = setInterval(() => { try { res.write(": ping\n\n"); } catch {} }, 15000);
        req.on("close", () => { clearInterval(ping); clients.delete(res); });
        return;
      }
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("not found");
    }

    function listenOn(port, attempt) {
      const server = http.createServer(handleRequest);
      server.on("error", (e) => {
        if (e && e.code === "EADDRINUSE" && attempt + 1 < MAX_PORT_TRIES) {
          log("port", port, "in use, trying", port + 1);
          listenOn(port + 1, attempt + 1);
          return;
        }
        state.status = "error";
        state.error = "本地音频服务启动失败：" + (e && e.message ? e.message : String(e));
        log(state.error);
      });
      server.listen(port, "127.0.0.1", () => {
        state.port = port;
        state.server = server;
        log("native audio bridge listening on http://127.0.0.1:" + port);
        loadCues();
        loadDances();
        bootNative();
      });
    }

    listenOn(DEFAULT_PORT, 0);

    // 看门狗（不依赖音频帧到达）：帧流停了 > 1.5s 就当作“没声音”，把 cue / 跳舞层收掉
    const watchdog = setInterval(() => {
      const now = Date.now();
      if (!state.lastFrameAt || now - state.lastFrameAt <= 1500) return;
      if (activeDanceSong) { activeDanceSong = null; danceSongMisses = 0; }
      fallbackArmed = false;
      if (danceActive) clearDance("stalled");
      if (activeCue) stopCue("stalled");
    }, 1000);

    // ---------- 4. 清理 ----------
    return () => {
      state.disposed = true;
      clearInterval(watchdog);
      if (state.restartTimer) { clearTimeout(state.restartTimer); state.restartTimer = null; }
      killHelper();
      for (const res of clients) { try { res.end(); } catch {} }
      clients.clear();
      if (state.server) { try { state.server.close(); } catch {} state.server = null; }
      log("disposed");
    };
  });
}

export const name = PLUGIN_ID;