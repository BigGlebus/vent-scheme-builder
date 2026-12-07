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
  // Удалённые шаблоны не показываются в палитре, но остаются в библиотеке:
  // детали, уже стоящие на схемах, рисуются как прежде, а шаблон можно вернуть.
  const LS_HIDDEN = "vsb.hidden.v1", LS_OFF = "vsb.offApplied.v1";
  V.hidden = new Set();
  V.loadLibrary = function () {
    V.lib = {};
    for (const t of V.DEFAULT_TEMPLATES) V.lib[t.id] = Object.assign(V.prepTpl(t), { builtin: true });
    try { V.userLib = JSON.parse(store.get(LS_LIB) || "[]"); } catch (e) { V.userLib = []; }
    for (const t of V.userLib) V.lib[t.id] = Object.assign(V.prepTpl(t), { builtin: false, modified: !!V.DEFAULT_TEMPLATES.find((d) => d.id === t.id) });
    try { V.hidden = new Set(JSON.parse(store.get(LS_HIDDEN) || "[]")); } catch (e) { V.hidden = new Set(); }
    // встроенные шаблоны с off: true уходят в «Удалённые» один раз — вернул пользователь, значит пусть стоят
    let offDone;
    try { offDone = new Set(JSON.parse(store.get(LS_OFF) || "[]")); } catch (e) { offDone = new Set(); }
    const offNew = V.DEFAULT_TEMPLATES.filter((t) => t.off && !offDone.has(t.id));
    if (offNew.length) {
      for (const t of offNew) { V.hidden.add(t.id); offDone.add(t.id); }
      store.set(LS_OFF, JSON.stringify([...offDone]));
      store.set(LS_HIDDEN, JSON.stringify([...V.hidden]));
    }
    for (const id in V.lib) { V.lib[id].hidden = V.hidden.has(id); delete V.lib[id].off; }
  };
  V.saveLibrary = () => { store.set(LS_LIB, JSON.stringify(V.userLib)); store.set(LS_HIDDEN, JSON.stringify([...V.hidden])); };
  V.putTemplate = function (t) {
    const c = V.prepTpl(t);
    delete c.builtin; delete c.modified; delete c.hidden;
    V.userLib = V.userLib.filter((x) => x.id !== c.id).concat([c]);
    V.hidden.delete(c.id);
    V.saveLibrary();
    V.loadLibrary();
  };
  // вернуть стандартный вид изменённого встроенного шаблона
  V.removeTemplate = function (id) {
    V.userLib = V.userLib.filter((x) => x.id !== id);
    V.saveLibrary();
    V.loadLibrary();
  };
  V.deleteTemplate = function (id) { V.hidden.add(id); V.saveLibrary(); V.loadLibrary(); };
  V.restoreTemplate = function (id) { V.hidden.delete(id); V.saveLibrary(); V.loadLibrary(); };
  // насовсем — только свои шаблоны (встроенные остаются в коде программы)
  V.purgeTemplate = function (id) {
    V.userLib = V.userLib.filter((x) => x.id !== id);
    if (!V.DEFAULT_TEMPLATES.find((d) => d.id === id)) V.hidden.delete(id);
    V.saveLibrary();
    V.loadLibrary();
  };
  V.usage = (id) => (V.scheme ? V.scheme.sheets.reduce((s, sh) => s + sh.items.filter((i) => i.tpl === id).length, 0) : 0);
  V.visibleTemplates = () => Object.values(V.lib).filter((t) => !t.hidden);
  V.MISSING = { id: "?", name: "Шаблон не найден", cat: "", dirs: 1, L: 6, params: [], spec: { on: false }, dsl: "line 0 ; L*u ink dash\ntext 0 \"?\" size=3" };
  V.tpl = (id) => V.lib[id] || V.MISSING;

  // ---------- схема ----------
  V.newScheme = () => ({
    v: 1,
    title: "Новая схема",
    settings: { steel: "Оцинк.", mm: "0,8", flange: "шина 20", std: 1250 },
    sheets: [{ id: V.uid(), name: "Лист 1", orient: "P", items: [] }],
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
    // рамка листа по умолчанию выключена (frameOn); старый признак frame больше не используется
    for (const sh of s.sheets) { if (!sh.orient) sh.orient = "P"; delete sh.frame; }
    if (!keepHistory) V.hist = { undo: [], redo: [] };
    V.changed({ history: true });
  };
  V.loadAutosave = function () {
    try { const s = JSON.parse(store.get(LS_SCHEME) || "null"); return s && s.sheets ? s : null; } catch (e) { return null; }
  };

  // ---------- элементы ----------
  V.makeEl = (tplId, x, y, dir, extra) => V.makeElFrom(V.tpl(tplId), x, y, dir, extra);
  V.makeElFrom = function (t, x, y, dir, extra) {
    // длина на листе не хранится в детали — берётся из шаблона (разные длины = разные шаблоны)
    const el = { id: V.uid(), type: "el", tpl: t.id, x: V.round(x, 0.05), y: V.round(y, 0.05), dir: V.norm(dir === undefined ? (t.dir || 0) : dir), params: {} };
    if (t.dirs === 2) el.dir2 = V.norm(el.dir + 90);
    for (const p of t.params || []) el.params[p.k] = p.def;
    return Object.assign(el, extra || {});
  };
  V.geomOf = (el, extra) => V.geometry(el, V.tpl(el.tpl), extra);
  // Количество одной нарисованной детали (типовое звено «×13» вместо 13 одинаковых на листе)
  V.qtyOf = (el) => { const n = Math.round(+(el && el.qty) || 1); return n > 1 ? n : 1; };

  // Сечение свободного конца: какой параметр у этого порта (size=… в описании порта, по умолчанию size)
  V.portSize = function (el, portId) {
    if (!el || el.type !== "el") return "";
    const t = V.tpl(el.tpl);
    const port = V.geomOf(el).ports.find((p) => p.id === portId);
    const key = (port && port.size) || "size";
    const def = (t.params || []).find((q) => q.k === key);
    const v = el.params && el.params[key] !== undefined ? el.params[key] : def ? def.def : "";
    return String(v || "").trim();
  };
  // Новая деталь получает сечение того конца, к которому её ставят (в параметр своего входного порта)
  V.inheritSize = function (el, size) {
    if (!size) return false;
    const t = V.tpl(el.tpl);
    const ports = V.geometry(el, t).ports;
    const entry = ports.find((p) => V.dist(p.p, [el.x, el.y]) < 0.05) || ports[0];
    const key = (entry && entry.size) || "size";
    if (!(t.params || []).some((q) => q.k === key)) return false;
    el.params[key] = size;
    return true;
  };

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

  // Ручной номер позиции детали (пусто — номер ставится автоматически)
  V.manualPos = (el) => (el && el.pos !== undefined && el.pos !== null && String(el.pos).trim() !== "" ? String(el.pos).trim() : "");
  const numVal = (n) => { const v = parseFloat(String(n).replace(",", ".")); return isFinite(v) ? v : Infinity; };

  // Спецификация всей схемы: позиции, номера, количество по листам.
  // Одинаковые детали — одна позиция. Ручной номер выделяет детали в свою позицию;
  // остальные нумеруются по порядку обхода, пропуская занятые вручную номера.
  V.spec = function () {
    if (V._spec) return V._spec;
    const sheetOf = new Map();
    for (const sh of V.scheme.sheets) for (const it of sh.items) sheetOf.set(it.id, sh.id);
    const rows = [], byKey = new Map(), byEl = new Map(), rowOf = new Map();
    const loose = []; // детали вне спецификации, но с ручным номером (номер только на выноске)
    for (const el of V.traverse()) {
      const s = V.specOf(el);
      const manual = V.manualPos(el);
      if (!s) { if (manual) loose.push([el.id, manual]); continue; }
      const key = s.key + "|#" + manual;
      if (!byKey.has(key)) {
        const row = { num: null, manual, name: s.name, size: s.size, len: s.len, qty: 0, bySheet: {}, unit: s.area === null ? null : V.round2(s.area), note: "", ids: [] };
        const t = V.tpl(el.tpl);
        if (t.spec && (t.spec.area === "tee" || t.id === "cross")) row.note = "см. эскиз";
        rows.push(row);
        byKey.set(key, row);
      }
      const row = byKey.get(key);
      const q = V.qtyOf(el);
      row.qty += q;
      row.ids.push(el.id);
      const sid = sheetOf.get(el.id);
      row.bySheet[sid] = (row.bySheet[sid] || 0) + q;
      rowOf.set(el.id, row);
    }
    const used = new Set(rows.filter((r) => r.manual).map((r) => r.manual).concat(loose.map((l) => l[1])));
    let n = 1;
    for (const r of rows) {
      if (r.manual) { r.num = /^\d+$/.test(r.manual) ? +r.manual : r.manual; continue; }
      while (used.has(String(n))) n++;
      r.num = n++;
    }
    rows.forEach((r, i) => (r._i = i));
    rows.sort((a, b) => numVal(a.num) - numVal(b.num) || String(a.num).localeCompare(String(b.num)) || a._i - b._i);
    const seen = new Map();
    for (const r of rows) { const k = String(r.num); seen.set(k, (seen.get(k) || 0) + 1); }
    for (const r of rows) if (seen.get(String(r.num)) > 1) { r.dup = true; r.note = (r.note ? r.note + "; " : "") + "номер повторяется"; }
    for (const r of rows) { r.total = r.unit === null ? null : V.round2(r.unit * r.qty); for (const id of r.ids) byEl.set(id, r.num); }
    for (const [id, m] of loose) byEl.set(id, /^\d+$/.test(m) ? +m : m);
    const total = V.round2(rows.reduce((s, r) => s + (r.total || 0), 0));
    const count = rows.reduce((s, r) => s + r.qty, 0);
    V._spec = { rows, byEl, rowOf, total, count };
    return V._spec;
  };

  // Режим расчёта спецификации: std — стандартный (по выноскам), ext — расширенный (по нарисованным деталям)
  V.SPEC_MODES = { std: "Стандартный — по выноскам", ext: "Расширенный — по деталям на схеме" };
  V.specMode = () => (V.scheme && V.scheme.settings && V.scheme.settings.specMode === "ext" ? "ext" : "std");

  // Стандартный расчёт: позиция = номер на выноске, количество = все детали этой выноски.
  // «Nшт», вписанное во вторую строку выноски вручную, — N деталей (часть может быть скрыта разрывом);
  // без неё — детали, к которым ведёт выноска, каждая со своим количеством. Деталь под несколькими выносками считается один раз.
  // Детали без номерной выноски в расчёт не входят — они возвращаются в missing.
  V.specByLeaders = function (sheetId) {
    const sp = V.spec();
    const rows = new Map();
    const covered = new Set();
    for (const sh of V.scheme.sheets) {
      if (sheetId && sh.id !== sheetId) continue;
      for (const ld of sh.items) {
        if (ld.type !== "leader") continue;
        // выноска со своей надписью («на кровлю», «от В1а») — не номерная; своё число в надписи — номер
        const own = String(ld.text || "").trim();
        if (own && !/^\d+$/.test(own)) continue;
        const els = (ld.targets || []).filter((t) => t.id).map((t) => V.findItem(t.id)).filter((e) => e && e.type === "el" && sp.rowOf.has(e.id));
        if (!els.length) continue;
        const byNum = new Map();
        for (const el of els) { const k = own || String(sp.byEl.get(el.id)); if (!byNum.has(k)) byNum.set(k, []); byNum.get(k).push(el); }
        const m = /^(\d+)\s*шт/i.exec(String(ld.text2 || "").trim()); // только ручная надпись; авто «Nшт» = сумма количеств
        for (const [k, list] of byNum) {
          const base = sp.rowOf.get(list[0].id);
          if (!rows.has(k)) rows.set(k, Object.assign({}, base, { num: /^\d+$/.test(k) ? +k : k, qty: 0, declared: 0, ids: [], leaders: 0, set: new Set() }));
          const r = rows.get(k);
          r.leaders++;
          if (m && byNum.size === 1) r.declared += +m[1];
          else for (const el of list) r.set.add(el.id);
          for (const el of list) { if (!r.ids.includes(el.id)) r.ids.push(el.id); covered.add(el.id); }
        }
      }
    }
    const out = [...rows.values()].map((r) => {
      let qty = r.declared;
      for (const id of r.set) qty += V.qtyOf(V.findItem(id));
      const row = Object.assign({}, r, { qty, total: r.unit === null ? null : V.round2(r.unit * qty) });
      delete row.set;
      return row;
    });
    out.sort((a, b) => numVal(a.num) - numVal(b.num) || String(a.num).localeCompare(String(b.num)));
    const missing = [];
    for (const sh of V.scheme.sheets) {
      if (sheetId && sh.id !== sheetId) continue;
      for (const el of sh.items) if (el.type === "el" && sp.rowOf.has(el.id) && !covered.has(el.id)) missing.push(el);
    }
    return { rows: out, total: V.round2(out.reduce((s, r) => s + (r.total || 0), 0)), count: out.reduce((s, r) => s + r.qty, 0), missing };
  };

  // Вид спецификации в текущем режиме: вся схема или один лист (номера позиций — общие для схемы)
  V.specView = function (sheetId, mode) {
    if ((mode || V.specMode()) === "std") return V.specByLeaders(sheetId);
    const sp = V.spec();
    if (!sheetId) return { rows: sp.rows, total: sp.total, count: sp.count, missing: [] };
    const rows = sp.rows.filter((r) => r.bySheet[sheetId]).map((r) => {
      const qty = r.bySheet[sheetId];
      return Object.assign({}, r, { qty, total: r.unit === null ? null : V.round2(r.unit * qty) });
    });
    return { rows, total: V.round2(rows.reduce((s, r) => s + (r.total || 0), 0)), count: rows.reduce((s, r) => s + r.qty, 0), missing: [] };
  };

  // Сводка строк спецификации по наименованию (для строки «чипов» над таблицей)
  V.rowsByName = function (rows) {
    const m = new Map();
    for (const r of rows) m.set(r.name, (m.get(r.name) || 0) + r.qty);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };

  // Подсчёт деталей по наименованию (без размеров): для сводки и выделения
  V.countByName = function (els) {
    const m = new Map();
    let all = 0;
    for (const el of els) {
      const s = el && el.type === "el" ? V.specOf(el) : null;
      if (!s) continue;
      const q = V.qtyOf(el);
      m.set(s.name, (m.get(s.name) || 0) + q);
      all += q;
    }
    return { all, list: [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) };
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
  // Вторая строка выноски: своя надпись, иначе «Nшт», если у всех деталей выноски один номер и их вместе больше одной
  V.leaderText2 = function (ld) {
    if (ld.text2) return ld.text2;
    if (ld.text && !/^\d+$/.test(String(ld.text).trim())) return "";
    const sp = V.spec();
    const els = (ld.targets || []).filter((t) => t.id).map((t) => V.findItem(t.id)).filter((e) => e && e.type === "el" && sp.byEl.has(e.id));
    if (!els.length) return "";
    if (new Set(els.map((e) => String(sp.byEl.get(e.id)))).size > 1) return "";
    const n = els.reduce((s, e) => s + V.qtyOf(e), 0);
    return n > 1 ? n + "шт" : "";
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

  // Препятствия листа для расстановки выносок: линии деталей, тексты, уже стоящие выноски
  function obstacles(sheet, skipIds) {
    const segs = [], boxes = [], lines = [];
    for (const it of sheet.items) {
      if (it.type !== "el") continue;
      for (const s of V.geomOf(it).shapes) {
        if (s.pts) for (let i = 1; i < s.pts.length; i++) segs.push([s.pts[i - 1], s.pts[i]]);
        if (s.t === "text") { const w = V.textW(s.text, s.size); const x0 = s.anchor === "middle" ? s.at[0] - w / 2 : s.anchor === "end" ? s.at[0] - w : s.at[0]; boxes.push([x0, s.at[1] - s.size, w, s.size + 1]); }
      }
    }
    for (const it of sheet.items) if (it.type === "leader" && !(skipIds && skipIds.has(it.id))) { const g = V.leaderGeom(it); boxes.push(g.box); g.lines.forEach((l) => lines.push(l)); }
    return { segs, boxes, lines };
  }

  // Подобрать место полки рядом с целями так, чтобы не задеть трассу, тексты и другие выноски
  function placeLeader(sheet, obs, base) {
    const pts = base.targets.map(V.targetPoint).filter(Boolean);
    const c = pts.length ? [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length] : [base.sx, base.sy];
    const [W, H] = V.sheetSize(sheet), fr = V.FRAME;
    let best = null;
    for (const r of [9, 13, 17, 22, 28, 35]) {
      for (const [kx, ky] of [[1, -0.7], [-1, -0.7], [1, 0.7], [-1, 0.7], [0.35, -1], [-0.35, -1], [0.35, 1], [-0.35, 1]]) {
        const ld = Object.assign({}, base, { sx: V.round(c[0] + kx * r, 0.5), sy: V.round(c[1] + ky * r, 0.5) });
        const lg = V.leaderGeom(ld);
        const b = lg.box;
        let cost = r;
        if (b[0] < fr.left + 1 || b[1] < fr.top + 1 || b[0] + b[2] > W - fr.right - 1 || b[1] + b[3] > H - fr.bottom - 1) cost += 1000;
        for (const s of obs.segs) if (segRect(s[0], s[1], b)) cost += 300;
        for (const ob of obs.boxes) if (boxHit(ob, b, 1)) cost += 400;
        const rays = lg.lines.slice(lg.lines.length - pts.length);
        for (const l of rays) for (const ob of obs.boxes) if (segRect(l[0], l[1], ob)) cost += 150;
        for (const ln of obs.lines) if (segRect(ln[0], ln[1], b)) cost += 150;
        // лучи к деталям не должны резать собственные подписи
        const own = lg.texts.map((t) => [t.at[0] - 0.3, t.at[1] - t.size, V.textW(t.text, t.size) + 0.6, t.size + 0.6]);
        for (const l of rays) for (const ob of own) if (segRect(l[0], l[1], ob)) cost += 200;
        if (!best || cost < best.cost) best = { cost, ld, lg };
      }
      if (best && best.cost < 100) break;
    }
    obs.boxes.push(best.lg.box);
    best.lg.lines.forEach((l) => obs.lines.push(l));
    return best.ld;
  }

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
    const obs = obstacles(sheet);
    return groups.map((g) => placeLeader(sheet, obs, {
      id: V.uid(), type: "leader", targets: g.els.map((el) => ({ id: el.id, t: 0.5 })), sx: 0, sy: 0, size: 5, text: "", text2: "", side: "auto",
    }));
  };

  // Одна выноска-веер к выбранным деталям (номер подставится автоматически)
  V.leaderFor = function (sheet, els) {
    const targets = els.filter((e) => e.type === "el").map((el) => ({ id: el.id, t: 0.5 }));
    if (!targets.length) return null;
    return placeLeader(sheet, obstacles(sheet), { id: V.uid(), type: "leader", targets, sx: 0, sy: 0, size: 5, text: "", text2: "", side: "auto" });
  };

  // Каждой детали — своя выноска (один и тот же номер у одинаковых деталей, как «5» в ДВ1а).
  // Детали, у которых уже есть номерная выноска, пропускаются. Возвращает [{sheet, leader}].
  V.leadersEach = function (els) {
    const out = [];
    for (const sh of V.scheme.sheets) {
      const have = new Set();
      for (const it of sh.items) if (it.type === "leader" && !it.text) for (const t of it.targets) if (t.id) have.add(t.id);
      const mine = els.filter((e) => e.type === "el" && sh.items.includes(e) && !have.has(e.id));
      if (!mine.length) continue;
      const obs = obstacles(sh);
      for (const el of mine) out.push({ sheet: sh, leader: placeLeader(sh, obs, { id: V.uid(), type: "leader", targets: [{ id: el.id, t: 0.5 }], sx: 0, sy: 0, size: 5, text: "", text2: "", side: "auto" }) });
    }
    return out;
  };

  // Деталь с её параметрами → новый шаблон (длина на листе — своя у шаблона)
  V.templateFromEl = function (el, name, L) {
    const base = V.tpl(el.tpl);
    const t = V.prepTpl(base);
    delete t.builtin; delete t.modified; delete t.hidden;
    let id = base.id.replace(/-[a-z0-9]{4}$/, "") + "-" + V.uid().slice(0, 4);
    while (V.lib[id]) id = base.id + "-" + V.uid().slice(0, 4);
    t.id = id;
    t.name = name || base.name;
    t.params = (base.params || []).map((p) => Object.assign({}, p, { def: el.params && el.params[p.k] !== undefined ? el.params[p.k] : p.def }));
    if (L !== undefined && L !== null && isFinite(+L) && +L > 0) t.L = +L;
    else if (el.L !== undefined) t.L = +el.L;
    if (el.L2 !== undefined) t.L2 = +el.L2;
    V.putTemplate(t);
    return id;
  };

  // геометрия выноски: полка, текст, линии к целям
  V.leaderGeom = function (ld) {
    const h = ld.size || 5;
    const t1 = V.leaderText(ld), t2 = V.leaderText2(ld);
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
