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
      /* Windows 桌面端（DSH 的 [data-windows-titlebar] 布局）：窗口框架 / 标题条 / 侧栏的不透明底色用的是 --dsw-specific-sidebar-fill，不是 --dsw-alias-bg-base。
         只把 bg-base 透明时，Windows 上不透明的 frame 会把 body 上的频谱 / 舞蹈层整片盖住（macOS 的 frame 和侧栏本身是透明的，没这问题）。
         这条只在 html[data-windows-titlebar]（DSH Windows 桌面宿主）下生效，macOS 与浏览器端点不到。 */
      "html[data-windows-titlebar] body." + BODY_CLASS + ", html[data-windows-titlebar] body." + BODY_CLASS + " #root, html[data-windows-titlebar] body." + BODY_CLASS + " #root * { --dsw-specific-sidebar-fill: transparent !important; }",
      /* #root 抬到 canvas 之上 */
      "#root { position: relative; z-index: 1; }",
      "#" + CANVAS_ID + " { position: fixed; inset: 0; width: 100vw; height: 100vh; z-index: 0; pointer-events: none; display: block; }",
      /* Stage 3 cue：命中歌曲时淡入的全屏视频（在 canvas 之上、#root 之下） */
      "#wcds-video { position: fixed; inset: 0; width: 100vw; height: 100vh; object-fit: cover; z-index: 0; pointer-events: none; opacity: 0; transition: opacity .6s ease; background: transparent; display: block; }",
      /* Stage 4：随歌换节奏的跳舞层（淡在背景里，插在 canvas 之前 → 频谱柱画在它上面；透明度由 JS 逐帧驱动） */
      "#wcds-dance, #wcds-dance-b { position: fixed; inset: 0; width: 100vw; height: 100vh; object-fit: cover; z-index: 0; pointer-events: none; opacity: 0; background: transparent; display: block; filter: saturate(.8) brightness(1.04); }",
      /* Stage 8：程序化双人骨骼舞 canvas（最底层，插在频谱 canvas 之前；透明度由 JS 淡入淡出） */
      "#wcds-dancer { position: fixed; inset: 0; width: 100vw; height: 100vh; z-index: 0; pointer-events: none; opacity: 0; display: none; }",
      ".wcds-controls { position: fixed; right: 16px; bottom: 16px; z-index: 60; display: flex; gap: 8px; align-items: center; pointer-events: auto; font: 500 12px/1.2 var(--dsw-font-family, system-ui, sans-serif); }",
      ".wcds-btn { padding: 6px 10px; border-radius: 999px; border: 1px solid rgba(127,127,127,.35); background: rgba(127,127,127,.14); color: inherit; cursor: pointer; }",
      ".wcds-btn:hover { background: rgba(127,127,127,.26); }",
      ".wcds-tip { position: fixed; right: 16px; bottom: 48px; z-index: 60; max-width: 340px; padding: 6px 10px; border-radius: 8px; background: rgba(0,0,0,.72); color: #fff; font: 12px/1.4 var(--dsw-font-family, system-ui, sans-serif); pointer-events: none; }",
      ".wcds-panel { position: fixed; right: 16px; bottom: 52px; z-index: 61; display: flex; flex-direction: column; gap: 10px; padding: 10px 12px; border-radius: 12px; background: rgba(0,0,0,.72); color: #fff; font: 500 12px/1.3 var(--dsw-font-family, system-ui, sans-serif); pointer-events: auto; }",
      ".wcds-row { display: flex; align-items: center; gap: 8px; }",
      ".wcds-tip-error { background: rgba(127,29,29,.92); pointer-events: auto; max-width: 420px; white-space: normal; }",
      ".wcds-status-row { font-size: 11px; opacity: .85; flex-wrap: wrap; }",
      ".wcds-row input[type=range] { width: 130px; accent-color: #38bdf8; }",
      ".wcds-row select { background: rgba(255,255,255,.12); color: #fff; border: 1px solid rgba(255,255,255,.3); border-radius: 6px; padding: 2px 6px; font: inherit; }",
      /* Windows 桌面端：面板里 <select> 的下拉弹层由 Chromium 原生绘制，默认白底，而文字继承了 select 的白色 → 选项白底白字看不清。
         这里只在 Windows 宿主下声明深色 color-scheme 并给 option 上深底，macOS 原样不动。 */
      "html[data-windows-titlebar] .wcds-panel select { color-scheme: dark; }",
      "html[data-windows-titlebar] .wcds-panel select option { background-color: #1c1f26; color: #f4f4f5; }",
      ".wcds-onboard-mask { position: fixed; inset: 0; z-index: 200; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; font: 13px/1.55 var(--dsw-font-family, system-ui, sans-serif); }",
      ".wcds-onboard { width: min(440px, calc(100vw - 32px)); padding: 18px 20px 14px; border-radius: 14px; background: #1c1f26; color: #f4f4f5; box-shadow: 0 12px 40px rgba(0,0,0,.45); display: flex; flex-direction: column; gap: 10px; }",
      ".wcds-onboard-title { font-size: 15px; font-weight: 700; }",
      ".wcds-onboard-steps { font-size: 11px; opacity: .65; }",
      ".wcds-onboard-body { display: flex; flex-direction: column; gap: 8px; min-height: 96px; }",
      ".wcds-onboard-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }",
      ".wcds-btn-primary { background: #2563eb; border-color: #3b82f6; color: #fff; }",
      ".wcds-onboard-body code { background: rgba(255,255,255,.1); padding: 1px 4px; border-radius: 4px; }"
    ].join("\n");

    // ---------------- 状态 ----------------
    var S = {
      skinOn: true,
      mode: "fake", // 'fake' | 'native' | 'live'
      es: null,            // native EventSource
      nativeReady: false,
      nativeBands: null,
      nativeSrc: "system",
      nativeStatus: "",      // Stage 25：宿主原生采集状态 running | starting | building | error | unsupported（/status?brief=1 轮询）
      nativeError: "",       // Stage 25：宿主返回的失败原因（启动超时 / 缺 helper / 权限问题），UI 必须明示
      helper: null,          // Stage 25：{ mode: "prebuilt"|"compiled"|"existing", version, bin }
      nativePoll: 0,         // Stage 25：2s 轮询定时器
      nativePort: 0,         // P1-6：动态发现的宿主桥端口（7891..7900 自动探测）
      nativeDiscovering: false,
      sensitivity: 1,        // P1-7：音源灵敏度（0.5–2.0，宿主 /ctl?sensitivity= 持久化）
      diag: { source: "", musicActive: false, musicSmooth: 0 }, // P1-7：诊断面板实时值（来自 /status?brief=1）
      onboarding: false,     // P1-7：首次使用 3 步引导
      onboardStep: 0,
      builtinDances: 0,      // P2-11：舞段/绑定管理
      customDances: [],
      songList: [],
      mediaBusy: false,
      desiredSource: "auto", // 'auto' | 'system' | 'mic'
      video: null,         // cue 视频元素（懒创建）
      cueId: null,
      cue: null,
      // Stage 5：歌 → 舞段 的跳舞层（事件驱动：宿主 event: dance {type:"play"|"stop"}）
      dances: [],          // [{ id, title, opacity, url }]（来自 /status）
      tempo: null,         // 最新节拍快照 { bpm, conf, active, energy, nextBeatInMs, at }（只用来做拍点脉动）
      danceCurrent: null,  // 当前应展示的舞段 { id, title, url, opacity, songId, songTitle, fallback }
      danceEl: null,       // 前台 <video id="wcds-dance">（双缓冲的前台）
      danceElB: null,      // 后台 <video id="wcds-dance-b">（预载下一单元/新舞段首单元）
      dancePendingSwitch: null, // 待切换舞段（新歌/舞种换档）：等当前动作单元跳完在边界上换
      danceFade: null,     // 溶接状态：{ from, t0, dur } —— 换片段时旧画面淡出、新画面淡入（总不透明度保持恒定）
      danceClipId: null,
      danceVisible: false,
      danceOpacity: 0,
      danceBaseOpacity: 0.16,
      danceFadeTimer: 0,
      dancePlayTryAt: 0,
      dancePaused: false,  // Stage 20：宿主判定音乐暂停/静音 → 舞蹈淡出定格（保留状态），音乐回来再淡入
      danceSeq: null,      // 动作单元编排状态：{ clipId, units, tier, lastUnit, prevUnit, idx, unit, rate, flip, pending }
      opacityOverride: 0,  // Stage 17：设置面板里调的舞蹈透明度（0 = 用素材自带 0.15；否则 0.05–0.30 覆盖）
      stylePref: "auto",   // Stage 17/23：设置面板里的舞种模式 auto | hiphop | ballet | yongchun（天下第一好 Dancing Only）| kpop（K-pop 编舞）| vogue（Voguing 编舞；和宿主 /ctl?style= 同步）
      showSettings: false, // 设置面板是否展开
      danceTicker: 0,      // 后台定时器（rAF 停摆时接管跳舞层淡入淡出/换段）
      lastPaintAt: 0,      // 上次 rAF paint 的时间戳
      // Stage 8：程序化双人骨骼舞
      rigOn: true,         // 舞蹈开关
      rigOpacity: 0,
      rigCanvas: null,
      rigCtx: null,
      rig: null,           // { beat, lastTs, beatMs, style, cur, startBeat, prevPose, lastPose, lastMove, seqCount }
      rigStyle: null,      // 'hiphop' | 'ballet'
      moves: null,         // /moves 动作库 JSON
      movesLoading: false,
      lastFrameAt: 0,      // 最近一次收到原生频谱帧的本地时间戳（判"有声音"）
      lastLoudAt: 0,       // live 模式下最近一次"够响"的时间戳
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
      var lv = 0;
      for (var q = 0; q < 16; q++) lv += S.bands[q];
      if (lv / 16 > 0.06) S.lastLoudAt = Date.now();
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

    // ---------------- 原生音频桥（宿主 lib/index.js：127.0.0.1:7891 起，占用则顺延到 7900） ----------------
    // P1-6：不写死端口 —— 依次握手 /handshake 找到本插件宿主，拿到端口和本次启动的随机 token；
    // 之后所有浏览器请求都带 token（宿主对带 Origin 的 /status /stream /ctl 校验，防止本机其他网页乱调）。
    var NATIVE_BASE = "";
    var NATIVE_TOKEN = "";
    // OpenCode HUD 可注入 7910–7919；DSH 默认仍为 7891–7900，互不冲突
    var NATIVE_PORT_START = (typeof window !== "undefined" && Number(window.__WCDS_PORT_START__) > 0) ? Math.floor(Number(window.__WCDS_PORT_START__)) : 7891;
    var NATIVE_PORT_TRIES = (typeof window !== "undefined" && Number(window.__WCDS_PORT_END__) >= NATIVE_PORT_START) ? (Math.floor(Number(window.__WCDS_PORT_END__)) - NATIVE_PORT_START + 1) : 10;

    function nativeUrl(p) {
      if (!NATIVE_BASE) return p;
      return NATIVE_BASE + p + (p.indexOf("?") >= 0 ? "&" : "?") + "token=" + encodeURIComponent(NATIVE_TOKEN);
    }
    function fetchTimeout(url, ms) {
      return new Promise(function (resolve, reject) {
        var done = false;
        var timer = setTimeout(function () { if (done) return; done = true; reject(new Error("timeout")); }, ms);
        fetch(url).then(function (r) { if (done) return; done = true; clearTimeout(timer); resolve(r); },
          function (e) { if (done) return; done = true; clearTimeout(timer); reject(e); });
      });
    }
    function discoverNative() {
      if (S.nativeDiscovering) return;
      S.nativeDiscovering = true;
      var i = 0;
      function next() {
        if (i >= NATIVE_PORT_TRIES) {
          S.nativeDiscovering = false;
          S.nativeStatus = "offline";
          bump();
          setTimeout(startNative, 3000);
          return;
        }
        var port = NATIVE_PORT_START + i++;
        fetchTimeout("http://127.0.0.1:" + port + "/handshake", 700).then(function (r) {
          if (!r.ok) throw new Error("http " + r.status);
          return r.json();
        }).then(function (j) {
          if (!j || j.plugin !== "wing-chun-dance-dynamic-skin" || !j.token) throw new Error("bad handshake");
          NATIVE_BASE = "http://127.0.0.1:" + port;
          NATIVE_TOKEN = j.token;
          S.nativePort = port;
          S.nativeDiscovering = false;
          connectNative();
        }).catch(function () { next(); });
      }
      next();
    }

    // Stage 25：轮询宿主轻量状态（?brief=1 不含几百 KB 的 dances 清单），把原生采集的失败原因暴露到 UI
    function pollNativeStatus() {
      if (!NATIVE_BASE || !NATIVE_TOKEN) return;
      try {
        fetch(nativeUrl("/status?brief=1")).then(function (r) { if (!r.ok) throw new Error("status " + r.status); return r.json(); }).then(function (j) {
          if (!j) return;
          var changed = (j.status !== S.nativeStatus) || ((j.error || "") !== S.nativeError)
            || (!!j.musicActive !== !!S.diag.musicActive) || ((j.source || "") !== (S.diag.source || ""))
            || (Math.abs((j.musicSmooth || 0) - (S.diag.musicSmooth || 0)) > 0.01)
            || (typeof j.sensitivity === "number" && Math.abs(j.sensitivity - S.sensitivity) > 0.001);
          S.nativeStatus = j.status || "";
          S.nativeError = j.error || "";
          S.helper = j.helper || null;
          if (typeof j.builtinDances === "number") S.builtinDances = j.builtinDances;
          if (Array.isArray(j.customDances)) S.customDances = j.customDances;
          if (Array.isArray(j.songList)) S.songList = j.songList;
          if (typeof j.sensitivity === "number" && isFinite(j.sensitivity)) S.sensitivity = j.sensitivity;
          S.diag = { source: j.source || "", musicActive: !!j.musicActive, musicSmooth: Number(j.musicSmooth) || 0 };
          if (changed) bump();
        }).catch(function () {});
      } catch (e) {}
    }

    function startNative() {
      if (typeof EventSource === "undefined") return;
      if (S.es || S.nativeDiscovering) return;
      if (!S.nativePoll) S.nativePoll = setInterval(pollNativeStatus, 2000);
      if (NATIVE_BASE && NATIVE_TOKEN) { connectNative(); return; }
      discoverNative();
    }

    function connectNative() {
      if (S.es) { try { S.es.close(); } catch (e) {} S.es = null; }
      loadMoves();
      try {
        var es = new EventSource(nativeUrl("/stream"));
        S.es = es;
        es.onopen = function () {
          S.nativeReady = true;
          // 同步宿主记录的音源选择（刷新页面后按钮显示不至于和实际不一致）
          try {
            fetch(nativeUrl("/status")).then(function (r) { return r.json(); }).then(function (j) {
              if (j && j.desiredSource && j.desiredSource !== S.desiredSource) {
                S.desiredSource = j.desiredSource;
                bump();
              }
              S.dances = (j && Array.isArray(j.dances)) ? j.dances : [];
              if (j && ["auto", "hiphop", "ballet", "yongchun", "kpop", "vogue"].includes(j.stylePref) && j.stylePref !== S.stylePref) {
                S.stylePref = j.stylePref;
                try { localStorage.setItem("wcds_stylePref", j.stylePref); } catch (e) {}
              }
              if (j && typeof j.sensitivity === "number" && isFinite(j.sensitivity)) S.sensitivity = j.sensitivity;
              if (j && typeof j.musicSmooth === "number") S.diag.musicSmooth = j.musicSmooth;
              if (j && typeof j.musicActive === "boolean") S.diag.musicActive = j.musicActive;
              if (j && j.tempo && j.tempo.bpm > 0) S.tempo = j.tempo;
              // Stage 20：页面刷新/重连时若宿主正处于「音乐静音 → 舞蹈定格」状态，先不显示，等 resume 再淡入
              S.dancePaused = !!(j && j.dance && j.dance.paused);
              S.danceCurrent = (j && j.dance && j.dance.url) ? {
                id: j.dance.dance, title: j.dance.title, url: j.dance.url, opacity: j.dance.opacity,
                units: j.dance.units || [], style: j.dance.style || "",
                songId: j.dance.songId, songTitle: j.dance.songTitle, fallback: j.dance.fallback,
                mode: j.dance.mode || "", alignSec: (typeof j.dance.alignSec === "number" ? j.dance.alignSec : null)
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
          S.lastFrameAt = Date.now();
        };
        es.onerror = function () {
          if (S.es !== es) return;
          if (S.nativeReady) bump();
          S.nativeReady = false;
          if (S.mode === "native") S.mode = "fake";
          try { es.close(); } catch (e) {}
          S.es = null;
          NATIVE_BASE = ""; NATIVE_TOKEN = "";
          setTimeout(startNative, 1500); // 宿主可能重启（端口/ token 变化）→ 重新握手发现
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
            d._recvAt = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
            // Stage 21：宿主的 play 是权威指令 —— 丢掉旧挂起项；若仍有一段在跳，syncDance 会把它重新排进队列
            S.dancePendingSwitch = null;
            S.danceCurrent = d;
            S.dancePaused = !!d.paused; // Stage 20：停乐期间宿主换的舞段先记下，等 music 回来 resume 再显示
            S.diag.musicActive = !d.paused; // 同步本地音乐状态，避免停乐时小人兜底闪出来
            if (d.songId && d.songId !== "manual") {
              setStatus("🎵 识别到《" + (d.songTitle || d.songId) + "》→ 背景舞步换成「" + (d.title || d.id) + "」");
            } else if (d.fallback && d.style) {
              setStatus("🥁 按歌曲节拍分档 → 背景舞步换成「" + (d.title || d.id) + "」");
            }
          } else if (d.type === "pause") {
            // Stage 20：音乐暂停/静音 → 淡出并定格在当前帧（保留 danceCurrent 与编排进度），不再往下跳
            S.dancePaused = true;
            S.diag.musicActive = false;
            hideDance();
            bump();
            return;
          } else if (d.type === "resume") {
            // 音乐回来：淡入。restart（暂停恢复/切歌，静音已构成新边界）→ 单片段回片头、多片段换新路线
            S.dancePaused = false;
            S.diag.musicActive = true;
            if (!S.danceCurrent) return;
            if (d.restart) restartDanceNow(); else syncDance();
            bump();
            return;
          } else if (d.type === "restart") {
            // 连续播放中换歌（BPM 跃迁）：不腰斩当前单元，预载新起点，当前单元跳完在边界上换
            restartDanceAtBoundary();
            return;
          } else if (d.type === "stop") {
            S.danceCurrent = null;
            S.dancePaused = false;
            S.diag.musicActive = false; // 停乐（含长时间静音 clearDance）：视频和小人兜底都不显示，频谱保留在底部
            S.dancePendingSwitch = null; // Stage 21：彻底收掉时旧挂起项一并作废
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
      S.dancePaused = false;
      S.danceSeq = null;
      syncDance();
      hideDance();
      if (S.danceEl) { try { S.danceEl.pause(); } catch (e) {} S.danceOpacity = 0; S.danceEl.style.opacity = "0"; S.danceClipId = null; }
      if (S.danceElB) { try { S.danceElB.pause(); } catch (e) {} S.danceElB.style.opacity = "0"; }
      S.dancePendingSwitch = null; S.danceFade = null;
      S.sectionPlay = null;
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
      var make = function (id) {
        var v = document.createElement("video");
        v.id = id;
        v.muted = true; v.loop = false; v.playsInline = true; v.autoplay = true;
        v.setAttribute("muted", ""); v.setAttribute("aria-hidden", "true");
        v.preload = "auto";
        v.style.opacity = "0";
        // 动作单元边界检查挂到 timeupdate 上（只有前台元素触发），不依赖 rAF（窗口失焦/后台时 rAF 会被节流）
        v.addEventListener("timeupdate", function () { if (v === S.danceEl) seqTick(); });
        // 插在 canvas 之前：频谱柱画在跳舞视频之上，页面 UI 又在频谱之上
        document.body.insertBefore(v, S.canvas || document.body.firstChild);
        return v;
      };
      // Stage 14 双缓冲：前台在放，后台预载下一单元（换片段/换舞种时直接交换，不重新 load）
      S.danceEl = make("wcds-dance");
      S.danceElB = make("wcds-dance-b");
      return S.danceEl;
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

// ---- 跳舞编排（Stage 7 起；Stage 14 重写为「双缓冲无缝衔接」）----
    // 每个动作单元带能量 energy 和首/尾姿态描述子 p0/p1（16×9 灰度格子向量的余弦相似度，剪影里≈姿态+站位）。
    // 换段时：按歌曲 BPM 分档（high≥120 / mid / low≤100）过滤能量 → 在候选里挑「起点姿态最接近当前结束姿态」的下一段
    //（允许左右镜像来提升匹配）→ 播放速率按整拍校准，让切点落在拍子上（Stage 14 起不再暂停定格等拍，改成微调速率对齐拍点）。
    //
    // Stage 14 无缝衔接（解决「片段切换有停顿感」）：
    //   ① 两个 <video> 双缓冲：前台 #wcds-dance 在放，后台 #wcds-dance-b 预载下一段。
    //      每个单元一开始就预选下一段：同片段内物理连续的下一段 → 直接接着播（不 seek、不换元素）；
    //      跨片段 / 同片段跳位置 → 后台元素提前 load + seek 到目标单元起点，边界一到直接交换前后台（不重新 load、没有加载/黑帧空档）。
    //   ② 舞种切换（BPM 跨档）不再把当前动作腰斩：宿主先确认新舞种稳定 2.5s 才下发新舞段；客户端把新舞段首单元预载到后台，等当前单元跳完在边界上换上来。
    var POSE_COLS = 16, POSE_ROWS = 9;
    function poseFlip(p) {
      var o = new Array(p.length);
      for (var r = 0; r < POSE_ROWS; r++) for (var c = 0; c < POSE_COLS; c++) o[r * POSE_COLS + c] = p[r * POSE_COLS + (POSE_COLS - 1 - c)];
      return o;
    }
    function poseDot(a, b) {
      if (!a || !b || a.length !== b.length) return -2;
      var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i];
      return s;
    }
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
    function danceById(id) {
      for (var i = 0; i < S.dances.length; i++) if (S.dances[i].id === id) return S.dances[i];
      return null;
    }
    // ---- Stage 10：按拍组合引擎 —— 同舞种多片段「单元池」+ 每首歌专属随机种子 ----
    // 同一首歌（同 songId/标题 + 舞种 + BPM）每次播放组合出的路线一致；不同歌/不同 BPM → 种子不同 → 路线不同。
    function strHash(s) {
      var h = 2166136261 >>> 0;
      for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
      return h >>> 0;
    }
    function mulberry32(a) {
      return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    /** 把 style 相同的全部舞段的动作单元合并成一个池（每个单元记来自哪个 clip / url），没有多片段则退回当前 clip 的 units */
    function buildDancePool(d) {
      var out = [];
      var list = Array.isArray(S.dances) ? S.dances : [];
      if (d && d.style) {
        for (var a = 0; a < list.length; a++) {
          var x = list[a];
          if (!x.units || x.units.length < 2) continue;
          // Stage 19：同舞种片段组成主池；带 reuse:true 的「通用复用片段」也并进来 → 放别的歌时也能轮到它
          // Stage 19.4：舞蹈选项「天下第一好 Dancing Only」(style=yongchun) 是独立单片段池，不并入其他舞种、也不接受其他片段的复用
          if (d.style === "yongchun") { if (x.style !== "yongchun") continue; }
          else if (x.style !== d.style && !(x.reuse && x.id !== d.id)) continue;
          for (var b = 0; b < x.units.length; b++) {
            var u = x.units[b];
            out.push({ start: u.start, end: u.end, energy: u.energy || 0, p0: u.p0, p1: u.p1, clipId: x.id, url: x.url, title: x.title || x.id, idx: b });
          }
        }
      }
      if (out.length < 2 && d && d.units) {
        out = [];
        for (var c = 0; c < d.units.length; c++) {
          var v = d.units[c];
          out.push({ start: v.start, end: v.end, energy: v.energy || 0, p0: v.p0, p1: v.p1, clipId: d.id, url: d.url, title: d.title || d.id, idx: c });
        }
      }
      return out;
    }
    function tierPool(units, tier) {
      var all = [];
      for (var i = 0; i < units.length; i++) all.push(i);
      if (units.length < 3) return all;
      var pick = all;
      if (tier === "high") pick = all.filter(function (i) { return units[i].energy >= 0.45; });
      else if (tier === "low") pick = all.filter(function (i) { return units[i].energy <= 0.6; });
      return pick.length >= 2 ? pick : all;
    }
    /** 单片段池里物理位置最靠前的单元（片头）。 */
    function firstUnitOf(seq) {
      var k = -1;
      for (var i = 0; i < seq.units.length; i++) if (k < 0 || (seq.units[i].start || 0) < (seq.units[k].start || 0)) k = i;
      return k;
    }
    /** 给编排状态打上「换歌/暂停恢复后重开」标记：清掉最近片段与上上段；多片段池换新的随机种子（新路线）。 */
    function resetSeqForNewSong(seq) {
      seq.forceRestart = true;
      seq.recentClips = []; seq.prevUnit = -1;
      if (!seq.singleClip) seq.rand = mulberry32(strHash(String(seq.seed) + "|again" + Date.now() + "|" + Math.floor(Math.random() * 1e6)));
    }
    /** 静音恢复/切歌后立刻重新起跳：单片段（天下第一好 Dancing Only）回片头；多片段立刻换到新路线。 */
    function restartDanceNow() {
      var d = S.danceCurrent, seq = S.danceSeq, v = S.danceEl;
      // Stage 21：队列里挂着「待切换的新舞段」（暂停/淡出期间宿主已经换舞种或换歌）→ 直接切到它，不能重开旧片段
      var pend = S.dancePendingSwitch;
      if (pend && pend.url && pend.id !== S.danceClipId) {
        S.danceCurrent = d = pend;
        S.dancePendingSwitch = null;
        if (seq && seq.clipId !== d.id) { S.danceSeq = null; S.danceClipId = null; } // 旧编排作废 → syncDance 走直接切换
        S.danceVisible = true;
        syncDance();
        return;
      }
      if (!d || !d.url || !S.rigOn || !S.skinOn) { syncDance(); return; }
      // 编排状态必须属于当前舞段：不属于（例如舞段换了但客户端还没同步过来）→ 交给 syncDance 重新切
      if (!seq || !seq.units || !seq.units.length || !v || v.readyState < 2 || d.mode === "section" || seq.clipId !== d.id) { syncDance(); return; }
      S.danceVisible = true;
      resetSeqForNewSong(seq);
      if (seq.singleClip) {
        // 单支舞：回片头单元（同片段元素直接 seek 回 0 起播；此时画面正在淡入，没有硬切感）
        var k0 = firstUnitOf(seq);
        if (k0 >= 0) {
          var u0 = seq.units[k0];
          // Stage 22：这里已经直接落到了片头单元，必须把 resetSeqForNewSong 留下的 forceRestart 消费掉，
          // 否则紧接着的 prepBack→pickNextUnit 还会按 forceRestart 再挑一次片头单元 → 片头单元（~1.5s）一跳完就被 swapToBack 拉回 0.0 重播
          seq.forceRestart = false;
          applyDanceUnit(k0, false, beatRate(u0.end - u0.start));
          prepBack(seq);
          return;
        }
      }
      // 多片段：立刻按 forceRestart 换到新路线（跨片段走后台预载溶接，不空白）
      seq.next = null;
      advanceDanceUnit(false);
    }
    /** 连续播放中检测到换歌（BPM 跃迁）：不腰斩当前单元，只把预载的下一单元换成新歌起点，等当前单元跳完在边界接上。 */
    function restartDanceAtBoundary() {
      var seq = S.danceSeq;
      if (!seq || !seq.units || !seq.units.length) return;
      // Stage 21：单支舞（天下第一好 Dancing Only / section）不吃「换歌边界重启」——它跟歌无关，中途拉回片头只会看着像播不全
      if (seq.singleClip) return;
      resetSeqForNewSong(seq);
      if (seq.next && seq.next.kind !== "switch") { seq.next = null; prepBack(seq); }
    }
    /** 给「当前结束姿态」挑最搭的下一段（含镜像判断）。返回 { idx, flip }；随机量来自该歌专属 rand。 */
    function pickNextUnit(seq) {
      var units = seq.units;
      var curU = (seq.idx >= 0 && units[seq.idx]) ? units[seq.idx] : null;
      var curClip = seq.playingClip || seq.clipId;
      // Stage 19.4：单片段池（如「天下第一好 Dancing Only」）→ 整支舞从片头顺着跳到片尾、再回片头循环（不按姿态乱跳单元）
      var clipKinds = {};
      for (var sck = 0; sck < units.length; sck++) { clipKinds[units[sck].clipId || seq.clipId] = 1; }
      var clipN = 0; for (var sck2 in clipKinds) clipN++;
      var singleClip = clipN === 1;
      var firstIdx = firstUnitOf(seq);
      // Stage 20：换歌 / 暂停恢复 → 重开：单片段直接回片头；多片段跳过物理连续，落到下面重挑（会换到别的片段）
      var forceRestart = !!seq.forceRestart;
      if (forceRestart) {
        seq.forceRestart = false;
        if (singleClip && firstIdx >= 0) {
          S.dancePickDebug = { t: Date.now(), curClip: curClip, path: "restart", idx: firstIdx, clip: curClip, poolN: units.length };
          return { idx: firstIdx, flip: false };
        }
      }
      // Stage 16：同一片段里「物理相连」的下一段动作 → 无条件顺着跳（不受 tempo 能量档过滤、不做姿态挑选，动作零中断），把一支舞顺着跳到片尾
      if (!forceRestart && curU && curU.end != null) {
        var ce = curU.end;
        for (var q = 0; q < units.length; q++) {
          var uq = units[q];
          if (q !== seq.lastUnit && (uq.clipId || seq.clipId) === curClip && uq.start != null && Math.abs((uq.start || 0) - ce) < 0.08) {
            S.dancePickDebug = { t: Date.now(), curClip: curClip, path: "contig", idx: q, clip: uq.clipId || seq.clipId, poolN: units.length };
            return { idx: q, flip: !!seq.flip };
          }
        }
      }
      if (singleClip) {
        if (firstIdx >= 0) {
          S.dancePickDebug = { t: Date.now(), curClip: curClip, path: "loop", idx: firstIdx, clip: curClip, poolN: units.length };
          return { idx: firstIdx, flip: !!seq.flip };
        }
      }
      // Stage 23：片尾换片段 —— 只从「另一支舞的片头单元」进场（配合上面的同片段物理连续），保证每支舞都从片头跳到片尾；
      // 之前跨片段是拿池子里任意单元做姿态匹配，会落到别的片段尾巴（只剩 1~2s）→ 观感像「片段没跳完就切走」。
      var recent = seq.recentClips || [];
      var firstOfClip = {}, clipEnergySum = {}, clipUnitN = {};
      for (var fc = 0; fc < units.length; fc++) {
        var ufc = units[fc], cidfc = ufc.clipId || seq.clipId;
        if (firstOfClip[cidfc] == null || (ufc.start || 0) < (units[firstOfClip[cidfc]].start || 0)) firstOfClip[cidfc] = fc;
        clipEnergySum[cidfc] = (clipEnergySum[cidfc] || 0) + (ufc.energy || 0);
        clipUnitN[cidfc] = (clipUnitN[cidfc] || 0) + 1;
      }
      var allFirst = [];
      for (var ck in firstOfClip) if (Object.prototype.hasOwnProperty.call(firstOfClip, ck)) allFirst.push(firstOfClip[ck]);
      var tierFirst = allFirst.filter(function (i) {
        var cid = units[i].clipId || seq.clipId;
        var avg = clipEnergySum[cid] / Math.max(1, clipUnitN[cid]);
        if (seq.tier === "high") return avg >= 0.45;
        if (seq.tier === "low") return avg <= 0.6;
        return true;
      });
      var crossBase = tierFirst.length >= 2 ? tierFirst : allFirst;
      var otherPool = crossBase.filter(function (i) {
        var c = units[i].clipId || seq.clipId;
        return c !== curClip && recent.indexOf(c) < 0;
      });
      if (!otherPool.length) otherPool = crossBase.filter(function (i) { return (units[i].clipId || seq.clipId) !== curClip; });
      var hadOther = otherPool.length;
      var pool = otherPool.length ? otherPool : allFirst;
      if (otherPool.length && curU) {
        // 刚跳完的片段记进「最近跳过」：接下来两支不重复，多支舞尽量轮着上（同一首歌里不会反复只跳同一支）
        recent = recent.slice(-2); if (recent.indexOf(curClip) < 0) recent.push(curClip); seq.recentClips = recent;
      }
      S.dancePickDebug = { t: Date.now(), curClip: curClip, path: hadOther ? "other" : "same", idx: -1, clip: "", poolN: pool.length, unitsN: units.length };
      var cur = curU && curU.p1 ? curU.p1 : null;
      var endPose = cur ? (seq.flip ? poseFlip(cur) : cur) : null;
      var rnd = seq.rand || Math.random;
      var scored = [];
      for (var k = 0; k < pool.length; k++) {
        var i = pool[k];
        if (i === seq.lastUnit) continue;                        // 不与上一段重复
        if (i === seq.prevUnit && pool.length > 2) continue;     // 也尽量避开上上段
        var u = units[i], score = rnd() * 0.05, flip = false;
        if (endPose && u.p0 && u.p0.length === endPose.length) {
          var a = poseDot(endPose, u.p0);
          var b = poseDot(endPose, poseFlip(u.p0));
          if (b > a + 0.02) { score = b; flip = true; } else score = a;
          score += rnd() * 0.025;                                // 该歌专属抖动，避免每次走同一条路线
        }
        scored.push({ idx: i, flip: flip, score: score });
      }
      if (!scored.length) scored.push({ idx: seq.lastUnit, flip: false, score: -1 });
      scored.sort(function (x, y) { return y.score - x.score; });
      if (scored.length > 1 && scored[0].score - scored[1].score < 0.02 && rnd() < 0.5) { var r1 = scored[1]; if (S.dancePickDebug) { S.dancePickDebug.idx = r1.idx; S.dancePickDebug.clip = (units[r1.idx].clipId || seq.clipId); } return r1; }
      var r0 = scored[0]; if (S.dancePickDebug) { S.dancePickDebug.idx = r0.idx; S.dancePickDebug.clip = (units[r0.idx].clipId || seq.clipId); }
      return r0;
    }
    /** 把速率量化到「整拍」：让这段动作正好占整数拍，切点就自然落在拍子上（超出 0.8–1.32 范围则不锁拍）。 */
    function unitRate(dur) {
      var base = songRate(), t = S.tempo;
      if (t && t.active && t.conf >= 0.45 && t.bpm > 0 && dur > 0.2) {
        var beatSec = 60 / t.bpm;
        var beats = Math.max(1, Math.round(dur / (beatSec * base)));
        var r = dur / (beats * beatSec);
        if (r >= 0.8 && r <= 1.32) return r;
      }
      return base;
    }
    /** 距离下一个拍点还有多少毫秒（tempo 快照每 0.5s 才更新一次，这里按 at 时间戳折算到“现在”）。 */
    function msToNextBeat() {
      var t = S.tempo;
      if (!t || !t.active || !(t.conf >= 0.45) || !(t.bpm > 0) || !(t.nextBeatInMs > 0)) return 0;
      var beatMs = 60000 / t.bpm;
      var elapsed = Math.max(0, Date.now() - (t.at || Date.now()));
      var d = (t.nextBeatInMs - elapsed) % beatMs;
      if (d < 0) d += beatMs;
      return d;
    }
    /** Stage 14：不冻结等拍，而是算一个速率让这段动作刚好在下一个/下下个…拍点上结束（速率超出 0.82–1.30 就退回整拍量化）。 */
    function beatRate(dur) {
      var t = S.tempo;
      if (t && t.active && t.conf >= 0.45 && t.bpm > 0 && dur > 0.2) {
        var beatMs = 60000 / t.bpm;
        var nb = msToNextBeat();
        if (nb <= 25) nb += beatMs;            // 几乎就在拍上 → 瞄准再下一个拍
        var beats = Math.max(1, Math.round((dur * 1000 + nb) / beatMs));
        var span = beats * beatMs - nb;         // 从「现在」到第 beats 个拍点的时长
        if (span > 250) {
          var r = (dur * 1000) / span;
          if (r >= 0.82 && r <= 1.30) return r;
        }
      }
      return unitRate(dur);
    }
    /** 新建一个「单元编排状态」（不动前台元素；用于首次起播 / 舞种切换时预载到后台）。 */
    function makeDanceSeq(d) {
      var pool = buildDancePool(d);
      var bpm0 = (S.tempo && S.tempo.bpm) ? Math.round(S.tempo.bpm) : 0;
      // 已识别的歌 → 歌曲 id 决定种子（同一首歌每次路线一致）；未识别的歌 → 每次开播加时间盐（不同歌/不同次不重样）
      var recognized = !!(d.songId && d.songId !== "manual");
      var seedKey = recognized
        ? String(d.songId) + "|" + String(d.style || "") + "|" + bpm0
        : String(d.id || "") + "|" + String(d.style || "") + "|" + bpm0 + "|" + Math.floor(Date.now() / 1000);
      var clipSet = {}, poolClips = [];
      for (var i = 0; i < pool.length; i++) { var cid = pool[i].clipId || d.id; if (!clipSet[cid]) { clipSet[cid] = 1; poolClips.push(cid); } }
      return {
        clipId: d.id, clipUrl: d.url, style: d.style || "", units: pool, tier: null, lastUnit: -1, prevUnit: -1, idx: -1, unit: null,
        rate: 1, flip: false, pending: null, loading: false,
        playingClip: d.id, srcPending: false, seed: seedKey, rand: mulberry32(strHash(seedKey)), poolClips: poolClips, switches: 0,
        singleClip: poolClips.length === 1, forceRestart: false,
        next: null, prepTok: 0, slow: 0
      };
    }
    function startDanceSeq(d) {
      var v = ensureDanceVideo();
      S.danceSeq = makeDanceSeq(d);
      S.danceSeq.playingClip = d.id;
      v.loop = false;
      advanceDanceUnit(true);
    }
    // ---- Stage 14 双缓冲：后台预载 ----
    /** 后台元素预载 seq.next 指向的目标单元（换片段/跳位置才需要；同片段连续段直接接着播不用预载）。 */
    function loadBackFor(seq, target) {
      var back = S.danceElB;
      if (!back || !target) return;
      var tok = ++seq.prepTok;
      target._tok = tok;
      // 这个后台元素如果正在溶接淡出（还是上一段的旧画面）→ 等它淡完再 load，别把淡出画面清空
      if (S.danceFade && S.danceFade.from === back) {
        var nowF = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        var remain = Math.max(40, S.danceFade.dur - (nowF - S.danceFade.t0) + 40);
        setTimeout(function () {
          if (S.danceSeq !== seq || seq.next !== target || target._tok !== tok) return;
          loadBackFor(seq, target);
        }, remain);
        return;
      }
      var wantSrc = target.url, start = target.start || 0, clipId = target.clipId;
      var alive = function () { return S.danceSeq === seq && seq.next === target && target._tok === tok; };
      var markReady = function () { if (alive()) target.ready = true; };
      var seekBack = function () {
        if (!alive()) return;
        try { back.pause(); } catch (e) {}
        if (Math.abs((back.currentTime || 0) - start) < 0.04) { markReady(); return; }
        var onSeeked = function () { back.removeEventListener("seeked", onSeeked); markReady(); try { back.pause(); } catch (e) {} };
        back.addEventListener("seeked", onSeeked);
        try { back.currentTime = start; } catch (e) { markReady(); }
        setTimeout(function () {
          if (!alive()) return;
          if (back.readyState >= 2 && Math.abs((back.currentTime || 0) - start) < 0.15) markReady();
        }, 600);
      };
      var needLoad = back.getAttribute("data-src") !== wantSrc || back.getAttribute("data-clip") !== clipId;
      if (needLoad) {
        try { back.pause(); } catch (e) {}
        back.setAttribute("data-clip", clipId);
        back.setAttribute("data-src", wantSrc);
        var onMeta = function () { back.removeEventListener("loadedmetadata", onMeta); seekBack(); };
        back.addEventListener("loadedmetadata", onMeta);
        try { back.src = wantSrc; back.load(); } catch (e) {}
      } else if (back.readyState >= 1) {
        seekBack();
      } else {
        var onMeta2 = function () { back.removeEventListener("loadedmetadata", onMeta2); seekBack(); };
        back.addEventListener("loadedmetadata", onMeta2);
      }
    }
    /** 当前片段里是否还有物理相连的下一段动作（还有 → 先把这支舞跳完，换舞种也要等片尾）。 */
    function hasContiguousNext(seq) {
      if (!seq || !seq.unit || !seq.units) return false;
      var cur = seq.unit, curClip = seq.playingClip, e = cur.end || 0;
      for (var i = 0; i < seq.units.length; i++) {
        var u = seq.units[i];
        if ((u.clipId || seq.clipId) === curClip && u.start != null && Math.abs((u.start || 0) - e) < 0.08) return true;
      }
      return false;
    }
    /** 预选下一段：有「待切换舞种」就先预载新舞段首单元（但要等当前这支舞跳到片尾）；否则预选本序列的下一单元（连续段不预载）。 */
    function prepBack(seq) {
      var back = S.danceElB;
      if (!back || !seq) return;
      var target = null;
      var pend = S.dancePendingSwitch;
      // 同舞种的「换片段」不需要切：池子里本来就包含该舞种全部片段，接着按姿态挑就行；只在舞种真正变了且当前片段已到片尾时预载新舞段
      if (pend && pend.url && pend.id !== seq.clipId && pend.style !== seq.style && !hasContiguousNext(seq)) {
        var seq2 = makeDanceSeq(pend);
        seq2.playingClip = pend.id;
        if (seq2.units && seq2.units.length) {
          var pickS = pickNextUnit(seq2);
          var u2 = seq2.units[pickS.idx];
          if (u2) target = { kind: "switch", seq2: seq2, idx: pickS.idx, flip: pickS.flip, clipId: u2.clipId || seq2.clipId, url: u2.url || seq2.clipUrl, start: u2.start || 0, contiguous: false };
        }
      }
      if (!target && seq.units && seq.units.length) {
        var pick = pickNextUnit(seq);
        var u = pick && seq.units[pick.idx];
        if (u) {
          var uClip = u.clipId || seq.clipId;
          var contiguous = !!(uClip === seq.playingClip && seq.unit && Math.abs((u.start || 0) - seq.unit.end) < 0.08);
          target = { kind: "unit", idx: pick.idx, flip: pick.flip, clipId: uClip, url: u.url || seq.clipUrl, start: u.start || 0, contiguous: contiguous };
        }
      }
      seq.next = target;
      if (!target) return;
      target.ready = false;
      if (target.contiguous) return;
      loadBackFor(seq, target);
    }
    /** Stage 15 修订：换段用「预载好后直接切」——新视频已在目标单元起播，旧画面立刻隐藏并暂停。
     *  不再做 240ms 双画面叠化，避免两个角色的动作同时叠在屏幕上形成重影（重影不是黑帧，直接切不会空白）。 */
    function crossSwap(nf) {
      var old = S.danceEl;
      if (!nf || nf === old) return;
      if (S.danceFade && S.danceFade.from) { try { S.danceFade.from.style.opacity = "0"; } catch (e) {} }
      S.danceFade = null;
      try { old.style.opacity = "0"; } catch (e) {}
      try { old.pause(); } catch (e) {}
      S.danceEl = nf; S.danceElB = old;
      try { nf.style.opacity = S.danceOpacity.toFixed(3); } catch (e) {}
    }
    /** 交换前后台：后台已就位在目标单元起点 → 起播后台、暂停前台、对调指针（零加载空档，溶接过渡）。 */
    function swapToBack(seq, k, flip, rate) {
      var back = S.danceElB, front = S.danceEl, u = seq.units[k];
      if (!back || !front || !u) return false;
      seq.prevUnit = seq.lastUnit; seq.lastUnit = k; seq.idx = k; seq.unit = u;
      seq.flip = !!flip; seq.rate = rate; seq.pending = null; seq.next = null; seq.loading = false;
      seq.playingClip = u.clipId || seq.clipId;
      seq.switches = (seq.switches || 0) + 1;
      back.setAttribute("data-clip", seq.playingClip);
      try { back.playbackRate = rate; } catch (e) {}
      try { back.style.transform = flip ? "scaleX(-1)" : ""; } catch (e) {}
      if (Math.abs((back.currentTime || 0) - (u.start || 0)) > 0.12) { try { back.currentTime = u.start || 0; } catch (e) {} }
      try { var p = back.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      try { back.style.opacity = "0"; } catch (e) {}
      crossSwap(back); // 旧前台保持最后一帧淡出，新前台淡入（不硬切、不空白）
      return true;
    }
    /** 同片段连续段：前台继续播（不 seek、不换元素），只更新速率/镜像。 */
    function startUnitOnFront(seq, k, flip, rate) {
      var v = S.danceEl, u = seq.units[k];
      seq.prevUnit = seq.lastUnit; seq.lastUnit = k; seq.idx = k; seq.unit = u;
      seq.flip = !!flip; seq.rate = rate; seq.pending = null; seq.next = null; seq.loading = false;
      try { v.playbackRate = rate; } catch (e) {}
      try { v.style.transform = flip ? "scaleX(-1)" : ""; } catch (e) {}
      if (v.paused) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    }
    /** 慢路径：前台换 src / seek 后起播（首次起播、预载没赶上时的兜底）。 */
    function applyDanceUnit(k, flip, rate) {
      var v = S.danceEl, seq = S.danceSeq;
      if (!v || !seq || !seq.units[k]) return;
      var u = seq.units[k];
      var wantClip = u.clipId || seq.clipId, wantSrc = u.url || seq.clipUrl;
      seq.prevUnit = seq.lastUnit; seq.lastUnit = k; seq.idx = k; seq.unit = u;
      seq.flip = !!flip; seq.rate = rate; seq.pending = null; seq.next = null;
      var start = function () {
        if (S.danceSeq !== seq || seq.unit !== u) return;
        seq.loading = false;
        try { v.currentTime = u.start || 0; } catch (e) {}
        try { v.playbackRate = rate; } catch (e) {}
        try { v.style.transform = flip ? "scaleX(-1)" : ""; } catch (e) {}
        if (v.paused) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
      };
      if (wantClip !== seq.playingClip || v.getAttribute("data-clip") !== wantClip) {
        // 跨片段（兜底）：把新片段加载到后台元素、加载好再溶接交换 —— 前台继续显示旧画面，绝不出现「人物消失再加载出来」的空白
        seq.playingClip = wantClip;
        seq.switches = (seq.switches || 0) + 1;
        seq.loading = true;
        var back = S.danceElB;
        if (back && back !== v) {
          back.setAttribute("data-clip", wantClip);
          back.setAttribute("data-src", wantSrc);
          back.onloadeddata = function () {
            back.onloadeddata = null;
            if (S.danceSeq !== seq || seq.unit !== u) return;
            try { back.currentTime = u.start || 0; } catch (e) {}
            try { back.playbackRate = rate; } catch (e) {}
            try { back.style.transform = flip ? "scaleX(-1)" : ""; } catch (e) {}
            try { back.style.opacity = "0"; } catch (e) {}
            try { var pb = back.play(); if (pb && pb.catch) pb.catch(function () {}); } catch (e) {}
            seq.loading = false;
            crossSwap(back);
          };
          try { back.src = wantSrc; back.load(); } catch (e) { seq.loading = false; back.onloadeddata = null; }
          return;
        }
        // 连后台元素都没有（极早兜底）
        try { v.pause(); } catch (e) {}
        v.setAttribute("data-clip", wantClip);
        v.setAttribute("data-src", wantSrc);
        v.onloadeddata = function () {
          v.onloadeddata = null;
          if (S.danceSeq !== seq || seq.unit !== u) return;
          start();
        };
        try { v.src = wantSrc; v.load(); } catch (e) { seq.loading = false; }
      } else {
        // 同片段：物理连续就不 seek（直接接着播）；否则 seek 到单元起点
        if (Math.abs((v.currentTime || 0) - (u.start || 0)) > 0.12) { try { v.currentTime = u.start || 0; } catch (e) {} }
        start();
      }
    }
    /** 当前单元跳完 → 换下一段：优先用后台预载好的（换舞种 / 跨片段），否则同片段连续接着播，再不济走慢路径。 */
    function advanceDanceUnit(reset) {
      var v = S.danceEl, seq = S.danceSeq;
      if (!v || !seq || !seq.units || !seq.units.length) return;
      var tier = songTier();
      if (reset || tier !== seq.tier) { seq.tier = tier; seq.prevUnit = -1; }
      var nx = reset ? null : seq.next;
      // ① 舞种切换到点：换预载好的新舞段首单元（等当前这支舞跳到片尾才换，不腰斩）
      if (nx && nx.kind === "switch" && nx.ready && nx.seq2) {
        var pend = S.dancePendingSwitch;
        if (!pend || pend.id !== nx.seq2.clipId) { nx = null; seq.next = null; } // 待切换已被取消/换目标 → 丢弃，走正常挑段
      }
      if (nx && nx.kind === "switch" && nx.ready && nx.seq2) {
        var seq2 = nx.seq2;
        S.danceSeq = seq2;
        if (pend && pend.id === seq2.clipId) {
          S.danceCurrent = pend;
          S.danceClipId = pend.id;
          S.danceBaseOpacity = danceBaseOpacity(pend);
          S.dancePendingSwitch = null;
        }
        seq2.playingClip = seq2.clipId;
        var u2 = seq2.units[nx.idx];
        swapToBack(seq2, nx.idx, nx.flip, beatRate(u2.end - u2.start));
        prepBack(seq2);
        return;
      }
      // ② 同片段连续段：不 seek 不换元素，直接接着播
      if (nx && nx.kind === "unit" && nx.contiguous) {
        var uc = seq.units[nx.idx];
        startUnitOnFront(seq, nx.idx, nx.flip, beatRate(uc.end - uc.start));
        prepBack(seq);
        return;
      }
      // ③ 后台预载好的下一段（跨片段 / 同片段跳位置）：交换前后台
      if (nx && nx.kind === "unit" && nx.ready) {
        var ub = seq.units[nx.idx];
        swapToBack(seq, nx.idx, nx.flip, beatRate(ub.end - ub.start));
        prepBack(seq);
        return;
      }
      // ④ 兜底（刚起播 / 预载还没 ready）：现挑一段走慢路径
      var pick = pickNextUnit(seq);
      var u = seq.units[pick.idx];
      seq.slow = (seq.slow || 0) + 1;
      applyDanceUnit(pick.idx, pick.flip, beatRate(u.end - u.start));
      prepBack(seq);
    }
    function seqTick() {
      var seq = S.danceSeq, v = S.danceEl;
      if (!seq || !v || !S.danceVisible || S.cue || v.readyState < 2) return;
      if (seq.pending) {
        if (Date.now() >= seq.pending.at) {
          var pd = seq.pending;
          applyDanceUnit(pd.idx, pd.flip, pd.rate);
        }
        return;
      }
      if (seq.loading) return; // 正在换源加载中
      if (!seq.unit) return;
      if (v.ended || v.currentTime >= seq.unit.end - 0.03) advanceDanceUnit(false);
      else if (!seq.next) prepBack(seq); // 预选被提前用掉（比如刚切过舞种）→ 补预选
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
      var dTarget = (S.danceVisible && S.skinOn && S.rigOn) ? S.danceBaseOpacity : 0;
      var step = S._tickByTimer ? 0.35 : 0.12; // 后台定时器频率低，每 tick 多走一点，淡入淡出耗时仍≈0.5s
      S.danceOpacity += (dTarget - S.danceOpacity) * step;
      if (Math.abs(dTarget - S.danceOpacity) < 0.004) S.danceOpacity = dTarget;
      // 只显示当前前台视频；换段时 crossSwap 会立即把旧视频隐藏暂停，不再叠化（避免双画面重影）
      v.style.opacity = S.danceOpacity.toFixed(3);
      if (S.danceOpacity === 0 && !S.danceVisible && !v.paused) { try { v.pause(); } catch (e) {} }
      // 窗口在后台时 Chromium 可能把视频暂停；这里周期性把它拉起来（换源加载期间除外）
      var waitingLoad = !!(S.danceSeq && (S.danceSeq.pending || S.danceSeq.loading)) || !!(S.sectionPlay && S.sectionPlay.loading);
      if (S.danceVisible && v.paused && !waitingLoad && !v.ended && Date.now() - S.dancePlayTryAt > 500) {
        S.dancePlayTryAt = Date.now();
        try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
      }
      // 动作单元播完 → 挑姿态最搭的下一段（姿态匹配 + 拍点对齐）
      seqTick();
    }
    function startDanceTicker() {
      if (S.danceTicker) return;
      S.danceTicker = setInterval(function () {
        if (window.__WCDS_GEN__ !== S._gen) { clearInterval(S.danceTicker); S.danceTicker = 0; return; }
        // rAF 正常在跑时以 rAF 为准；只有 rAF 停摆（窗口被遮挡/后台）才由定时器接管
        if (Date.now() - S.lastPaintAt < 200) return;
        S._tickByTimer = true;
        try { danceTick(); } catch (e) {}
        try { rigTick(Date.now()); } catch (e) {}
        try { drawFrame(performance.now()); } catch (e) {}
        S._tickByTimer = false;
      }, 150);
    }
    function stopDanceTicker() {
      if (S.danceTicker) { clearInterval(S.danceTicker); S.danceTicker = 0; }
    }

    /** 根据「当前舞段 + 开关 + 是否有专属 cue」决定跳舞层是显示还是淡出；换歌（换舞段）时切换视频源。 */
    /** Stage 19：片段绑定的一次性对齐播放（如《咏春 DJ》对应的那 21s 编舞）——
     *  从 alignSec 秒开始、1.0× 原速顺着播到片尾后定格，不循环、不抽动作单元；播完等宿主释放绑定，再由兜底舞段溶接接管。 */
    function syncSectionDance(d, v) {
      if (S.sectionPlay && S.sectionPlay.clipId === d.id && S.danceClipId === d.id) { S.danceVisible = true; return; }
      S.dancePendingSwitch = null;
      S.danceSeq = null;
      S.danceClipId = d.id;
      var align = Math.max(0, Number(d.alignSec) || 0);
      // 前台正在显示另一段（兜底舞段）→ 载到后台元素、就绪后再溶接交换，避免画面先消失
      var holder = (S.danceElB && v && v !== S.danceElB && v.readyState >= 2 && S.danceVisible && S.danceOpacity > 0.01) ? S.danceElB : v;
      var clipId = d.id;
      S.sectionPlay = { clipId: clipId, align: align, loading: true };
      holder.setAttribute("data-clip", clipId);
      holder.setAttribute("data-src", d.url);
      holder.onloadeddata = function () {
        holder.onloadeddata = null;
        if (S.danceClipId !== clipId || !S.sectionPlay || S.sectionPlay.clipId !== clipId) return;
        S.sectionPlay.loading = false;
        try { holder.loop = false; holder.playbackRate = 1; holder.style.transform = ""; } catch (e) {}
        var dur = isFinite(holder.duration) && holder.duration > 0 ? holder.duration : 0;
        // 收到事件后视频 load 也花了点时间（实测 0.3~0.5s），这部分时间音乐已经往前走了 → 把对齐位置补上（最多补 1.5s）
        var nowPerf = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        var waited = d._recvAt ? Math.min(1.5, Math.max(0, (nowPerf - d._recvAt) / 1000)) : 0;
        var seekTo = align + waited;
        try { holder.currentTime = dur > 0 ? Math.min(seekTo, Math.max(0, dur - 0.05)) : seekTo; } catch (e) {}
        if (holder !== S.danceEl) {
          try { holder.style.opacity = "0"; } catch (e) {}
          try { var ph = holder.play(); if (ph && ph.catch) ph.catch(function () {}); } catch (e) {}
          crossSwap(holder);
        } else {
          try { var p = holder.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
        }
        S.danceVisible = true;
      };
      try { holder.src = d.url; holder.load(); } catch (e) {}
      S.danceVisible = true;
    }

    function syncDance() {
      var d = S.danceCurrent;
      var want = !!(d && d.url && S.skinOn && S.rigOn && !S.cue && !S.dancePaused); // Stage 20：🎵频谱 控整层、🕺舞蹈 也控视频舞段（关闭=隐藏视频舞）
      // Stage 21：暂停/关闭时不再清掉挂起的新舞段（dancePendingSwitch）——恢复后还要靠它切到宿主最新指定的舞段
      if (!want) { hideDance(); return; }
      var v = ensureDanceVideo();
      S.danceBaseOpacity = danceBaseOpacity(d);
      // Stage 19：片段绑定 → 走一次性对齐播放（不参与单元池编排 / 不抢「同舞种池」）
      if (d.mode === "section" && d.alignSec != null) { S.dancePendingSwitch = null; syncSectionDance(d, v); return; }
      S.sectionPlay = null;
      // Stage 21：如果队列里挂着一个「待切换的新舞段」而当前并没有在跳（例如停乐期间宿主换了舞种，恢复时旧 danceCurrent 还是上一段）
      // → 直接以挂起的新舞段为准切过去；若当前确实在跳，则保留挂起项，等当前片段到片尾在边界上溶接切换
      var pend0 = S.dancePendingSwitch;
      if (pend0 && pend0.url && pend0.id !== S.danceClipId && !(S.danceSeq && S.danceSeq.unit && S.danceVisible && S.skinOn && !S.cue)) {
        S.danceCurrent = d = pend0;
        S.dancePendingSwitch = null;
        S.danceBaseOpacity = danceBaseOpacity(d);
      }
      if (S.danceClipId === d.id) {
        // 只有当挂起的就是当前这段（或没有挂起）才清空；挂起的若是别的舞段（宿主已换舞种/换歌）必须保留，否则会永远卡在旧片段
        if (!(S.dancePendingSwitch && S.dancePendingSwitch.id !== d.id)) S.dancePendingSwitch = null;
        S.danceVisible = true;
        if (v.readyState >= 2) {
          if (d.units && d.units.length > 1) {
            if (!S.danceSeq || S.danceSeq.clipId !== d.id) startDanceSeq(d);
            else if (v.paused && !S.danceSeq.pending && !S.danceSeq.loading) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
          } else if (v.paused) {
            try { var p2 = v.play(); if (p2 && p2.catch) p2.catch(function () {}); } catch (e) {}
          }
        }
        // 有挂起的其它舞段 → 确保预选器把「切换」排上（旧片段片尾一到就换）
        if (S.dancePendingSwitch && S.dancePendingSwitch.id !== S.danceClipId && S.danceSeq && (!S.danceSeq.next || S.danceSeq.next.kind !== "switch")) {
          S.danceSeq.next = null;
          prepBack(S.danceSeq);
        }
        return;
      }
      // 进来的是另一段（换歌 / 舞种换档）
      if (S.danceSeq && S.danceSeq.unit && S.danceVisible && S.danceClipId && S.skinOn && !S.cue) {
        // Stage 14：正在跳 → 不硬切；让新舞段首单元在后台预载，等当前动作单元跳完（边界）再换上来
        var samePend = S.dancePendingSwitch && S.dancePendingSwitch.id === d.id && S.dancePendingSwitch.url === d.url;
        S.dancePendingSwitch = d;
        var cur = danceById(S.danceClipId);
        if (cur) S.danceCurrent = cur; // 保持指向当前正在放的舞段，等边界处再正式替换
        if (!samePend || !S.danceSeq.next || S.danceSeq.next.kind !== "switch") { S.danceSeq.next = null; prepBack(S.danceSeq); }
        return;
      }
      // 首次 / 空闲 → 直接切（若前台正在放旧画面：新片段加载到后台元素，加载好再溶接交换，避免旧画面先消失）
      S.dancePendingSwitch = null;
      S.danceClipId = d.id;
      S.danceSeq = null;
      var clipId = d.id;
      var holder = (S.danceElB && v && v !== S.danceElB && v.readyState >= 2 && S.danceVisible && S.danceOpacity > 0.01) ? S.danceElB : v;
      holder.setAttribute("data-clip", clipId);
      holder.setAttribute("data-src", d.url);
      holder.onloadeddata = function () {
        holder.onloadeddata = null;
        if (S.danceClipId !== clipId) return;
        if (holder !== S.danceEl) {
          try { holder.currentTime = 0; } catch (e) {}
          try { holder.style.opacity = "0"; } catch (e) {}
          try { var ph = holder.play(); if (ph && ph.catch) ph.catch(function () {}); } catch (e) {}
          crossSwap(holder);
        }
        S.danceVisible = true;
        onDanceLoaded(clipId);
      };
      try { holder.src = d.url; holder.load(); } catch (e) {}
      S.danceVisible = true;
    }

    /** Stage 17：跳舞层的基准不透明度 = 用户在设置面板调的值（若有）否则素材自带的 opacity。 */
    function danceBaseOpacity(d) {
      return S.opacityOverride > 0 ? S.opacityOverride : (d && d.opacity > 0 ? d.opacity : 0.16);
    }
    function setDanceOpacity(v) {
      v = Number(v);
      if (!(v > 0)) v = 0;
      v = Math.max(0.05, Math.min(0.30, v));
      S.opacityOverride = Math.round(v * 100) / 100;
      try { localStorage.setItem("wcds_opacity", String(S.opacityOverride)); } catch (e) {}
      if (S.danceCurrent) S.danceBaseOpacity = danceBaseOpacity(S.danceCurrent);
      bump();
    }
    function setStylePref(v) {
      if (!["auto", "hiphop", "ballet", "yongchun", "kpop", "vogue"].includes(v)) v = "auto";
      S.stylePref = v;
      try { localStorage.setItem("wcds_stylePref", v); } catch (e) {}
      try { fetch(nativeUrl("/ctl?style=" + encodeURIComponent(v))).catch(function () {}); } catch (e) {}
      setStatus("舞种模式：" + (v === "auto" ? "自动（按歌曲节奏分档）" : v === "hiphop" ? "只跳街舞" : v === "ballet" ? "只跳芭蕾" : v === "kpop" ? "只跳 K-pop 编舞" : v === "vogue" ? "只跳 Voguing 编舞" : "只跳天下第一好（Dancing Only）"));
      bump();
    }
    function loadPrefs() {
      try {
        var op = Number(localStorage.getItem("wcds_opacity") || 0);
        if (op >= 0.05 && op <= 0.30) S.opacityOverride = Math.round(op * 100) / 100;
        var sp = localStorage.getItem("wcds_stylePref");
        if (["auto", "hiphop", "ballet", "yongchun", "kpop", "vogue"].includes(sp)) S.stylePref = sp;
      } catch (e) {}
    }

    function sourceLabel(v) {
      return v === "system" ? "系统输出" : v === "mic" ? "麦克风" : "自动";
    }

    // P1-7：音源灵敏度（越大越容易触发；持久化在宿主 prefs.json）
    function setSensitivity(v) {
      v = Number(v);
      if (!(v > 0)) return;
      v = Math.round(Math.max(0.5, Math.min(2.0, v)) * 100) / 100;
      S.sensitivity = v;
      try { fetch(nativeUrl("/ctl?sensitivity=" + encodeURIComponent(v))).catch(function () {}); } catch (e) {}
      bump();
    }
    // P2-11：可视化管理舞段 / 歌曲绑定（走宿主 /dance/import /dance/bind /dance/remove，不需要敲命令行）
    function styleLabel(s) {
      return s === "hiphop" ? "街舞" : s === "ballet" ? "芭蕾" : s === "kpop" ? "K-pop" : s === "vogue" ? "Voguing" : s === "yongchun" ? "天下第一好" : "其他";
    }
    function refreshDanceLibrary() {
      if (!NATIVE_BASE) return Promise.resolve();
      return fetch(nativeUrl("/status")).then(function (r) { return r.json(); }).then(function (j) {
        if (!j) return;
        if (Array.isArray(j.dances)) S.dances = j.dances; if (typeof j.builtinDances === "number") S.builtinDances = j.builtinDances; if (Array.isArray(j.customDances)) S.customDances = j.customDances; if (Array.isArray(j.songList)) S.songList = j.songList;
        if (typeof j.builtinDances === "number") S.builtinDances = j.builtinDances;
        if (Array.isArray(j.customDances)) S.customDances = j.customDances;
        if (Array.isArray(j.songList)) S.songList = j.songList;
        bump();
      }).catch(function () {});
    }
    function importDanceFile(file) {
      if (!NATIVE_BASE || !file) return;
      var styleEl = document.getElementById("wcds-import-style");
      var style = styleEl ? styleEl.value : "";
      var title = String(file.name || "导入舞段").replace(/\.[^.]+$/, "");
      S.mediaBusy = true; S.status = "正在导入舞段并分析动作单元…"; bump();
      fetch(nativeUrl("/dance/import"), {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", "X-Wcds-Title": encodeURIComponent(title), "X-Wcds-Style": style },
        body: file
      }).then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || ("HTTP " + r.status)); return j; }); })
        .then(function (j) { S.mediaBusy = false; S.status = "已导入舞段「" + j.title + "」"; return refreshDanceLibrary(); })
        .catch(function (e) { S.mediaBusy = false; S.status = "导入失败：" + (e && e.message ? e.message : e); bump(); });
    }
    function bindAudioFile(file) {
      if (!NATIVE_BASE || !file) return;
      var danceEl = document.getElementById("wcds-bind-dance");
      var modeEl = document.getElementById("wcds-bind-mode");
      var danceId = danceEl ? danceEl.value : "";
      var mode = modeEl ? modeEl.value : "song";
      if (!danceId) { S.status = "请先选择一个舞段"; bump(); return; }
      var title = String(file.name || "导入歌曲").replace(/\.[^.]+$/, "");
      S.mediaBusy = true; S.status = "正在为歌曲生成指纹并绑定…"; bump();
      fetch(nativeUrl("/dance/bind"), {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream", "X-Wcds-Name": encodeURIComponent(file.name || "audio.mp3"),
          "X-Wcds-Title": encodeURIComponent(title), "X-Wcds-Dance": danceId, "X-Wcds-Mode": mode
        },
        body: file
      }).then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || ("HTTP " + r.status)); return j; }); })
        .then(function (j) { S.mediaBusy = false; S.status = "已绑定《" + j.title + "》→ " + j.dance; return refreshDanceLibrary(); })
        .catch(function (e) { S.mediaBusy = false; S.status = "绑定失败：" + (e && e.message ? e.message : e); bump(); });
    }
    function removeCustomDance() {
      if (!NATIVE_BASE) return;
      var el = document.getElementById("wcds-remove-dance");
      var id = el ? el.value : "";
      if (!id) return;
      S.mediaBusy = true; S.status = "正在移除舞段…"; bump();
      fetch(nativeUrl("/dance/remove?id=" + encodeURIComponent(id)), { method: "POST", body: "" })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || ("HTTP " + r.status)); return j; }); })
        .then(function (j) { S.mediaBusy = false; S.status = "已移除自定义舞段 " + j.id; return refreshDanceLibrary(); })
        .catch(function (e) { S.mediaBusy = false; S.status = "移除失败：" + (e && e.message ? e.message : e); bump(); });
    }
    function finishOnboarding() {
      S.onboarding = false;
      try { localStorage.setItem("wcds_onboard_v1", "1"); } catch (e) {}
      bump();
    }
    function nativeStatusLabel(st) {
      return st === "running" ? "正常" : st === "unsupported" ? "当前系统不支持" : st === "error" ? "异常"
        : st === "building" ? "准备中" : st === "starting" ? "启动中" : st === "offline" ? "未连接（重试中）" : "未知";
    }

    function setNativeSource(src) {
      S.desiredSource = src;
      try {
        fetch(nativeUrl("/ctl?source=" + encodeURIComponent(src))).catch(function () {});
      } catch (e) {}
      setStatus("音源切到：" + sourceLabel(src) + (src === "mic" ? "（手机外放请把手机靠近电脑）" : ""));
      bump();
    }

    function cycleNativeSource() {
      var order = ["auto", "system", "mic"];
      var i = order.indexOf(S.desiredSource);
      setNativeSource(order[(i + 1) % order.length]);
    }

    // =============== Stage 8：程序化双人卡通骨骼舞（动作库 plugin/lib/moves.json，所有用户同一套） ===============
    var RIG_OPACITY = 0.40;

    function loadMoves() {
      if (!NATIVE_BASE || S.moves || S.movesLoading) return;
      S.movesLoading = true;
      try {
        fetch(NATIVE_BASE + "/moves").then(function (r) { return r.json(); }).then(function (j) {
          if (j && j.styles) { S.moves = j; bump(); }
          S.movesLoading = false;
        }).catch(function () { S.movesLoading = false; });
      } catch (e) { S.movesLoading = false; }
    }

    function ensureRigCanvas() {
      if (S.rigCanvas) return S.rigCanvas;
      var c = document.createElement("canvas");
      c.id = "wcds-dancer";
      c.setAttribute("aria-hidden", "true");
      // 插在频谱 canvas 之前 → 频谱柱画在角色上面，角色永远在最底层
      var ref = (S.canvas && S.canvas.parentNode === document.body) ? S.canvas : document.body.firstChild;
      document.body.insertBefore(c, ref);
      S.rigCanvas = c;
      S.rigCtx = c.getContext("2d");
      return c;
    }

    function rigActive(now) {
      if (!S.rigOn || !S.skinOn) return false;
      if (S.cue) return false;
      if (S.dancePaused) return false; // 音乐暂停/静音：小人（程序化骨骼舞）也一起暂时消失
      if (S.danceCurrent && S.danceCurrent.url) return false;  // 有视频舞段时让位给视频
      if (!S.moves) return false;
      if (S.mode === "native") {
        // 只在宿主判定「正在播放音乐」时才启用小人兜底；停乐后频谱照常留在底部，但小人不再出现
        if (!S.diag || !S.diag.musicActive) return false;
        return !!(S.lastFrameAt && now - S.lastFrameAt < 1500);
      }
      if (S.mode === "live") return !!(S.lastLoudAt && now - S.lastLoudAt < 1500);
      return false;
    }

    // BPM 分档选舞种：≥120 → 街舞；≤100 → 芭蕾；中间保持当前舞种（避免来回跳）
    function rigPickStyle() {
      var t = S.tempo;
      if (t && t.active && t.conf >= 0.45 && t.bpm > 0) {
        if (t.bpm >= 120) return "hiphop";
        if (t.bpm <= 100) return "ballet";
        if (S.rigStyle) return S.rigStyle;
        return (t.energy || 0) >= 0.45 ? "hiphop" : "ballet";
      }
      return S.rigStyle || "hiphop";
    }

    // 节拍时钟：以宿主 tempo 快照的「下一拍时刻」为网格原点，本机连续推进 + 轻拉同步
    function rigStep(now) {
      var r = S.rig;
      if (!r) {
        r = S.rig = { beat: 0, lastTs: now, beatMs: 545, style: null, cur: null, startBeat: 0, prevPose: null, lastPose: null, lastMove: null, seqCount: 0 };
      }
      var t = S.tempo;
      var hasTempo = !!(t && t.active && t.conf >= 0.45 && t.bpm > 0);
      var bm = hasTempo ? 60000 / t.bpm : 60000 / 110; // 无节拍快照时按 110 BPM 自由律动
      var dt = Math.max(0, Math.min(250, now - r.lastTs));
      r.lastTs = now;
      r.beat += dt / r.beatMs;
      r.beatMs = bm;
      if (hasTempo && t.at && t.nextBeatInMs > 0) {
        // 宿主给的是「下一拍」的时刻 → 只能算拍点相位；本机 r.beat 自己连续累加，只做相位纠偏
        var target = (now - (t.at + t.nextBeatInMs)) / bm;
        var gp = target - Math.floor(target);          // 拍点网格相位 [0,1)
        var mine = r.beat - Math.floor(r.beat);
        var err = mine - gp;
        if (err > 0.5) err -= 1; else if (err < -0.5) err += 1;
        if (Math.abs(err) > 0.35) r.beat -= err; else r.beat -= err * 0.08;
      }
      var style = rigPickStyle();
      if (style !== r.style) { r.style = style; r.cur = null; r.prevPose = null; r.startBeat = r.beat; }
      S.rigStyle = style;
      var lib = S.moves.styles[style];
      if (!lib || !lib.moves || !lib.moves.length) return null;
      if (!r.cur || r.beat >= r.startBeat + r.cur.move.beats) {
        if (r.lastPose) r.prevPose = r.lastPose; // 从上一帧真实姿态起跳，换段不跳变
        var pool = lib.moves.filter(function (m) { return m.id !== r.lastMove; });
        if (!pool.length) pool = lib.moves;
        var pick = pool[Math.floor(Math.random() * pool.length)];
        if (hasTempo && (t.energy || 0) > 0.6) {
          var hot = pool.filter(function (m) { return m.energy >= 0.45; });
          if (hot.length) pick = hot[Math.floor(Math.random() * hot.length)];
        }
        r.cur = { move: pick };
        r.lastMove = pick.id;
        r.startBeat = r.beat;
        r.seqCount++;
      }
      var move = r.cur.move;
      var tt = (r.beat - r.startBeat) / move.beats;
      tt = Math.max(0, Math.min(1, tt));
      var pose = rigEvalPose(lib.poses, move, tt);
      var elapsed = r.beat - r.startBeat;
      if (r.prevPose && elapsed < 0.5) { // 0.5 拍平滑过渡到新动作
        var a = elapsed / 0.5; a = a * a * (3 - 2 * a);
        var blended = new Array(pose.length);
        for (var i = 0; i < pose.length; i++) blended[i] = r.prevPose[i] + (pose[i] - r.prevPose[i]) * a;
        pose = blended;
      }
      r.lastPose = pose;
      r.t = tt; r.progress = elapsed;
      return { pose: pose, style: style, move: move };
    }

    function rigEvalPose(poses, move, t) {
      var seq = move.seq, a = seq[0], b = seq[seq.length - 1];
      for (var i = 0; i < seq.length - 1; i++) {
        if (t >= seq[i][0] && t <= seq[i + 1][0]) { a = seq[i]; b = seq[i + 1]; break; }
      }
      var pa = poses[a[1]], pb = poses[b[1]];
      if (!pa) { pa = poses[Object.keys(poses)[0]]; }
      if (!pb) pb = pa;
      var span = b[0] - a[0];
      var k = span > 0 ? (t - a[0]) / span : 1;
      k = Math.max(0, Math.min(1, k)); k = k * k * (3 - 2 * k);
      var out = new Array(pa.length);
      for (var j = 0; j < pa.length; j++) out[j] = pa[j] + (pb[j] - pa[j]) * k;
      return out;
    }

    function rigRR(ctx, x, y, w, h, r) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
      else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    }

    var RIG_CHAR = {
      A: { // DeepSeek 蓝发卫衣吉祥物
        hoodie: "#3a7bea", hoodieDark: "#2a5fc4", pants: "#d7e4fb", shoe: "#3e9df0",
        skin: "#ffd9c2", hair: "#2f78e6", hairLight: "#9fd8f8", accent: "#bfe6ff", head: "hair"
      },
      B: { // OpenAI 银头盔角色
        hoodie: "#2a3648", hoodieDark: "#1d2735", pants: "#28384a", shoe: "#35c9b6",
        skin: "#ffd9c2", helmet: "#d9e0e8", helmetDark: "#aeb9c6", accent: "#3fd0bd", head: "helmet"
      }
    };

    // 二维卡通骨骼渲染：pose = [x, y, lean, head, squash, sl, el, sr, er, hl, kl, hr, kr]
    function rigDrawDancer(ctx, cx, groundY, h, pose, C, flip) {
      var x = pose[0] * h, y = pose[1] * h, lean = pose[2], headTilt = pose[3], squash = pose[4];
      var sl = pose[5], el = pose[6], sr = pose[7], er = pose[8], hl = pose[9], kl = pose[10], hr = pose[11], kr = pose[12];
      var D = Math.PI / 180;
      ctx.save();
      ctx.translate(cx + (flip ? -x : x), groundY - y);
      if (flip) ctx.scale(-1, 1);

      // 地面投影
      ctx.fillStyle = "rgba(0,0,0,0.10)";
      ctx.beginPath(); ctx.ellipse(0, -0.01 * h, 0.30 * h, 0.05 * h, 0, 0, Math.PI * 2); ctx.fill();

      ctx.scale(1, squash);
      var hipY = -0.34 * h;

      // 腿（Q 版短腿：大腿 0.175h + 小腿 0.165h + 鞋）
      function leg(side, ha, ka) {
        var hx = side * 0.06 * h, hy = hipY;
        var a1 = ha * D;
        var kx = hx + side * Math.sin(a1) * 0.175 * h, ky = hy + Math.cos(a1) * 0.175 * h;
        var a2 = (ha + ka) * D;
        var fx = kx + side * Math.sin(a2) * 0.165 * h, fy = ky + Math.cos(a2) * 0.165 * h;
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.strokeStyle = C.pants; ctx.lineWidth = 0.12 * h;
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
        ctx.fillStyle = C.shoe;
        ctx.beginPath(); ctx.ellipse(fx + side * 0.02 * h, fy + 0.015 * h, 0.075 * h, 0.045 * h, side * 0.25, 0, Math.PI * 2); ctx.fill();
      }
      leg(-1, hl, kl); leg(1, hr, kr);

      // 躯干组（绕骨盆旋转）
      ctx.save();
      ctx.translate(0, hipY);
      ctx.rotate(lean * D);

      var torsoH = 0.30 * h;
      // 手臂：shoulder 0=下垂 90=平举 160=上举；elbow 为相对弯曲
      function arm(side, sa, ea, front) {
        var sx = side * 0.125 * h, sy = -torsoH + 0.035 * h;
        var a1 = sa * D;
        var ex = sx + side * Math.sin(a1) * 0.15 * h, ey = sy + Math.cos(a1) * 0.15 * h;
        var a2 = (sa + ea) * D;
        var hx2 = ex + side * Math.sin(a2) * 0.14 * h, hy2 = ey + Math.cos(a2) * 0.14 * h;
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.strokeStyle = front ? C.hoodie : C.hoodieDark; ctx.lineWidth = 0.095 * h;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.lineWidth = 0.085 * h;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(hx2, hy2); ctx.stroke();
        ctx.fillStyle = C.skin;
        ctx.beginPath(); ctx.arc(hx2, hy2, 0.048 * h, 0, Math.PI * 2); ctx.fill();
      }
      arm(-1, sl, el, false); arm(1, sr, er, false);

      // 躯干（卫衣）
      ctx.fillStyle = C.hoodie;
      rigRR(ctx, -0.145 * h, -torsoH, 0.29 * h, torsoH + 0.03 * h, 0.09 * h); ctx.fill();
      ctx.fillStyle = C.accent;
      rigRR(ctx, -0.145 * h, -0.05 * h, 0.29 * h, 0.055 * h, 0.028 * h); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(0, -torsoH * 0.62, 0.042 * h, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.hoodie;
      ctx.beginPath(); ctx.arc(0, -torsoH * 0.62, 0.024 * h, 0, Math.PI * 2); ctx.fill();

      // 头（绕脖子转 headTilt）
      ctx.save();
      ctx.translate(0, -torsoH + 0.01 * h);
      ctx.rotate(headTilt * D);
      ctx.translate(0, torsoH - 0.01 * h);
      var headY = -torsoH - 0.12 * h, hr = 0.20 * h;
      ctx.fillStyle = C.skin;
      ctx.beginPath(); ctx.arc(0, headY, hr, 0, Math.PI * 2); ctx.fill();
      if (C.head === "hair") {
        ctx.fillStyle = C.hair;
        ctx.beginPath(); ctx.arc(0, headY, hr * 1.04, Math.PI * 1.02, Math.PI * 1.98); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.ellipse(-0.07 * h, headY - hr * 0.45, 0.11 * h, 0.08 * h, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0.07 * h, headY - hr * 0.45, 0.11 * h, 0.08 * h, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = C.hair; ctx.lineWidth = 0.035 * h; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(0.01 * h, headY - hr * 1.0); ctx.quadraticCurveTo(0.05 * h, headY - hr * 1.45, 0.13 * h, headY - hr * 1.38); ctx.stroke();
        ctx.strokeStyle = C.hairLight; ctx.lineWidth = 0.045 * h;
        ctx.beginPath(); ctx.arc(0, headY, hr * 1.06, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
        ctx.fillStyle = C.hairLight;
        ctx.beginPath(); ctx.ellipse(-hr * 1.0, headY, 0.045 * h, 0.075 * h, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(hr * 1.0, headY, 0.045 * h, 0.075 * h, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = C.helmet;
        ctx.beginPath(); ctx.arc(0, headY - 0.005 * h, hr * 1.07, Math.PI * 0.98, Math.PI * 2.02); ctx.closePath(); ctx.fill();
        ctx.fillStyle = C.helmetDark;
        ctx.beginPath(); ctx.ellipse(0, headY - hr * 0.42, hr * 0.82, hr * 0.20, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = C.accent;
        ctx.beginPath(); ctx.arc(-hr * 1.0, headY + 0.005 * h, 0.055 * h, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(hr * 1.0, headY + 0.005 * h, 0.055 * h, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.beginPath(); ctx.ellipse(-0.05 * h, headY - hr * 0.62, 0.05 * h, 0.022 * h, -0.35, 0, Math.PI * 2); ctx.fill();
      }
      if (C.head === "hair") {
        ctx.fillStyle = "#1e2430";
        ctx.beginPath(); ctx.arc(-0.065 * h, headY + 0.01 * h, 0.024 * h, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0.065 * h, headY + 0.01 * h, 0.024 * h, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(-0.058 * h, headY + 0.002 * h, 0.008 * h, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0.072 * h, headY + 0.002 * h, 0.008 * h, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = "#233042";
        rigRR(ctx, -0.10 * h, headY - 0.022 * h, 0.062 * h, 0.06 * h, 0.028 * h); ctx.fill();
        rigRR(ctx, 0.038 * h, headY - 0.022 * h, 0.062 * h, 0.06 * h, 0.028 * h); ctx.fill();
        ctx.fillStyle = C.accent;
        rigRR(ctx, -0.088 * h, headY - 0.012 * h, 0.038 * h, 0.022 * h, 0.01 * h); ctx.fill();
        rigRR(ctx, 0.05 * h, headY - 0.012 * h, 0.038 * h, 0.022 * h, 0.01 * h); ctx.fill();
      }
      ctx.fillStyle = "rgba(255,120,120,0.35)";
      ctx.beginPath(); ctx.ellipse(-0.115 * h, headY + 0.06 * h, 0.032 * h, 0.02 * h, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0.115 * h, headY + 0.06 * h, 0.032 * h, 0.02 * h, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#8a4a3a"; ctx.lineWidth = 0.018 * h; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(0, headY + 0.055 * h, 0.045 * h, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      ctx.restore();

      arm(-1, sl, el, true); arm(1, sr, er, true);

      ctx.restore(); // torso
      ctx.restore(); // character
    }

    function rigTick(now) {
      now = Date.now(); // 统一用墙钟：宿主 tempo.at / nextBeatInMs 都是 Date.now() 口径（rAF 传入的是 performance.now）
      var cv = ensureRigCanvas(); if (!cv) return;
      var on = rigActive(now);
      var target = on ? RIG_OPACITY : 0;
      S.rigOpacity += (target - S.rigOpacity) * (S._tickByTimer ? 0.35 : 0.12);
      if (Math.abs(target - S.rigOpacity) < 0.005) S.rigOpacity = target;
      if (S.rigOpacity <= 0.002) {
        if (cv.style.display !== "none") cv.style.display = "none";
        if (!on) return;
      } else {
        if (cv.style.display !== "block") cv.style.display = "block";
        var op = S.rigOpacity.toFixed(3);
        if (cv.style.opacity !== op) cv.style.opacity = op;
      }
      var stt = null;
      if (on) stt = rigStep(now);
      else if (S.rig && S.rig.lastPose && S.rig.style) stt = { pose: S.rig.lastPose, style: S.rig.style };
      if (!stt) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var W = window.innerWidth, H = window.innerHeight;
      var cw = Math.floor(W * dpr), chh = Math.floor(H * dpr);
      if (cv.width !== cw || cv.height !== chh) { cv.width = cw; cv.height = chh; }
      var ctx = S.rigCtx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      var h = Math.min(H * 0.40, W * 0.24);
      var groundY = H - Math.max(10, h * 0.07);
      // 很淡的舞台光晕，让角色"站"在画面里
      var g = ctx.createRadialGradient(W * 0.5, H * 0.98, h * 0.1, W * 0.5, H * 0.98, W * 0.28);
      g.addColorStop(0, "rgba(110,170,255,0.10)");
      g.addColorStop(1, "rgba(110,170,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, H * 0.5, W, H * 0.5);
      var pose = stt.pose;
      // 双人站位：DeepSeek 蓝发（左，正向）+ OpenAI 银盔（右，镜像），同一套动作
      rigDrawDancer(ctx, W * 0.40, groundY, h, pose, RIG_CHAR.A, false);
      rigDrawDancer(ctx, W * 0.60, groundY, h, pose, RIG_CHAR.B, true);
    }

    // ---------------- 绘制 ----------------
    function paint(now) {
      if (window.__WCDS_GEN__ !== S._gen) { S.raf = 0; return; } // 旧实例退场
      S.raf = requestAnimationFrame(paint);
      drawFrame(now);
    }

    // 单帧绘制（rAF 与后台定时器共用，窗口被遮挡时频谱柱也能继续画）
    function drawFrame(now) {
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
      try { rigTick(now); } catch (e) {}

      if (!S.skinOn) return;

      if (S.mode === "native" && S.nativeBands) {
        for (var k = 0; k < BANDS; k++) {
          var tv = Math.max(0, Math.min(1, S.nativeBands[k] || 0));
          S.bands[k] += (tv - S.bands[k]) * 0.6;
        }
      } else if (S.mode === "live") liveBands(); else fakeBands(now);

      var dark = document.body.hasAttribute("data-ds-dark-theme") || document.documentElement.hasAttribute("data-ds-dark-theme");
      // 彩色点阵 LED 频谱：64 段点阵柱 + 柱顶上方贯穿全屏的山峰状点阵折线 + 上升/掉落小方块粒子
      // 高度压到屏幕底部约 28%（上限 300px），尽量不挡正文与输入框；停乐时自然衰减成底部很矮的底边
      var maxH = Math.min(H * 0.28, 300);
      var gap = Math.max(1.5, W * 0.0016);
      var bw = (W - gap * (BANDS + 1)) / BANDS;
      var cell = Math.max(4, Math.min(7, W * 0.0046)); // 点阵间距
      var dot = cell * 0.62;
      var rows = Math.max(4, Math.floor(maxH / cell));
      var stepY = maxH / rows;
      var stops = [
        [255, 200, 74],  // 金
        [255, 122, 72],  // 橙红
        [255, 80, 158],  // 玫红
        [210, 96, 255],  // 亮紫
        [118, 130, 255], // 蓝紫
        [58, 214, 240],  // 青
        [86, 242, 166]   // 青绿
      ];
      function palAt(t) {
        t = Math.max(0, Math.min(1, t)) * (stops.length - 1);
        var a = Math.floor(t), b = Math.min(stops.length - 1, a + 1), f = t - a;
        var A = stops[a], B = stops[b];
        return [Math.round(A[0] + (B[0] - A[0]) * f), Math.round(A[1] + (B[1] - A[1]) * f), Math.round(A[2] + (B[2] - A[2]) * f)];
      }
      var baseA = dark ? 0.94 : 0.80;
      // 底部彩色环境光
      var glow = ctx.createLinearGradient(0, H - maxH, 0, H);
      glow.addColorStop(0, "rgba(120,150,255,0)");
      glow.addColorStop(0.55, "rgba(150,110,255," + (dark ? "0.07" : "0.04") + ")");
      glow.addColorStop(1, "rgba(255,120,190," + (dark ? "0.14" : "0.08") + ")");
      ctx.fillStyle = glow;
      ctx.fillRect(0, H - maxH, W, maxH);

      var nowMs = Date.now();
      var dt = Math.min(0.05, Math.max(0.001, (nowMs - (S._specAt || nowMs - 16)) / 1000));
      S._specAt = nowMs;
      if (!S._parts) S._parts = [];
      if (!S._ridge) S._ridge = new Array(BANDS);
      S._partAcc = (S._partAcc || 0) + dt;

      for (var i = 0; i < BANDS; i++) {
        var v = Math.max(0, Math.min(1, S.bands[i]));
        var amt = Math.pow(v, 1.5);
        var hRows = Math.round(amt * rows);
        if (hRows < 1 && v > 0.04) hRows = 1;
        var x0 = gap + i * (bw + gap);
        var c = palAt(i / (BANDS - 1));
        var cols = Math.max(1, Math.floor(bw / cell));
        var padX = (bw - cols * cell) / 2 + (cell - dot) / 2;
        // 柱体：点阵小方块，底部更亮，顶部略透
        for (var r = 0; r < hRows; r++) {
          var fade = 0.58 + 0.42 * (r / Math.max(1, hRows - 1));
          ctx.fillStyle = "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + (baseA * fade).toFixed(3) + ")";
          var y = H - (r + 0.5) * stepY - (cell - dot) / 2;
          for (var cc = 0; cc < cols; cc++) {
            ctx.fillRect(x0 + padX + cc * cell, y, dot, dot);
          }
        }
      }

      // 山峰状点阵折线：位于柱状图上方，用局部对比度拉出尖锐峰谷，再用密集小方点连成山脊线
      var ridge = new Array(BANDS);
      for (var m = 0; m < BANDS; m++) {
        var rv = Math.max(0, Math.min(1, S.bands[m]));
        var nbL = Math.max(0, Math.min(1, S.bands[Math.max(0, m - 1)] || 0));
        var nbR = Math.max(0, Math.min(1, S.bands[Math.min(BANDS - 1, m + 1)] || 0));
        var sharp = Math.max(0, rv - (nbL + nbR) * 0.36);
        var targetR = Math.max(0.05, Math.min(1, 0.10 + 0.62 * Math.pow(rv, 0.9) + 0.72 * sharp));
        var prevR = S._ridge[m] === undefined ? 0.2 : S._ridge[m];
        S._ridge[m] = prevR + (targetR - prevR) * 0.55;
        ridge[m] = S._ridge[m];
      }
      function ridgeX(idx) { return gap + idx * (bw + gap) + bw / 2; }
      function ridgeY(idx) { return H - maxH * (0.54 + 0.43 * ridge[idx]); }
      var lineDot = Math.max(2.2, dot * 0.56);
      var lineA = dark ? 0.92 : 0.72;
      for (var li = 0; li < BANDS - 1; li++) {
        var lx1 = ridgeX(li), ly1 = ridgeY(li), lx2 = ridgeX(li + 1), ly2 = ridgeY(li + 1);
        var segLen = Math.hypot(lx2 - lx1, ly2 - ly1);
        var segSteps = Math.max(1, Math.round(segLen / (lineDot * 1.45)));
        for (var ss = 0; ss < segSteps; ss++) {
          var tt = ss / segSteps;
          var px = lx1 + (lx2 - lx1) * tt - lineDot / 2;
          var py = ly1 + (ly2 - ly1) * tt - lineDot / 2;
          var pc = palAt((li + tt) / (BANDS - 1));
          // 柔光底 + 近白色亮点，形成参考视频里粉白/青白相间的 LED 山脊
          ctx.fillStyle = "rgba(" + pc[0] + "," + pc[1] + "," + pc[2] + ",0.22)";
          ctx.fillRect(px - lineDot * 0.55, py - lineDot * 0.55, lineDot * 2.1, lineDot * 2.1);
          ctx.fillStyle = "rgba(" + Math.round(pc[0] * 0.35 + 170) + "," + Math.round(pc[1] * 0.35 + 170) + "," + Math.round(pc[2] * 0.35 + 170) + "," + lineA + ")";
          ctx.fillRect(px, py, lineDot, lineDot);
        }
      }
      // 山峰尖顶再点亮一颗白点
      for (var pi = 1; pi < BANDS - 1; pi++) {
        if (ridge[pi] > ridge[pi - 1] + 0.015 && ridge[pi] >= ridge[pi + 1] + 0.015 && ridge[pi] > 0.34) {
          var hd = lineDot * 1.55;
          ctx.fillStyle = "rgba(255,255,255," + (dark ? 0.92 : 0.7) + ")";
          ctx.fillRect(ridgeX(pi) - hd / 2, ridgeY(pi) - hd / 2, hd, hd);
        }
      }

      // 小方块粒子：从频段顶部喷出，先上升后被重力拉回掉落；也有一部分从高频区直接下落
      for (var sp = S._parts.length - 1; sp >= 0; sp--) {
        var p = S._parts[sp];
        p.life -= dt;
        if (p.life <= 0) { S._parts.splice(sp, 1); continue; }
        p.vy += p.g * dt;
        p.y += p.vy * dt;
        p.x += p.vx * dt + Math.sin((p.life + p.phase) * 5.2) * p.sway * dt;
        if (p.y > H - 1) { p.y = H - 1; p.vy = -p.vy * 0.25; p.vx *= 0.6; }
        var al = Math.min(1, p.life / 0.5) * (dark ? 0.95 : 0.82);
        ctx.fillStyle = "rgba(" + p.c[0] + "," + p.c[1] + "," + p.c[2] + "," + al.toFixed(3) + ")";
        var sz = p.sz;
        ctx.fillRect(p.x, p.y, sz, sz);
        if (dark) {
          ctx.fillStyle = "rgba(255,255,255," + (al * 0.62).toFixed(3) + ")";
          ctx.fillRect(p.x + sz * 0.28, p.y + sz * 0.28, sz * 0.36, sz * 0.36);
        }
      }
      while (S._partAcc > 0.022 && S._parts.length < 140) {
        S._partAcc -= 0.022;
        var bi = Math.floor(Math.random() * BANDS);
        var bv = Math.max(0, Math.min(1, S.bands[bi]));
        if (bv < 0.16) continue;
        var bx = gap + bi * (bw + gap) + Math.random() * bw;
        var bc = palAt(bi / (BANDS - 1));
        var topY = H - Math.pow(bv, 1.5) * maxH;
        var up = Math.random() < 0.62;
        S._parts.push({
          // 起点抬到柱顶上方，避免粒子被密集点阵吃掉；下落的粒子从频谱区上半部散落
          x: bx,
          y: up ? topY - Math.random() * maxH * 0.10 : H - maxH * (0.50 + Math.random() * 0.55),
          vx: (Math.random() - 0.5) * 18,
          vy: up ? -(52 + Math.random() * 88) : (22 + Math.random() * 46),
          g: 66 + Math.random() * 46,
          sway: 4 + Math.random() * 10,
          life: 1.15 + Math.random() * 0.95,
          phase: Math.random() * 6.28,
          c: bc,
          sz: dot * (0.65 + Math.random() * 1.05)
        });
      }
      if (S._partAcc > 0.5) S._partAcc = 0.5;
    }

    // ---------------- DOM 挂载 ----------------
    function mount() {
      // 单实例保护：宿主热重载/重复注入 client.js 时，先停掉上一实例的 rAF、定时器和事件流，
      // 再清掉它留下的 canvas / video 节点，避免新旧两套皮肤叠在一起出现重影。
      var myGen = ((window.__WCDS_GEN__ || 0) + 1) >>> 0;
      window.__WCDS_GEN__ = myGen;
      S._gen = myGen;
      var prevState = window.__WCDS__;
      if (prevState && prevState !== S) {
        try { if (prevState.raf) cancelAnimationFrame(prevState.raf); } catch (e) {}
        try { if (prevState.danceTicker) clearInterval(prevState.danceTicker); } catch (e) {}
        try { if (prevState.statusTimer) clearTimeout(prevState.statusTimer); } catch (e) {}
        try { if (prevState.es) prevState.es.close(); } catch (e) {}
        try { if (prevState.video) prevState.video.pause(); } catch (e) {}
        try { if (prevState.danceEl) prevState.danceEl.pause(); } catch (e) {}
        try { if (prevState.danceElB) prevState.danceElB.pause(); } catch (e) {}
      }
      ["wcds-canvas", "wcds-video", "wcds-dance", "wcds-dance-b", "wcds-dancer"].forEach(function (id) {
        var els = document.querySelectorAll("#" + id);
        for (var i = 0; i < els.length; i++) { try { els[i].remove(); } catch (e) {} }
      });
      var oldStyles = document.querySelectorAll("#" + STYLE_ID);
      for (var si = 0; si < oldStyles.length; si++) { try { oldStyles[si].remove(); } catch (e) {} }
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
      loadPrefs();
      if (!(typeof window !== "undefined" && window.__WCDS_HUD__)) {
        try { if (localStorage.getItem("wcds_onboard_v1") !== "1") { S.onboarding = true; S.onboardStep = 0; } } catch (e) {}
      }
      try { window.__WCDS__ = S; } catch (e) {} // 调试用：可在 DevTools 里看跳舞层状态
      startDanceTicker();
      startNative();
      if (!S.raf) S.raf = requestAnimationFrame(paint);
    }

    function unmount() {
      if (S._gen && window.__WCDS_GEN__ !== S._gen) return; // 已被新实例接管，不要拆新实例的 DOM
      stopDanceTicker();
      if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
      stopNative();
      stopLive();
      if (S.statusTimer) { clearTimeout(S.statusTimer); S.statusTimer = 0; }
      if (S.video && S.video.parentNode) S.video.parentNode.removeChild(S.video);
      S.video = null; S.cue = null; S.cueId = null;
      if (S.danceFadeTimer) { clearTimeout(S.danceFadeTimer); S.danceFadeTimer = 0; }
      if (S.danceEl && S.danceEl.parentNode) S.danceEl.parentNode.removeChild(S.danceEl);
      if (S.danceElB && S.danceElB.parentNode) S.danceElB.parentNode.removeChild(S.danceElB);
      S.danceEl = null; S.danceElB = null; S.dancePendingSwitch = null; S.danceFade = null; S.danceClipId = null; S.danceVisible = false; S.danceOpacity = 0;
      S.tempo = null; S.dances = []; S.danceCurrent = null; S.danceSeq = null; S.showSettings = false;
      if (S.rigCanvas && S.rigCanvas.parentNode) S.rigCanvas.parentNode.removeChild(S.rigCanvas);
      S.rigCanvas = null; S.rigCtx = null; S.rig = null; S.rigOpacity = 0; S.rigStyle = null; S.lastFrameAt = 0; S.lastLoudAt = 0;
      if (S.canvas && S.canvas.parentNode) S.canvas.parentNode.removeChild(S.canvas);
      S.canvas = null;
      S.ctx2d = null;
      var st = document.getElementById(STYLE_ID);
      if (st) st.remove();
      ["wcds-canvas", "wcds-video", "wcds-dance", "wcds-dance-b", "wcds-dancer"].forEach(function (id) {
        var els = document.querySelectorAll("#" + id);
        for (var i = 0; i < els.length; i++) { try { els[i].remove(); } catch (e) {} }
      });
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
      // Stage 25：原生采集未就绪/出错时的明示提示（错误常驻，不自动消失）
      var nativeErr = S.nativeStatus === "error" ? (S.nativeError || "原生音频采集启动失败") : (S.nativeError || "");
      var nativePending = (S.nativeStatus === "building" || S.nativeStatus === "starting") && !nativeOn;
      var nativeOffline = S.nativeStatus === "offline" && !nativeOn;
      var nativeBanner = nativeErr
        ? h("div", { className: "wcds-tip wcds-tip-error", title: nativeErr }, "⚠ 原生音频采集不可用：" + nativeErr + (nativeOn ? "" : "（可点「接入系统音频（共享）」临时回退）"))
        : (nativePending ? h("div", { className: "wcds-tip" }, S.nativeStatus === "building" ? "⏳ 正在准备原生音频采集组件…" : "⏳ 正在启动原生音频采集…")
          : (nativeOffline ? h("div", { className: "wcds-tip" }, "⏳ 未找到本机音频服务，正在自动重试…") : null));
      var helperLabel = S.helper && S.helper.mode ? (S.helper.mode === "prebuilt" ? "随包预编译 · 无需 Xcode CLT" : (S.helper.mode === "compiled" ? "本机源码编译" : "已有运行时二进制")) : "未准备";
      var curOp = S.opacityOverride > 0 ? S.opacityOverride : (S.danceBaseOpacity || 0.15);
      // 传字符串，避免渲染出重复的小数位
      curOp = Math.round(curOp * 100) / 100;
      var settingsPanel = S.showSettings ? h("div", { className: "wcds-panel" },
        h("div", { className: "wcds-row" },
          h("span", null, "舞蹈透明度"),
          h("input", { type: "range", min: 0.05, max: 0.30, step: 0.01, value: curOp, "aria-label": "舞蹈透明度",
            onChange: function (e) { setDanceOpacity(e.target.value); } }),
          h("span", null, curOp.toFixed(2))
        ),
        h("div", { className: "wcds-row" },
          h("span", null, "舞种模式"),
          h("select", { value: S.stylePref, "aria-label": "舞种模式", onChange: function (e) { setStylePref(e.target.value); } },
            h("option", { value: "auto" }, "自动（按歌曲节奏分档）"),
            h("option", { value: "hiphop" }, "只跳街舞"),
            h("option", { value: "ballet" }, "只跳芭蕾"),
            h("option", { value: "kpop" }, "只跳 K-pop 编舞"),
            h("option", { value: "vogue" }, "只跳 Voguing 编舞"),
            h("option", { value: "yongchun" }, "天下第一好 Dancing Only")
          )
        ),
        h("div", { className: "wcds-row" },
          h("span", null, "音源灵敏度"),
          h("input", { type: "range", min: 0.5, max: 2, step: 0.05, value: S.sensitivity || 1, "aria-label": "音源灵敏度",
            onChange: function (e) { setSensitivity(e.target.value); } }),
          h("span", null, Number(S.sensitivity || 1).toFixed(2))
        ),
        h("div", { className: "wcds-row wcds-status-row" },
          "舞段：" + (S.builtinDances || 0) + " 个内置 · " + (S.customDances || []).length + " 个自定义 · 已绑定歌曲 " + ((S.songList || []).length) + " 首"
        ),
        h("div", { className: "wcds-row" },
          h("button", { className: "wcds-btn", type: "button", disabled: !!S.mediaBusy, title: "导入本地舞蹈视频（mp4/mov），自动切分动作单元（需要本机有 ffmpeg）", onClick: function () { var el = document.getElementById("wcds-import-video"); if (el) el.click(); } }, S.mediaBusy ? "⏳ 处理中…" : "导入舞段视频"),
          h("select", { id: "wcds-import-style", defaultValue: "", "aria-label": "导入舞段的舞种" },
            h("option", { value: "" }, "舞种：不限定"),
            h("option", { value: "hiphop" }, "街舞 Hip-hop"),
            h("option", { value: "ballet" }, "芭蕾 Ballet"),
            h("option", { value: "kpop" }, "K-pop"),
            h("option", { value: "vogue" }, "Voguing"),
            h("option", { value: "yongchun" }, "天下第一好")
          ),
          h("input", { id: "wcds-import-video", type: "file", accept: "video/mp4,video/quicktime,.mp4,.mov", style: { display: "none" },
            onChange: function (e) { var f = e.target.files && e.target.files[0]; if (f) importDanceFile(f); e.target.value = ""; } })
        ),
        h("div", { className: "wcds-row" },
          h("select", { id: "wcds-bind-dance", defaultValue: "", "aria-label": "要绑定的舞段", style: { maxWidth: "150px" } },
            h("option", { value: "" }, "选择舞段…"),
            (S.dances || []).map(function (d) { return h("option", { key: d.id, value: d.id }, (d.title || d.id) + (d.style ? " · " + styleLabel(d.style) : "")); })
          ),
          h("select", { id: "wcds-bind-mode", defaultValue: "song", "aria-label": "绑定方式" },
            h("option", { value: "song" }, "整首歌"),
            h("option", { value: "section" }, "仅这段音乐")
          ),
          h("button", { className: "wcds-btn", type: "button", disabled: !!S.mediaBusy, title: "选择本地音频文件绑定到所选舞段（需要 ffmpeg 生成指纹）", onClick: function () { var el = document.getElementById("wcds-import-audio"); if (el) el.click(); } }, "绑定歌曲"),
          h("input", { id: "wcds-import-audio", type: "file", accept: "audio/*,.mp3,.m4a,.wav,.flac,.aac,.ogg", style: { display: "none" },
            onChange: function (e) { var f = e.target.files && e.target.files[0]; if (f) bindAudioFile(f); e.target.value = ""; } })
        ),
        ((S.customDances || []).length) ? h("div", { className: "wcds-row wcds-status-row" },
          "自定义：" + S.customDances.slice(0, 2).map(function (c) { return (c.title || c.id) + "（" + (c.style ? styleLabel(c.style) : "不限") + "）"; }).join("、") + ((S.customDances || []).length > 2 ? " 等 " + S.customDances.length + " 个" : ""),
          h("select", { id: "wcds-remove-dance", defaultValue: "", "aria-label": "选择要移除的自定义舞段" },
            h("option", { value: "" }, "移除…"),
            S.customDances.map(function (c) { return h("option", { key: c.id, value: c.id }, c.title || c.id); })
          ),
          h("button", { className: "wcds-btn", type: "button", disabled: !!S.mediaBusy, onClick: removeCustomDance }, "移除")
        ) : null,
        (S.songList && S.songList.length) ? h("div", { className: "wcds-status-row" },
          "绑定：" + S.songList.map(function (s) { return (s.title || s.id) + " → " + s.dance + (s.mode === "section" ? "（片段）" : ""); }).join("、")
        ) : null,
        S.status ? h("div", { className: "wcds-status-row", style: { opacity: 0.95 } }, S.status) : null,
        h("div", { className: "wcds-row wcds-status-row" },
          h("span", null, "原生采集：" + nativeStatusLabel(S.nativeStatus)),
          h("span", null, "· 组件：" + helperLabel + (S.helper && S.helper.version ? "（" + S.helper.version + "）" : ""))
        ),
        h("div", { className: "wcds-row wcds-status-row" },
          h("span", null, "当前音源：" + sourceLabel(S.diag.source || S.nativeSrc) + " · 音乐判定：" + (S.diag.musicActive ? "播放中" : (nativeOn ? "静音/未检测到" : "等待采集")) + " · 活跃度 " + Number(S.diag.musicSmooth || 0).toFixed(2)),
          h("button", { className: "wcds-btn", type: "button", title: "重新查看首次使用引导", onClick: function () { S.onboarding = true; S.onboardStep = 0; S.showSettings = false; bump(); } }, "引导")
        ),
        (S.nativeStatus === "error" && nativeErr) ? h("div", { className: "wcds-status-row", style: { color: "#fca5a5" } }, "⚠ " + nativeErr) : null
      ) : null;

      // P1-7：首次使用 3 步引导（权限与采集 → 放歌测试 → 音源选择），可跳过，写 localStorage 后不再自动弹
      var onboarding = null;
      if (S.onboarding) {
        var obStep = S.onboardStep || 0;
        var obBody;
        if (obStep === 0) {
          obBody = h(React.Fragment, null,
            h("div", null, "插件靠一个小采集组件读取电脑正在播放的声音（或麦克风收到的外放），让频谱和舞蹈跟着音乐动。"),
            h("div", null, "首次启动系统会弹「录制系统音频」「麦克风」两个授权框，请都点允许（授权对象是 DeepSeek Harness）。"),
            h("div", { className: "wcds-status-row", style: { opacity: 0.95 } }, "当前原生采集：" + nativeStatusLabel(S.nativeStatus) + (nativeErr ? " — " + nativeErr : (S.nativeStatus === "running" ? " ✅" : "（就绪后会自动变成正常）"))),
            h("div", { style: { opacity: 0.75 } }, "没弹窗或误点拒绝：系统设置 → 隐私与安全性 → 录屏与系统录音 / 麦克风 里重新勾选，然后重启 App。")
          );
        } else if (obStep === 1) {
          obBody = h(React.Fragment, null,
            h("div", null, "现在随便放一首歌（电脑外放或耳机都可以）。"),
            h("div", { className: "wcds-status-row", style: { opacity: 0.95 } }, S.diag.musicActive ? "✅ 已检测到音乐，频谱和舞蹈会亮起/淡入。" : "⏳ 还没检测到音乐（活跃度 " + Number(S.diag.musicSmooth || 0).toFixed(2) + "）。"),
            h("div", { style: { opacity: 0.75 } }, "检测不到？先确认音量正常；下一步可以换成麦克风，或在设置里调高「音源灵敏度」。")
          );
        } else {
          obBody = h(React.Fragment, null,
            h("div", null, "选择音源：电脑/耳机播放选「自动」或「系统输出」；手机外放选「麦克风」并把手机放在电脑旁 30–50cm。"),
            h("div", { style: { display: "flex", gap: "8px" } },
              ["auto", "system", "mic"].map(function (v) {
                return h("button", {
                  key: v, type: "button",
                  className: "wcds-btn" + (S.desiredSource === v ? " wcds-btn-primary" : ""),
                  onClick: function () { setNativeSource(v); bump(); }
                }, (S.desiredSource === v ? "✓ " : "") + sourceLabel(v));
              })
            ),
            h("div", { className: "wcds-status-row" }, "当前选用：" + sourceLabel(S.desiredSource) + " · 实际在用：" + sourceLabel(S.diag.source || S.nativeSrc))
          );
        }
        onboarding = h("div", { className: "wcds-onboard-mask" },
          h("div", { className: "wcds-onboard", role: "dialog", "aria-label": "首次使用引导" },
            h("div", { className: "wcds-onboard-title" }, "欢迎使用 Wing Chun Dance Dynamic Skin"),
            h("div", { className: "wcds-onboard-steps" }, "第 " + (obStep + 1) + " / 3 步 · " + ["权限与采集", "放歌测试", "音源选择"][obStep]),
            h("div", { className: "wcds-onboard-body" }, obBody),
            h("div", { className: "wcds-onboard-actions" },
              obStep > 0 ? h("button", { className: "wcds-btn", type: "button", onClick: function () { S.onboardStep = obStep - 1; bump(); } }, "上一步") : null,
              h("button", { className: "wcds-btn", type: "button", onClick: finishOnboarding }, "跳过"),
              obStep < 2
                ? h("button", { className: "wcds-btn wcds-btn-primary", type: "button", onClick: function () { S.onboardStep = obStep + 1; bump(); } }, "下一步")
                : h("button", { className: "wcds-btn wcds-btn-primary", type: "button", onClick: finishOnboarding }, "开始使用")
            )
          )
        );
      }
      return h(React.Fragment, null,
        onboarding,
        settingsPanel,
        h("div", { className: "wcds-controls" },
          h("button", {
            className: "wcds-btn",
            type: "button",
            onClick: function () { S.skinOn = !S.skinOn; syncDance(); bump(); }
          }, S.skinOn ? "🎵 频谱：开" : "🎵 频谱：关"),
          srcBtn,
          h("button", {
            className: "wcds-btn",
            type: "button",
            title: "程序化双人卡通骨骼舞：随节拍自动切动作（≥120BPM 街舞 / ≤100BPM 芭蕾）",
            onClick: function () { S.rigOn = !S.rigOn; syncDance(); bump(); }
          }, S.rigOn ? "🕺 舞蹈：开" : "🕺 舞蹈：关"),
          fallbackBtn,
          h("button", {
            className: "wcds-btn",
            type: "button",
            title: "设置：舞蹈透明度、舞种模式（自动 / 只街舞 / 只芭蕾 / 只 K-pop / 只 Voguing / 天下第一好）",
            onClick: function () { S.showSettings = !S.showSettings; bump(); }
          }, S.showSettings ? "⚙ 收起设置" : "⚙ 设置")
        ),
        nativeBanner,
        (!S.showSettings && !nativeErr && S.status) ? h("div", { className: "wcds-tip" }, S.status) : null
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