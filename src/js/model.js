// Модель: библиотека шаблонов, схема (листы A4), история правок, связи, нумерация, спецификация.
(function (V) {
  V.A4 = { P: [210, 297], L: [297, 210] };
  V.FRAME = { left: 20, top: 5, right: 5, bottom: 5 };
  const LS_LIB = "vsb.library.v1", LS_SCHEME = "vsb.autosave.v1";

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* нет хранилища — работаем без автосохранения */ } },
  };
  V.store = store;

  // ---------- библиотека ----------
  V.lib = {};
  V.userLib = [];
  V.prepTpl = (t) => { const c = V.clone(t); delete c._parsed; return c; };
  V.loadLibrary = function () {
    V.lib = {};
    for (const t of V.DEFAULT_TEMPLATES) V.lib[t.id] = Object.assign(V.prepTpl(t), { builtin: true });
    try { V.userLib = JSON.parse(store.get(LS_LIB) || "[]"); } catch (e) { V.userLib = []; }
    for (const t of V.userLib) V.lib[t.id] = Object.assign(V.prepTpl(t), { builtin: false, modified: !!V.DEFAULT_TEMPLATES.find((d) => d.id === t.id) });
  };
  V.saveLibrary = () => store.set(LS_LIB, JSON.stringify(V.userLib));
  V.putTemplate = function (t) {
    const c = V.prepTpl(t);
    delete c.builtin; delete c.modified;
    V.userLib = V.userLib.filter((x) => x.id !== c.id).concat([c]);
    V.saveLibrary();
    V.loadLibrary();
  };
  V.removeTemplate = function (id) {
    V.userLib = V.userLib.filter((x) => x.id !== id);
    V.saveLibrary();
    V.loadLibrary();
  };
  V.MISSING = { id: "?", name: "Шаблон не найден", cat: "", dirs: 1, L: 6, params: [], spec: { on: false }, dsl: "line 0 ; L*u ink dash\ntext 0 \"?\" size=3" };
  V.tpl = (id) => V.lib[id] || V.MISSING;

  // ---------- схема ----------
  V.newScheme = () => ({
    v: 1,
    title: "Новая схема",
    settings: { steel: "Оцинк.", mm: "0,8", flange: "шина 20", std: 1250 },
    sheets: [{ id: V.uid(), name: "Лист 1", orient: "P", frame: true, items: [] }],
    cur: 0,
  });
  V.scheme = null;
  V.sheet = () => V.scheme.sheets[Math.min(V.scheme.cur || 0, V.scheme.sheets.length - 1)];
  V.sheetSize = (sh) => V.A4[sh.orient === "L" ? "L" : "P"];
  V.findItem = (id) => {
    for (const sh of V.scheme.sheets) for (const it of sh.items) if (it.id === id) return it;
    return null;
  };

  // ---------- история ----------
  V.hist = { undo: [], redo: [] };
  V.listeners = [];
  V.onChange = (fn) => V.listeners.push(fn);
  let saveTimer = null;
  V.changed = function (opts) {
    V._spec = null;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => store.set(LS_SCHEME, JSON.stringify(V.scheme)), 400);
    V.listeners.forEach((fn) => fn(opts || {}));
  };
  V.edit = function (fn) {
    V.hist.undo.push(JSON.stringify(V.scheme));
    if (V.hist.undo.length > 150) V.hist.undo.shift();
    V.hist.redo = [];
    fn();
    V.changed();
  };
  V.undo = function () {
    if (!V.hist.undo.length) return;
    V.hist.redo.push(JSON.stringify(V.scheme));
    V.scheme = JSON.parse(V.hist.undo.pop());
    V.changed({ history: true });
  };
  V.redo = function () {
    if (!V.hist.redo.length) return;
    V.hist.undo.push(JSON.stringify(V.scheme));
    V.scheme = JSON.parse(V.hist.redo.pop());
    V.changed({ history: true });
  };
  V.setScheme = function (s, keepHistory) {
    V.scheme = s;
    if (!s.settings) s.settings = V.newScheme().settings;
    for (const sh of s.sheets) { if (!sh.orient) sh.orient = "P"; if (sh.frame === undefined) sh.frame = true; }
    if (!keepHistory) V.hist = { undo: [], redo: [] };
    V.changed({ history: true });
  };
  V.loadAutosave = function () {
    try { const s = JSON.parse(store.get(LS_SCHEME) || "null"); return s && s.sheets ? s : null; } catch (e) { return null; }
  };

  // ---------- элементы ----------
  V.makeEl = (tplId, x, y, dir, extra) => V.makeElFrom(V.tpl(tplId), x, y, dir, extra);
  V.makeElFrom = function (t, x, y, dir, extra) {
    const el = { id: V.uid(), type: "el", tpl: t.id, x: V.round(x, 0.05), y: V.round(y, 0.05), dir: V.norm(dir === undefined ? (t.dir || 0) : dir), L: t.L, params: {} };
    if (t.dirs === 2) { el.dir2 = V.norm(el.dir + 90); el.L2 = t.L2; }
    for (const p of t.params || []) el.params[p.k] = p.def;
    return Object.assign(el, extra || {});
  };
  V.geomOf = (el, extra) => V.geometry(el, V.tpl(el.tpl), extra);

  // все порты листа и признак занятости
  V.ports = function (sheet) {
    const out = [];
    for (const el of sheet.items) {
      if (el.type !== "el") continue;
      for (const p of V.geomOf(el).ports) out.push({ el, id: p.id, p: p.p, dir: p.dir });
    }
    for (const a of out) a.busy = out.some((b) => b.el !== a.el && V.dist(a.p, b.p) < 0.4);
    return out;
  };

  // ---------- спецификация ----------
  V.parseSize = function (s) {
    const str = String(s || "").replace(/\s/g, "").replace(/[хХ×*]/g, "x");
    let m = str.match(/^(\d+(?:[.,]\d+)?)x(\d+(?:[.,]\d+)?)$/);
    if (m) return { a: parseFloat(m[1].replace(",", ".")), b: parseFloat(m[2].replace(",", ".")) };
    m = str.match(/^(?:Ø|ø|ф|Ф|d|D)?(\d+(?:[.,]\d+)?)$/);
    if (m && /^(Ø|ø|ф|Ф|d|D)/.test(str)) return { d: parseFloat(m[1].replace(",", ".")) };
    return null;
  };
  const num = (v) => { const n = parseFloat(String(v === undefined ? "" : v).replace(",", ".")); return isFinite(n) ? n : null; };

  // Формулы helpeng.ru (отвод R=50, припуск 50; переход L=300, припуск 50; тройник с вычетом выреза)
  V.AREA = {
    duct(p) {
      const s = V.parseSize(p.size), L = num(p.len);
      if (!s || L === null) return null;
      return s.d ? Math.PI * s.d * L / 1e6 : 2 * (s.a + s.b) * L / 1e6;
    },
    elbow(p) {
      const s = V.parseSize(p.size), ang = num(p.angle);
      if (!s || s.d || ang === null) return null;
      const th = ang * Math.PI / 180;
      return ((s.a + s.b) * th * (2 * 50 + s.a) + 4 * (s.a + s.b) * 50) / 1e6;
    },
    trans(p) {
      const s1 = V.parseSize(p.size), s2 = V.parseSize(p.size2);
      if (!s1 || !s2 || s1.d || s2.d) return null;
      const l = 300, pr = 50;
      const fa = 2 * ((s1.a + s2.a) / 2) * Math.hypot(l, (s1.b - s2.b) / 2);
      const fb = 2 * ((s1.b + s2.b) / 2) * Math.hypot(l, (s1.a - s2.a) / 2);
      return (fa + fb + pr * 2 * (s1.a + s1.b) + pr * 2 * (s2.a + s2.b)) / 1e6;
    },
    tee(p) {
      const s1 = V.parseSize(p.size), s2 = V.parseSize(p.size2), L = num(p.len), l2 = num(p.len2);
      if (!s1 || !s2 || s1.d || s2.d || L === null || l2 === null) return null;
      return (2 * (s1.a + s1.b) * L + 2 * (s2.a + s2.b) * l2 - s2.a * s2.b) / 1e6;
    },
    none() { return null; },
  };
  V.AREA_NAMES = { duct: "прямой участок", elbow: "отвод", trans: "переход", tee: "тройник", none: "без площади" };
  V.round2 = (x) => Math.round((x + 1e-9) * 100) / 100;

  V.specOf = function (el) {
    const t = V.tpl(el.tpl);
    if (!t.spec || !t.spec.on || el.nospec) return null;
    const p = Object.assign({}, ...(t.params || []).map((q) => ({ [q.k]: q.def })), el.params || {});
    let name = V.fillText(t.spec.name || t.name, el, t);
    const len = p.len !== undefined ? String(p.len) : "";
    if (t.spec.area === "duct" && t.spec.std && num(len) !== null && num(len) !== +t.spec.std && /^Воздуховод$/.test(name)) name += " св.фл.";
    const size = t.spec.sizeFmt ? V.fillText(t.spec.sizeFmt, el, t) : (p.size || "");
    const area = (V.AREA[t.spec.area] || V.AREA.none)(p);
    return { key: name + "|" + size + "|" + len, name, size, len, area };
  };

  // Порядок обхода: от первого элемента листа по связям портов (ответвления раньше продолжения), затем остальные
  V.traverse = function () {
    const order = [];
    const seen = new Set();
    for (const sh of V.scheme.sheets) {
      const ports = V.ports(sh);
      const byEl = new Map();
      for (const p of ports) { if (!byEl.has(p.el.id)) byEl.set(p.el.id, []); byEl.get(p.el.id).push(p); }
      const visit = (el) => {
        const stack = [el];
        while (stack.length) {
          const cur = stack.pop();
          if (seen.has(cur.id)) continue;
          seen.add(cur.id);
          order.push(cur);
          const next = [];
          for (const p of byEl.get(cur.id) || []) {
            for (const q of ports) if (q.el !== cur && !seen.has(q.el.id) && V.dist(p.p, q.p) < 0.4) next.push(q.el);
          }
          for (let i = next.length - 1; i >= 0; i--) stack.push(next[i]);
        }
      };
      for (const it of sh.items) if (it.type === "el" && !seen.has(it.id)) visit(it);
    }
    return order;
  };

  V.spec = function () {
    if (V._spec) return V._spec;
    const rows = [], byKey = new Map(), byEl = new Map();
    for (const el of V.traverse()) {
      const s = V.specOf(el);
      if (!s) continue;
      if (!byKey.has(s.key)) {
        const row = { num: rows.length + 1, name: s.name, size: s.size, len: s.len, qty: 0, unit: s.area === null ? null : V.round2(s.area), note: "" };
        const t = V.tpl(el.tpl);
        if (t.spec && (t.spec.area === "tee" || t.id === "cross")) row.note = "см. эскиз";
        rows.push(row);
        byKey.set(s.key, row);
      }
      const row = byKey.get(s.key);
      row.qty++;
      byEl.set(el.id, row.num);
    }
    for (const r of rows) r.total = r.unit === null ? null : V.round2(r.unit * r.qty);
    const total = V.round2(rows.reduce((s, r) => s + (r.total || 0), 0));
    V._spec = { rows, byEl, total };
    return V._spec;
  };

  // ---------- выноски ----------
  V.targetPoint = function (tg) {
    if (tg.id) {
      const el = V.findItem(tg.id);
      if (!el) return null;
      const g = V.geomOf(el);
      const line = g.shapes.find((s) => s.t === "line" || s.t === "poly");
      if (!line) return [el.x, el.y];
      const a = line.pts[0], b = line.pts[1] || line.pts[0];
      const t = tg.t === undefined ? 0.5 : tg.t;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    return [tg.x, tg.y];
  };
  V.leaderText = function (ld) {
    if (ld.text) return ld.text;
    const sp = V.spec();
    const nums = [];
    for (const tg of ld.targets || []) { const n = tg.id ? sp.byEl.get(tg.id) : null; if (n && !nums.includes(n)) nums.push(n); }
    return nums.length ? nums.join(", ") : "?";
  };
  // ---------- автоматические выноски ----------
  function segSeg(p1, p2, p3, p4) {
    const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
    return d1 * d2 < 0 && d3 * d4 < 0;
  }
  function segRect(a, b, r) {
    const inside = (p) => p[0] >= r[0] && p[0] <= r[0] + r[2] && p[1] >= r[1] && p[1] <= r[1] + r[3];
    if (inside(a) || inside(b)) return true;
    const c = [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0] + r[2], r[1] + r[3]], [r[0], r[1] + r[3]]];
    return [0, 1, 2, 3].some((i) => segSeg(a, b, c[i], c[(i + 1) % 4]));
  }
  const boxHit = (a, b, m) => !(a[0] + a[2] + m < b[0] || b[0] + b[2] + m < a[0] || a[1] + a[3] + m < b[1] || b[1] + b[3] + m < a[1]);

  // Выноски ко всем деталям листа без выносок: одинаковые звенья подряд — одной выноской-веером
  V.autoLeaders = function (sheet) {
    const sp = V.spec();
    const have = new Set();
    for (const it of sheet.items) if (it.type === "leader" && !it.text) for (const t of it.targets) if (t.id) have.add(t.id);
    const onSheet = new Set(sheet.items.map((i) => i.id));
    const order = V.traverse().filter((el) => onSheet.has(el.id));
    const portsOf = (el) => V.geomOf(el).ports;
    const touch = (a, b) => portsOf(a).some((p) => portsOf(b).some((q) => V.dist(p.p, q.p) < 0.4));
    const groups = [];
    let cur = null;
    for (const el of order) {
      const n = sp.byEl.get(el.id);
      if (!n || have.has(el.id)) { cur = null; continue; }
      if (cur && cur.n === n && cur.last.dir === el.dir && touch(cur.last, el)) { cur.els.push(el); cur.last = el; }
      else { cur = { n, els: [el], last: el }; groups.push(cur); }
    }
    // препятствия: линии деталей и уже стоящие выноски
    const segs = [];
    for (const it of sheet.items) {
      if (it.type !== "el") continue;
      for (const s of V.geomOf(it).shapes) {
        if (s.pts) for (let i = 1; i < s.pts.length; i++) segs.push([s.pts[i - 1], s.pts[i]]);
      }
    }
    const boxes = [], lines = [];
    for (const it of sheet.items) {
      if (it.type !== "el") continue;
      for (const s of V.geomOf(it).shapes) if (s.t === "text") { const w = V.textW(s.text, s.size); const x0 = s.anchor === "middle" ? s.at[0] - w / 2 : s.anchor === "end" ? s.at[0] - w : s.at[0]; boxes.push([x0, s.at[1] - s.size, w, s.size + 1]); }
    }
    for (const it of sheet.items) if (it.type === "leader") { const g = V.leaderGeom(it); boxes.push(g.box); g.lines.forEach((l) => lines.push(l)); }
    const [W, H] = V.sheetSize(sheet), fr = V.FRAME;
    const out = [];
    for (const g of groups) {
      const targets = g.els.map((el) => ({ id: el.id, t: 0.5 }));
      const pts = targets.map(V.targetPoint);
      const c = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
      const base = { id: V.uid(), type: "leader", targets, sx: 0, sy: 0, size: 5, text: "", text2: g.els.length > 1 ? g.els.length + "шт" : "", side: "auto" };
      let best = null;
      for (const r of [9, 13, 17, 22, 28, 35]) {
        for (const [kx, ky] of [[1, -0.7], [-1, -0.7], [1, 0.7], [-1, 0.7], [0.35, -1], [-0.35, -1], [0.35, 1], [-0.35, 1]]) {
          const ld = Object.assign({}, base, { sx: V.round(c[0] + kx * r, 0.5), sy: V.round(c[1] + ky * r, 0.5) });
          const lg = V.leaderGeom(ld);
          const b = lg.box;
          let cost = r;
          if (b[0] < fr.left + 1 || b[1] < fr.top + 1 || b[0] + b[2] > W - fr.right - 1 || b[1] + b[3] > H - fr.bottom - 1) cost += 1000;
          for (const s of segs) if (segRect(s[0], s[1], b)) cost += 300;
          for (const ob of boxes) if (boxHit(ob, b, 1)) cost += 400;
          for (const l of lg.lines.slice(g.els.length ? lg.lines.length - pts.length : 0)) for (const ob of boxes) if (segRect(l[0], l[1], ob)) cost += 150;
          for (const ln of lines) if (segRect(ln[0], ln[1], b)) cost += 150;
          // лучи к деталям не должны резать собственные подписи
          const own = lg.texts.map((t) => [t.at[0] - 0.3, t.at[1] - t.size, V.textW(t.text, t.size) + 0.6, t.size + 0.6]);
          for (const l of lg.lines.slice(lg.lines.length - pts.length)) for (const ob of own) if (segRect(l[0], l[1], ob)) cost += 200;
          if (!best || cost < best.cost) best = { cost, ld, lg };
        }
        if (best && best.cost < 100) break;
      }
      boxes.push(best.lg.box);
      best.lg.lines.forEach((l) => lines.push(l));
      out.push(best.ld);
    }
    return out;
  };

  // геометрия выноски: полка, текст, линии к целям
  V.leaderGeom = function (ld) {
    const h = ld.size || 5;
    const t1 = V.leaderText(ld), t2 = ld.text2 || "";
    const w = Math.max(V.textW(t1, h), V.textW(t2, h)) + 6;
    const pts = (ld.targets || []).map(V.targetPoint).filter(Boolean);
    const cx = pts.length ? pts.reduce((s, p) => s + p[0], 0) / pts.length : ld.sx + 1;
    const side = ld.side && ld.side !== "auto" ? ld.side : cx >= ld.sx ? "left" : "right"; // куда уходит полка
    const x2 = side === "left" ? ld.sx - w : ld.sx + w;
    const lines = [[[ld.sx, ld.sy], [x2, ld.sy]]];
    const texts = [{ at: [Math.min(ld.sx, x2) + 2, ld.sy - 1.2], text: t1, size: h }];
    if (t2) {
      const y2 = ld.sy + h * 1.9;
      lines.push([[ld.sx, ld.sy], [ld.sx, y2]], [[ld.sx, y2], [x2, y2]]);
      texts.push({ at: [Math.min(ld.sx, x2) + 2, y2 - 1.2], text: t2, size: h });
    }
    for (const p of pts) lines.push([[ld.sx, ld.sy], p]);
    return { lines, texts, box: [Math.min(ld.sx, x2), ld.sy - h - 2, Math.abs(x2 - ld.sx), (t2 ? h * 1.9 : 0) + h + 3] };
  };
})(VSB);
