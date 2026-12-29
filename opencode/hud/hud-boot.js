/* HUD 启动器：把 DSH 的 client bundle 当普通脚本启动，只挂载视觉层，不挂 slot 控件。 */
(function () {
  var def = window.__wcdsDef;
  if (!def || typeof def.factory !== "function") {
    console.error("[wcds-hud] client bundle not loaded");
    return;
  }
  var ReactStub = {
    Fragment: "Fragment",
    createElement: function () { return null; },
    useState: function () { return [0, function () {}]; },
    useEffect: function () { return undefined; }
  };
  var exp = def.factory(function (name) {
    if (name === "react") return ReactStub;
    throw new Error("unknown module: " + name);
  });
  var fakeCtx = {
    inject: function (_deps, cb) {
      cb({
        slots: {
          inject: function (_name, fn) { return fn(); },
          register: function (_spec, _Comp) { return function () {}; }
        }
      });
    }
  };
  exp.apply(fakeCtx);
})();