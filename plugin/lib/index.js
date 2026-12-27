/**
 * wing-chun-dance-dynamic-skin — 宿主（Node）入口。
 *
 * 纯界面插件：真正的逻辑在浏览器半边（exports["./client"]，靠 package.json 的
 * dsh.client 声明被发现）。这个入口只用来让 Cordis Loader 认它是个合法的宿主插件，
 * 本身不做任何事。
 */
export function apply() {}