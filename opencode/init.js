/* Wing Chun Dance Dynamic Skin — OpenCode Desktop GUI 插件（独立适配层）
 *
 * 思路：
 *   1. 用 Process 能力在独立端口 7910–7919 启动 Node 音频宿主（复用 plugin/lib/index.js，数据目录独立）
 *   2. 启动原生透明窗口 helper（opencode/native/hud-window，WKWebView）加载宿主的 /hud-v*.html：
 *      透明、无边框、alwaysOnTop、点击穿透、不抢键盘焦点；只在 OpenCode 位于前台时显示并跟随其主窗口
 *      （OpenCode 2.6.7 的 Embeds WebView 不支持透明背景，会显示成不透明白块，所以不用 AddWindow）
 *   3. 页面里复用现有 client.js 的频谱+双人舞渲染 + canvas 去白底
 *   4. 在 Settings 里提供原生设置页：舞种、音源、透明度、灵敏度、状态与开关
 *
 * 与 DSH 的关系：
 *   - 只读取/复制 DSH 插件里的宿主、素材、helper；不修改 plugin/ 的 DSH 入口
 *   - 数据目录 ~/.config/opencode/wcds-dance，端口 7910–7919，与 DSH 的 ~/.dsh 和 7891–7900 隔离
 */
const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

const PLUGIN_ID = "wingchun-dance-skin";
const PORT_START = 7910;
const PORT_END = 7919;

module.exports = plugin.defineWindow((ctx) => {
  const Process = ctx.GetService("Process");
  const Http = ctx.GetService("Http");
  const Store = ctx.GetService("Store");
  const App = ctx.GetService("App");
  const Toast = ctx.GetService("Toast");

  // 从日志目录推导 HOME（Rune 插件里不保证有 process.env）
  let HOME = "/Users/wanzhengyu";
  try {
    const logs = App.LogsDir && App.LogsDir();
    if (logs && logs.indexOf("/Library/Logs/") > 0) HOME = logs.split("/Library/Logs/")[0];
  } catch (e) {}
  const CONFIG_DIR = HOME + "/.config/opencode";
  const DATA_DIR = CONFIG_DIR + "/wcds-dance";
  const CUES_DIR = CONFIG_DIR + "/wcds-cues";
  const RUNTIME = DATA_DIR + "/runtime";

  const opacityStore = Store.Value("opacity", 0.15);
  const enabledStore = Store.Value("enabled", true);
  const changed = ctx.CreateSignal();

  const state = {
    hostPort: 0,
    hostToken: "",
    hudChild: null,
    hudKey: "",
    enabled: enabledStore.Get() !== false,
    opacity: Number(opacityStore.Get()) || 0.15,
    spawned: false,
    child: null,
    disposed: false,
    starting: true,
    error: "",
    status: {
      ok: false, status: "starting", error: "", source: "", desiredSource: "auto",
      stylePref: "auto", sensitivity: 1, musicActive: false, musicSmooth: 0,
      builtinDances: 0, helper: null,
    },
  };

  function fire() { try { changed.Fire(); } catch (e) {} }

  async function fetchJson(url, timeoutSec) {
    const r = await Http.FetchAsync({ url: url, method: "GET", timeout: timeoutSec || 4 });
    if (!r || !r.ok) throw new Error("HTTP " + (r ? r.status : "?"));
    if (r.json) return r.json;
    return JSON.parse(r.text || "{}");
  }

  async function probeHost() {
    for (let p = PORT_START; p <= PORT_END; p++) {
      try {
        const j = await fetchJson("http://127.0.0.1:" + p + "/handshake", 0.8);
        if (j && j.token && typeof j.plugin === "string" && j.plugin.indexOf("wing-chun-dance") === 0) {
          return { port: p, token: j.token };
        }
      } catch (e) {}
    }
    return null;
  }

  function spawnHost() {
    if (state.spawned) return;
    state.spawned = true;
    try {
      const proc = Process.Spawn({
        program: "/bin/bash",
        args: [RUNTIME + "/start.sh"],
        cwd: RUNTIME,
        env: {
          HOME: HOME,
          WCDS_PORT: String(PORT_START),
          WCDS_DANCE_DIR: DATA_DIR,
          WCDS_CUES_DIR: CUES_DIR,
          WCDS_HUD_DIR: RUNTIME + "/hud",
        },
      });
      state.child = proc;
      proc.Exited.Connect((exit) => {
        console.log("[wcds-oc] host exited", JSON.stringify(exit));
      });
    } catch (e) {
      state.error = "启动音频宿主失败：" + String(e && e.message ? e.message : e);
      fire();
    }
  }

  function hostUrl(pathWithQuery) {
    const sep = pathWithQuery.indexOf("?") >= 0 ? "&" : "?";
    return "http://127.0.0.1:" + state.hostPort + pathWithQuery + sep + "token=" + encodeURIComponent(state.hostToken || "");
  }

  async function ctl(query) {
    if (!state.hostPort) throw new Error("音频宿主尚未就绪");
    const r = await Http.FetchAsync({ url: hostUrl("/ctl?" + query), method: "GET", timeout: 5 });
    if (!r || !r.ok) throw new Error("控制请求失败 HTTP " + (r ? r.status : "?"));
    return r.json || {};
  }

  async function refreshStatus(forceFire) {
    if (!state.hostPort) return;
    try {
      const j = await fetchJson(hostUrl("/status?brief=1"), 4);
      const next = {
        ok: !!j.ok,
        status: j.status || "",
        error: j.error || "",
        source: j.source || "",
        desiredSource: j.desiredSource || "auto",
        stylePref: j.stylePref || "auto",
        sensitivity: typeof j.sensitivity === "number" ? j.sensitivity : 1,
        musicActive: !!j.musicActive,
        musicSmooth: Number(j.musicSmooth) || 0,
        builtinDances: Number(j.builtinDances) || 0,
        helper: j.helper || null,
      };
      const before = JSON.stringify(state.status);
      state.status = next;
      state.error = "";
      if (forceFire || before !== JSON.stringify(next)) fire();
    } catch (e) {
      if (!state.error) { state.error = String(e && e.message ? e.message : e); fire(); }
    }
  }

  const HUD_BIN = RUNTIME + "/native/hud-window";

  function stopHud() {
    try { if (state.hudChild) state.hudChild.Kill(); } catch (e) {}
    state.hudChild = null;
    state.hudKey = "";
  }

  function startHud(force) {
    if (state.disposed || !state.enabled || !state.hostPort) { stopHud(); return; }
    const key = state.hostPort + "|" + state.opacity;
    if (!force && state.hudChild && state.hudKey === key) return;
    stopHud();
    try {
      const url = "http://127.0.0.1:" + state.hostPort + "/hud-v7.html?v=" + Date.now();
      const proc = Process.Spawn({
        program: HUD_BIN,
        args: [url, String(state.opacity)],
        cwd: RUNTIME,
        env: { HOME: HOME },
      });
      state.hudChild = proc;
      state.hudKey = key;
      proc.Exited.Connect(() => {
        if (state.hudChild === proc) { state.hudChild = null; state.hudKey = ""; }
      });
    } catch (e) {
      state.error = "启动 HUD 窗口失败：" + String(e && e.message ? e.message : e);
      fire();
    }
  }

  async function applyOpacity(v) {
    const n = Math.round(Math.max(0.05, Math.min(0.30, Number(v) || 0.15)) * 100) / 100;
    state.opacity = n;
    opacityStore.Set(n);
    startHud(true); // helper 把透明度作为启动参数，重建一次即可生效
  }

  async function reloadHud() {
    startHud(true);
  }

  function setEnabled(v) {
    state.enabled = !!v;
    enabledStore.Set(state.enabled);
    startHud(true);
    fire();
  }

  function setStyle(v) {
    task.spawn(async () => {
      try { await ctl("style=" + encodeURIComponent(v)); await refreshStatus(true); }
      catch (e) { Toast.Error("Wing Chun Dance", String(e && e.message ? e.message : e)); }
    });
  }
  function setSource(v) {
    task.spawn(async () => {
      try { await ctl("source=" + encodeURIComponent(v)); await refreshStatus(true); }
      catch (e) { Toast.Error("Wing Chun Dance", String(e && e.message ? e.message : e)); }
    });
  }
  function setSensitivity(v) {
    task.spawn(async () => {
      try { await ctl("sensitivity=" + encodeURIComponent(String(v))); await refreshStatus(true); }
      catch (e) { Toast.Error("Wing Chun Dance", String(e && e.message ? e.message : e)); }
    });
  }

  function statusLine() {
    const st = state.status;
    if (state.starting && !state.hostPort) return "正在启动音频宿主…" + (state.error ? "（" + state.error + "）" : "");
    if (state.error) return "异常：" + state.error;
    if (!st || !st.ok) return "音频宿主状态：" + (st ? st.status : "未知") + (st && st.error ? " · " + st.error : "");
    const helper = st.helper && st.helper.mode ? st.helper.mode : "未准备";
    return "宿主正常 · helper " + helper + " · 音源 " + (st.source || "—") +
      (st.musicActive ? " · 检测到音乐" : " · 静音") +
      " · 内置舞段 " + (st.builtinDances || 0);
  }

  // ---------------- 设置页 ----------------
  const STYLE_OPTIONS = [
    { value: "auto", label: "自动（按节奏切换街舞/芭蕾）" },
    { value: "hiphop", label: "只跳街舞" },
    { value: "ballet", label: "只跳芭蕾" },
    { value: "kpop", label: "只跳 K-pop" },
    { value: "vogue", label: "只跳 Voguing" },
    { value: "yongchun", label: "天下第一好 Dancing Only" },
  ];
  const SOURCE_OPTIONS = [
    { value: "auto", label: "自动（系统输出 / 麦克风）" },
    { value: "system", label: "系统输出（电脑或耳机）" },
    { value: "mic", label: "麦克风（手机外放）" },
  ];

  function renderSettings(view) {
    const st = state.status || {};
    const key = [changed.Version(), state.hostPort, state.enabled, state.opacity,
      st.stylePref, st.desiredSource, st.sensitivity, st.status, st.source, st.musicActive, st.error, state.error].join("|");
    return view.Memo("wcds-settings", key, () => {
      const rows = [
        ui.settingsRow({
          id: "wcds-enabled",
          title: "动态皮肤 HUD",
          description: "透明、点击穿透的背景层；不会拦截 OpenCode 的鼠标与键盘输入",
        }, ui.button({
          text: state.enabled ? "隐藏皮肤" : "显示皮肤",
          onPress: view.Handler(() => setEnabled(!state.enabled)),
        })),
        ui.settingsRow({
          id: "wcds-style",
          title: "舞种模式",
          description: "自动按 BPM 分档；也可锁定街舞、芭蕾、K-pop、Voguing 或天下第一好",
        }, ui.select({
          value: st.stylePref || "auto",
          options: STYLE_OPTIONS,
          disabled: !state.hostPort,
          onChange: view.Handler((ev) => { if (ev && ev.value) setStyle(ev.value); }),
        })),
        ui.settingsRow({
          id: "wcds-source",
          title: "音源",
          description: "电脑/耳机播放用系统输出；手机外放用麦克风（手机放在电脑旁 30–50cm）",
        }, ui.select({
          value: st.desiredSource || "auto",
          options: SOURCE_OPTIONS,
          disabled: !state.hostPort,
          onChange: view.Handler((ev) => { if (ev && ev.value) setSource(ev.value); }),
        })),
        ui.settingsRow({
          id: "wcds-opacity",
          title: "舞蹈透明度",
          description: "0.05–0.30，越低越不挡字",
        }, ui.slider({
          value: state.opacity,
          min: 0.05,
          max: 0.30,
          step: 0.01,
          showValue: true,
          onChange: view.Handler((ev) => {
            if (ev && typeof ev.numberValue === "number") {
              task.spawn(async () => { await applyOpacity(ev.numberValue); fire(); });
            }
          }),
        })),
        ui.settingsRow({
          id: "wcds-sensitivity",
          title: "音源灵敏度",
          description: "0.5–2.0；手机外放太轻或环境嘈杂时调高",
        }, ui.slider({
          value: st.sensitivity || 1,
          min: 0.5,
          max: 2.0,
          step: 0.05,
          showValue: true,
          disabled: !state.hostPort,
          onChange: view.Handler((ev) => {
            if (ev && typeof ev.numberValue === "number") setSensitivity(ev.numberValue);
          }),
        })),
      ];
      return ui.col({ gap: 14, pad: 16, w: "full" }, [
        ui.text("Wing Chun Dance 动态皮肤", { size: 16, weight: "semibold" }),
        ui.text("全屏 64 段实时频谱 + 低频双人舞背景，跟随 OpenCode 正在播放的音乐。HUD 是独立的透明点击穿透窗口，覆盖在 OpenCode 上方，不修改 OpenCode 的主题或页面。", { size: 12, color: "text-weak" }),
        ui.settingsList({ w: "full" }, rows),
        ui.text(statusLine(), { size: 12, color: (state.error || st.error) ? "status-danger" : "text-weak" }),
        ui.row({ gap: 8, mt: 4 }, [
          ui.button({ text: "刷新状态", onPress: view.Handler(() => { task.spawn(() => refreshStatus(true)); }) }),
          ui.button({ text: "重载 HUD", onPress: view.Handler(() => { task.spawn(() => reloadHud()); }) }),
        ]),
      ]);
    });
  }

  ctx.AddSettingsPage({
    id: "wingchun-dance",
    title: "Wing Chun Dance",
    description: "音频响应频谱与双人舞动态皮肤",
    render: renderSettings,
  });

  ctx.AddCommand({
    id: "toggle",
    title: "Wing Chun Dance：开关动态皮肤",
    bind: "mod+alt+shift+d",
    run: () => {
      setEnabled(!state.enabled);
      try { Toast.Info("Wing Chun Dance", state.enabled ? "已显示动态皮肤" : "已隐藏动态皮肤"); } catch (e) {}
    },
  });

  ctx.Disposing.Connect(() => {
    state.disposed = true;
    stopHud();
    try { if (state.child && state.spawned) state.child.Kill(); } catch (e) {}
  });

  // ---------------- 启动流程 ----------------
  task.spawn(async () => {
    try {
      let found = await probeHost();
      if (!found) {
        spawnHost();
        for (let i = 0; i < 80 && !found && !state.disposed; i++) {
          await task.wait(0.35);
          found = await probeHost();
        }
      }
      if (!found) throw new Error("音频宿主未启动：请先在仓库运行 `node opencode/setup.mjs`");
      state.hostPort = found.port;
      state.hostToken = found.token;
      state.starting = false;
      fire();
      await refreshStatus(true);
      startHud(true);
      // 状态轮询 + 透明度兜底 + HUD 跟随 OpenCode 窗口大小
      task.spawn(async () => {
        while (!state.disposed) {
          await task.wait(1.5);
          if (state.disposed) break;
          await refreshStatus(false);
          startHud(false);
        }
      });
      console.log("[wcds-oc] adapter ready on port", state.hostPort, "hud", !!state.hudChild);
    } catch (e) {
      state.starting = false;
      state.error = String(e && e.message ? e.message : e);
      fire();
      try { Toast.Error("Wing Chun Dance", state.error); } catch (e2) {}
    }
  });
});
