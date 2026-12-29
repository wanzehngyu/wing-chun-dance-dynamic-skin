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
import { spawn, execFile, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bestMatch, decodeFingerprint, featureFromBands, DIMS, FP_FPS } from "./fp.js";
import { createTempoTracker } from "./tempo.js";

const PLUGIN_ID = "wing-chun-dance-dynamic-skin";
const DEFAULT_PORT = Number(process.env.WCDS_PORT) > 0 ? Math.floor(Number(process.env.WCDS_PORT)) : 7891; // WCDS_PORT 仅供开发/测试多实例
const MAX_PORT_TRIES = 10;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, "..");
const IS_WIN = process.platform === "win32";
const HELPER_DIR = path.join(PLUGIN_ROOT, "native", IS_WIN ? "win32" : "macos");
const HELPER_EXE = IS_WIN ? "wcds-audio.exe" : "wcds-audio";
const HELPER_SRC = path.join(HELPER_DIR, IS_WIN ? "wcds-audio.cs" : "wcds-audio.swift");
const HELPER_PREBUILT = path.join(HELPER_DIR, "prebuilt", HELPER_EXE); // 随包分发：macOS 通用二进制（arm64 + x86_64）/ Windows .NET exe，最终用户无需 Xcode CLT
const CUES_DIR = process.env.WCDS_CUES_DIR || path.join(os.homedir(), ".dsh", "wcds-cues");
// Stage 4：随歌换节奏的跳舞层素材目录（dance.json 登记若干条「舞段 → 自身节拍 BPM」）
const DANCE_DIR = process.env.WCDS_DANCE_DIR || path.join(os.homedir(), ".dsh", "wcds-dance");
// OpenCode 适配：设置后由宿主额外提供只读 HUD 页面（hud.html / client.js / hud-boot.js），不影响 DSH 默认路径
const HUD_DIR = process.env.WCDS_HUD_DIR || "";
// helper 运行时二进制放用户数据目录（不写 node_modules，升级/只读安装也不受影响）
const HELPER_BIN_DIR = path.join(DANCE_DIR, "bin");
const HELPER_BIN = path.join(HELPER_BIN_DIR, HELPER_EXE);
let PLUGIN_VERSION = "";
try { PLUGIN_VERSION = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "package.json"), "utf8")).version || ""; } catch {}
// cue 匹配参数：live 特征 15fps（每 2 帧取 1），窗口 3s，至少 2s 数据才开始匹配，每 1s 匹配一次
const CUE_WINDOW_FRAMES = 45;
const CUE_MIN_FRAMES = 30;
const CUE_CHECK_EVERY = 15;
const CUE_HIT_NEEDED = 2;     // 连续 2 次命中才算
const CUE_STOP_MISS = 4;      // 连续 4 次掉分/静音（约 4s）才算停
const CUE_STOP_DELTA = 0.12;  // 分数比阈值低这么多才记 miss
const CUE_COOLDOWN_MS = 12000;
const SECTION_COOLDOWN_MS = 1500; // 片段模式跳完/对齐丢失后的冷却：很短，旋律循环播放时下一遍开头能马上重新对上
// Stage 20：音乐启停门控 —— 用「中高频频段电平」判音乐，而不是裸 rms（麦克风的空调/风扇/电流底噪全在低频，rms 一直 0.055 过不了旧门限）
// bands[24..56) ≈ 320Hz–7kHz 均值：实测 mic 暂停底噪≈0.075、system 音乐≈0.55
// 带滞回的门限：mic 静音底噪 p99≈0.085（12s 1.2s 窗均值 0.070–0.080），mic 收音乐≈0.15–0.23；system 静音≈0、音乐≈0.55
const MUSIC_LEVEL_ON = { system: { on: 0.05, off: 0.03 }, mic: { on: 0.115, off: 0.085 } };
// Stage 22：门控抗抖动 —— 之前用逐帧瞬时电平 + 1.2s hold，真实歌曲的轻段/间奏或外放音量偏低时 musicOn 会 1~3s 一次地来回跳：
// 每次掉线 → dance pause（淡出），回来 → resume restart（回片头/换新路线）→ 观感就是「一个片段只闪几帧/一两秒就消失换下一个」。
const MUSIC_SMOOTH_TAU = 0.45;     // 活跃度 EMA 平滑时间常数（s）：压掉歌曲自身瞬时起伏
const MUSIC_GATE_ON_MS = 400;      // 平滑电平持续 ≥on 门限这么久才算「音乐回来了」
const MUSIC_GATE_OFF_MS = 900;     // 平滑电平持续 <off 门限这么久才算「掉线」
const MUSIC_HOLD_MS = 2400;        // 掉线后再宽限这么久 → 判定暂停/静音，舞蹈淡出定格（真实停顿约 3s 后淡出）
const DANCE_PAUSE_KEEP_MS = 10000; // 停乐后保留当前舞段 10s（恢复时继续），超过才彻底收掉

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

function helperStatM(p) { try { return fs.statSync(p).mtimeMs; } catch { return 0; } }

/** 快速自检：二进制能否在本机执行（不初始化音频、不触发权限弹窗）。 */
function probeHelper(bin) {
  try {
    const r = spawnSync(bin, ["--version"], { timeout: 2500, encoding: "utf8" });
    if (r.error) return { ok: false, error: r.error.message };
    const out = String(r.stdout || "").trim();
    if (r.status === 0 && /wcds-audio/i.test(out)) return { ok: true, version: out.split("\n")[0] };
    return { ok: false, error: (String(r.stderr || "").trim() || ("exit " + r.status)).slice(0, 200) };
  } catch (e) { return { ok: false, error: String(e && e.message ? e.message : e) }; }
}

/** 把随包预编译的通用二进制原子地装到 ~/.dsh/wcds-dance/bin/wcds-audio（不依赖 Xcode CLT）。 */
function installPrebuiltHelper() {
  fs.mkdirSync(HELPER_BIN_DIR, { recursive: true });
  const tmp = HELPER_BIN + ".tmp-" + process.pid + "-" + Date.now();
  fs.copyFileSync(HELPER_PREBUILT, tmp);
  fs.chmodSync(tmp, 0o755);
  fs.renameSync(tmp, HELPER_BIN);
  try { const st = fs.statSync(HELPER_PREBUILT); fs.utimesSync(HELPER_BIN, st.atime, st.mtime); } catch {}
}

/** 现场编译源码（开发模式 / 没有预编译二进制时的兜底）。 */
function compileHelper(swiftc) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(HELPER_BIN_DIR, { recursive: true });
    const tmp = HELPER_BIN + ".build-" + process.pid + "-" + Date.now();
    log("compiling native helper with", swiftc);
    execFile(swiftc, ["-O", HELPER_SRC, "-o", tmp], { timeout: 180000 }, (err, _stdout, stderr) => {
      if (err) {
        try { fs.unlinkSync(tmp); } catch {}
        reject(new Error("swiftc 编译失败：" + (stderr ? String(stderr).slice(-400) : err.message)));
        return;
      }
      try { fs.chmodSync(tmp, 0o755); fs.renameSync(tmp, HELPER_BIN); resolve(HELPER_BIN); }
      catch (e) { reject(e); }
    });
  });
}

/**
 * 选择并准备原生 helper（不阻塞插件加载）：
 *   1. 普通用户：直接用随包预编译通用二进制（arm64 + x86_64）→ 拷贝到 ~/.dsh/wcds-dance/bin/wcds-audio 并自检；不需要 Xcode CLT。
 *   2. 开发模式：源码比预编译二进制新（>2s）且本机有 swiftc → 用源码现场编译验证；编译失败再回退预编译。
 *   3. 没有预编译二进制（比如裁剪安装）→ 有 swiftc 就现场编译；否则抛出明确错误给 UI。
 * 返回 { bin, mode: "prebuilt"|"compiled"|"existing", version }。
 */
async function ensureHelperBinary() {
  fs.mkdirSync(HELPER_BIN_DIR, { recursive: true });
  const hasSrc = fs.existsSync(HELPER_SRC);
  const hasPre = fs.existsSync(HELPER_PREBUILT);
  const swiftc = !IS_WIN && fs.existsSync("/usr/bin/swiftc") ? "/usr/bin/swiftc" : null;
  const srcM = hasSrc ? helperStatM(HELPER_SRC) : 0;
  const preM = hasPre ? helperStatM(HELPER_PREBUILT) : 0;
  const runtimeM = helperStatM(HELPER_BIN);
  const devNewer = hasSrc && hasPre && srcM > preM + 2000;

  // 1) 开发模式：源码更新且装了 swiftc → 编译
  if (devNewer && swiftc) {
    try {
      await compileHelper(swiftc);
      const pr = probeHelper(HELPER_BIN);
      if (pr.ok) { log("native helper compiled ->", HELPER_BIN); return { bin: HELPER_BIN, mode: "compiled", version: pr.version }; }
      log("compiled helper probe failed:", pr.error);
    } catch (e) { log("compile failed, fallback to prebuilt:", String(e && e.message ? e.message : e)); }
  }

  // 2) 运行时目录里已有可用的二进制，且不比「应使用的来源」旧
  const wantM = Math.max(preM, devNewer ? 0 : srcM);
  if (runtimeM && runtimeM >= wantM && fs.existsSync(HELPER_BIN)) {
    const pr = probeHelper(HELPER_BIN);
    if (pr.ok) return { bin: HELPER_BIN, mode: hasPre && runtimeM >= preM ? "prebuilt" : "existing", version: pr.version };
  }

  // 3) 随包预编译通用二进制（最终用户主路径）
  if (hasPre) {
    try {
      if (!fs.existsSync(HELPER_BIN) || runtimeM < preM - 1000) installPrebuiltHelper();
      const pr = probeHelper(HELPER_BIN);
      if (pr.ok) { log("native helper ready (prebuilt universal) ->", HELPER_BIN, pr.version); return { bin: HELPER_BIN, mode: "prebuilt", version: pr.version }; }
      log("prebuilt helper probe failed:", pr.error);
    } catch (e) { log("install prebuilt helper failed:", String(e && e.message ? e.message : e)); }
  }

  // 4) 源码现场编译兜底
  if (swiftc && hasSrc) {
    await compileHelper(swiftc);
    const pr = probeHelper(HELPER_BIN);
    if (pr.ok) { log("native helper compiled ->", HELPER_BIN); return { bin: HELPER_BIN, mode: "compiled", version: pr.version }; }
    throw new Error("编译出的原生 helper 无法运行：" + pr.error);
  }

  // 5) 最后看运行时目录里的旧二进制能不能用
  if (fs.existsSync(HELPER_BIN)) {
    const pr = probeHelper(HELPER_BIN);
    if (pr.ok) return { bin: HELPER_BIN, mode: "existing", version: pr.version };
  }
  if (IS_WIN) throw new Error("没有可用的原生采集 helper：未找到随包预编译的 Windows 版本（native/win32/prebuilt/wcds-audio.exe）。请确认插件包完整后重启 DeepSeek Harness。");
  throw new Error("没有可用的原生采集 helper：未找到随包预编译二进制，也没有 swiftc。请安装 Xcode Command Line Tools（xcode-select --install）后重启 DeepSeek Harness。");
}

export function apply(ctx) {
  ctx.effect(() => {
    /** 插件级共享状态 */
    const state = {
      status: "starting", // starting | building | running | error | unsupported
      error: "",
      helper: { mode: "", version: "", bin: "" }, // 原生 helper 准备情况（prebuilt / compiled / existing）
      helperBootTimer: null,
      token: crypto.randomBytes(18).toString("hex"), // P1-6：本机桥随机 token（页面带 Origin 时必须带它才能调 /status /stream /ctl；curl 无 Origin 不受限）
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
      danceSongPos: {}, // 调度调试：每个绑定歌当前窗口最佳匹配的起点帧（-1=无）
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
    let danceSongs = [];    // [{ id, title, dance, mode, threshold, ref, refFrames, durationSec }]
    let danceSongLastPos = {}; // 每个绑定歌最近一次匹配在参考指纹里的起点帧（section 模式用来算对齐位置）
    let activeDanceSongAlign = 0; // section 模式：命中瞬间「现在」落在参考片段里的第几秒
    let activeDanceSongAlignAt = 0; // 命中瞬间的时间戳（重新展示时按经过时间前推对齐位置）
    let activeDanceSongPos0 = 0; // 命中瞬间窗口起点在参考指纹里的帧号（片段模式用来校验「匹配位置有没有跟着时间前进」）
    let danceDefault = "rotate"; // 兜底：某个舞段 id，或 "rotate"（未知歌时轮换）
    let activeDanceSong = null;
    let danceSongMisses = 0;
    let danceActive = null; // { dance, title, url, opacity, songId, songTitle, fallback, since }
    let fallbackArmed = false;
    let rotateIdx = 0;
    let styleRotateIdx = 0; // Stage 9：同舞种多段素材时的轮换指针
    let lastDanceId = null; // 上一段放过的舞（兜底轮换时避开它，保证换歌换舞步）
    let lastMusicActiveAt = 0; // Stage 20：最近一次「确实有音乐」的帧时间（按中高频频段活跃度，不看低频底噪）
    let frameMusicActive = false;
    let musicGate = false;     // 滞回状态：高于 on 才算有声，掉到 off 以下才算无声（避免音乐里的短暂轻音被当静音）
    let musicLevelSmooth = 0;  // Stage 22：musicLevel 的 EMA 平滑值（门控只看它）
    let musicLastFrameAt = 0;
    let musicGateRiseAt = 0, musicGateFallAt = 0; // 去抖计时：过 on 门限 / 掉 off 门限的起始时刻
    let musicGateLowSince = 0; // Stage 22.1：gate 开着但平滑电平持续低于 on 门限的起始时刻（≥4.5s → 认为其实是环境噪声在抬升）
    let musicNoiseFloor = 0;   // 自适应底噪（mic）：静音时学到的环境底噪，门限跟着抬高，但底噪低时对轻音乐更宽容
    let dancePaused = false;   // 无声时舞蹈淡出定格（保留 danceActive / 编排状态），恢复即淡入
    let dancePauseSince = 0;
    let songEpoch = 0, sentSongEpoch = 0; // 新歌/静音恢复 → epoch+1 → 让客户端在单元边界重启编排（片头/新路线）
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
    // Stage 17：换歌边界检测 —— 歌单连续播放（两首之间没有长时间静音）时，12s 中位数要拖 10–20s 才翻档；
    // 检测到边界（≥1.2s 静音间隙 / BPM 持续跃迁）就清空中位数历史，并在换歌后的头 20s 用更短的稳定/冷却时间，3–6s 内切到新歌的舞种。
    let songBoundaryAt = 0;
    let jumpCand = null;      // { bpm, n, t0 } 持续跃迁候选
    let lastTempoSilentAt = 0; // 上一个 inactive 节拍快照的时间
    const SONG_BOUNDARY_WINDOW_MS = 20000;
    const BOUNDARY_SILENCE_MS = 1200;
    // Stage 17/23：用户在设置面板里选的舞种偏好（auto | hiphop | ballet | yongchun | kpop | vogue），持久化到 DANCE_DIR/prefs.json
    let stylePref = "auto";
    // P1-7：音源灵敏度（0.5–2.0，默认 1.0）：把平滑后的音乐活跃度乘以该系数再和门限比较，越大越容易触发
    let sensitivity = 1;
    function savePrefs() {
      try {
        fs.mkdirSync(DANCE_DIR, { recursive: true });
        const file = path.join(DANCE_DIR, "prefs.json");
        const old = {};
        try { Object.assign(old, JSON.parse(fs.readFileSync(file, "utf8")) || {}); } catch {}
        old.schemaVersion = 1;
        old.stylePref = stylePref;
        old.sensitivity = sensitivity;
        fs.writeFileSync(file, JSON.stringify(old, null, 2) + "\n");
      } catch {}
    }
    function setSensitivity(v) {
      const n = Number(v);
      if (!isFinite(n)) return;
      sensitivity = Math.round(Math.max(0.5, Math.min(2.0, n)) * 100) / 100;
      savePrefs();
      log("sensitivity ->", sensitivity);
    }
    const danceSongRuntime = new Map(); // songId -> { hit, cooldownUntil }
    const tempoTracker = createTempoTracker({
      every: 15, // 30Hz 帧 → 每 0.5s 出一次节拍快照
      // Stage 20：与音乐门控同源 —— 低频底噪不算「有声」，否则暂停时节拍跟踪仍 active，静音边界永远不会触发
      isActive: () => frameMusicActive,
    });
    function tempoOnFrame(frame) {
      let snap = null;
      try { snap = tempoTracker.push(frame); } catch (e) { return; }
      if (!snap) return;
      state.tempo = snap;
      const t = Number(snap.at) || Date.now();
      if (snap.active && snap.conf >= 0.45 && snap.bpm > 0) {
        // 边界 A：两次快照之间隔了 ≥1.2s 的安静（歌与歌之间的间隙 / 换播放器）→ 当作新歌
        if (lastTempoSilentAt && t - lastTempoSilentAt >= BOUNDARY_SILENCE_MS) {
          bpmHist = []; jumpCand = null; songBoundaryAt = t; pendingStyle = null;
          log("song boundary: silent gap", Math.round(t - lastTempoSilentAt) + "ms");
          songEpoch += 1;
        }
        // 边界 B：无缝连播 —— 连续 5 个快照（≈2.5s）都偏离旧中位数 >28% 且彼此一致（±12%）→ 当作新歌
        const base = medianBpm();
        if (base > 0) {
          const off = Math.abs(snap.bpm - base) / base;
          if (off > 0.28) {
            if (!jumpCand || Math.abs(snap.bpm - jumpCand.bpm) / jumpCand.bpm > 0.12) jumpCand = { bpm: snap.bpm, n: 1, t0: t };
            else { jumpCand.n += 1; jumpCand.bpm = (jumpCand.bpm * (jumpCand.n - 1) + snap.bpm) / jumpCand.n; }
            if (jumpCand.n >= 5) {
              log("song boundary: bpm jump", Math.round(base) + "->" + Math.round(jumpCand.bpm));
              bpmHist = bpmHist.filter((x) => x.t >= jumpCand.t0); // 只留新歌的样本
              songBoundaryAt = t; pendingStyle = null; jumpCand = null;
              songEpoch += 1;
            }
          } else jumpCand = null;
        }
        bpmHist.push({ t, bpm: snap.bpm });
        while (bpmHist.length && bpmHist[0].t < t - BPM_HIST_MS) bpmHist.shift();
        lastTempoSilentAt = 0;
      } else {
        // 注意：只有真的「没声音」（!snap.active）才算静音间隙；active 只是 conf<0.45 的低置信快照不能当静音，
        // 否则 conf 在 0.45 上下抖时会每隔几秒误判一次 song boundary（中位数历史被反复清空）。
        if (!snap.active && !lastTempoSilentAt) lastTempoSilentAt = t;
        jumpCand = null;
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

    function startHelper(binPath) {
      if (state.disposed) return;
      state.status = "starting";
      state.error = "";
      const bin = binPath || HELPER_BIN;
      if (state.helperBootTimer) { clearTimeout(state.helperBootTimer); state.helperBootTimer = null; }
      let sawFrame = false;
      let c;
      try {
        c = spawn(bin, ["--watch-pid", String(process.pid)], { stdio: ["pipe", "pipe", "pipe"] });
      } catch (e) {
        state.status = "error";
        state.error = "原生采集 helper 启动失败：" + (e && e.message ? e.message : e);
        log(state.error);
        return;
      }
      state.child = c;
      // 自检：6 秒内必须收到第一帧合法频谱，否则明确报错（不静默停在 starting）
      state.helperBootTimer = setTimeout(() => {
        if (state.child !== c || state.disposed) return;
        state.helperBootTimer = null;
        if (!sawFrame) {
          state.status = "error";
          state.error = IS_WIN
            ? "原生采集 helper 启动超时（6 秒内没有收到频谱帧）。请检查 Windows「设置 → 隐私和安全性 → 麦克风」的桌面应用访问权限以及默认播放/录音设备后重启 DeepSeek Harness。"
            : "原生采集 helper 启动超时（6 秒内没有收到频谱帧）。请检查系统设置 → 隐私与安全性里的「录屏与系统录音 / 麦克风」权限后重启 DeepSeek Harness。";
          log(state.error);
          try { c.kill("SIGKILL"); } catch {}
        }
      }, 6000);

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
          if (!sawFrame) {
            sawFrame = true;
            if (state.helperBootTimer) { clearTimeout(state.helperBootTimer); state.helperBootTimer = null; }
          }
          state.status = "running";
          state.error = "";
          state.source = frame.src || "system";
          state.rms = typeof frame.rms === "number" ? frame.rms : 0;
          state.lastFrameAt = Date.now();
          state.restartCount = 0;
          // Stage 20：音乐活跃度 = bands[24..56)（≈320Hz–7kHz）均值；mic 的底噪/空调声集中在低频，不再被当成音乐在播
          let mlv = 0;
          if (frame.bands.length >= 56) { for (let bi = 24; bi < 56; bi++) mlv += frame.bands[bi]; mlv /= 32; }
          state.musicLevel = Math.round(mlv * 1000) / 1000;
          // Stage 22：平滑 + 自适应底噪 + 滞回 + 去抖（见文件头 MUSIC_* 常量注释）
          const nowF = Date.now();
          const dtF = Math.min(0.25, Math.max(0.004, (nowF - (musicLastFrameAt || nowF)) / 1000));
          musicLastFrameAt = nowF;
          const smA = 1 - Math.exp(-dtF / MUSIC_SMOOTH_TAU);
          musicLevelSmooth = musicLevelSmooth > 0 ? musicLevelSmooth + (mlv - musicLevelSmooth) * smA : mlv;
          const isMicSrc = state.source === "mic";
          const baseTh = isMicSrc ? MUSIC_LEVEL_ON.mic : MUSIC_LEVEL_ON.system;
          const onTh = Math.max(baseTh.on, isMicSrc ? musicNoiseFloor + 0.045 : 0);
          const offTh = Math.max(baseTh.off, isMicSrc ? musicNoiseFloor + 0.022 : 0);
          const lvlSens = musicLevelSmooth * (sensitivity > 0 ? sensitivity : 1); // P1-7：灵敏度系数只作用于判定，不改底噪学习
          // Stage 22.1：切到 system 源时不再把 mic 底噪清零（auto 模式在「系统外放/手机外放」之间会来回切，
          // 清零会让刚切回 mic 时门限骤降、环境噪声误当音乐；只在 mic 源时学习/使用底噪）
          if (isMicSrc) {
            // 底噪学习（夹在 0.01–0.10）：
            //   ① gate 关着（无声）→ 正常学（快降慢升）；
            //   ② gate 开着但平滑电平连续 ≥4.5s 都低于 on 门限 → 说明这个「音乐」其实只是环境噪声抬起来了（否则早该是歌曲轻声段被 hold 住），
            //      也慢慢把底噪抬上去 → off 门限随之抬过平滑电平 → 门控能正常关掉，不会卡在「噪声当音乐」；
            //      真实歌曲整体高于 on 门限时会不断清零 musicGateLowSince，不会被误学。
            let learn = 0;
            if (!musicGate) { musicGateLowSince = 0; learn = 0.04; }
            else if (lvlSens >= onTh) musicGateLowSince = 0;
            else {
              if (!musicGateLowSince) musicGateLowSince = nowF;
              if (nowF - musicGateLowSince >= 4500) learn = 0.02;
            }
            if (learn > 0) {
              const tgt = Math.min(musicLevelSmooth, musicNoiseFloor > 0 ? musicNoiseFloor + 0.004 : musicLevelSmooth);
              musicNoiseFloor = musicNoiseFloor > 0 ? musicNoiseFloor + (tgt - musicNoiseFloor) * learn : musicLevelSmooth;
              musicNoiseFloor = Math.max(0.01, Math.min(0.10, musicNoiseFloor));
            }
          }
          if (!musicGate) {
            if (lvlSens >= onTh) {
              if (!musicGateRiseAt) musicGateRiseAt = nowF;
              else if (nowF - musicGateRiseAt >= MUSIC_GATE_ON_MS) { musicGate = true; musicGateRiseAt = 0; musicGateFallAt = 0; }
            } else musicGateRiseAt = 0;
          } else {
            if (lvlSens < offTh) {
              if (!musicGateFallAt) musicGateFallAt = nowF;
              else if (nowF - musicGateFallAt >= MUSIC_GATE_OFF_MS) { musicGate = false; musicGateFallAt = 0; musicGateRiseAt = 0; }
            } else musicGateFallAt = 0;
          }
          frameMusicActive = musicGate;
          if (frameMusicActive) lastMusicActiveAt = nowF;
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
        if (state.helperBootTimer) { clearTimeout(state.helperBootTimer); state.helperBootTimer = null; }
        state.status = "error";
        state.error = "helper 启动失败：" + e.message;
        log(state.error);
      });
      c.on("exit", (code, sig) => {
        if (state.helperBootTimer) { clearTimeout(state.helperBootTimer); state.helperBootTimer = null; }
        if (state.child === c) state.child = null;
        if (state.disposed) return;
        log("helper exited", code, sig);
        state.status = "error";
        if (!state.error) state.error = "helper 退出了（code=" + code + " signal=" + sig + "），稍后重试…";
        if (state.restartCount < 5) {
          state.restartCount += 1;
          state.restartTimer = setTimeout(() => { state.restartTimer = null; startHelper(bin); }, 1500);
        }
      });
      try { c.stdin.write("source " + state.desiredSource + "\n"); } catch {}
      log("native helper spawned, pid =", c.pid);
    }

    function bootNative() {
      if (process.platform !== "darwin" && !IS_WIN) {
        state.status = "unsupported";
        state.error = "原生采集目前只支持 macOS 与 Windows；当前系统可用“接入系统音频”回退";
        return;
      }
      state.status = "building";
      ensureHelperBinary()
        .then((info) => {
          if (state.disposed) return;
          state.helper = { mode: info.mode, version: info.version || "", bin: info.bin || HELPER_BIN };
          log("helper selected:", info.mode, info.version || "", "->", info.bin);
          startHelper(info.bin);
        })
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
    /** 把清单里的一条舞段条目规整成运行时结构（文件必须存在，units 过滤并保留姿态向量）。 */
    function makeDanceEntry(c, file, id) {
      let v = 0; try { v = Math.floor(fs.statSync(file).mtimeMs); } catch {}
      const units = Array.isArray(c.units) ? c.units
        .filter((u) => u && Number(u.end) > Number(u.start))
        .map((u) => {
          const o = { start: Number(u.start), end: Number(u.end), energy: Number(u.energy) || 0 };
          if (Array.isArray(u.p0) && u.p0.length) o.p0 = u.p0;
          if (Array.isArray(u.p1) && u.p1.length) o.p1 = u.p1;
          return o;
        }) : [];
      return {
        id,
        title: c.title || id,
        opacity: Number(c.opacity) > 0 ? Number(c.opacity) : 0.16,
        style: c.style ? String(c.style) : "",
        reuse: !!c.reuse, // Stage 19：通用复用片段 —— 放任意歌（兜底舞段）时也能被编进动作池
        file,
        units,
        url: "http://127.0.0.1:" + state.port + "/dance/" + encodeURIComponent(id) + "?v=" + v,
      };
    }
    function loadDances() {
      let manifest = { dances: [], songs: [] };
      const manPath = path.join(DANCE_DIR, "dance.json");
      let hadManifest = false;
      try { manifest = JSON.parse(fs.readFileSync(manPath, "utf8")); hadManifest = true; } catch {}
      // P2-10：旧版 dance.json 原地补 schemaVersion（只加版本号，不改/不丢任何用户自定义字段）
      if (hadManifest && manifest && manifest.schemaVersion !== 1) {
        try {
          const migrated = Object.assign({}, manifest, { schemaVersion: 1 });
          fs.writeFileSync(manPath, JSON.stringify(migrated, null, 2) + "\n");
          manifest = migrated;
          log("dance.json migrated: schemaVersion -> 1（保留原有自定义内容）");
        } catch (e) { log("dance.json 迁移写回失败（内存中按 v1 处理）:", e && e.message); }
      }
      const list = [];
      for (const c of manifest.dances || manifest.clips || []) {
        try {
          const file = c.file ? path.resolve(DANCE_DIR, c.file) : "";
          if (!file || !fs.existsSync(file)) continue;
          const id = String(c.id || path.basename(file));
          let v = 0; try { v = Math.floor(fs.statSync(file).mtimeMs); } catch {}
          list.push(makeDanceEntry(c, file, id));
        } catch (e) { log("dance 加载失败", c && c.id, e && e.message); }
      }
      state.customDances = list.map((d) => ({ id: d.id, title: d.title, style: d.style || "" }));
      state.dancesBuiltin = 0;
      // Stage 17：随插件分发的内置动作库（plugin/assets/dance/*.mp4 + manifest.json）——
      // 新装用户不用手动跑 wcds-dance add，开箱就有全套 AI 真人舞段；用户自己登记的同 id 条目优先。
      try {
        const bManPath = path.join(PLUGIN_ROOT, "assets", "dance", "manifest.json");
        if (fs.existsSync(bManPath)) {
          const bMan = JSON.parse(fs.readFileSync(bManPath, "utf8"));
          for (const b of bMan.dances || []) {
            const id = String(b.id || "");
            if (!id || list.find((x) => x.id === id)) continue;
            const file = path.join(PLUGIN_ROOT, "assets", "dance", id + ".mp4");
            if (!fs.existsSync(file)) continue;
            list.push(makeDanceEntry(b, file, id));
            state.dancesBuiltin += 1;
          }
        }
      } catch (e) { log("内置舞段载入失败", e && e.message); }
      dances = list;
      // 读取设置面板持久化的舞种偏好
      try {
        const prefPath = path.join(DANCE_DIR, "prefs.json");
        const pr = JSON.parse(fs.readFileSync(prefPath, "utf8"));
        if (pr) {
          if (["auto", "hiphop", "ballet", "yongchun", "kpop", "vogue"].includes(pr.stylePref)) stylePref = pr.stylePref;
          if (typeof pr.sensitivity === "number" && isFinite(pr.sensitivity)) sensitivity = Math.round(Math.max(0.5, Math.min(2.0, pr.sensitivity)) * 100) / 100;
          // P2-10：旧版无 schemaVersion 的 prefs 原地补版本号并保留其它字段（升级不丢用户设置）
          if (pr.schemaVersion !== 1) savePrefs();
        }
      } catch {}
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
            mode: s.mode === "section" ? "section" : "song",
            threshold: Number(s.threshold) > 0 ? Number(s.threshold) : 0.72,
            ref, refFrames,
            durationSec: Number(fp.durationSec) > 0 ? Number(fp.durationSec) : refFrames / FP_FPS,
          });
        } catch (e) { log("dance song 加载失败", s && s.id, e && e.message); }
      }
      danceSongs = songsList;
      danceDefault = typeof manifest.default === "string" && manifest.default ? manifest.default : ((manifest.dances || manifest.clips || []).length ? "rotate" : "auto"); // 新装（没有用户 dance.json）默认 auto：按 BPM 自动选舞种
      state.dances = dances.map((d) => ({ id: d.id, title: d.title, opacity: d.opacity, style: d.style, reuse: !!d.reuse, url: d.url, units: d.units }));
      state.danceSongs = danceSongs.map((s) => ({ id: s.id, title: s.title, dance: s.dance, threshold: s.threshold, mode: s.mode }));
      danceSongRuntime.clear();
      activeDanceSong = null; danceSongMisses = 0; fallbackArmed = false; pendingStyle = null; lastStyleSwitchAt = 0; bpmHist = []; jumpCand = null; songBoundaryAt = 0; lastTempoSilentAt = 0;
      danceSongLastPos = {}; activeDanceSongAlign = 0; activeDanceSongAlignAt = 0; activeDanceSongPos0 = 0;
      if (danceActive && !dances.find((d) => d.id === danceActive.dance)) clearDance("reload");
      log("dances loaded:", dances.map((d) => d.id).join(", ") || "(none)",
        "| songs:", danceSongs.map((s) => s.id + "->" + s.dance).join(", ") || "(none)", "from", DANCE_DIR);
    }
    /** 最近 12s 有效 BPM 快照的中位数（不足 ~4s 返回 0）。 */
    function medianBpm() {
      // 换歌后的头 20s 只需要 6 个快照（≈3s）就出中位数，切换更快
      const inBoundary = songBoundaryAt && Date.now() - songBoundaryAt < SONG_BOUNDARY_WINDOW_MS;
      if (bpmHist.length < (inBoundary ? 6 : BPM_HIST_MIN)) return 0;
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
    /** Stage 17/19.4：用户选了「只街舞 / 只芭蕾 / 只跳天下第一好(yongchun)」就直接用它；auto 才按 BPM 中位数判档。 */
    function wantStyle(curStyle) {
      return stylePref !== "auto" ? stylePref : tempoStyle(curStyle);
    }
    function setStylePref(v) {
      if (!["auto", "hiphop", "ballet", "yongchun", "kpop", "vogue"].includes(v)) return;
      if (stylePref === v) return;
      stylePref = v; pendingStyle = null;
      savePrefs();
      log("style pref ->", stylePref);
      // 这是用户手动选的舞种（不是节拍推断），立即换到对应舞种，不用等 3.5s 稳定（客户端仍会等当前这支舞跳到片尾再溶接切入）
      if (v !== "auto" && danceActive && !activeDanceSong) {
        const cur = dances.find((d) => d.id === danceActive.dance);
        if (cur && cur.style !== v) {
          const clip = pickStyleDance(v, cur.id);
          if (clip) { showDanceClip(clip.id, { songId: null, title: "", fallback: true }); lastStyleSwitchAt = Date.now(); }
        }
      }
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
        const want = wantStyle(prev && prev.style);
        const d = pickStyleDance(want, prevId);
        if (d) return d;
        // 舞种还没判定（BPM 未测准）：先保持上一段带 style 的舞段，等 BPM 测准后再切；没有才在带 style 的舞段里轮换
        // Stage 23/24：auto 分档只走 hiphop / ballet，K-pop / Voguing 不参与 auto（只在用户显式选对应舞种时进池），避免节奏未判准时随机冒出
        const styled = dances.filter((x) => x.style === "hiphop" || x.style === "ballet");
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
        reuse: !!(clip && clip.reuse),
        songId: d.songId, songTitle: d.songTitle, fallback: !!d.fallback, since: d.since,
        mode: d.mode || "",
        alignSec: typeof d.alignSec === "number" ? d.alignSec : null,
        durSec: d.durSec || 0,
        paused: typeof d.paused === "boolean" ? d.paused : dancePaused,
      };
    }
    function showDanceClip(danceId, meta) {
      const clip = dances.find((d) => d.id === danceId) || pickFallbackDance(null);
      if (!clip) { clearDance("no-clip"); return; }
      if (danceActive && danceActive.dance === clip.id && danceActive.songId === (meta.songId || null)) return;
      const units = clip.units || [];
      danceActive = {
        dance: clip.id, title: clip.title, url: clip.url, opacity: clip.opacity, units,
        style: clip.style || "",
        songId: meta.songId || null, songTitle: meta.title || "", fallback: !!meta.fallback, since: Date.now(),
        mode: meta.mode || "song",
        alignSec: (typeof meta.alignSec === "number" && isFinite(meta.alignSec)) ? Math.round(meta.alignSec * 1000) / 1000 : null,
        durSec: units.length ? Number(units[units.length - 1].end) || 0 : 0,
      };
      state.danceActive = danceActive;
      lastDanceId = clip.id;
      broadcastEvent("dance", dancePlayPayload(danceActive));
      log("dance PLAY:", clip.id, meta.songId ? "song=" + meta.songId : (meta.fallback ? "fallback" : "manual"),
        clip.style ? "style=" + clip.style : "",
        danceActive.mode === "section" ? "section align=" + danceActive.alignSec + "s" : "");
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
      const posMap = {};
      if (danceSongs.length) {
        win = liveWindow();
        if (win && !win.silent) {
          for (const s of danceSongs) {
            let sc = 0, pos = -1;
            try { const r = bestMatch(win.flat, win.w, s.ref, s.refFrames); sc = r.score; pos = r.pos; } catch { sc = 0; }
            scores[s.id] = Math.round(sc * 1000) / 1000;
            posMap[s.id] = pos;
          }
        }
      }
      state.danceSongScores = scores;
      state.danceSongPos = posMap;
      danceSongLastPos = posMap;
      // 采集停摆（静默时系统 tap 可能不再送帧）也算“没声音”，不然会卡在上一次的状态里
      const stalled = now - state.lastFrameAt > 1500;
      const silent = stalled || !win || win.silent;

      if (activeDanceSong) {
        const s = activeDanceSong;
        const sc = scores[s.id] || 0;
        // Stage 19：片段绑定（mode:"section"）——参考指纹就是那一小段 BGM（如 21s 的《咏春 DJ》），
        // 窗口滑到参考末尾（pos + w ≥ refFrames）说明这段音乐已经放完 → 立刻释放，回到兜底舞段
        const p = posMap[s.id] != null ? posMap[s.id] : -1;
        const atEnd = s.mode === "section" && !silent && p >= 0 && win && (p + win.w) >= s.refFrames - 2;
        // Stage 19.3：片段模式按「时间」兜底收尾 —— 从命中对齐点起，舞蹈视频播到片尾（对齐起点 + 已过时间 ≥ 片段时长）就释放。
        // 否则歌里咏春旋律还在循环/延续时，滑窗总能以 ≥threshold 的分数匹配到参考里别的位置（pos 乱跳、永远到不了末尾），
        // 会一直停在 section 里；客户端的一次性对齐视频播到片尾就定格 → 画面卡住不动。
        const secDur = s.mode === "section" ? (s.durationSec > 0 ? s.durationSec : s.refFrames / FP_FPS) : 0;
        const elapsedSec = s.mode === "section" && activeDanceSongAlignAt > 0 ? (now - activeDanceSongAlignAt) / 1000 : 0;
        const sectionDone = s.mode === "section" && activeDanceSongAlignAt > 0 && (activeDanceSongAlign + elapsedSec) >= secDur - 0.05;
        // 片段模式：匹配位置必须跟着真实时间往前走（每过 1s 窗口起点应前进 15 帧）。pos 乱跳 = 已经在和参考里别的位置/别的歌误配 → 记 miss
        const expPos = s.mode === "section" ? activeDanceSongPos0 + elapsedSec * FP_FPS : -1;
        const offPos = s.mode === "section" && !silent && p >= 0 && Math.abs(p - expPos) > 18;
        if (silent || atEnd || sectionDone || offPos || sc < s.threshold - CUE_STOP_DELTA) danceSongMisses++; else danceSongMisses = 0;
        if (danceSongMisses >= ((atEnd || sectionDone) ? 1 : CUE_STOP_MISS)) {
          const rt = danceSongRuntime.get(s.id) || { hit: 0, cooldownUntil: 0 };
          // 片段模式正常跳完（到片尾/到时间）→ 只冷却 1.5s（歌里旋律循环时下一遍能尽早重新对上）；对其他情况仍用 12s 防抖
          rt.cooldownUntil = now + ((atEnd || sectionDone) && s.mode === "section" ? SECTION_COOLDOWN_MS : CUE_COOLDOWN_MS); rt.hit = 0; rt.lastPos = null; danceSongRuntime.set(s.id, rt);
          log("dance song " + (s.mode === "section" ? "section done" : "lost") + ":", s.id, atEnd ? "(reached end)" : sectionDone ? "(elapsed " + elapsedSec.toFixed(1) + "s)" : offPos ? "(drift pos=" + p + " exp=" + Math.round(expPos) + ")" : "(score drop/silence)");
          activeDanceSong = null; danceSongMisses = 0; fallbackArmed = false;
        }
      } else if (!silent) {
        for (const s of danceSongs) {
          const sc = scores[s.id] || 0;
          let rt = danceSongRuntime.get(s.id);
          if (!rt) { rt = { hit: 0, cooldownUntil: 0, lastPos: null }; danceSongRuntime.set(s.id, rt); }
          if (sc >= s.threshold && now >= rt.cooldownUntil) {
            const p = posMap[s.id];
            if (s.mode === "section") {
              // 位置连续性校验：窗口刚压到片段开头/结尾时可能出现「分数够但 pos 乱跳」的伪对齐；
              // 要求连续两次命中且 pos 正好向前推进一个检测周期（CUE_CHECK_EVERY 帧 = 1s，±5 帧容差）才算数
              const hitAlign = Math.max(0, (p + (win ? win.w : 0) - 1) / FP_FPS);
              const secDurHit = s.durationSec > 0 ? s.durationSec : s.refFrames / FP_FPS;
              if (hitAlign >= secDurHit - 1.5) { rt.hit = 0; rt.lastPos = null; } // 已经贴到片尾（剩不到 1.5s）→ 不值得起跳，等下一遍
              else {
                if (rt.lastPos != null && Math.abs((p - rt.lastPos) - CUE_CHECK_EVERY) <= 5) rt.hit += 1;
                else rt.hit = 1;
                rt.lastPos = p;
              }
            } else {
              rt.hit += 1;
            }
            if (rt.hit >= CUE_HIT_NEEDED) {
              rt.hit = 0; rt.lastPos = null;
              activeDanceSong = s; danceSongMisses = 0; fallbackArmed = false;
              // 对齐位置 = 当前实时窗口最后一帧对应的参考片段位置（秒）：15fps，窗口最后一帧 = ref 第 pos+w-1 帧
              activeDanceSongAlign = s.mode === "section" ? Math.max(0, (p + (win ? win.w : 0) - 1) / FP_FPS) : 0;
              activeDanceSongAlignAt = now;
              activeDanceSongPos0 = s.mode === "section" ? p : 0;
              log("dance song hit:", s.id, "score=" + sc.toFixed(3), s.mode === "section" ? "align=" + activeDanceSongAlign.toFixed(2) + "s" : "");
              break;
            }
          } else { rt.hit = 0; rt.lastPos = null; }
        }
      }

      const musicOn = !stalled && now - lastMusicActiveAt < MUSIC_HOLD_MS;
      // Stage 20：没音乐（暂停/静音/采集停摆）→ 舞蹈淡出定格并保留状态；长时间没音乐才彻底收掉
      if (!musicOn) {
        if (danceActive && !dancePaused) {
          dancePaused = true; dancePauseSince = now;
          broadcastEvent("dance", { type: "pause" });
          log("dance PAUSE (no music)");
        }
        if (dancePaused && now - dancePauseSince >= DANCE_PAUSE_KEEP_MS) {
          dancePaused = false; fallbackArmed = false; pendingStyle = null;
          bpmHist = []; jumpCand = null; songBoundaryAt = 0; lastTempoSilentAt = 0;
          clearDance("silence-long");
        }
        return;
      }
      // 音乐回来：若静音已构成新歌边界（songEpoch 变了，暂停/切歌几乎都会）→ 直接带 restart 淡入（片头/新路线）；否则续播
      if (dancePaused) {
        dancePaused = false;
        if (danceActive) {
          const restart = songEpoch !== sentSongEpoch;
          sentSongEpoch = songEpoch;
          broadcastEvent("dance", { type: "resume", restart });
          log("dance RESUME" + (restart ? " (restart)" : ""));
        }
      }
      // 持续播放中换了歌（BPM 跃迁的无缝连播 / 静音恢复前的边界）→ 单元边界重启编排
      if (danceActive && songEpoch !== sentSongEpoch) {
        sentSongEpoch = songEpoch;
        broadcastEvent("dance", { type: "restart" });
        log("dance RESTART (song boundary)");
      }
      if (activeDanceSong) {
        fallbackArmed = false;
        const same = danceActive && danceActive.dance === activeDanceSong.dance && danceActive.songId === activeDanceSong.id;
        if (!same) {
          let alignSec = null;
          if (activeDanceSong.mode === "section") {
            alignSec = activeDanceSongAlign + Math.max(0, (now - activeDanceSongAlignAt) / 1000);
            alignSec = Math.min(alignSec, activeDanceSong.durationSec || alignSec);
          }
          showDanceClip(activeDanceSong.dance, { songId: activeDanceSong.id, title: activeDanceSong.title, fallback: false, mode: activeDanceSong.mode, alignSec });
        }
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
          const want = wantStyle(cur && cur.style);
          if (want && (!cur || cur.style !== want)) {
            if (!pendingStyle || pendingStyle.style !== want) pendingStyle = { style: want, since: now };
            const inBoundary = songBoundaryAt && now - songBoundaryAt < SONG_BOUNDARY_WINDOW_MS;
            const stable = now - pendingStyle.since >= (inBoundary ? 2000 : STYLE_SWITCH_STABLE_MS);
            const cool = now - lastStyleSwitchAt >= (inBoundary ? 2200 : STYLE_SWITCH_COOLDOWN_MS);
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
        bpmHist = []; jumpCand = null; songBoundaryAt = 0; lastTempoSilentAt = 0; // 停歌 → 历史清空，下一首歌重新按其中位数判舞种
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
    function statusJson(brief) {
      const obj = {
        plugin: PLUGIN_ID,
        ok: state.status === "running",
        status: state.status,
        error: state.error,
        helper: state.helper,
        source: state.source,
        desiredSource: state.desiredSource,
        rms: state.rms,
        musicLevel: state.musicLevel || 0,
        musicActive: frameMusicActive,
        musicSmooth: Math.round(musicLevelSmooth * 1000) / 1000,
        musicNoiseFloor: Math.round(musicNoiseFloor * 1000) / 1000,
        lastFrameAt: state.lastFrameAt,
        port: state.port,
        cues: cues.length,
        cueActive: state.cueActive ? state.cueActive.id : null,
        cueScores: state.cueScores,
        tempo: state.tempo,
        bpmMedian: medianBpm(),
        bpmHistN: bpmHist.length,
        songBoundaryAgoMs: songBoundaryAt ? Date.now() - songBoundaryAt : null,
        stylePref: stylePref,
        sensitivity: sensitivity,
        builtinDances: state.dancesBuiltin || 0,
        customDances: state.customDances || [],
        songList: danceSongs.map((s) => ({ id: s.id, title: s.title, dance: s.dance, mode: s.mode })),
        dances: state.dances,
        danceSongs: state.danceSongs,
        dance: state.danceActive ? Object.assign({}, state.danceActive, { paused: dancePaused }) : null,
        danceSongScores: state.danceSongScores || {},
        danceSongPos: danceSongLastPos || {},
        danceSongAlign: activeDanceSongAlign || 0,
      };
      if (brief) {
        // 轻量轮询用：去掉体积大的清单/单元/匹配明细（dances 带 units 有几百 KB）
        delete obj.dances; delete obj.danceSongs; delete obj.danceSongPos;
        delete obj.danceSongScores; delete obj.cueScores; delete obj.tempo; delete obj.dance;
      }
      return JSON.stringify(obj);
    }

    // ---------- 3. HTTP 服务 ----------
    // P2-11：可视化管理素材用 —— 读取 POST body / 调 wcds-dance.mjs CLI（Electron 需 ELECTRON_RUN_AS_NODE=1）
    function readBody(req, limit) {
      return new Promise((resolve, reject) => {
        const chunks = []; let size = 0;
        req.on("data", (c) => {
          size += c.length;
          if (size > limit) { reject(new Error("文件太大（上限 " + Math.round(limit / 1048576) + "MB）")); try { req.destroy(); } catch {} return; }
          chunks.push(c);
        });
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", reject);
      });
    }
    function sendJson(res, code, obj) {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(obj));
    }
    function decodeHeader(v) { try { return decodeURIComponent(String(v || "")); } catch { return String(v || ""); } }
    function toolEnv() {
      const PATH = IS_WIN ? (process.env.PATH || "") : (process.env.PATH || "/usr/bin:/bin:/usr/sbin:/sbin") + ":/opt/homebrew/bin:/usr/local/bin";
      return Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: "1", PATH });
    }
    function hasFfmpeg() {
      const r = spawnSync("ffmpeg", ["-version"], { env: toolEnv(), timeout: 5000, encoding: "utf8" });
      return !r.error && r.status === 0;
    }
    function runDanceTool(args) {
      const tool = path.join(__dirname, "..", "tools", "wcds-dance.mjs");
      const r = spawnSync(process.execPath, [tool, ...args], { env: toolEnv(), encoding: "utf8", timeout: 240000, maxBuffer: 16 * 1024 * 1024 });
      if (r.error) throw new Error(r.error.message);
      if (r.status !== 0) throw new Error((String(r.stderr || "").trim() || String(r.stdout || "").trim() || ("exit " + r.status)).slice(-500));
      return String(r.stdout || "").trim();
    }

    function handleRequest(req, res) {
      const origin = req.headers.origin || "";
      const allow = originAllowed(origin);
      if (allow && origin) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
      }
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-WCDS-Token, X-Wcds-Name, X-Wcds-Title, X-Wcds-Style, X-Wcds-Mode, X-Wcds-Dance, X-Wcds-Threshold, X-Wcds-Id");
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

      // OpenCode HUD 页面的静态资源（仅 WCDS_HUD_DIR 设置时启用；白名单文件名，避免目录穿越）
      const hudPageReq = HUD_DIR && req.method === "GET" && (url.pathname === "/hud.html" || /^\/hud-v\d+\.html$/.test(url.pathname));
      if (hudPageReq || (HUD_DIR && req.method === "GET" && ["/client.js", "/hud-boot.js"].includes(url.pathname))) {
        try {
          const file = path.join(HUD_DIR, hudPageReq ? "hud.html" : url.pathname.slice(1));
          const data = fs.readFileSync(file);
          const ct = url.pathname.endsWith(".html") ? "text/html; charset=utf-8" : "application/javascript; charset=utf-8";
          res.writeHead(200, { "Content-Type": ct, "Cache-Control": "no-store" });
          res.end(data);
        } catch (e) {
          res.writeHead(404, { "Content-Type": "text/plain" });
          res.end("hud asset not found");
        }
        return;
      }

      // P1-6：动态端口发现 + token 握手（只对白名单页面 Origin 返回；其他网站被 originAllowed/CORS 挡住读不到）
      if (url.pathname === "/handshake") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ plugin: PLUGIN_ID, version: PLUGIN_VERSION, port: state.port, token: state.token }));
        return;
      }
      // P1-6：带 Origin 的页面请求（浏览器脚本/EventSource）必须携带 token；本机 curl/Node（无 Origin）照常可用
      function tokenOk(req2, u) {
        const origin = req2.headers.origin;
        if (!origin) return true;
        return u.searchParams.get("token") === state.token || req2.headers["x-wcds-token"] === state.token;
      }
      if (["/status", "/ctl", "/stream", "/dance/import", "/dance/bind", "/dance/remove"].includes(url.pathname) && !tokenOk(req, url)) {
        res.writeHead(401, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        res.end("unauthorized: missing or stale bridge token");
        return;
      }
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
        res.end(statusJson(url.searchParams.get("brief") === "1"));
        return;
      }
      if (url.pathname === "/ctl") {
        const src = url.searchParams.get("source");
        if (src === "auto" || src === "system" || src === "mic") {
          state.desiredSource = src;
          try { if (state.child && state.child.stdin.writable) state.child.stdin.write("source " + src + "\n"); } catch {}
        }
        if (url.searchParams.get("reload") === "1") { loadCues(); loadDances(); }
        const styleArg = url.searchParams.get("style");
        if (styleArg && ["auto", "hiphop", "ballet", "yongchun", "kpop", "vogue"].includes(styleArg)) setStylePref(styleArg);
        const sensArg = url.searchParams.get("sensitivity");
        if (sensArg != null) {
          setSensitivity(sensArg);
        }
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
        res.end(JSON.stringify({ ok: true, desiredSource: state.desiredSource, stylePref: stylePref, cueActive: state.cueActive ? state.cueActive.id : null, dance: state.danceActive ? state.danceActive.dance : null }));
        return;
      }
      // P2-11：设置面板「导入舞段」—— 视频字节 POST 上来，落到 ~/.dsh/wcds-dance/imports/ 并自动切动作单元、登记进 dance.json
      if (req.method === "POST" && url.pathname === "/dance/import") {
        (async () => {
          try {
            const body = await readBody(req, 120 * 1024 * 1024);
            if (!body.length) throw new Error("没有收到视频数据");
            if (!hasFfmpeg()) throw new Error("本机未安装 ffmpeg，无法切分动作单元（安装：" + (IS_WIN ? "winget install Gyan.FFmpeg" : "brew install ffmpeg") + "；内置 41 段舞段不需要）");
            const title = decodeHeader(req.headers["x-wcds-title"]).trim().slice(0, 60) || "导入舞段";
            let id = decodeHeader(req.headers["x-wcds-id"]).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
            if (!id) id = "user-" + Date.now().toString(36);
            const styleRaw = String(req.headers["x-wcds-style"] || "");
            const style = ["hiphop", "ballet", "kpop", "vogue", "yongchun"].includes(styleRaw) ? styleRaw : "";
            if (dances.find((d) => d.id === id && !(state.customDances || []).find((c) => c.id === id))) id = id + "-" + Date.now().toString(36).slice(-4);
            const dir = path.join(DANCE_DIR, "imports");
            fs.mkdirSync(dir, { recursive: true });
            const file = path.join(dir, id + ".mp4");
            fs.writeFileSync(file, body);
            const args = ["add", "--dir", DANCE_DIR, "--video", file, "--id", id, "--title", title];
            if (style) args.push("--style", style);
            const out = runDanceTool(args);
            loadDances();
            log("dance imported via UI:", id, title, style || "(no style)");
            sendJson(res, 200, { ok: true, id, title, style, message: out.split("\n").filter(Boolean).slice(-2).join(" | ") });
          } catch (e) { sendJson(res, 500, { ok: false, error: String(e && e.message ? e.message : e) }); }
        })();
        return;
      }
      // P2-11：设置面板「绑定歌曲」—— 音频字节 POST 上来，生成指纹并登记到 dance.json
      if (req.method === "POST" && url.pathname === "/dance/bind") {
        (async () => {
          try {
            const body = await readBody(req, 80 * 1024 * 1024);
            if (!body.length) throw new Error("没有收到音频数据");
            if (!hasFfmpeg()) throw new Error("本机未安装 ffmpeg，无法解码歌曲生成指纹（安装：" + (IS_WIN ? "winget install Gyan.FFmpeg" : "brew install ffmpeg") + "）");
            const danceId = String(req.headers["x-wcds-dance"] || "");
            if (!danceId || !dances.find((d) => d.id === danceId)) throw new Error("请选择一个存在的舞段");
            const title = decodeHeader(req.headers["x-wcds-title"]).trim().slice(0, 60) || "导入歌曲";
            const origName = decodeHeader(req.headers["x-wcds-name"]) || "audio.mp3";
            const ext = (path.extname(origName).replace(/[^a-zA-Z0-9.]/g, "").slice(1, 5) || "mp3");
            let id = decodeHeader(req.headers["x-wcds-id"]).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || ("song-" + Date.now().toString(36));
            if (danceSongs.find((x) => x.id === id)) id = id + "-" + Date.now().toString(36).slice(-4);
            const dir = path.join(DANCE_DIR, "song-src");
            fs.mkdirSync(dir, { recursive: true });
            const file = path.join(dir, id + "." + ext);
            fs.writeFileSync(file, body);
            const mode = String(req.headers["x-wcds-mode"] || "song") === "section" ? "section" : "song";
            const args = ["bind", "--dir", DANCE_DIR, "--song", file, "--dance", danceId, "--id", id, "--title", title, "--mode", mode];
            const th = Number(req.headers["x-wcds-threshold"]);
            if (th > 0 && th < 1) args.push("--threshold", String(th));
            const out = runDanceTool(args);
            loadDances();
            log("dance song bound via UI:", id, "->", danceId, mode);
            sendJson(res, 200, { ok: true, id, title, dance: danceId, mode, message: out.split("\n").filter(Boolean)[0] || "" });
          } catch (e) { sendJson(res, 500, { ok: false, error: String(e && e.message ? e.message : e) }); }
        })();
        return;
      }
      // P2-11：移除用户自定义舞段（内置舞段不可删）
      if (req.method === "POST" && url.pathname === "/dance/remove") {
        (async () => {
          try {
            await readBody(req, 4096);
            const id = String(url.searchParams.get("id") || "");
            if (!(state.customDances || []).find((c) => c.id === id)) throw new Error("只能移除自己导入的舞段：" + id);
            const out = runDanceTool(["remove", "--dir", DANCE_DIR, "--id", id]);
            try { const f = path.join(DANCE_DIR, "imports", id + ".mp4"); if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
            loadDances();
            log("dance removed via UI:", id);
            sendJson(res, 200, { ok: true, id, message: out });
          } catch (e) { sendJson(res, 500, { ok: false, error: String(e && e.message ? e.message : e) }); }
        })();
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
          try {
            const p = dancePlayPayload(danceActive);
            // 页面刷新/重连时如果正处在「片段绑定」播放中：按已经过的时间把对齐位置往前推，接着跳到当前应播的位置
            if (p.mode === "section" && p.alignSec != null) {
              const el = Math.max(0, (Date.now() - (danceActive.since || Date.now())) / 1000);
              p.alignSec = Math.round(Math.min(p.alignSec + el, p.durSec || (p.alignSec + el)) * 1000) / 1000;
            }
            res.write("event: dance\ndata: " + JSON.stringify(p) + "\n\n");
          } catch {}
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
      if (activeDanceSong) { activeDanceSong = null; danceSongMisses = 0; activeDanceSongAlign = 0; activeDanceSongAlignAt = 0; activeDanceSongPos0 = 0; }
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