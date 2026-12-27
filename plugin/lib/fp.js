/**
 * fp.js —— 音频指纹（cue 用）的共享数学实现（纯 JS，无依赖）。
 *
 * 和 Swift helper（native/macos/wcds-audio.swift）用同一套 64 段对数频段算法：
 *   - 2048 点 FFT + Hann 窗，帧步进 sr/30
 *   - 64 个对数频段 30Hz–16kHz，段内幅度均值 → dB → 映射到 0..1（-70dB→0，-10dB→1）
 *
 * 指纹特征（匹配用的“形状”）：
 *   - 时间降采样：每 2 帧取 1 帧（30fps → 15fps）
 *   - 频段降采样：相邻两段取均值（64 → 32 维），减去帧内均值后 L2 归一化 → 单位向量
 *   - 匹配得分 = 两个单位向量窗口的平均余弦相似度（只看频谱形状，不看绝对音量）
 */
export const FP_VERSION = 1;
export const N = 2048;
export const BANDS = 64;
export const SRC_FPS = 30;
export const FP_FPS = 15;
export const DIMS = 32;

let _hann = null;
function hann() {
  if (_hann) return _hann;
  _hann = new Float32Array(N);
  for (let i = 0; i < N; i++) _hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)); // 与 vDSP_hann_window 一致（周期/对称近似）
  return _hann;
}

/** 原地 radix-2 FFT（长度必须是 2 的幂）。 */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const vr = re[b] * cr - im[b] * ci;
        const vi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - vr; im[b] = im[a] - vi;
        re[a] += vr; im[a] += vi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

function bandRanges(sr) {
  const nyq = sr / 2;
  const out = [];
  for (let i = 0; i < BANDS; i++) {
    const f0 = 30 * Math.pow(16000 / 30, i / BANDS);
    const f1 = 30 * Math.pow(16000 / 30, (i + 1) / BANDS);
    const b0 = Math.max(1, Math.floor((f0 / nyq) * (N / 2)));
    const b1 = Math.min(N / 2 - 1, Math.max(b0, Math.floor((f1 / nyq) * (N / 2))));
    out.push([b0, b1]);
  }
  return out;
}

/**
 * PCM（Float32，单声道）→ 每帧 64 个 uint8 频段值（0..255 对应 0..1）。
 * @returns {{frames: Uint8Array[], fps: number}}
 */
export function bandFramesFromPcm(pcm, sr = 48000) {
  const win = hann();
  const hop = Math.max(1, Math.round(sr / SRC_FPS));
  const ranges = bandRanges(sr);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const frames = [];
  for (let start = 0; start + N <= pcm.length; start += hop) {
    for (let i = 0; i < N; i++) { re[i] = pcm[start + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const u8 = new Uint8Array(BANDS);
    for (let b = 0; b < BANDS; b++) {
      const [b0, b1] = ranges[b];
      let sum = 0;
      for (let k = b0; k <= b1; k++) sum += Math.hypot(re[k], im[k]);
      const amp = sum / (b1 - b0 + 1) / (N / 2);
      const db = 20 * Math.log10(Math.max(amp, 1e-8));
      const v = Math.min(1, Math.max(0, (db + 70) / 60));
      u8[b] = Math.round(v * 255);
    }
    frames.push(u8);
  }
  return { frames, fps: SRC_FPS };
}

/** 64 段 uint8 → 32 维去均值单位向量（Float32Array）。静音帧返回 null。 */
export function featureFromU8(u8) {
  const f = new Float64Array(DIMS);
  let sum = 0;
  for (let j = 0; j < DIMS; j++) {
    const v = (u8[2 * j] + u8[2 * j + 1]) / 510;
    f[j] = v; sum += v;
  }
  const mean = sum / DIMS;
  let norm2 = 0;
  for (let j = 0; j < DIMS; j++) { f[j] -= mean; norm2 += f[j] * f[j]; }
  if (norm2 < 1e-6) return null; // 全平（静音/纯噪底）没有形状可言
  const inv = 1 / Math.sqrt(norm2);
  const out = new Float32Array(DIMS);
  for (let j = 0; j < DIMS; j++) out[j] = f[j] * inv;
  return out;
}

/** 在线帧（0..1 浮点 bands）→ 32 维单位向量。 */
export function featureFromBands(bands) {
  const u8 = new Uint8Array(BANDS);
  for (let i = 0; i < BANDS; i++) {
    const v = Math.max(0, Math.min(1, bands[i] || 0));
    u8[i] = Math.round(v * 255);
  }
  return featureFromU8(u8);
}

/**
 * frames(Uint8 数组, 30fps) → 指纹特征（15fps，int8 量化后的 base64）。
 * 返回 { fps: FP_FPS, dims: DIMS, frames: n, feat: base64 }
 */
export function buildFingerprint(bandFrames, sr = 48000) {
  // 低频段（<300Hz，如底鼓/贝斯）最容易被设备/压缩改变：匹配时去掉前 2 维（band 0..3）
  const feats = [];
  for (let i = 0; i < bandFrames.length; i += 2) {
    const f = featureFromU8(bandFrames[i]);
    feats.push(f);
  }
  // 用连续有效特征帧（中间静音帧保留零向量占位，匹配时窗口里不贡献负分）
  const buf = new Int8Array(feats.length * DIMS);
  for (let t = 0; t < feats.length; t++) {
    const f = feats[t];
    if (!f) continue;
    for (let j = 0; j < DIMS; j++) {
      let q = Math.round(f[j] * 127);
      if (q > 127) q = 127; if (q < -127) q = -127;
      buf[t * DIMS + j] = q;
    }
  }
  return { fps: FP_FPS, dims: DIMS, frames: feats.length, feat: Buffer.from(buf.buffer).toString("base64") };
}

/** 把指纹 JSON 的 feat(base64 int8) 解成 Float32Array（unit vectors），并返回帧数。 */
export function decodeFingerprint(fp) {
  const raw = Buffer.from(fp.feat, "base64");
  const i8 = new Int8Array(raw.buffer, raw.byteOffset, raw.length); // 注意：必须按有符号 int8 读，Buffer 下标是无符号的
  const n = Math.floor(raw.length / DIMS);
  const out = new Float32Array(n * DIMS);
  for (let t = 0; t < n; t++) {
    let norm2 = 0;
    for (let j = 0; j < DIMS; j++) {
      const v = i8[t * DIMS + j] / 127;
      out[t * DIMS + j] = v; norm2 += v * v;
    }
    if (norm2 > 1e-6) {
      const inv = 1 / Math.sqrt(norm2);
      for (let j = 0; j < DIMS; j++) out[t * DIMS + j] *= inv;
    }
  }
  return out;
}

/**
 * 在参考指纹 ref（Float32Array，帧数 refFrames）里滑动寻找 live（w 帧 × DIMS 的 Float32Array）的最佳对齐。
 * 返回 { score, pos }，score 为平均余弦相似度（-1..1）。
 */
export function bestMatch(live, w, ref, refFrames) {
  if (w < 12 || refFrames < w || live.length < w * DIMS) return { score: 0, pos: -1 };
  let bestSum = -Infinity, bestPos = -1;
  const liveOff = (t) => t * DIMS;
  for (let p = 0; p <= refFrames - w; p++) {
    const refOff = p * DIMS;
    let s = 0;
    let aborted = false;
    for (let t = 0; t < w; t++) {
      const a = liveOff(t), b = refOff + t * DIMS;
      let d = 0;
      for (let k = 0; k < DIMS; k++) d += live[a + k] * ref[b + k];
      s += d;
      // 剩下每帧最多再贡献 +1，已经追不上当前最优就早退
      if (s + (w - 1 - t) <= bestSum) { aborted = true; break; }
    }
    if (!aborted && s > bestSum) { bestSum = s; bestPos = p; }
  }
  return { score: bestPos >= 0 ? bestSum / w : 0, pos: bestPos };
}