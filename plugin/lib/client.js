/* wing-chun-dance-dynamic-skin — 浏览器半边（手写 bundle，无构建步骤）。
 *
 * 格式对齐 dsh 客户端模块加载器：
 *   window.__ModuleLoader__.load({ id, factory })
 *   factory(require) 返回 module.exports；`react` 从共享模块表里 require 出来。
 *
 * 音频来源优先级：
 *   1) native —— 宿主侧（lib/index.js）起的本机音频桥 http://127.0.0.1:7891/stream（SSE）。
 *      原生 helper 用 Core Audio process tap 抓系统输出、用麦克风抓手机外放，不需要屏幕共享弹窗。
 *      音源可在 自动 / 系统输出 / 麦克风 之间切（GET /ctl?source=...）。
 *   2) live   —— 回退：navigator.mediaDevices.getDisplayMedia({video:true,audio:true}) → AnalyserNode，
 *      需要用户在 Chrome 的共享弹窗里选“整个屏幕 + 分享系统音频”。
 *   3) fake   —— 都没接上时的演示频谱。
 *
 * 视觉：body 上挂一个全屏 canvas（z-index 0，位于 #root 之下），画 64 段对数频谱；
 * 控件：shell.overlay 槽位里的小按钮（频谱开/关、音源切换 / 回退接入、状态提示）。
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
      /* Stage 3 cue：命中歌曲时淡入的全屏视频（在 canvas 之上、#root 之下） */
      "#wcds-video { position: fixed; inset: 0; width: 100vw; height: 100vh; object-fit: cover; z-index: 0; pointer-events: none; opacity: 0; transition: opacity .6s ease; background: transparent; display: block; }",
      /* Stage 4：随歌换节奏的跳舞层（淡在背景里，插在 canvas 之前 → 频谱柱画在它上面；透明度由 JS 逐帧驱动） */
      "#wcds-dance { position: fixed; inset: 0; width: 100vw; height: 100vh; object-fit: cover; z-index: 0; pointer-events: none; opacity: 0; background: transparent; display: block; filter: saturate(.85) brightness(.92); }",
      ".wcds-controls { position: fixed; right: 16px; bottom: 16px; z-index: 60; display: flex; gap: 8px; align-items: center; pointer-events: auto; font: 500 12px/1.2 var(--dsw-font-family, system-ui, sans-serif); }",
      ".wcds-btn { padding: 6px 10px; border-radius: 999px; border: 1px solid rgba(127,127,127,.35); background: rgba(127,127,127,.14); color: inherit; cursor: pointer; }",
      ".wcds-btn:hover { background: rgba(127,127,127,.26); }",
      ".wcds-tip { position: fixed; right: 16px; bottom: 48px; z-index: 60; max-width: 340px; padding: 6px 10px; border-radius: 8px; background: rgba(0,0,0,.72); color: #fff; font: 12px/1.4 var(--dsw-font-family, system-ui, sans-serif); pointer-events: none; }"
    ].join("\n");

    // ---------------- 状态 ----------------
    var S = {
      skinOn: true,
      mode: "fake", // 'fake' | 'native' | 'live'
      es: null,            // native EventSource
      nativeReady: false,
      nativeBands: null,
      nativeSrc: "system",
      desiredSource: "auto", // 'auto' | 'system' | 'mic'
      video: null,         // cue 视频元素（懒创建）
      cueId: null,
      cue: null,
      // Stage 4：随歌换节奏的跳舞层
      dances: [],          // [{ id, title, bpm, opacity, url }]（来自 /status）
      tempo: null,         // 最新节拍快照 { bpm, conf, active, energy, nextBeatInMs, at }
      danceEl: null,       // <video id="wcds-dance">
      danceClipId: null,
      danceRate: 1,
      danceVisible: false,
      danceOpacity: 0,
      danceBaseOpacity: 0.32,
      danceSeekAt: 0,
      danceFadeTimer: 0,
      dancePlayTryAt: 0,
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

    // ---------------- 原生音频桥（宿主 lib/index.js 提供的 127.0.0.1:7891） ----------------
    var NATIVE_BASE = "http://127.0.0.1:7891";

    function startNative() {
      if (S.es || typeof EventSource === "undefined") return;
      try {
        var es = new EventSource(NATIVE_BASE + "/stream");
        S.es = es;
        es.onopen = function () {
          S.nativeReady = true;
          // 同步宿主记录的音源选择（刷新页面后按钮显示不至于和实际不一致）
          try {
            fetch(NATIVE_BASE + "/status").then(function (r) { return r.json(); }).then(function (j) {
              if (j && j.desiredSource && j.desiredSource !== S.desiredSource) {
                S.desiredSource = j.desiredSource;
                bump();
              }
              S.dances = (j && Array.isArray(j.dances)) ? j.dances : [];
              if (j && j.tempo && j.tempo.bpm > 0) S.tempo = j.tempo;
              updateDance();
            }).catch(function () {});
          } catch (e) {}
          bump();
        };
        es.onmessage = function (ev) {
          var f;
          try { f = JSON.parse(ev.data); } catch (e) { return; }
          if (!f || !f.bands || f.bands.length !== BANDS) return;
          S.nativeBands = f.bands;
          S.nativeSrc = f.src || "system";
          S.nativeReady = true;
          S.mode = "native";
        };
        es.onerror = function () {
          // EventSource 会自己重连；这里只把状态退回去
          if (S.nativeReady) bump();
          S.nativeReady = false;
          if (S.mode === "native") S.mode = "fake";
        };
        es.addEventListener("cue", function (ev) {
          var d;
          try { d = JSON.parse(ev.data); } catch (e) { return; }
          if (!d) return;
          if (d.type === "start") showCue(d);
          else if (d.type === "stop") hideCue();
        });
        es.addEventListener("tempo", function (ev) {
          var d;
          try { d = JSON.parse(ev.data); } catch (e) { return; }
          if (!d || typeof d.bpm !== "number") return;
          S.tempo = d;
          updateDance();
        });
      } catch (e) {}
    }

    function stopNative() {
      if (S.es) { try { S.es.close(); } catch (e) {} S.es = null; }
      S.nativeReady = false;
      S.nativeBands = null;
      if (S.mode === "native") S.mode = "fake";
      if (S.video) { try { S.video.pause(); } catch (e) {} S.video.style.opacity = "0"; }
      S.cue = null; S.cueId = null;
      S.tempo = null;
      hideDance();
      if (S.danceEl) { try { S.danceEl.pause(); } catch (e) {} S.danceOpacity = 0; S.danceEl.style.opacity = "0"; S.danceClipId = null; }
    }

    // ---------------- Stage 3：cue（歌 → 跳舞视频） ----------------
    function ensureCueVideo() {
      if (S.video) return S.video;
      var v = document.createElement("video");
      v.id = "wcds-video";
      v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
      v.setAttribute("muted", "");
      v.setAttribute("aria-hidden", "true");
      document.body.insertBefore(v, S.canvas ? S.canvas.nextSibling : document.body.firstChild);
      S.video = v;
      return v;
    }

    function showCue(d) {
      hideDance(); // 命中歌曲的专属 cue 优先于通用跳舞层
      if (!d.video) { setStatus("识别到《" + (d.title || d.id) + "》，但这条 cue 没有配视频"); return; }
      var v = ensureCueVideo();
      if (S.cueId !== d.id || v.src !== d.video) {
        v.src = d.video;
        S.cueId = d.id;
      }
      try { v.currentTime = 0; } catch (e) {}
      v.style.opacity = "1";
      try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      S.cue = d;
      setStatus("🎬 识别到《" + (d.title || d.id) + "》→ 播放跳舞视频");
      bump();
    }

    function hideCue() {
      S.cue = null;
      S.cueId = null;
      var v = S.video;
      if (!v) return;
      v.style.opacity = "0";
      setTimeout(function () {
        if (S.video === v && v.style.opacity === "0") { try { v.pause(); } catch (e) {} }
      }, 700);
      bump();
    }

    // ---------------- Stage 4：随歌换节奏的跳舞层 ----------------
    var DANCE_MIN_CONF = 0.45;   // 节拍置信度低于这个值不显示跳舞层
    var DANCE_RATE_MIN = 0.7, DANCE_RATE_MAX = 1.45;

    function ensureDanceVideo() {
      if (S.danceEl) return S.danceEl;
      var v = document.createElement("video");
      v.id = "wcds-dance";
      v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
      v.setAttribute("muted", ""); v.setAttribute("aria-hidden", "true");
      v.preload = "auto";
      // 插在 canvas 之前：频谱柱画在跳舞视频之上，页面 UI 又在频谱之上
      document.body.insertBefore(v, S.canvas || document.body.firstChild);
      S.danceEl = v;
      return v;
    }

    /** 按实时 BPM 选最合适的舞段：优先离得近的，再用播放速度把节奏对齐（限幅 0.7~1.45 倍）。 */
    function pickDanceClip(bpm) {
      var best = null;
      for (var i = 0; i < S.dances.length; i++) {
        var c = S.dances[i];
        if (!c || !c.url || !(c.bpm > 0)) continue;
        var rate = Math.max(DANCE_RATE_MIN, Math.min(DANCE_RATE_MAX, bpm / c.bpm));
        var err = Math.abs(Math.log((c.bpm * rate) / bpm));
        if (!best || err < best.err) best = { clip: c, rate: rate, err: err };
      }
      return best;
    }

    /** 把舞蹈视频的拍点相位对齐到实时音乐的拍点。hard=true 直接跳到目标位置；否则偏差大且过了冷却才微调。 */
    function alignDancePhase(v, clip, d, hard) {
      try {
        if (!d || !(d.bpm > 0) || !isFinite(v.duration) || v.duration <= 0) return;
        var now = Date.now();
        if (!hard && now - S.danceSeekAt < 3000) return;
        var period = 60000 / d.bpm;
        var since = period - d.nextBeatInMs + (now - d.at); // 距上一拍过去了多久（ms）
        var liveFrac = (((since % period) + period) % period) / period;
        var clipBeatSec = 60 / clip.bpm; // 视频自身一拍的秒数
        var curBeats = v.currentTime / clipBeatSec;
        var curFrac = curBeats - Math.floor(curBeats);
        var err = liveFrac - curFrac;
        if (err > 0.5) err -= 1; else if (err < -0.5) err += 1;
        if (!hard && Math.abs(err) < 0.22) return;
        var target = v.currentTime + err * clipBeatSec;
        if (target < 0) target += v.duration; else if (target >= v.duration) target -= v.duration;
        v.currentTime = target;
        S.danceSeekAt = now;
      } catch (e) {}
    }

    function hideDance() {
      S.danceVisible = false;
      // 兜底：窗口在后台/被遮挡时 rAF 会被暂停，透明度淡出不会推进 → 用定时器确保最终隐掉并暂停
      if (S.danceFadeTimer) return;
      S.danceFadeTimer = setTimeout(function () {
        S.danceFadeTimer = 0;
        if (S.danceVisible || !S.danceEl) return;
        S.danceOpacity = 0;
        S.danceEl.style.opacity = "0";
        try { S.danceEl.pause(); } catch (e) {}
      }, 900);
    }

    function updateDance() {
      var d = S.tempo;
      var want = !!d && d.active && d.conf >= DANCE_MIN_CONF && d.bpm > 0 &&
        S.skinOn && !S.cue && S.mode === "native" && S.dances.length > 0;
      if (!want) { hideDance(); return; }
      var pick = pickDanceClip(d.bpm);
      if (!pick) { hideDance(); return; }
      var v = ensureDanceVideo();
      var clip = pick.clip;
      S.danceBaseOpacity = clip.opacity > 0 ? clip.opacity : 0.32;
      if (S.danceClipId !== clip.id) {
        S.danceClipId = clip.id;
        S.danceRate = pick.rate;
        S.danceVisible = true;
        S.danceSeekAt = 0;
        v.src = clip.url;
        v.onloadeddata = function () {
          if (S.danceClipId !== clip.id || !S.danceVisible) return;
          try { v.playbackRate = S.danceRate; } catch (e) {}
          alignDancePhase(v, clip, S.tempo, true);
          try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
        };
      } else {
        if (Math.abs(pick.rate - S.danceRate) > 0.015) {
          S.danceRate = pick.rate;
          try { v.playbackRate = pick.rate; } catch (e) {}
          alignDancePhase(v, clip, d, false);
        }
        if (!S.danceVisible) {
          S.danceVisible = true;
          try { v.playbackRate = S.danceRate; } catch (e) {}
          alignDancePhase(v, clip, d, true);
          try { var p2 = v.play(); if (p2 && p2.catch) p2.catch(function () {}); } catch (e) {}
        } else {
          alignDancePhase(v, clip, d, false);
        }
      }
    }

    function sourceLabel(v) {
      return v === "system" ? "系统输出" : v === "mic" ? "麦克风" : "自动";
    }

    function setNativeSource(src) {
      S.desiredSource = src;
      try {
        fetch(NATIVE_BASE + "/ctl?source=" + encodeURIComponent(src)).catch(function () {});
      } catch (e) {}
      setStatus("音源切到：" + sourceLabel(src) + (src === "mic" ? "（手机外放请把手机靠近电脑）" : ""));
      bump();
    }

    function cycleNativeSource() {
      var order = ["auto", "system", "mic"];
      var i = order.indexOf(S.desiredSource);
      setNativeSource(order[(i + 1) % order.length]);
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

      // Stage 4：跳舞层透明度（淡淡地在背景里 + 随拍点轻微脉动；用 JS 逐帧驱动，不用 CSS transition）
      if (S.danceEl) {
        var dTarget = 0;
        if (S.danceVisible && S.skinOn) {
          dTarget = S.danceBaseOpacity;
          var td = S.tempo;
          if (td && td.bpm > 0 && td.active) {
            var dPeriod = 60000 / td.bpm;
            var lastBeat = td.at - (dPeriod - td.nextBeatInMs);
            var dPh = (((Date.now() - lastBeat) % dPeriod) + dPeriod) % dPeriod;
            dTarget *= 0.8 + 0.5 * Math.exp(-dPh / 150);
          }
        }
        S.danceOpacity += (dTarget - S.danceOpacity) * 0.18;
        if (S.danceOpacity < 0.004 && !S.danceVisible) S.danceOpacity = 0;
        S.danceEl.style.opacity = S.danceOpacity.toFixed(3);
        if (S.danceOpacity === 0 && !S.danceVisible && !S.danceEl.paused) { try { S.danceEl.pause(); } catch (e) {} }
        // 窗口在后台时 Chromium 可能把视频暂停；回到前台后 rAF 恢复，这里顺手把它拉起来
        if (S.danceVisible && S.danceEl.paused && Date.now() - S.dancePlayTryAt > 500) {
          S.dancePlayTryAt = Date.now();
          try { var pr = S.danceEl.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
        }
      }

      if (!S.skinOn) return;

      if (S.mode === "native" && S.nativeBands) {
        for (var k = 0; k < BANDS; k++) {
          var tv = Math.max(0, Math.min(1, S.nativeBands[k] || 0));
          S.bands[k] += (tv - S.bands[k]) * 0.6;
        }
      } else if (S.mode === "live") liveBands(); else fakeBands(now);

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
      startNative();
      if (!S.raf) S.raf = requestAnimationFrame(paint);
    }

    function unmount() {
      if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
      stopNative();
      stopLive();
      if (S.statusTimer) { clearTimeout(S.statusTimer); S.statusTimer = 0; }
      if (S.video && S.video.parentNode) S.video.parentNode.removeChild(S.video);
      S.video = null; S.cue = null; S.cueId = null;
      if (S.danceFadeTimer) { clearTimeout(S.danceFadeTimer); S.danceFadeTimer = 0; }
      if (S.danceEl && S.danceEl.parentNode) S.danceEl.parentNode.removeChild(S.danceEl);
      S.danceEl = null; S.danceClipId = null; S.danceVisible = false; S.danceOpacity = 0;
      S.tempo = null; S.dances = [];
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
      var nativeOn = S.nativeReady || S.mode === "native";
      var srcBtn = h("button", {
        className: "wcds-btn",
        type: "button",
        title: "点击切换音源：自动 → 系统输出 → 麦克风（手机外放）",
        onClick: cycleNativeSource
      }, "🎚 音源：" + sourceLabel(S.desiredSource) + (nativeOn ? " · " + (S.nativeSrc === "mic" ? "🎤" : "🔊") : ""));
      var fallbackBtn = nativeOn ? null : h("button", {
        className: "wcds-btn",
        type: "button",
        title: "原生采集不可用时的回退：用浏览器的屏幕共享抓系统音频（会弹 Chrome 共享弹窗）",
        onClick: startLive
      }, S.mode === "live" ? "🎧 断开系统音频" : "🎧 接入系统音频（共享）");
      return h(React.Fragment, null,
        h("div", { className: "wcds-controls" },
          h("button", {
            className: "wcds-btn",
            type: "button",
            onClick: function () { S.skinOn = !S.skinOn; bump(); }
          }, S.skinOn ? "🎵 频谱：开" : "🎵 频谱：关"),
          srcBtn,
          fallbackBtn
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