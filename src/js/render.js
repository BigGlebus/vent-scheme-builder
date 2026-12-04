// Отрисовка листа в SVG-строку (экран, экспорт, печать, автотесты)
(function (V) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  V.esc = esc;
  const f = (n) => (Math.round(n * 1000) / 1000).toString();
  const pts = (arr) => arr.map((p) => f(p[0]) + "," + f(p[1])).join(" ");
  const DASH = "0.6 2.2";

  function shapeSvg(s, over) {
    const st = V.STYLE[s.s] || V.STYLE.duct;
    const stroke = over ? over.stroke : st.stroke;
    const width = over ? over.width : st.width;
    if (s.t === "line") {
      return `<polyline points="${pts(s.pts)}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${s.dash && !over ? ` stroke-dasharray="${DASH}"` : ""}/>`;
    }
    if (s.t === "poly") {
      const fill = over ? "none" : s.fill === "black" ? "#000" : s.fill === "white" ? "#fff" : "none";
      return `<polygon points="${pts(s.pts)}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;
    }
    if (s.t === "circle") {
      const fill = over ? "none" : s.fill === "black" ? "#000" : s.fill === "white" ? "#fff" : "none";
      return `<circle cx="${f(s.at[0])}" cy="${f(s.at[1])}" r="${f(s.r)}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
    }
    if (s.t === "text") {
      if (over) {
        const w = V.textW(s.text, s.size), x0 = s.anchor === "middle" ? s.at[0] - w / 2 : s.anchor === "end" ? s.at[0] - w : s.at[0];
        return `<rect x="${f(x0 - 0.5)}" y="${f(s.at[1] - s.size - 0.5)}" width="${f(w + 1)}" height="${f(s.size + 1.5)}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
      }
      return textSvg(s.at, s.text, s.size, s.anchor);
    }
    return "";
  }
  function textSvg(at, text, size, anchor) {
    return `<text x="${f(at[0])}" y="${f(at[1])}" font-family="${esc(V.FONT)}" font-style="italic" font-size="${f(V.fontSize(size))}" text-anchor="${anchor || "start"}" fill="#000">${esc(text)}</text>`;
  }
  V.textSvg = textSvg;

  // Габарит фигур (для выделения рамкой и вписывания)
  V.shapesBox = function (shapes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const addP = (p) => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
    for (const s of shapes) {
      if (s.pts) s.pts.forEach(addP);
      if (s.t === "circle") { addP([s.at[0] - s.r, s.at[1] - s.r]); addP([s.at[0] + s.r, s.at[1] + s.r]); }
      if (s.t === "text") {
        const w = V.textW(s.text, s.size), xa = s.anchor === "middle" ? s.at[0] - w / 2 : s.anchor === "end" ? s.at[0] - w : s.at[0];
        addP([xa, s.at[1] - s.size]); addP([xa + w, s.at[1]]);
      }
    }
    return isFinite(x0) ? [x0, y0, x1, y1] : null;
  };

  // Фигуры, по которым ловится щелчок (широкая прозрачная обводка)
  function hitSvg(shapes) {
    const parts = [];
    for (const s of shapes) {
      if (s.t === "line" || s.t === "poly") parts.push(`<polyline points="${pts(s.t === "poly" ? s.pts.concat([s.pts[0]]) : s.pts)}" fill="none" stroke="transparent" stroke-width="2.6" stroke-linecap="round"/>`);
      if (s.t === "circle") parts.push(`<circle cx="${f(s.at[0])}" cy="${f(s.at[1])}" r="${f(s.r + 1)}" fill="transparent"/>`);
      if (s.t === "text") {
        const w = V.textW(s.text, s.size), x0 = s.anchor === "middle" ? s.at[0] - w / 2 : s.anchor === "end" ? s.at[0] - w : s.at[0];
        parts.push(`<rect x="${f(x0)}" y="${f(s.at[1] - s.size)}" width="${f(w)}" height="${f(s.size + 1)}" fill="transparent"/>`);
      }
    }
    return parts.join("");
  }

  V.leaderShapes = function (ld) {
    const g = V.leaderGeom(ld);
    return g.lines.map((l) => ({ t: "line", pts: l, s: "ink" })).concat(g.texts.map((t) => ({ t: "text", at: t.at, text: t.text, size: t.size, anchor: "start", s: "ink" })));
  };

  V.itemShapes = function (it) {
    if (it.type === "leader") return V.leaderShapes(it);
    if (it.type === "el") {
      const sp = V.spec();
      return V.geomOf(it, { pos: sp.byEl.get(it.id) || "" }).shapes;
    }
    return [];
  };

  // Сетка аксонометрии: линии 0°, 30° и 90° через 5 мм
  function gridSvg(W, H) {
    const st = `stroke="#dfe6f2" stroke-width="0.12"`;
    const out = [];
    for (let y = 5; y < H; y += 5) out.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" ${st}/>`);
    for (let x = 5; x < W; x += 5) out.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" ${st}/>`);
    const k = Math.tan(Math.PI / 6);
    for (let c = -W; c < H + W * k; c += 5 / Math.cos(Math.PI / 6)) {
      // y = c - x*tan30
      const xa = 0, ya = c, xb = W, yb = c - W * k;
      out.push(`<line x1="${f(xa)}" y1="${f(ya)}" x2="${f(xb)}" y2="${f(yb)}" ${st}/>`);
    }
    return out.join("");
  }

  // opts: {ui, sel:Set, hover, preview:[items], ports:true, grid:true, highlight:Set}
  V.renderSheet = function (sheet, opts) {
    opts = opts || {};
    const [W, H] = V.sheetSize(sheet);
    const out = [];
    if (opts.ui) {
      out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#fff" class="paper"/>`);
      if (opts.grid) out.push(`<g class="grid" pointer-events="none">${gridSvg(W, H)}</g>`);
    } else {
      out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`);
    }
    if (sheet.frameOn) {
      const fr = V.FRAME;
      out.push(`<rect x="${fr.left}" y="${fr.top}" width="${W - fr.left - fr.right}" height="${H - fr.top - fr.bottom}" fill="none" stroke="#000" stroke-width="0.3" pointer-events="none"/>`);
    }
    const sel = opts.sel || new Set();
    const hl = opts.highlight || new Set();
    for (const it of sheet.items) {
      let shapes;
      try { shapes = V.itemShapes(it); } catch (e) { shapes = []; }
      const isSel = sel.has(it.id), isHl = hl.has(it.id);
      if (opts.ui && (isSel || isHl || opts.hover === it.id)) {
        const over = { stroke: isSel ? "#ff8a00" : isHl ? "#26c281" : "#ffd27a", width: 1.3 };
        out.push(`<g pointer-events="none" opacity="0.75">${shapes.map((s) => shapeSvg(s, over)).join("")}</g>`);
      }
      out.push(`<g${opts.ui ? ` data-id="${it.id}" class="item"` : ""}>${shapes.map((s) => shapeSvg(s)).join("")}${opts.ui ? hitSvg(shapes) : ""}</g>`);
    }
    if (opts.preview) {
      for (const it of opts.preview) {
        let shapes = [];
        try { shapes = V.itemShapes(it); } catch (e) { /* нет геометрии */ }
        out.push(`<g pointer-events="none" opacity="0.55">${shapes.map((s) => shapeSvg(s)).join("")}</g>`);
      }
    }
    if (opts.ui && opts.ports) {
      const free = V.ports(sheet).filter((p) => !p.busy);
      out.push(`<g pointer-events="none">${free.map((p) => `<circle cx="${f(p.p[0])}" cy="${f(p.p[1])}" r="0.9" fill="#fff" stroke="#26c281" stroke-width="0.3"/>`).join("")}</g>`);
    }
    if (opts.extra) out.push(opts.extra);
    return out.join("");
  };

  // Самостоятельный SVG листа для экспорта (размер в мм)
  V.sheetSvgDoc = function (sheet) {
    const [W, H] = V.sheetSize(sheet);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">${V.renderSheet(sheet, {})}</svg>`;
  };

  // Мини-иконка шаблона для палитры
  V.templateIcon = function (t, w, h) {
    const el = V.makeElFrom(t, 0, 0, t.dir !== undefined ? t.dir : t.dirs === 2 ? 0 : 30);
    if (t.dirs === 2) el.dir2 = 90;
    let shapes = [];
    try { shapes = V.geometry(el, t, { pos: "" }).shapes; } catch (e) { shapes = []; }
    const b = V.shapesBox(shapes) || [-1, -1, 1, 1];
    const pad = 1.5, bw = Math.max(b[2] - b[0], 2), bh = Math.max(b[3] - b[1], 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${f(b[0] - pad)} ${f(b[1] - pad)} ${f(bw + 2 * pad)} ${f(bh + 2 * pad)}">${shapes.map((s) => shapeSvg(s)).join("")}</svg>`;
  };
  V.shapeSvg = shapeSvg;
})(VSB);
