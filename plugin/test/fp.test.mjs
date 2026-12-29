import test from "node:test";
import assert from "node:assert/strict";
import {
  BANDS, DIMS, FP_FPS,
  featureFromBands, buildFingerprint, decodeFingerprint, bestMatch,
  bandFramesFromPcm, featureFromU8,
} from "../lib/fp.js";

function patternBands(shift = 0) {
  const b = new Float64Array(BANDS);
  for (let i = 6; i < 40; i++) {
    const center = 12 + shift;
    b[i] = Math.exp(-((i - center) ** 2) / 30);
  }
  return b;
}

test("featureFromBands: 静音/平直频谱返回 null，结构频谱返回单位向量", () => {
  assert.equal(featureFromBands(new Array(BANDS).fill(0)), null);
  assert.equal(featureFromBands(new Array(BANDS).fill(0.5)), null);
  const f = featureFromBands(patternBands());
  assert.ok(f instanceof Float32Array);
  assert.equal(f.length, DIMS);
  let n2 = 0; for (const v of f) n2 += v * v;
  assert.ok(Math.abs(n2 - 1) < 1e-4, "L2 norm should be 1");
});

test("指纹编解码：同一段音频自匹配得分≈1，位置正确", () => {
  const frames = [];
  for (let t = 0; t < 150; t++) {
    const b = patternBands(Math.round(4 * Math.sin(t / 6)));
    const u8 = new Uint8Array(BANDS);
    for (let i = 0; i < BANDS; i++) u8[i] = Math.round(Math.max(0, Math.min(1, b[i])) * 255);
    frames.push(u8);
  }
  const fp = buildFingerprint(frames);
  assert.equal(fp.fps, FP_FPS);
  assert.equal(fp.dims, DIMS);
  assert.equal(fp.frames, 75);
  const ref = decodeFingerprint(fp);
  const refFrames = ref.length / DIMS;
  assert.equal(refFrames, 75);
  const w = 20;
  const live = new Float32Array(w * DIMS);
  live.set(ref.subarray((30 * DIMS), (30 + w) * DIMS));
  const r = bestMatch(live, w, ref, refFrames);
  assert.equal(r.pos, 30);
  assert.ok(r.score > 0.999, "self-match score=" + r.score);
});

test("bestMatch：窗口太短或参考太短时返回 0/-1", () => {
  assert.deepEqual(bestMatch(new Float32Array(0), 5, new Float32Array(0), 0), { score: 0, pos: -1 });
  const ref = new Float32Array(30 * DIMS);
  assert.deepEqual(bestMatch(new Float32Array(10 * DIMS), 10, ref, 30), { score: 0, pos: -1 });
});

test("bandFramesFromPcm：正弦波只点亮对应频段，静音全灭", () => {
  const sr = 48000, len = sr * 2;
  const pcm = new Float32Array(len);
  for (let i = 0; i < len; i++) pcm[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / sr);
  const { frames, fps } = bandFramesFromPcm(pcm, sr);
  assert.equal(fps, 30);
  assert.ok(frames.length > 20);
  let peak = -1, peakI = -1;
  for (let i = 0; i < BANDS; i++) if (frames[10][i] > peak) { peak = frames[10][i]; peakI = i; }
  // 1kHz 落在 log 分段 30Hz-16kHz 的第 ~39 段附近
  assert.ok(peakI >= 34 && peakI <= 45, "peak band=" + peakI);
  assert.ok(peak > 120, "peak value=" + peak);
  assert.equal(featureFromU8(new Uint8Array(BANDS)), null);
});
