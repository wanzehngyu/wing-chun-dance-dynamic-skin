/* wing-chun-dance-dynamic-skin — 浏览器半边（手写 bundle，无构建步骤）。
 *
 * 格式对齐 dsh 客户端模块加载器：
 *   window.__ModuleLoader__.load({ id, factory })
 *   factory(require) 返回 module.exports；`react` 从共享模块表里 require 出来。
 *
 * Stage 1（本文件现状）：
 *   - 在 body 上挂一个全屏 canvas（z-index 0，位于 #root 之下），用假数据画 64 段频谱；
 *   - 在 shell.overlay 槽位注册两个小按钮：开/关频谱、"接入系统音频"；
 *   - "接入系统音频" 走 navigator.mediaDevices.getDisplayMedia({video:true,audio:true})
 *     → AnalyserNode → 64 个对数频段（纯前端验证路径，不依赖原生代码）。
 */
window.__ModuleLoader__.load({
  id: "wing-chun-dance-dynamic-skin",
  factory: function (require) {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    var React = require("react");
    var h = React.createElement;

    var PLUGIN_ID = "wing-chun-dance-dynamic-skin";
    var BANDS = 64;
    var STYLE_ID = "wcds-style";
    var CANVAS_ID = "wcds-canvas";
    var BODY_CLASS = "dsh-wcds-on";

    var CSS = [
      /* 让主题的底色变透明，好让 body 层级的 canvas 透出来（和社区壁纸插件同一招） */
      "body." + BODY_CLASS + ", body." + BODY_CLASS + " #root, body." + BODY_CLASS + " #root * { --dsw-alias-bg-base: transparent !important; }",
      /* #root 抬到 canvas 之上 */
      "#root { position: relative; z-index: 1; }",
      "#" + CANVAS_ID + " { position: fixed; inset: 0; width: 100vw; height: 100vh; z-index: 0; pointer-events: none; display: block; }",
      ".wcds-controls { position: fixed; right: 16px; bottom: 16px; z-index: 60; display: flex; gap: 8px; align-items: center; pointer-events: auto; font: 500 12px/1.2 var(--dsw-font-family, system-ui, sans-serif); }",
      ".wcds-btn { padding: 6px 10px; border-radius: 999px; border: 1px solid rgba(127,127,127,.35); background: rgba(127,127,127,.14); color: inherit; cursor: pointer; }",
      ".wcds-btn:hover { background: rgba(127,127,127,.26); }",
      ".wcds-tip { position: fixed; right: 16px; bottom: 48px; z-index: 60; max-width: 340px; padding: 6px 10px; border-radius: 8px; background: rgba(0,0,0,.72); color: #fff; font: 12px/1.4 var(--dsw-font-family, system-ui, sans-serif); pointer-events: none; }"
    ].join("\n");

    // ---------------- 状态 ----------------
    var S = {
      skinOn: true,
      mode: "fake", // 'fake' | 'live'
      status: "",
      statusTimer: 0,
      audioCtx: null,
      analyser: null,
      freq: null,
      stream: null,
      bands: new Float32Array(BANDS),
      raf: 0,
      canvas: null,
      ctx2d: null,
      listeners: []
    };
    function bump() {
      for (var i = 0; i < S.listeners.length; i++) S.listeners[i]();
    }
    function setStatus(msg) {
      S.status = msg || "";
      if (S.statusTimer) { clearTimeout(S.statusTimer); S.statusTimer = 0; }
      if (msg) {
        S.statusTimer = setTimeout(function () { S.status = ""; S.statusTimer = 0; bump(); }, 6000);
      }
      bump();
    }

    // ---------------- 假数据：先让画面动起来 ----------------
    var T0 = performance.now();
    function fakeBands(now) {
      var t = (now - T0) / 1000;
      var beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.9)), 8); // ~114 BPM 的“鼓点”
      for (var i = 0; i < BANDS; i++) {
        var x = i / (BANDS - 1);
        var base = Math.pow(1 - x, 1.6) * (0.45 + 0.25 * Math.sin(t * 1.3 + i * 0.21));
        var wobble = 0.18 * Math.sin(t * (2.1 + x * 3.3) + i * 0.7);
        var noise = 0.10 * Math.sin(t * 9.7 + i * 12.9898) * Math.sin(t * 3.1 + i * 4.1414);
        var target = Math.max(0.02, Math.min(1, base + wobble + noise + beat * Math.pow(1 - x, 3) * 0.55));
        S.bands[i] += (target - S.bands[i]) * 0.28;
      }
    }

    // ---------------- 真实音频：getDisplayMedia -> AnalyserNode -> 对数频段 ----------------
    var F_LO = 30, F_HI = 16000;
    function liveBands() {
      if (!S.analyser || !S.freq) return;
      S.analyser.getByteFrequencyData(S.freq);
      var n = S.freq.length;
      var nyq = (S.audioCtx ? S.audioCtx.sampleRate : 48000) / 2;
      for (var i = 0; i < BANDS; i++) {
        var f0 = F_LO * Math.pow(F_HI / F_LO, i / BANDS);
        var f1 = F_LO * Math.pow(F_HI / F_LO, (i + 1) / BANDS);
        var b0 = Math.max(1, Math.floor((f0 / nyq) * n));
        var b1 = Math.min(n - 1, Math.max(b0, Math.floor((f1 / nyq) * n)));
        var sum = 0;
        for (var b = b0; b <= b1; b++) sum += S.freq[b];
        var v = sum / (b1 - b0 + 1) / 255;
        S.bands[i] += (v - S.bands[i]) * 0.5;
      }
    }

    function stopLive() {
      var had = S.mode === "live" || !!S.stream;
      S.mode = "fake";
      try { if (S.stream) S.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      try { if (S.audioCtx && S.audioCtx.close) S.audioCtx.close(); } catch (e) {}
      S.stream = null;
      S.audioCtx = null;
      S.analyser = null;
      S.freq = null;
      if (had) setStatus("已断开系统音频，回到演示频谱");
    }

    function startLive() {
      if (S.mode === "live") { stopLive(); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        setStatus("当前载体不支持 getDisplayMedia（换 Chrome/Edge，或等 Stage 2 的原生采集）");
        return;
      }
      setStatus("请在弹窗里选“整个屏幕”，并勾选“分享系统音频 / Share audio”…");
      navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then(function (stream) {
        var at = stream.getAudioTracks();
        if (!at.length) {
          stream.getTracks().forEach(function (t) { t.stop(); });
          setStatus("没拿到音频轨：弹窗里要勾选“分享音频 / 系统音频”");
          return;
        }
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { stream.getTracks().forEach(function (t) { t.stop(); }); setStatus("没有 AudioContext"); return; }
        var actx = new AC();
        var ready = actx.state === "suspended" ? actx.resume() : Promise.resolve();
        ready.then(function () {
          var src = actx.createMediaStreamSource(new MediaStream(at));
          var analyser = actx.createAnalyser();
          analyser.fftSize = 2048;
          analyser.smoothingTimeConstant = 0.75;
          analyser.minDecibels = -85;
          analyser.maxDecibels = -15;
          src.connect(analyser);
          S.audioCtx = actx;
          S.analyser = analyser;
          S.freq = new Uint8Array(analyser.frequencyBinCount);
          S.stream = stream;
          S.mode = "live";
          stream.getTracks().forEach(function (t) { t.addEventListener("ended", function () { if (S.mode === "live") stopLive(); }); });
          setStatus("已接入系统音频（正在实时采集）");
        });
      }).catch(function (e) {
        setStatus("接入失败：" + (e && e.message ? e.message : String(e)));
      });
    }

    // ---------------- 绘制 ----------------
    function paint(now) {
      S.raf = requestAnimationFrame(paint);
      var c = S.canvas, ctx = S.ctx2d;
      if (!c || !ctx) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var cw = Math.floor(window.innerWidth * dpr), chh = Math.floor(window.innerHeight * dpr);
      if (c.width !== cw || c.height !== chh) { c.width = cw; c.height = chh; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var W = window.innerWidth, H = window.innerHeight;
      ctx.clearRect(0, 0, W, H);
      if (!S.skinOn) return;

      if (S.mode === "live") liveBands(); else fakeBands(now);

      var dark = document.body.hasAttribute("data-ds-dark-theme") || document.documentElement.hasAttribute("data-ds-dark-theme");
      var grad = ctx.createLinearGradient(0, H, 0, H * 0.34);
      if (dark) {
        grad.addColorStop(0, "rgba(34,211,238,0.90)");
        grad.addColorStop(0.55, "rgba(99,102,241,0.80)");
        grad.addColorStop(1, "rgba(217,70,239,0.70)");
      } else {
        grad.addColorStop(0, "rgba(14,165,233,0.55)");
        grad.addColorStop(0.55, "rgba(79,70,229,0.42)");
        grad.addColorStop(1, "rgba(192,38,211,0.36)");
      }
      ctx.fillStyle = grad;

      var gap = Math.max(1.5, W * 0.0018);
      var bw = (W - gap * (BANDS + 1)) / BANDS;
      var maxH = H * 0.62;
      for (var i = 0; i < BANDS; i++) {
        var v = Math.max(0, Math.min(1, S.bands[i]));
        var bh = Math.max(2, v * v * maxH + v * 6);
        var x = gap + i * (bw + gap);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, H - bh, bw, bh, Math.min(bw / 2, 4));
        else ctx.rect(x, H - bh, bw, bh);
        ctx.fill();
      }
    }

    // ---------------- DOM 挂载 ----------------
    function mount() {
      if (!document.getElementById(STYLE_ID)) {
        var st = document.createElement("style");
        st.id = STYLE_ID;
        st.textContent = CSS;
        document.head.appendChild(st);
      }
      if (!S.canvas) {
        var c = document.createElement("canvas");
        c.id = CANVAS_ID;
        c.setAttribute("aria-hidden", "true");
        document.body.insertBefore(c, document.body.firstChild);
        S.canvas = c;
        S.ctx2d = c.getContext("2d");
      }
      document.body.classList.add(BODY_CLASS);
      if (!S.raf) S.raf = requestAnimationFrame(paint);
    }

    function unmount() {
      if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
      stopLive();
      if (S.statusTimer) { clearTimeout(S.statusTimer); S.statusTimer = 0; }
      if (S.canvas && S.canvas.parentNode) S.canvas.parentNode.removeChild(S.canvas);
      S.canvas = null;
      S.ctx2d = null;
      var st = document.getElementById(STYLE_ID);
      if (st) st.remove();
      document.body.classList.remove(BODY_CLASS);
      S.listeners = [];
    }

    // ---------------- 浮层控件（shell.overlay 槽位） ----------------
    function Controls() {
      var pair = React.useState(0);
      var force = pair[1];
      React.useEffect(function () {
        var fn = function () { force(function (n) { return n + 1; }); };
        S.listeners.push(fn);
        return function () {
          var i = S.listeners.indexOf(fn);
          if (i >= 0) S.listeners.splice(i, 1);
        };
      }, []);
      return h(React.Fragment, null,
        h("div", { className: "wcds-controls" },
          h("button", {
            className: "wcds-btn",
            type: "button",
            onClick: function () { S.skinOn = !S.skinOn; bump(); }
          }, S.skinOn ? "🎵 频谱：开" : "🎵 频谱：关"),
          h("button", {
            className: "wcds-btn",
            type: "button",
            onClick: startLive
          }, S.mode === "live" ? "🎧 断开系统音频" : "🎧 接入系统音频")
        ),
        S.status ? h("div", { className: "wcds-tip" }, S.status) : null
      );
    }

    // ---------------- 插件入口 ----------------
    function apply(ctx) {
      ctx.inject(["slots"], function (scope) {
        mount();
        var dispose = scope.slots.inject("shell.overlay", function () {
          return scope.slots.register({ name: "shell.overlay", id: "wcdsControls" }, Controls);
        });
        return function () {
          try { dispose(); } catch (e) {}
          unmount();
        };
      });
    }

    exports.apply = apply;
    exports.inject = ["slots"];
    exports.name = PLUGIN_ID;
    return module.exports;
  }
});