// Ядро: направления, векторные выражения и язык описания шаблонов (DSL).
// Все размеры — миллиметры листа. Ось Y экрана направлена вниз, углы — против часовой от оси X.
var VSB = (typeof window !== "undefined" ? (window.VSB = window.VSB || {}) : (globalThis.VSB = globalThis.VSB || {}));

(function (V) {
  const DEG = Math.PI / 180;

  V.TICK = 4; // длина засечки стыка, мм (в образце ДВ1а — 11,3 pt)
  V.STYLE = {
    duct: { stroke: "#0a84ff", width: 0.42 },
    ink: { stroke: "#000000", width: 0.17 },
    thin: { stroke: "#000000", width: 0.1 },
  };
  V.FONT = "ISOCPEUR, 'GOST type A', 'GOST 2.304 type A', 'Arial Narrow', Arial, sans-serif";

  // Направления-пресеты аксонометрии схемы: X — горизонталь, Y — 30°, Z — вертикаль
  V.PRESETS = [
    { a: 0, key: "1", name: "→ 0°" },
    { a: 30, key: "2", name: "↗ 30°" },
    { a: 90, key: "3", name: "↑ 90°" },
    { a: 180, key: "4", name: "← 180°" },
    { a: 210, key: "5", name: "↙ 210°" },
    { a: 270, key: "6", name: "↓ 270°" },
  ];

  // угол в [0; 360); округление до 1e-6 убирает хвосты вроде 340.70000000000005
  V.norm = (a) => { const r = Math.round((((a % 360) + 360) % 360) * 1e6) / 1e6; return r >= 360 ? 0 : r; };
  V.snapAng = (a, step) => V.norm(Math.round(a / (step || 15)) * (step || 15));
  V.vec = (a) => [Math.cos(a * DEG), -Math.sin(a * DEG)];
  V.angOf = (x, y) => V.norm(Math.atan2(-y, x) / DEG);
  V.dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  V.round = (x, k) => Math.round(x / (k || 0.5)) * (k || 0.5);

  // Ось засечки: на почти горизонтальной трассе — 30°, на остальных — горизонталь (как в образце)
  V.tickAxis = (dir, override) => {
    if (override !== undefined && override !== null && override !== "" && override !== "auto") return +override;
    const a = V.norm(dir) % 180;
    return a <= 15 || a >= 165 ? 30 : 0;
  };

  // ---------- выражения: числа, переменные, векторы, + - * / ( ) ----------
  function tokenize(s) {
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        out.push({ t: "n", v: parseFloat(s.slice(i, j)) });
        i = j;
        continue;
      }
      if (/[A-Za-zА-Яа-я_]/.test(c)) {
        let j = i;
        while (j < s.length && /[A-Za-zА-Яа-я_0-9]/.test(s[j])) j++;
        out.push({ t: "id", v: s.slice(i, j) });
        i = j;
        continue;
      }
      if ("+-*/()".includes(c)) { out.push({ t: c }); i++; continue; }
      throw new Error("непонятный символ «" + c + "»");
    }
    return out;
  }

  // значение — число или вектор [x, y]
  const isV = (a) => Array.isArray(a);
  function add(a, b, sign) {
    if (isV(a) && isV(b)) return [a[0] + sign * b[0], a[1] + sign * b[1]];
    if (!isV(a) && !isV(b)) return a + sign * b;
    // число 0 + вектор — допустимо (точка «0»)
    if (isV(a) && b === 0) return a;
    if (isV(b) && a === 0) return sign > 0 ? b : [-b[0], -b[1]];
    throw new Error("нельзя складывать число и направление");
  }
  function mul(a, b) {
    if (isV(a) && isV(b)) throw new Error("нельзя умножать направления");
    if (isV(a)) return [a[0] * b, a[1] * b];
    if (isV(b)) return [b[0] * a, b[1] * a];
    return a * b;
  }

  V.evalExpr = function (src, env) {
    const toks = tokenize(String(src));
    let p = 0;
    const peek = () => toks[p];
    const eat = (t) => { if (!toks[p] || toks[p].t !== t) throw new Error("ожидался «" + t + "»"); p++; };
    function expr() {
      let v = term();
      while (peek() && (peek().t === "+" || peek().t === "-")) {
        const op = toks[p++].t;
        v = add(v, term(), op === "+" ? 1 : -1);
      }
      return v;
    }
    function term() {
      let v = unary();
      while (peek() && (peek().t === "*" || peek().t === "/")) {
        const op = toks[p++].t;
        const r = unary();
        if (op === "*") v = mul(v, r);
        else {
          if (isV(r)) throw new Error("делить на направление нельзя");
          v = mul(v, 1 / r);
        }
      }
      return v;
    }
    function unary() {
      if (peek() && peek().t === "-") { p++; return mul(-1, unary()); }
      if (peek() && peek().t === "+") { p++; return unary(); }
      return atom();
    }
    function atom() {
      const t = toks[p++];
      if (!t) throw new Error("выражение оборвано");
      if (t.t === "n") return t.v;
      if (t.t === "(") { const v = expr(); eat(")"); return v; }
      if (t.t === "id") {
        if (!(t.v in env)) throw new Error("неизвестное имя «" + t.v + "»");
        const v = env[t.v];
        return isV(v) ? [v[0], v[1]] : +v;
      }
      throw new Error("лишний символ «" + t.t + "»");
    }
    const v = expr();
    if (p < toks.length) throw new Error("лишнее в конце выражения");
    return v;
  };

  V.point = (src, env) => {
    const v = V.evalExpr(src, env);
    return isV(v) ? v : v === 0 ? [0, 0] : (() => { throw new Error("точка должна быть направлением, например L*u"); })();
  };

  // ---------- DSL шаблона ----------
  // line P ; P ; ...  [duct|ink|thin] [dash]
  // poly P ; P ; P    [fill=black|white|none] [duct|ink|thin]
  // tick P [axis=v|vw|x|y|z]
  // text P "строка {параметр}" [size=5] [anchor=start|middle|end]
  // circle P r=1 [fill=...]
  // port ИМЯ P НАПРАВЛЕНИЕ [size=параметр сечения этого конца]
  V.parseDSL = function (text) {
    const prims = [], ports = [], errors = [];
    String(text || "").split(/\r?\n/).forEach((raw, i) => {
      const line = raw.replace(/#.*$/, "").trim();
      if (!line) return;
      try {
        const m = line.match(/^(\w+)\s*(.*)$/);
        const kind = m[1].toLowerCase();
        let rest = m[2];
        let str = null;
        rest = rest.replace(/"([^"]*)"/, (all, s) => { str = s; return " "; });
        const opts = {};
        const words = [];
        rest.split(/\s+/).forEach((w) => {
          if (!w) return;
          const kv = w.match(/^(\w+)=(.+)$/);
          if (kv && kind !== "port") opts[kv[1]] = kv[2];
          else words.push(w);
        });
        const styleWords = ["duct", "ink", "thin", "dash"];
        const style = words.filter((w) => styleWords.includes(w));
        const body = words.filter((w) => !styleWords.includes(w)).join(" ");
        if (kind === "port") {
          // port ИМЯ ТОЧКА НАПРАВЛЕНИЕ [size=параметр] — какой параметр сечения у этого конца (по умолчанию size)
          const all = rest.trim().split(/\s+/);
          const pm = all.filter((w) => !/^\w+=/.test(w));
          const po = {};
          all.forEach((w) => { const kv = w.match(/^(\w+)=(.+)$/); if (kv) po[kv[1]] = kv[2]; });
          if (pm.length < 3) throw new Error("port: нужно ИМЯ ТОЧКА НАПРАВЛЕНИЕ");
          ports.push({ id: pm[0], at: pm.slice(1, -1).join(" "), dir: pm[pm.length - 1], size: po.size || null });
          return;
        }
        const pts = body.split(";").map((s) => s.trim()).filter(Boolean);
        const prim = { t: kind, pts, s: style.find((w) => w !== "dash") || null, dash: style.includes("dash"), o: opts, str, line: i + 1 };
        if (!["line", "poly", "tick", "text", "circle"].includes(kind)) throw new Error("неизвестная команда «" + kind + "»");
        if ((kind === "line" && pts.length < 2) || (kind === "poly" && pts.length < 3)) throw new Error("мало точек");
        if ((kind === "tick" || kind === "text" || kind === "circle") && pts.length !== 1) throw new Error("нужна одна точка");
        if (kind === "text" && str === null) throw new Error("текст пишется в кавычках");
        prims.push(prim);
      } catch (e) {
        errors.push("строка " + (i + 1) + ": " + e.message);
      }
    });
    return { prims, ports, errors };
  };

  // Базис экземпляра: u — направление, v — ось засечки, w — второе направление и т.д.
  V.basis = function (el) {
    const dir = el.dir || 0, dir2 = el.dir2 === undefined || el.dir2 === null ? dir + 90 : el.dir2;
    return {
      u: V.vec(dir), v: V.vec(V.tickAxis(dir, el.tick)),
      w: V.vec(dir2), vw: V.vec(V.tickAxis(dir2, el.tick2)),
      x: V.vec(0), y: V.vec(30), z: V.vec(90),
    };
  };

  V.envFor = function (el, tpl) {
    const env = Object.assign({}, V.basis(el));
    env.L = el.L !== undefined ? +el.L : +tpl.L || 10;
    env.L2 = el.L2 !== undefined ? +el.L2 : +tpl.L2 || 0;
    env.T = V.TICK;
    for (const p of tpl.params || []) {
      const val = el.params && el.params[p.k] !== undefined ? el.params[p.k] : p.def;
      const num = parseFloat(String(val).replace(",", "."));
      if (/^[A-Za-z_]\w*$/.test(p.k) && !(p.k in env) && isFinite(num) && /^-?[\d.,]+$/.test(String(val).trim())) env[p.k] = num;
    }
    return env;
  };

  V.fillText = function (s, el, tpl, extra) {
    return String(s).replace(/\{(\w+)\}/g, (all, k) => {
      if (extra && extra[k] !== undefined) return extra[k];
      if (el.params && el.params[k] !== undefined) return el.params[k];
      const p = (tpl.params || []).find((q) => q.k === k);
      if (p) return p.def;
      if (k === "L") return V.lenOf(el, tpl);
      return "";
    });
  };

  // Растягиваемые шаблоны: длина на листе меняется мышью в долях длины опорного шаблона
  // (по умолчанию — стандартного звена «duct»): stretch = { ref, min, max }
  // Растягиваемая длина: ref — шаблон, от длины которого берутся доли min/max;
  // ref пустой — min/max прямо в мм листа, max не задан — без ограничения (пунктирная связь)
  V.stretchRange = function (t) {
    if (!t || !t.stretch) return null;
    if (t.stretch.ref === "" || t.stretch.ref === null) {
      const mn = Math.max(0.5, +t.stretch.min || 0.5);
      const mx = t.stretch.max === undefined || t.stretch.max === null || t.stretch.max === "" || !(+t.stretch.max > 0) ? Infinity : +t.stretch.max;
      return { min: mn, max: Math.max(mn, mx), base: null, abs: true };
    }
    const ref = (V.lib && V.lib[t.stretch.ref || "duct"]) || t;
    const base = +ref.L || +t.L || 12;
    const a = base * (+t.stretch.min || 1 / 3), b = base * (+t.stretch.max || 2 / 3);
    return { min: Math.min(a, b), max: Math.max(a, b), base };
  };
  V.clampStretch = function (t, L) {
    const r = V.stretchRange(t);
    if (!r) return L;
    return Math.min(r.max, Math.max(r.min, Math.round(L * 2) / 2));
  };

  // Длины на листе: у детали — из шаблона (своя длина бывает только у старых схем)
  V.lenOf = (el, tpl) => (el.L !== undefined ? +el.L : +tpl.L || 0);
  V.len2Of = (el, tpl) => (el.L2 !== undefined ? +el.L2 : +tpl.L2 || 0);

  // Начало детали: точка шаблона, которой деталь ставится на лист и к свободному концу трассы.
  // По умолчанию — точка 0; в шаблоне задаётся полем origin (любое выражение точки).
  V.originVec = function (tpl, env) {
    if (!tpl.origin || String(tpl.origin).trim() === "" || String(tpl.origin).trim() === "0") return [0, 0];
    try { return V.point(tpl.origin, env); } catch (e) { return [0, 0]; }
  };
  // Точка шаблона (выражение) в координатах листа с учётом начала детали
  V.localPoint = function (el, tpl, src) {
    const env = V.envFor(el, tpl);
    const org = V.originVec(tpl, env);
    const p = V.point(src, env);
    return [el.x + p[0] - org[0], el.y + p[1] - org[1]];
  };

  // Геометрия экземпляра в координатах листа
  V.geometry = function (el, tpl, extra) {
    const parsed = tpl._parsed || (tpl._parsed = V.parseDSL(tpl.dsl));
    const env = V.envFor(el, tpl);
    const org = V.originVec(tpl, env);
    const o = [el.x - org[0], el.y - org[1]];
    const P = (src) => { const p = V.point(src, env); return [o[0] + p[0], o[1] + p[1]]; };
    const shapes = [];
    for (const pr of parsed.prims) {
      try {
        if (pr.t === "line" || pr.t === "poly") {
          shapes.push({ t: pr.t, pts: pr.pts.map(P), s: pr.s || (pr.t === "poly" ? "duct" : "duct"), dash: pr.dash, fill: pr.o.fill || "none" });
        } else if (pr.t === "tick") {
          const c = P(pr.pts[0]);
          const ax = env[pr.o.axis || "v"] || env.v;
          const h = V.TICK / 2;
          shapes.push({ t: "line", pts: [[c[0] - ax[0] * h, c[1] - ax[1] * h], [c[0] + ax[0] * h, c[1] + ax[1] * h]], s: "duct" });
        } else if (pr.t === "text") {
          let sz = 5;
          try { sz = pr.o.size ? +V.evalExpr(pr.o.size, env) : 5; } catch (e) { sz = 5; }
          shapes.push({ t: "text", at: P(pr.pts[0]), text: V.fillText(pr.str, el, tpl, extra), size: sz > 0 ? sz : 5, anchor: pr.o.anchor || "start", s: pr.s || "ink" });
        } else if (pr.t === "circle") {
          shapes.push({ t: "circle", at: P(pr.pts[0]), r: +(pr.o.r || 1), s: pr.s || "duct", fill: pr.o.fill || "none" });
        }
      } catch (e) { /* ошибочная строка шаблона не роняет схему */ }
    }
    const ports = [];
    for (const pt of parsed.ports) {
      try {
        const d = V.point(pt.dir, env);
        ports.push({ id: pt.id, p: P(pt.at), dir: V.angOf(d[0], d[1]), size: pt.size || "size" });
      } catch (e) { /* пропускаем */ }
    }
    return { shapes, ports };
  };

  // Ширина текста (оценка для курсивного шрифта ГОСТ): размер — высота прописных, мм
  V.textW = (s, size) => String(s).length * size * 0.62;
  V.fontSize = (size) => size / 0.72;

  V.uid = () => Math.random().toString(36).slice(2, 10);
  V.clone = (o) => JSON.parse(JSON.stringify(o));
})(VSB);
