import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/dance/manifest.json"), "utf8"));

test("package.json 基础元数据完整", () => {
  assert.equal(pkg.name, "wing-chun-dance-dynamic-skin");
  assert.ok(pkg.version);
  assert.equal(pkg.license, "MIT");
  assert.ok(pkg.author);
  assert.ok(pkg.description);
  for (const f of ["lib/index.js", "lib/client.js", "lib/fp.js", "lib/tempo.js", "lib/moves.json", "native/macos/prebuilt/wcds-audio", "native/win32/prebuilt/wcds-audio.exe", "assets/dance/manifest.json", "cordis.patch.yml"]) {
    assert.ok(pkg.files.includes(f), "files missing: " + f);
  }
});

test("内置舞库：manifest 每条都有对应视频文件和合法动作单元", () => {
  assert.ok(Array.isArray(manifest.dances) && manifest.dances.length >= 41);
  for (const d of manifest.dances) {
    const file = path.join(ROOT, "assets/dance", d.id + ".mp4");
    assert.ok(fs.existsSync(file), "missing video: " + file);
    assert.ok(fs.statSync(file).size > 50_000, "tiny video: " + d.id);
    assert.ok(Array.isArray(d.units) && d.units.length >= 2, "units missing: " + d.id);
    let prevEnd = -1;
    for (const u of d.units) {
      assert.ok(typeof u.start === "number" && typeof u.end === "number" && u.end > u.start, "bad unit " + d.id);
      assert.ok(u.start >= prevEnd - 1e-6, "unit overlap " + d.id);
      prevEnd = u.end;
    }
  }
});

test("随包原生 helper 存在且可自检（macOS）", { skip: process.platform !== "darwin" }, () => {
  const bin = path.join(ROOT, "native/macos/prebuilt/wcds-audio");
  assert.ok(fs.existsSync(bin));
  const r = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 5000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /wcds-audio 1/);
  const lipo = spawnSync("lipo", ["-archs", bin], { encoding: "utf8" });
  if (lipo.status === 0) {
    assert.match(lipo.stdout, /arm64/);
    assert.match(lipo.stdout, /x86_64/);
  }
});

test("随包原生 helper 存在且可自检（Windows）", { skip: process.platform !== "win32" }, () => {
  const bin = path.join(ROOT, "native/win32/prebuilt/wcds-audio.exe");
  assert.ok(fs.existsSync(bin));
  const r = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 8000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /wcds-audio 1/);
  const head = Buffer.alloc(2);
  const fd = fs.openSync(bin, "r");
  fs.readSync(fd, head, 0, 2, 0);
  fs.closeSync(fd);
  assert.equal(head.toString("latin1"), "MZ", "应该是 Windows PE 可执行文件");
});
