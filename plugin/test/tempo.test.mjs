import test from "node:test";
import assert from "node:assert/strict";
import { createTempoTracker, BANDS } from "../lib/tempo.js";

function clickFrame(tSec, beatPhaseSec, periodSec = 0.5) {
  const bands = new Array(BANDS).fill(0.02);
  const phase = ((tSec % periodSec) + periodSec) % periodSec;
  const pulse = phase < (1 / 30) * 1.1; // 每拍在 onset 处给一帧低频脉冲
  if (pulse) {
    for (let i = 0; i < 10; i++) bands[i] = 0.95;
  }
  return { t: 1000 + tSec, rms: pulse ? 0.4 : 0.03, bands };
}

test("节拍估计：120 BPM 合成点击序列输出接近 120 且置信度足够", () => {
  let fakeNow = 100000;
  const tr = createTempoTracker({ every: 15, clock: () => fakeNow, isActive: (rms) => rms >= 0.008 });
  const snaps = [];
  const fps = 30;
  for (let i = 0; i < fps * 12; i++) {
    const t = i / fps;
    fakeNow = 100000 + t * 1000;
    const s = tr.push(clickFrame(t, 0, 0.5));
    if (s) snaps.push(s);
  }
  assert.ok(snaps.length >= 15, "snapshots=" + snaps.length);
  const last = snaps[snaps.length - 1];
  assert.equal(last.active, true);
  assert.ok(last.bpm >= 112 && last.bpm <= 128, "bpm=" + last.bpm);
  assert.ok(last.conf >= 0.3, "conf=" + last.conf);
});

test("静音输入：不报 active", () => {
  let fakeNow = 0;
  const tr = createTempoTracker({ every: 15, clock: () => fakeNow, isActive: () => false });
  let last = null;
  for (let i = 0; i < 30 * 4; i++) {
    fakeNow = i * 33.3;
    last = tr.push({ t: 100 + i / 30, rms: 0, bands: new Array(BANDS).fill(0) }) || last;
  }
  assert.ok(last);
  assert.equal(last.active, false);
});
