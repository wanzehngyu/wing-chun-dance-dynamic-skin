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
      "#wcds-dance { position: fixed; inset: 0; width: 100vw; height: 100vh; object-fit: cover; z-index: 0; pointer-events: none; opacity: 0; background: transparent; display: block; filter: saturate(.8) brightness(1.04); }",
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
      // Stage 5：歌 → 舞段 的跳舞层（事件驱动：宿主 event: dance {type:"play"|"stop"}）
      dances: [],          // [{ id, title, opacity, url }]（来自 /status）
      tempo: null,         // 最新节拍快照 { bpm, conf, active, energy, nextBeatInMs, at }（只用来做拍点脉动）
      danceCurrent: null,  // 当前应展示的舞段 { id, title, url, opacity, songId, songTitle, fallback }
      danceEl: null,       // <video id="wcds-dance">
      danceClipId: null,
      danceVisible: false,
      danceOpacity: 0,
      danceBaseOpacity: 0.16,
      danceFadeTimer: 0,
      dancePlayTryAt: 0,
      danceSeq: null,      // 动作单元编排状态：{ clipId, units, tier, queue, lastUnit, unit, rate, pass }
      danceTicker: 0,      // 后台定时器（rAF 停摆时接管跳舞层淡入淡出/换段）
      lastPaintAt: 0,      // 上次 rAF paint 的时间戳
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
              S.danceCurrent = (j && j.dance && j.dance.url) ? {
                id: j.dance.dance, title: j.dance.title, url: j.dance.url, opacity: j.dance.opacity,
                units: j.dance.units || [],
                songId: j.dance.songId, songTitle: j.dance.songTitle, fallback: j.dance.fallback
              } : null;
              syncDance();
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
          S.tempo = d; // 只用于拍点脉动
        });
        es.addEventListener("dance", function (ev) {
          var d;
          try { d = JSON.parse(ev.data); } catch (e) { return; }
          if (!d) return;
          if (d.type === "play" && d.url) {
            S.danceCurrent = d;
            if (d.songId && d.songId !== "manual") {
              setStatus("🎵 识别到《" + (d.songTitle || d.songId) + "》→ 背景舞步换成「" + (d.title || d.id) + "」");
            }
          } else if (d.type === "stop") {
            S.danceCurrent = null;
          }
          syncDance();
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
      S.danceCurrent = null;
      S.danceSeq = null;
      syncDance();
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
      S.cue = d;
      syncDance(); // 全屏专属 cue 优先：跳舞层先淡出让位
      if (!d.video) { setStatus("识别到《" + (d.title || d.id) + "》，但这条 cue 没有配视频"); return; }
      var v = ensureCueVideo();
      if (S.cueId !== d.id || v.src !== d.video) {
        v.src = d.video;
        S.cueId = d.id;
      }
      try { v.currentTime = 0; } catch (e) {}
      v.style.opacity = "1";
      try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      setStatus("🎬 识别到《" + (d.title || d.id) + "》→ 播放跳舞视频");
      bump();
    }

    function hideCue() {
      S.cue = null;
      S.cueId = null;
      syncDance(); // 专属 cue 结束，若还有跳舞层要放就接回来
      var v = S.video;
      if (!v) return;
      v.style.opacity = "0";
      setTimeout(function () {
        if (S.video === v && v.style.opacity === "0") { try { v.pause(); } catch (e) {} }
      }, 700);
      bump();
    }

    // ---------------- Stage 5：歌 → 舞段的跳舞层（淡在频谱柱后面） ----------------
    function ensureDanceVideo() {
      if (S.danceEl) return S.danceEl;
      var v = document.createElement("video");
      v.id = "wcds-dance";
      v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
      v.setAttribute("muted", ""); v.setAttribute("aria-hidden", "true");
      v.preload = "auto";
      // 动作单元边界检查挂到 timeupdate 上，不依赖 rAF（窗口失焦/后台时 rAF 会被节流）
      v.addEventListener("timeupdate", function () { seqTick(); });
      // 插在 canvas 之前：频谱柱画在跳舞视频之上，页面 UI 又在频谱之上
      document.body.insertBefore(v, S.canvas || document.body.firstChild);
      S.danceEl = v;
      return v;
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

    // ---- 跳舞编排（Stage 6 打磨）：一个舞段视频切成若干「动作单元」，按歌曲气质选单元、洗牌轮播 ----
    // 激烈的歌（BPM 快）→ 只挑运动量大的动作单元 + 播放略快（最多 1.3x）；舒缓的歌 → 只挑安静的单元 + 略慢；
    // 每一轮牌堆洗牌、轮与轮之间左右镜像，同一首歌尽量不连续重复同一动作。没有 units 的老素材就退回整段循环。
    function songTier() {
      var t = S.tempo;
      if (!t || !t.active || !(t.conf >= 0.45) || !(t.bpm > 0)) return "mid";
      if (t.bpm >= 120) return "high";
      if (t.bpm <= 100) return "low";
      return "mid";
    }
    function songRate() {
      var t = S.tempo;
      if (!t || !t.active || !(t.conf >= 0.45) || !(t.bpm > 0)) return 1;
      return Math.max(0.82, Math.min(1.3, t.bpm / 118));
    }
    function shuffledDeck(units, tier, lastUnit) {
      var all = [];
      for (var i = 0; i < units.length; i++) all.push(i);
      var pick = all;
      if (units.length >= 3) {
        if (tier === "high") pick = all.filter(function (i) { return units[i].energy >= 0.45; });
        else if (tier === "low") pick = all.filter(function (i) { return units[i].energy <= 0.6; });
        if (pick.length < 2) pick = all;
      }
      pick = pick.slice();
      for (var j = pick.length - 1; j > 0; j--) { var k = Math.floor(Math.random() * (j + 1)); var tmp = pick[j]; pick[j] = pick[k]; pick[k] = tmp; }
      if (pick.length > 1 && pick[0] === lastUnit) { var sw = pick[0]; pick[0] = pick[1]; pick[1] = sw; }
      return pick;
    }
    function startDanceSeq(d) {
      var v = ensureDanceVideo();
      S.danceSeq = { clipId: d.id, units: d.units, tier: null, queue: [], lastUnit: -1, unit: null, rate: 1, pass: 0 };
      v.loop = false;
      advanceDanceUnit(true);
    }
    function advanceDanceUnit(reset) {
      var v = S.danceEl, seq = S.danceSeq;
      if (!v || !seq || !seq.units || !seq.units.length) return;
      var tier = songTier();
      if (reset || tier !== seq.tier || !seq.queue.length) {
        seq.tier = tier;
        seq.queue = shuffledDeck(seq.units, tier, seq.lastUnit);
        seq.pass += 1;
      }
      var idx = seq.queue.shift();
      if (idx === undefined || !seq.units[idx]) return;
      var u = seq.units[idx];
      seq.lastUnit = idx; seq.unit = u; seq.rate = songRate();
      try { v.currentTime = u.start; } catch (e) {}
      try { v.playbackRate = seq.rate; } catch (e) {}
      try { v.style.transform = (seq.pass % 2 === 0) ? "scaleX(-1)" : ""; } catch (e) {}
      if (v.paused) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    }
    function seqTick() {
      var seq = S.danceSeq, v = S.danceEl;
      if (!seq || !seq.unit || !v || !S.danceVisible || S.cue || v.readyState < 2) return;
      if (v.ended || v.currentTime >= seq.unit.end - 0.03) advanceDanceUnit(false);
    }
    function onDanceLoaded(clipId) {
      var d = S.danceCurrent, v = S.danceEl;
      if (!v || !d || S.danceClipId !== clipId || S.cue || !S.skinOn) return;
      if (d.units && d.units.length > 1) {
        startDanceSeq(d);
      } else {
        S.danceSeq = null;
        v.loop = true;
        try { v.playbackRate = 1; v.style.transform = ""; } catch (e) {}
        if (d.units && d.units.length === 1) { try { v.currentTime = d.units[0].start; } catch (e) {} }
        try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      }
    }

    // 跳舞层每帧/每 tick 要做的事：透明度渐变（不做拍点脉动/闪烁，只在显示/隐藏时淡入淡出）、
    // 拉起被后台节流暂停的视频、检查动作单元边界换段。rAF 与后台 setInterval 共用同一份逻辑。
    function danceTick() {
      var v = S.danceEl;
      if (!v) return;
      var dTarget = (S.danceVisible && S.skinOn) ? S.danceBaseOpacity : 0;
      var step = S._tickByTimer ? 0.35 : 0.12; // 后台定时器频率低，每 tick 多走一点，淡入淡出耗时仍≈0.5s
      S.danceOpacity += (dTarget - S.danceOpacity) * step;
      if (Math.abs(dTarget - S.danceOpacity) < 0.004) S.danceOpacity = dTarget;
      v.style.opacity = S.danceOpacity.toFixed(3);
      if (S.danceOpacity === 0 && !S.danceVisible && !v.paused) { try { v.pause(); } catch (e) {} }
      // 窗口在后台时 Chromium 可能把视频暂停；这里周期性把它拉起来
      if (S.danceVisible && v.paused && Date.now() - S.dancePlayTryAt > 500) {
        S.dancePlayTryAt = Date.now();
        try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
      }
      // 动作单元播完 → 跳到编排好的下一个单元（按当前歌曲气质选的动作，洗牌轮播）
      seqTick();
    }
    function startDanceTicker() {
      if (S.danceTicker) return;
      S.danceTicker = setInterval(function () {
        // rAF 正常在跑时以 rAF 为准；只有 rAF 停摆（窗口被遮挡/后台）才由定时器接管
        if (Date.now() - S.lastPaintAt < 200) return;
        S._tickByTimer = true;
        try { danceTick(); } catch (e) {}
        S._tickByTimer = false;
      }, 150);
    }
    function stopDanceTicker() {
      if (S.danceTicker) { clearInterval(S.danceTicker); S.danceTicker = 0; }
    }

    /** 根据「当前舞段 + 开关 + 是否有专属 cue」决定跳舞层是显示还是淡出；换歌（换舞段）时切换视频源。 */
    function syncDance() {
      var d = S.danceCurrent;
      var want = !!(d && d.url && S.skinOn && !S.cue);
      if (!want) { hideDance(); return; }
      var v = ensureDanceVideo();
      S.danceBaseOpacity = d.opacity > 0 ? d.opacity : 0.16;
      if (S.danceClipId !== d.id) {
        S.danceClipId = d.id;
        S.danceSeq = null;
        var clipId = d.id;
        v.onloadeddata = function () { onDanceLoaded(clipId); };
        v.src = d.url;
        S.danceVisible = true;
      } else {
        S.danceVisible = true;
        if (v.readyState >= 2) {
          if (d.units && d.units.length > 1) {
            if (!S.danceSeq || S.danceSeq.clipId !== d.id) startDanceSeq(d);
            else if (v.paused) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
          } else if (v.paused) {
            try { var p2 = v.play(); if (p2 && p2.catch) p2.catch(function () {}); } catch (e) {}
          }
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

      S.lastPaintAt = Date.now();
      danceTick();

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
      try { window.__WCDS__ = S; } catch (e) {} // 调试用：可在 DevTools 里看跳舞层状态
      startDanceTicker();
      startNative();
      if (!S.raf) S.raf = requestAnimationFrame(paint);
    }

    function unmount() {
      stopDanceTicker();
      if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
      stopNative();
      stopLive();
      if (S.statusTimer) { clearTimeout(S.statusTimer); S.statusTimer = 0; }
      if (S.video && S.video.parentNode) S.video.parentNode.removeChild(S.video);
      S.video = null; S.cue = null; S.cueId = null;
      if (S.danceFadeTimer) { clearTimeout(S.danceFadeTimer); S.danceFadeTimer = 0; }
      if (S.danceEl && S.danceEl.parentNode) S.danceEl.parentNode.removeChild(S.danceEl);
      S.danceEl = null; S.danceClipId = null; S.danceVisible = false; S.danceOpacity = 0;
      S.tempo = null; S.dances = []; S.danceCurrent = null; S.danceSeq = null;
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
            onClick: function () { S.skinOn = !S.skinOn; syncDance(); bump(); }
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