/**
 * tempo.js —— 实时节拍（BPM）与拍点相位估计（Stage 4「随歌换节奏的跳舞层」用，纯 JS，无依赖）。
 *
 * 输入：原生 helper 的 30Hz 帧 { t(秒或毫秒), rms, bands[64] }（bands 是 0..1 的 64 段对数频段幅度）。
 * 处理：
 *   1. onset：低频加权的正向谱通量 onset[i] = Σ max(0, bands[i]-prev[i]) · exp(-i/12)（底鼓/贝斯主导拍点，
 *      削弱反拍 hi-hat 的干扰）。
 *   2. 把最近 6.5s 的 onset 序列重采样到 60Hz 均匀网格，去均值 + Hann 窗。
 *   3. BPM 搜索（60..180）：score(bpm) = |Σ x[n] e^{-i2π f n}| · 对数正态先验（中心 112 BPM）；
 *      若「一半速度」也有 >=50% 的周期强度（onset 强弱交替，最强峰是 8 分音符的 tatum），折回真正的拍速。
 *   4. 置信度 conf = (bestScore - medianScore) / bestScore（0..1）。
 *   5. 相位：拿最近 3.5s 的 onset 做拍点网格扫描（找偏移 p 使 p+k·period 上 onset 之和最大）→ nextBeatInMs。
 *   6. 平滑：EMA(0.7/0.3)；偏离超过 12% 连续 2 次（换歌/换节奏）直接切过去。
 *
 * 用法：
 *   const tr = createTempoTracker({ isActive: (rms) => rms >= 0.008 });
 *   const snap = tr.push(frame);   // 每 every(=15) 帧返回一次快照，其余返回 null
 *   // snap = { bpm, conf, active, energy, nextBeatInMs, at }
 */
export const BANDS = 64;
export const FS = 60;                          // onset 包络重采样率
const HIST_SEC = 6.5;
const WIN = Math.round(FS * HIST_SEC);         // 390 个采样
const MIN_BPM = 60, MAX_BPM = 180, BPM_STEP = 0.5;
const PRIOR_CENTER = 112, PRIOR_SIGMA = 0.30;

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function hannWin() {
  const w = new Float64Array(WIN);
  for (let i = 0; i < WIN; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1));
  return w;
}
const HANN = hannWin();

/** 频率 f(Hz) 上的周期强度 |Σ x[n] e^{-i2π f n / FS}| */
function magAt(x, f) {
  const w = (2 * Math.PI * f) / FS;
  let re = 0, im = 0;
  for (let n = 0; n < WIN; n++) {
    const ph = w * n;
    re += x[n] * Math.cos(ph);
    im -= x[n] * Math.sin(ph);
  }
  return Math.hypot(re, im);
}

export function createTempoTracker(opts = {}) {
  const every = opts.every || 15;
  const clock = opts.clock || (() => Date.now());
  const isActive = opts.isActive || ((rms) => rms >= 0.008);
  const activeThreshold = opts.activeThreshold || 0; // 可选：能量阈值（默认走 isActive(rms)）

  let prevBands = null;
  // 低频加权的谱通量权重：越靠低频段权重越大（底鼓/贝斯主导拍点，削弱反拍 hi-hat 的干扰）
  const BAND_W = new Float64Array(BANDS);
  for (let i = 0; i < BANDS; i++) BAND_W[i] = Math.exp(-i / 12);
  let samples = [];              // { t(ms), o(onset) }
  let energy = 0;                // rms 的 EMA
  let count = 0;
  let emaBpm = 0;
  let jump = 0;
  let lastSnap = { bpm: 0, conf: 0, active: false, energy: 0, nextBeatInMs: 0, at: 0 };

  function frameTimeMs(frame) {
    const t = Number(frame.t);
    if (isFinite(t) && t > 0) return t > 1e12 ? t : t * 1000; // helper 给的是秒（如 1700000000.123）
    return clock();
  }

  /** 算当前帧的 onset strength，并更新能量 EMA 和历史。 */
  function push(frame) {
    const t = frameTimeMs(frame);
    const rms = Number(frame.rms) || 0;
    // 峰值保持式能量（0.93/帧 慢衰减）：系统 tap 偶尔会一阵一阵地送帧，用普通 EMA 会让 active 闪断
    energy = Math.max(rms, energy * 0.93);
    const active = isActive(rms);

    const bands = frame.bands || [];
    const cur = new Float64Array(BANDS);
    for (let i = 0; i < BANDS; i++) cur[i] = clamp01(Number(bands[i]) || 0);
    let flux = 0;
    if (prevBands) {
      for (let i = 0; i < BANDS; i++) {
        const d = cur[i] - prevBands[i];
        if (d > 0) flux += d * BAND_W[i];
      }
    }
    prevBands = cur;
    samples.push({ t, o: flux });
    // 只留最近 (HIST_SEC + 2s) 的数据
    const keepAfter = t - (HIST_SEC + 2) * 1000;
    while (samples.length > 2 && samples[0].t < keepAfter) samples.shift();

    count += 1;
    if (count < every) return null;
    count = 0;
    return estimate(t);
  }

  function estimate(tEnd) {
    const nowMs = clock();
    const step = 1000 / FS;
    const tStart = tEnd - (WIN - 1) * step;

    // 线性插值重采样到 60Hz 网格
    const raw = new Float64Array(WIN);
    let lo = 0, hi = samples.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (samples[mid].t < tStart) lo = mid + 1; else hi = mid; }
    let j = Math.max(0, lo - 1);
    for (let n = 0; n < WIN; n++) {
      const t = tStart + n * step;
      while (j + 1 < samples.length && samples[j + 1].t <= t) j++;
      const a = samples[j];
      const b = samples[Math.min(j + 1, samples.length - 1)];
      if (t <= a.t) raw[n] = a.o;
      else if (b.t <= a.t) raw[n] = a.o;
      else raw[n] = a.o + (b.o - a.o) * Math.min(1, (t - a.t) / (b.t - a.t));
    }

    // 去均值 + 加窗；同时算方差（判断是不是平得像静音）
    let mean = 0;
    for (let n = 0; n < WIN; n++) mean += raw[n];
    mean /= WIN;
    let varSum = 0;
    const x = new Float64Array(WIN);
    for (let n = 0; n < WIN; n++) {
      const d = raw[n] - mean;
      varSum += d * d;
      x[n] = d * HANN[n];
    }
    const energyActive = activeThreshold > 0 ? energy >= activeThreshold : isActive(energy);
    const base = () => ({
      bpm: Math.round(emaBpm * 10) / 10,
      conf: 0,
      active: energyActive,
      energy: Math.round(energy * 10000) / 10000,
      nextBeatInMs: 0,
      at: nowMs,
    });
    const spanMs = samples[samples.length - 1].t - samples[0].t;
    if (varSum / WIN < 1e-7 || spanMs < 2200) {
      lastSnap = base();
      return lastSnap;
    }

    // 节拍梳状搜索（带 2x/3x 谐波 + 115BPM 对数正态先验）
    let bestBpm = 0, bestScore = -1;
    const scores = [];
    for (let bpm = MIN_BPM; bpm <= MAX_BPM + 1e-9; bpm += BPM_STEP) {
      const f = bpm / 60;
      // 只用基频周期强度（加 2x 谐波会把 150+BPM 的歌误判成半速），乘 115BPM 先验
      let s = magAt(x, f);
      const lp = Math.log(bpm / PRIOR_CENTER) / PRIOR_SIGMA;
      s *= Math.exp(-0.5 * lp * lp);
      scores.push(s);
      if (s > bestScore) { bestScore = s; bestBpm = bpm; }
    }
    scores.sort((a, b) => a - b);
    const median = scores[scores.length >> 1];
    let conf = bestScore > 0 ? (bestScore - median) / bestScore : 0;
    conf = Math.max(0, Math.min(1, conf));

    // 倍频消歧：如果「一半速度」也有 >=50% 的周期强度（说明 onset 是强弱交替，最强峰其实是 8 分音符
    // 的 tatum），就折回真正的拍速（如 160→80、180→90）。慢歌不会被当成倍速。
    let b = bestBpm;
    if (b / 2 >= 78) {
      const e1 = magAt(x, b / 60);
      const eHalf = magAt(x, b / 120);
      if (eHalf >= 0.5 * e1) b = b / 2;
    }
    // 平滑 / 换歌快切
    if (emaBpm <= 0) {
      emaBpm = b; jump = 0;
    } else {
      const rel = Math.abs(Math.log(b / emaBpm));
      if (rel > 0.12) {
        jump += 1;
        if (jump >= 2) { emaBpm = b; jump = 0; }
      } else {
        jump = 0;
        emaBpm = emaBpm * 0.7 + b * 0.3;
      }
    }

    // 相位：拿最近 ~3.5s 的 onset 包络做「拍点网格扫描」——在 [0, period) 里找偏移 p，
    // 使拍点网格 p + k·period 上的 onset 之和最大（对反拍 hi-hat 稳健，不会被半拍峰值带偏）。
    const period = 60000 / emaBpm;
    const spanN = Math.min(WIN - 1, Math.round(3.5 * FS));
    const n0 = WIN - spanN;
    const tRef = tStart + n0 * step; // 扫描区间起点（ms）
    // 局部去均值，避免把正偏置当拍点
    let locMean = 0;
    for (let n = n0; n < WIN; n++) locMean += raw[n];
    locMean /= spanN;
    const onsetAt = (tMs) => {
      const u = (tMs - tRef) / step;
      if (u < 0 || u > spanN - 1) return 0;
      const i = Math.floor(u), a = u - i;
      const v0 = raw[n0 + i] - locMean;
      const v1 = raw[n0 + Math.min(spanN - 1, i + 1)] - locMean;
      return Math.max(0, v0 * (1 - a) + v1 * a);
    };
    const phaseStep = 5;
    let bestPhase = 0, bestPhaseScore = -1;
    for (let p = 0; p < period; p += phaseStep) {
      let sc = 0;
      // 只扫落在 [tRef, tEnd] 里的拍点（tEnd 是 epoch 毫秒，必须从 k0 起跳，不能从 p 一路加过去）
      const k0 = Math.max(0, Math.ceil((tRef - p) / period - 1e-9));
      for (let tb = p + k0 * period; tb <= tEnd + 1e-6; tb += period) sc += onsetAt(tb);
      if (sc > bestPhaseScore) { bestPhaseScore = sc; bestPhase = p; }
    }
    // 绝对时间轴上的下一拍（相对 nowMs）
    let nextAbs = bestPhase + Math.ceil((nowMs - bestPhase) / period) * period;
    let nextBeatInMs = nextAbs - nowMs;
    if (nextBeatInMs < 0) nextBeatInMs += period;
    if (nextBeatInMs >= period) nextBeatInMs -= period;

    lastSnap = {
      bpm: Math.round(emaBpm * 10) / 10,
      conf: Math.round(conf * 1000) / 1000,
      active: energyActive,
      energy: Math.round(energy * 10000) / 10000,
      nextBeatInMs: Math.round(nextBeatInMs),
      at: nowMs,
    };
    return lastSnap;
  }

  return {
    push,
    get last() { return lastSnap; },
  };
}