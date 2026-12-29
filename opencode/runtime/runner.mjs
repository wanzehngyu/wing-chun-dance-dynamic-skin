// OpenCode 运行时：以假 ctx 启动 DSH 的音频宿主（apply(ctx)），不改 DSH 入口文件本身。
// 环境变量由 OpenCode 插件传入：
//   WCDS_PORT=7910
//   WCDS_DANCE_DIR=~/.config/opencode/wcds-dance
//   WCDS_CUES_DIR=~/.config/opencode/wcds-cues
//   WCDS_HUD_DIR=<runtime>/hud
import { apply } from "./lib/index.js";

let dispose = null;
try {
  apply({
    effect(fn) {
      dispose = fn();
    },
  });
} catch (e) {
  console.error("[wcds-runner] failed to start host:", e);
  process.exit(1);
}

function shutdown() {
  try { if (typeof dispose === "function") dispose(); } catch (e) {}
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
process.on("SIGHUP", shutdown);