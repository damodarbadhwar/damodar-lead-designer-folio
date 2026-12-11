// Builds a self-contained, interactive copy of the Card Design Studio prototype
// from the artifact's .dc.html screens. No claude.ai runtime, canvas or artifact chrome.
// Usage: node build-prototype.mjs <dir with .dc.html> <out dir>
import fs from "node:fs";
import path from "node:path";

const [srcDir, outDir] = process.argv.slice(2);
const SCREENS = ["Main", "CardListing", "Customize", "PhotoLibrary", "Preview", "AdjustPhoto", "Success"];

const comps = {};
for (const name of SCREENS) {
  const src = fs.readFileSync(path.join(srcDir, `${name}.dc.html`), "utf8");
  const title = (src.match(/<title>([\s\S]*?)<\/title>/) || [, name])[1];
  let tpl = src.slice(src.indexOf("<x-dc>") + 6, src.lastIndexOf("</x-dc>"));
  tpl = tpl.replace(/<helmet>[\s\S]*?<\/helmet>/, "").trim();
  const logic = src.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1].trim();
  comps[name] = { title, tpl, logic };
}

const imgDir = path.join(outDir, "img");
const assets = {};
for (const f of fs.readdirSync(imgDir)) assets[f.replace(/\.[a-z]+$/, "")] = `img/${f}`;

const json = (v) => JSON.stringify(v).replace(/<\//g, "<\\/");

const runtime = String.raw`
(function () {
  var COMPS = __COMPS__, ASSETS = __ASSETS__;

  // ── Logic base: the small React-like surface the screens use ──
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (p) {
    var next = typeof p === "function" ? p(this.state, this.props) : p;
    this.state = Object.assign({}, this.state, next);
    if (this.__inst) this.__inst.schedule();
  };
  DCLogic.prototype.forceUpdate = function () { if (this.__inst) this.__inst.schedule(); };

  // ── Templates ──
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g, WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  function lookup(path, ctx) {
    if (path === "true") return true;
    if (path === "false") return false;
    if (path === "null") return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^(['"]).*\1$/.test(path)) return path.slice(1, -1);
    return path.split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, ctx);
  }
  function value(str, ctx) {
    var m = str.match(WHOLE);
    if (m) return lookup(m[1], ctx);
    return str.replace(HOLE, function (_, p) { var v = lookup(p, ctx); return v == null ? "" : String(v); });
  }
  function camel(s) { return s.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); }); }

  function parse(name) {
    var c = COMPS[name];
    if (!c.nodes) {
      var t = document.createElement("template");
      t.innerHTML = c.tpl;
      c.nodes = Array.prototype.slice.call(t.content.childNodes);
      c.Logic = new Function("DCLogic", c.logic + "\nreturn Component;")(DCLogic);
    }
    return c;
  }

  function vnodes(nodes, ctx) {
    var out = [];
    nodes.forEach(function (n) {
      if (n.nodeType === 3) { if (n.nodeValue.trim() || out.length) out.push({ text: value(n.nodeValue, ctx) }); return; }
      if (n.nodeType !== 1) return;
      var tag = n.localName, kids = Array.prototype.slice.call(n.childNodes);
      if (tag === "sc-if") {
        out.push({ tag: "dc-if", ns: n.namespaceURI, attrs: { style: "display: contents" }, on: {}, children: value(n.getAttribute("value"), ctx) ? vnodes(kids, ctx) : [] });
        return;
      }
      if (tag === "sc-for") {
        var list = value(n.getAttribute("list"), ctx) || [], as = n.getAttribute("as") || "item", rep = [];
        list.forEach(function (item, i) {
          var sub = Object.create(ctx); sub[as] = item; sub.$index = i;
          rep = rep.concat(vnodes(kids, sub));
        });
        out.push({ tag: "dc-for", ns: n.namespaceURI, attrs: { style: "display: contents" }, on: {}, children: rep });
        return;
      }
      if (tag === "dc-import") {
        var props = {};
        Array.prototype.forEach.call(n.attributes, function (a) {
          if (a.name === "name" || a.name.indexOf("hint-") === 0) return;
          props[camel(a.name)] = value(a.value, ctx);
        });
        out.push({ tag: "dc-import", ns: n.namespaceURI, attrs: { style: "display: contents" }, on: {}, comp: n.getAttribute("name"), props: props, children: [] });
        return;
      }
      var v = { tag: tag, ns: n.namespaceURI, attrs: {}, on: {}, ref: null, children: vnodes(kids, ctx) };
      Array.prototype.forEach.call(n.attributes, function (a) {
        var name = a.name, low = name.toLowerCase();
        if (low.indexOf("hint-") === 0) return;
        if (low === "ref") { v.ref = value(a.value, ctx); return; }
        if (low.length > 2 && low.indexOf("on") === 0 && WHOLE.test(a.value)) { v.on[low.slice(2)] = value(a.value, ctx); return; }
        var val = value(a.value, ctx);
        if (val == null) return;
        v.attrs[name] = String(val);
      });
      out.push(v);
    });
    while (out.length && out[out.length - 1].text !== undefined && !out[out.length - 1].text.trim()) out.pop();
    return out;
  }

  // ── DOM ──
  function setAttr(el, k, v) {
    if (k === "src" && v.indexOf("/_blob/") === 0) v = ASSETS[v.slice(7)] || v;
    el.setAttribute(k, v);
  }
  function bindEvents(el, on) {
    el.__h = on;
    el.__ls = el.__ls || {};
    Object.keys(on).forEach(function (type) {
      if (el.__ls[type]) return;
      el.__ls[type] = true;
      el.addEventListener(type, function (e) {
        if (type === "wheel") e.preventDefault();
        var h = el.__h[type];
        if (typeof h === "function") h(e);
      }, type === "wheel" ? { passive: false } : false);
    });
  }
  function create(v, refs) {
    if (v.text !== undefined) return document.createTextNode(v.text);
    var el = v.ns && v.ns !== "http://www.w3.org/1999/xhtml" ? document.createElementNS(v.ns, v.tag) : document.createElement(v.tag);
    Object.keys(v.attrs).forEach(function (k) { setAttr(el, k, v.attrs[k]); });
    bindEvents(el, v.on);
    v.children.forEach(function (c) { el.appendChild(create(c, refs)); });
    if (v.tag === "dc-import") { el.__inst = new Inst(v.comp, v.props, el); el.__inst.mount(); }
    if (typeof v.ref === "function") refs.push([v.ref, el]);
    el.__v = v;
    return el;
  }
  function destroy(node) {
    if (node.nodeType !== 1) return;
    if (node.__inst) node.__inst.unmount();
    Array.prototype.forEach.call(node.childNodes, destroy);
    if (node.__v && typeof node.__v.ref === "function") node.__v.ref(null);
  }
  function patch(el, o, n, refs) {
    var same = o.text !== undefined ? n.text !== undefined : (n.tag === o.tag && n.ns === o.ns && n.comp === o.comp);
    if (!same) {
      var fresh = create(n, refs);
      destroy(el);
      el.parentNode.replaceChild(fresh, el);
      return fresh;
    }
    if (n.text !== undefined) { if (o.text !== n.text) el.nodeValue = n.text; return el; }
    Object.keys(o.attrs).forEach(function (k) { if (!(k in n.attrs)) el.removeAttribute(k); });
    Object.keys(n.attrs).forEach(function (k) { if (o.attrs[k] !== n.attrs[k]) setAttr(el, k, n.attrs[k]); });
    bindEvents(el, n.on);
    if (o.ref !== n.ref) {
      if (typeof o.ref === "function") o.ref(null);
      if (typeof n.ref === "function") refs.push([n.ref, el]);
    }
    el.__v = n;
    if (n.tag === "dc-import") { el.__inst.update(n.props); return el; }
    patchChildren(el, o.children, n.children, refs);
    return el;
  }
  function patchChildren(el, oc, nc, refs) {
    var nodes = Array.prototype.slice.call(el.childNodes);
    for (var i = 0; i < nc.length; i++) {
      if (i < oc.length) patch(nodes[i], oc[i], nc[i], refs);
      else el.appendChild(create(nc[i], refs));
    }
    for (var j = nc.length; j < oc.length; j++) { destroy(nodes[j]); el.removeChild(nodes[j]); }
  }
  function flush(refs) { refs.forEach(function (r) { r[0](r[1]); }); }

  // ── Component instances ──
  function Inst(name, props, host) {
    var c = parse(name);
    this.c = c; this.host = host; this.dead = false;
    this.logic = new c.Logic(props || {});
    this.logic.props = props || {};
    this.logic.__inst = this;
  }
  Inst.prototype.render = function () { return vnodes(this.c.nodes, this.logic.renderVals ? this.logic.renderVals() || {} : {}); };
  Inst.prototype.mount = function () {
    var refs = [], self = this;
    this.v = this.render();
    this.v.forEach(function (v) { self.host.appendChild(create(v, refs)); });
    flush(refs);
    if (this.logic.componentDidMount) this.logic.componentDidMount();
  };
  Inst.prototype.rerender = function () {
    if (this.dead) return;
    this.queued = false;
    var refs = [], n = this.render();
    patchChildren(this.host, this.v, n, refs);
    this.v = n;
    flush(refs);
    if (this.logic.componentDidUpdate) this.logic.componentDidUpdate();
  };
  Inst.prototype.update = function (props) { this.logic.props = props; this.rerender(); };
  Inst.prototype.schedule = function () {
    if (this.queued || this.dead) return;
    this.queued = true;
    var self = this;
    Promise.resolve().then(function () { if (self.queued) self.rerender(); });
  };
  Inst.prototype.unmount = function () {
    if (this.dead) return;
    if (this.logic.componentWillUnmount) this.logic.componentWillUnmount();
    this.dead = true;
    Array.prototype.forEach.call(this.host.childNodes, destroy);
  };

  // ── Screens, links, scaling ──
  var stage = document.getElementById("stage"), current = null;
  function go(name) {
    if (!COMPS[name]) return;
    if (current) current.unmount();
    stage.textContent = "";
    current = new Inst(name, {}, stage);
    current.mount();
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var href = a.getAttribute("href");
    var m = href.match(/([A-Za-z0-9]+)\.dc\.html$/);
    if (m) { e.preventDefault(); go(m[1]); return; }
    if (href.charAt(0) === "#") e.preventDefault();
  });
  function fit() {
    var k = Math.min(window.innerWidth / 390, window.innerHeight / 844);
    stage.style.transform = "translate(" + (window.innerWidth - 390 * k) / 2 + "px," + (window.innerHeight - 844 * k) / 2 + "px) scale(" + k + ")";
  }
  window.addEventListener("resize", fit);
  fit();
  try { window.sessionStorage.removeItem("cds.photo"); window.localStorage.removeItem("cds.photo"); } catch (err) {}
  go("Main");
})();
`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Card Design Studio prototype</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@300;400;500;600;700&display=swap">
<style>
html, body { margin: 0; height: 100%; overflow: hidden; background: #FFFFFF; }
#stage { position: absolute; left: 0; top: 0; width: 390px; height: 844px; overflow: hidden; transform-origin: 0 0; -webkit-tap-highlight-color: transparent; }
</style>
</head>
<body>
<!-- Generated from the Card Design Studio prototype screens. Do not edit by hand. -->
<div id="stage"></div>
<script>${runtime.replace("__COMPS__", () => json(comps)).replace("__ASSETS__", () => json(assets))}</script>
</body>
</html>
`;
fs.writeFileSync(path.join(outDir, "index.html"), html);
console.log("wrote", path.join(outDir, "index.html"), html.length, "bytes");
