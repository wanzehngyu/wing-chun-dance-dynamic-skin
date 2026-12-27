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
 *        GET /stream            → SSE，每来一帧推一条 data: <json>
 *        GET /status            → 当前状态 JSON（helper 是否在跑、采样源、rms、错误信息）
 *        GET /ctl?source=auto|system|mic → 切换音源（转成 helper stdin 的 "source xxx"）
 *   3. 插件卸载时（ctx.effect 的 disposer）关服务、杀 helper。
 *
 * 目前只在 macOS 上启用（Windows 需要另写 WASAPI loopback helper）。
 */
import { spawn, execFile } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN_ID = "wing-chun-dance-dynamic-skin";
const DEFAULT_PORT = 7891;
const MAX_PORT_TRIES = 10;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, "..");
const HELPER_DIR = path.join(PLUGIN_ROOT, "native", "macos");
const HELPER_SRC = path.join(HELPER_DIR, "wcds-audio.swift");
const HELPER_BIN = path.join(HELPER_DIR, "bin", "wcds-audio");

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
    };
    /** SSE 客户端集合 */
    const clients = new Set();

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
          broadcast(line);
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

    // ---------- 2. SSE 广播 ----------
    function sseWrite(res, line) {
      try { res.write("data: " + line + "\n\n"); } catch {}
    }
    function broadcast(line) {
      for (const res of clients) sseWrite(res, line);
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
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ ok: true, desiredSource: state.desiredSource }));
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
        bootNative();
      });
    }

    listenOn(DEFAULT_PORT, 0);

    // ---------- 4. 清理 ----------
    return () => {
      state.disposed = true;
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