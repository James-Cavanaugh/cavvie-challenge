/* Replays the saved look before first paint. External file: the CSP allows no inline scripts. */
(function () {
  try {
    // The public preview keeps its own look (src/preview/mode.ts).
    var preview = /^\/preview\/?$/.test(location.pathname) || (sessionStorage.getItem("cavvie:preview-tab") === "1" && !/^\/join/.test(location.pathname));
    var saved = JSON.parse(localStorage.getItem(preview ? "cavvie:preview:appearance-boot" : "cavvie:appearance-boot") || "null");
    if (!saved) return;
    var root = document.documentElement;
    for (var name in saved.vars) if (name.indexOf("--") === 0) root.style.setProperty(name, saved.vars[name]);
    for (var key in saved.attrs) root.dataset[key] = saved.attrs[key];
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && saved.chrome) meta.setAttribute("content", saved.chrome);
  } catch (e) {
    /* defaults from tokens.css apply */
  }
})();
