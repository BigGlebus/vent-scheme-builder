// Интерфейс конструктора: инструменты, лист, панели, клавиши
(function (V) {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = V.esc;
  const svg = $("#cv"), lStatic = $("#lStatic"), lOver = $("#lOver"), wrap = $("#wrap");

  const ui = {
    tool: "select", tpl: null, phase: 0, start: null, dir: 30, dir2: null, pending: null, snapPort: null,
    sel: new Set(), hover: null, drag: null, leader: null, grid: true, vb: { x: -10, y: -10, w: 230, h: 320 }, mouse: [0, 0],
    clip: null, shift: false, space: false, hl: new Set(), lastSheet: null,
    preview: null, curDir: null,
  };
  V.ui = ui;

  // ---------- вид ----------
  function sizeVb() {
    const r = wrap.getBoundingClientRect();
    return [Math.max(r.width, 10), Math.max(r.height, 10)];
  }
  function applyVb() {
    const [cw, ch] = sizeVb();
    ui.vb.h = ui.vb.w * ch / cw;
    svg.setAttribute("viewBox", `${ui.vb.x} ${ui.vb.y} ${ui.vb.w} ${ui.vb.h}`);
    const mmPerPx = ui.vb.w / cw;
    $("#zoomVal").textContent = Math.round((25.4 / 96) / mmPerPx * 100) + "%";
  }
  function fit() {
    const [W, H] = V.sheetSize(V.sheet());
    const [cw, ch] = sizeVb();
    const pad = 12;
    const k = Math.max((W + 2 * pad) / cw, (H + 2 * pad) / ch);
    ui.vb = { x: W / 2 - (cw * k) / 2, y: H / 2 - (ch * k) / 2, w: cw * k, h: ch * k };
    applyVb();
    drawOver();
  }
  function zoomAt(p, f) {
    const nw = Math.min(Math.max(ui.vb.w * f, 20), 2000);
    const k = nw / ui.vb.w;
    ui.vb.x = p[0] - (p[0] - ui.vb.x) * k;
    ui.vb.y = p[1] - (p[1] - ui.vb.y) * k;
    ui.vb.w = nw;
    applyVb();
    drawOver();
  }
  function toMM(e) {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const m = svg.getScreenCTM();
    const r = pt.matrixTransform(m.inverse());
    return [r.x, r.y];
  }
  const pxMM = () => ui.vb.w / sizeVb()[0]; // мм в одном пикселе экрана

  // ---------- рисование ----------
  function redraw() {
    const sh = V.sheet();
    lStatic.innerHTML = V.renderSheet(sh, { ui: true, sel: ui.sel, grid: ui.grid, highlight: ui.hl });
    drawOver();
  }
  const f3 = (n) => Math.round(n * 1000) / 1000;
  function handleSvg(p, name) {
    const s = 7 * pxMM();
    return `<rect data-handle="${name}" x="${f3(p[0] - s / 2)}" y="${f3(p[1] - s / 2)}" width="${f3(s)}" height="${f3(s)}" fill="#fff" stroke="#ff8a00" stroke-width="${f3(1.5 * pxMM())}" style="cursor:move"/>`;
  }
  function handlesOf(it) {
    if (it.type === "leader") return [{ name: "leader", p: [it.sx, it.sy] }];
    const t = V.tpl(it.tpl);
    const out = [];
    // ручки только поворачивают деталь; длина на листе — из шаблона
    const L = V.lenOf(it, t);
    if (L > 0) {
      const s = V.localPoint(it, t, "0"), u = V.vec(it.dir);
      out.push({ name: "end", p: [s[0] + u[0] * L, s[1] + u[1] * L] });
    }
    if (t.dirs === 2) {
      const pv = pivotOf(it, t), w = V.vec(it.dir2), L2 = V.len2Of(it, t);
      out.push({ name: "end2", p: [pv[0] + w[0] * L2, pv[1] + w[1] * L2] });
    }
    return out;
  }
  function pivotOf(el, t) {
    try { return V.localPoint(el, t, t.pivot || "L*u"); } catch (e) { return [el.x, el.y]; }
  }
  function drawOver() {
    const parts = [];
    const sh = V.sheet();
    const pm = pxMM();
    if (ui.hover && !ui.sel.has(ui.hover) && !ui.drag) {
      const it = sh.items.find((i) => i.id === ui.hover);
      if (it) { let s = []; try { s = V.itemShapes(it); } catch (e) { s = []; } parts.push(`<g pointer-events="none" opacity="0.7">${s.map((x) => V.shapeSvg(x, { stroke: "#ffc46b", width: Math.max(1.1, 3 * pm) })).join("")}</g>`); }
    }
    if (ui.tool === "place" || ui.tool === "leader") {
      const free = V.ports(sh).filter((p) => !p.busy);
      parts.push(`<g pointer-events="none">${free.map((p) => `<circle cx="${f3(p.p[0])}" cy="${f3(p.p[1])}" r="${f3(Math.max(0.8, 4 * pm))}" fill="#fff" stroke="#1e9e63" stroke-width="${f3(1.2 * pm)}"/>`).join("")}</g>`);
    }
    if (ui.tool === "place" && ui.preview) {
      let s = [];
      try { s = V.itemShapes(ui.preview); } catch (e) { s = []; }
      parts.push(`<g pointer-events="none" opacity="0.6">${s.map((x) => V.shapeSvg(x)).join("")}</g>`);
      if (ui.phase === 1) parts.push(stretchLabel(ui.preview, pm));
      if (ui.snapPort) parts.push(`<circle pointer-events="none" cx="${f3(ui.snapPort.p[0])}" cy="${f3(ui.snapPort.p[1])}" r="${f3(Math.max(1.4, 7 * pm))}" fill="none" stroke="#1e9e63" stroke-width="${f3(2 * pm)}"/>`);
    }
    if (ui.tool === "leader" && ui.leader) {
      const ld = { id: "_", type: "leader", targets: ui.leader.targets, sx: ui.mouse[0], sy: ui.mouse[1], size: 5, text: ui.leader.targets.length ? "" : "?" };
      let s = [];
      try { s = V.leaderShapes(ld); } catch (e) { s = []; }
      parts.push(`<g pointer-events="none" opacity="0.6">${s.map((x) => V.shapeSvg(x)).join("")}</g>`);
    }
    if (ui.tool === "select" && !ui.drag) parts.push(plusButtons(sh, pm));
    if (ui.tool === "select" && ui.sel.size === 1 && !(ui.drag && ui.drag.kind === "box")) {
      const it = V.findItem([...ui.sel][0]);
      if (it && sh.items.includes(it)) {
        parts.push(handlesOf(it).map((h) => handleSvg(h.p, h.name)).join(""));
        if (ui.drag && ui.drag.kind === "handle") parts.push(stretchLabel(it, pm));
      }
    }
    if (ui.drag && ui.drag.kind === "box" && ui.drag.cur) {
      const a = ui.drag.start, b = ui.drag.cur;
      parts.push(`<rect pointer-events="none" x="${f3(Math.min(a[0], b[0]))}" y="${f3(Math.min(a[1], b[1]))}" width="${f3(Math.abs(b[0] - a[0]))}" height="${f3(Math.abs(b[1] - a[1]))}" fill="rgba(10,132,255,.08)" stroke="#0a84ff" stroke-width="${f3(pm)}" stroke-dasharray="${f3(4 * pm)} ${f3(3 * pm)}"/>`);
    }
    lOver.innerHTML = parts.join("");
  }

  // «+» у свободного конца трассы: следующая деталь встанет сюда с сечением этого конца
  function plusButtons(sh, pm) {
    const r = 6.5 * pm, off = 13 * pm, k = 3.2 * pm;
    return V.ports(sh).filter((q) => !q.busy).map((q) => {
      const u = V.vec(q.dir);
      const c = [q.p[0] + u[0] * off, q.p[1] + u[1] * off];
      const on = ui.plusOpen && ui.plusOpen.el === q.el.id && ui.plusOpen.id === q.id;
      return `<g class="plus${on ? " on" : ""}" data-plus="${esc(q.el.id)}|${esc(q.id)}" style="cursor:pointer"><title>Поставить следующую деталь (${esc(V.portSize(q.el, q.id) || "без сечения")})</title>`
        + `<line x1="${f3(q.p[0])}" y1="${f3(q.p[1])}" x2="${f3(c[0] - u[0] * r)}" y2="${f3(c[1] - u[1] * r)}" stroke="#1e9e63" stroke-width="${f3(pm)}" stroke-dasharray="${f3(2 * pm)} ${f3(2 * pm)}" pointer-events="none"/>`
        + `<circle cx="${f3(c[0])}" cy="${f3(c[1])}" r="${f3(r)}" fill="${on ? "#1e9e63" : "#fff"}" stroke="#1e9e63" stroke-width="${f3(1.3 * pm)}"/>`
        + `<path d="M${f3(c[0] - k)} ${f3(c[1])}H${f3(c[0] + k)}M${f3(c[0])} ${f3(c[1] - k)}V${f3(c[1] + k)}" stroke="${on ? "#fff" : "#1e9e63"}" stroke-width="${f3(1.6 * pm)}" pointer-events="none"/></g>`;
    }).join("");
  }

  // подпись длины у растягиваемого звена во время протяжки: «6 мм · 50%»
  function stretchLabel(el, pm) {
    const t = el && V.tpl(el.tpl);
    const r = t && V.stretchRange(t);
    if (!r) return "";
    const L = V.lenOf(el, t), u = V.vec(el.dir);
    const p = [el.x + u[0] * L + 10 * pm, el.y + u[1] * L - 8 * pm];
    const txt = r.abs ? `${f3(L)} мм` : `${f3(L)} мм · ${pct(L / r.base)}%`;
    return `<text pointer-events="none" x="${f3(p[0])}" y="${f3(p[1])}" font-size="${f3(12 * pm)}" font-family="Segoe UI, Arial, sans-serif" fill="#c25e00" stroke="#fff" stroke-width="${f3(3 * pm)}" paint-order="stroke">${txt}</text>`;
  }

  // ---------- подсказки ----------
  function hint() {
    let h = "";
    if (ui.tool === "select") h = ui.sel.size ? "Тащите деталь или оранжевый квадрат. Delete — удалить, Ctrl+D — дублировать, стрелки — сдвиг" : "Щёлкните деталь, чтобы изменить её; рамкой — выделить несколько. «+» на конце трассы — поставить следующую деталь с сечением этого конца. Колесо — масштаб, пробел или средняя кнопка — сдвиг листа";
    if (ui.tool === "place") {
      const t = V.tpl(ui.tpl);
      if (ui.phase === 0) h = `«${t.name}»: ${t.chain ? "щёлкните начало" : "щёлкните место"}. Направление: 1–6 или R (сейчас ${Math.round(ui.dir)}°). Зелёный кружок — стыковка. Esc — выход`;
      if (ui.phase === 1) {
        const r = V.stretchRange(t);
        h = r && r.abs
          ? `Ведите мышь: длина любая, угол ${t.free ? "любой (Shift — привязка к 15°)" : "через 15° (Shift — любой)"}. Поднесите к зелёному кружку, чтобы пунктир дошёл до конца трассы. Щелчок — поставить, Esc — отмена`
          : r
          ? `Ведите мышь: направление и длина звена — от ${f3(r.min)} до ${f3(r.max)} мм (${pct(r.min / r.base)}–${pct(r.max / r.base)}% стандартного). Щелчок — поставить и продолжить, Shift — без привязки угла, Esc — закончить цепочку`
          : "Ведите мышь: направление звена (длина — из шаблона). Щелчок — поставить и продолжить, Shift — без привязки угла, Esc — закончить цепочку";
      }
      if (ui.phase === 2) h = `Задайте ${t.id === "elbow" ? "направление после поворота" : "направление ответвления"} мышью или клавишами 1–6 и щёлкните`;
    }
    if (ui.tool === "leader") h = ui.leader && ui.leader.targets.length ? `Целей: ${ui.leader.targets.length}. Shift+щелчок по детали — добавить ещё, щелчок по пустому месту — поставить полку` : "Щёлкните деталь (или место), к которой ведёт выноска";
    $("#hint").textContent = h;
  }

  // ---------- палитра ----------
  function renderPalette() {
    const q = $("#palSearch").value.trim().toLowerCase();
    const cats = {};
    for (const t of V.visibleTemplates()) {
      if (q && !(t.name + " " + t.cat).toLowerCase().includes(q)) continue;
      (cats[t.cat || "Прочее"] = cats[t.cat || "Прочее"] || []).push(t);
    }
    const order = ["Трасса", "Фасонные", "Арматура", "Оформление"];
    const names = Object.keys(cats).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
    $("#palList").innerHTML = names.map((c) => `<div class="pal-cat"><span>${esc(c)}</span></div><div class="pal-grid">${cats[c].map((t) => `<button class="pal-item${ui.tool === "place" && ui.tpl === t.id ? " on" : ""}" data-tpl="${esc(t.id)}" title="${esc(t.name)}">${V.templateIcon(t, 54, 30)}<span>${esc(t.name)}${t.builtin ? "" : ' <span class="own">●</span>'}</span></button>`).join("")}</div>`).join("") || `<p class="empty">Ничего не найдено</p>`;
  }

  // ---------- листы ----------
  function renderTabs() {
    $("#tabs").innerHTML = V.scheme.sheets.map((sh, i) => `<button class="tab${i === (V.scheme.cur || 0) ? " on" : ""}" data-sheet="${i}" title="Двойной щелчок — переименовать">${esc(sh.name)}</button>`).join("");
    const o = V.sheet().orient === "L" ? "L" : "P";
    $$('input[name="orient"]').forEach((r) => (r.checked = r.value === o));
  }
  function setSheet(i) {
    V.scheme.cur = i;
    ui.sel.clear();
    ui.hover = null;
    cancelPlace();
    renderTabs();
    fit();
    redraw();
    renderProps();
  }

  // ---------- свойства ----------
  const field = (label, html) => `<div class="field"><label>${label}</label>${html}</div>`;
  const inp = (attrs) => `<input ${attrs}>`;
  const isEl = (i) => i && i.type === "el";

  // Количество одной нарисованной детали: типовое звено «за 13» вместо 13 одинаковых на листе
  function qtyHtml(it) {
    const n = V.qtyOf(it);
    return `${field("Количество, шт", inp(`type="number" step="1" min="1" data-qty value="${n}"`))}
      <p class="note">${n > 1 ? `В спецификации эта деталь считается за <b>${n} шт</b>, на её выноске — «${n}шт».` : "Типовое звено вместо ряда одинаковых: впишите, сколько их на самом деле, — столько и пойдёт в спецификацию."}</p>`;
  }
  // Подсчёт деталей: всего и по наименованиям
  function countHtml(els, title) {
    const c = V.countByName(els);
    if (!c.all) return `<h4>${title}</h4><p class="note">Деталей для спецификации нет.</p>`;
    return `<h4>${title}: ${c.all} шт</h4><ul class="cnt">${c.list.map(([n, k]) => `<li><span>${esc(n)}</span><b>${k}</b></li>`).join("")}</ul>`;
  }

  // Номер позиции у выбранных деталей (на выносках и в спецификации)
  function posHtml(els) {
    const sp = V.spec();
    const withSpec = els.filter((e) => V.specOf(e) || V.manualPos(e));
    if (!withSpec.length) return "";
    const manual = [...new Set(withSpec.map(V.manualPos))];
    const auto = [...new Set(withSpec.map((e) => sp.byEl.get(e.id)).filter((n) => n !== undefined))];
    const val = manual.length === 1 ? manual[0] : "";
    const ph = manual.length > 1 ? "разные" : `авто: ${auto.join(", ") || "—"}`;
    const anyManual = withSpec.some((e) => V.manualPos(e));
    return `<h4>Номер на выноске</h4>
      ${field("Номер позиции", inp(`type="text" data-pos value="${esc(val)}" placeholder="${esc(ph)}" title="Пусто — номер ставится автоматически"`))}
      <label class="chk"><input type="checkbox" id="posAll"${ui.posAll === false ? "" : " checked"}> и всем таким же деталям схемы</label>
      <div class="row"><button data-act="ldSel" id="ldBtn">${ldLabel(els)}</button>${anyManual ? `<button data-act="posReset">Вернуть автономер</button>` : ""}</div>
      <p class="note" id="ldNote">${ldNote(els)}</p>`;
  }
  // сколько одинаковых деталей схемы ещё без номерной выноски
  function sameEls(els) {
    const keys = new Set(els.map((x) => (V.specOf(x) || {}).key).filter(Boolean));
    const out = [];
    for (const sh of V.scheme.sheets) for (const x of sh.items) if (x.type === "el" && (els.includes(x) || keys.has((V.specOf(x) || {}).key))) out.push(x);
    return out;
  }
  function withoutLeader(els) {
    const have = new Set();
    for (const sh of V.scheme.sheets) for (const it of sh.items) if (it.type === "leader" && !it.text) for (const t of it.targets) if (t.id) have.add(t.id);
    return els.filter((x) => !have.has(x.id));
  }
  function ldLabel(els) {
    if (ui.posAll === false) return els.length > 1 ? "Одна выноска к выделенным" : "Выноска к детали";
    return `Выноски ко всем таким деталям (${withoutLeader(sameEls(els)).length})`;
  }
  function ldNote(els) {
    if (ui.posAll === false) return "Одна выноска-веер ко всем выделенным деталям.";
    const all = sameEls(els), free = withoutLeader(all);
    return `Таких деталей в схеме: ${all.length}, без выноски: ${free.length}. Каждой — своя выноска с тем же номером.`;
  }

  // Панель постановки: параметры выбранного шаблона для новых деталей.
  // Правки здесь временные — действуют, пока выбран шаблон, сам шаблон не меняется.
  // диапазон растягиваемого звена словами: «от 4 до 8 мм (33–67% стандартного звена 12 мм)»
  function stretchNote(t) {
    const r = V.stretchRange(t);
    if (r.abs) return `<p class="note">Длина на листе — любая${r.min > 0.5 ? ` от ${f3(r.min)} мм` : ""}${isFinite(r.max) ? ` до ${f3(r.max)} мм` : ""}: тянется мышью от начала. Поднесите конец к зелёному кружку — пунктир дойдёт ровно до конца трассы.</p>`;
    return `<p class="note">Длина на листе тянется мышью: <b>от ${f3(r.min)} до ${f3(r.max)} мм</b> (${pct(r.min / r.base)}–${pct(r.max / r.base)}% стандартного звена ${f3(r.base)} мм). Так на схеме видно короткие и очень короткие узлы.</p>`;
  }
  const pct = (k) => Math.round(k * 100);
  function placePanel() {
    const t = V.tpl(ui.tpl);
    const pp = ui.placeParams || {};
    const changed = placeChanged();
    const val = (p) => (pp[p.k] !== undefined ? pp[p.k] : p.def ?? "");
    return `<h3>${esc(t.name)}<span class="pos ${changed ? "tmp" : ""}" id="ppBadge">${changed ? "свои значения" : "как в шаблоне"}</span></h3>
      <p class="note">Ставьте детали на лист — они получат значения ниже. Поменяйте сечение, длину или марку, и следующие детали будут с ними. Шаблон при этом не меняется: щелчок по нему в палитре вернёт стандартные значения. Деталь, приставленная к зелёному кружку, берёт сечение этого конца, если сечение здесь не меняли.</p>
      ${(t.params || []).map((p) => field(esc(p.label), inp(`type="text" data-pp="${esc(p.k)}" value="${esc(val(p))}" placeholder="${esc(p.def ?? "")}"`))).join("") || `<p class="note">У шаблона нет параметров.</p>`}
      ${t.stretch ? stretchNote(t) : t.L > 0 ? field("Длина на листе, мм", inp(`type="number" step="0.5" min="0.5" data-ppl value="${f3(ui.placeL !== undefined ? ui.placeL : t.L)}"`)) : ""}
      <div class="row"><button data-act="ppReset"${changed ? "" : " disabled"}>Как в шаблоне</button><button data-act="ppSave">Сохранить как шаблон…</button></div>
      <div id="ppSaveForm" hidden>
        ${field("Название", inp(`type="text" id="ppSaveName" value="${esc(suggestName({ params: Object.assign({}, ...(t.params || []).map((p) => ({ [p.k]: val(p) }))) }, t))}"`))}
        <div class="row" style="margin-top:4px"><button class="accent" data-act="ppSaveGo">Сохранить шаблон</button><button data-act="ppSaveCancel">Отмена</button></div>
      </div>
      <p class="note">Направление: клавиши 1–6, R — поворот на 15°. Esc — закончить постановку.</p>`;
  }

  function renderProps() {
    const box = $("#props");
    if (ui.tool === "place" && ui.tpl) { box.innerHTML = placePanel(); return; }
    const items = [...ui.sel].map(V.findItem).filter(Boolean);
    const sp = V.spec();
    if (!items.length) {
      const s = V.scheme, sh = V.sheet(), st = s.settings;
      const allEls = s.sheets.flatMap((x) => x.items.filter(isEl));
      const manualCnt = allEls.filter((e) => V.manualPos(e)).length;
      box.innerHTML = `<h3>Схема</h3>
        ${field("Название", inp(`type="text" data-set="title" value="${esc(s.title)}"`))}
        <h4>Подсчёт деталей</h4>
        <p class="note big">По спецификации (${V.specMode() === "std" ? "по выноскам" : "по деталям"}): во всей схеме <b>${V.specView(null).count}</b> шт · на этом листе <b>${V.specView(sh.id).count}</b> шт · позиций <b>${V.specView(null).rows.length}</b></p>
        <p class="note">Все детали с учётом количества: во всей схеме ${sp.count}, на листе ${V.countByName(sh.items).all}.</p>
        ${countHtml(sh.items.filter(isEl), "Детали на листе «" + esc(sh.name) + "»")}
        ${manualCnt ? `<p class="note">Ручных номеров: ${manualCnt}. <button data-act="posResetAll">Сбросить все</button></p>` : ""}
        <h4>Для спецификации</h4>
        ${field("Сталь (тип)", inp(`type="text" data-set="steel" value="${esc(st.steel)}"`))}
        ${field("Сталь, мм", inp(`type="text" data-set="mm" value="${esc(st.mm)}"`))}
        ${field("Тип фланца", inp(`type="text" data-set="flange" value="${esc(st.flange)}"`))}
        ${field("Станд. звено, мм", inp(`type="number" data-set="std" value="${esc(st.std)}"`))}
        ${field("Расчёт", `<select data-set="specMode">${Object.entries(V.SPEC_MODES).map(([k, n]) => `<option value="${k}"${V.specMode() === k ? " selected" : ""}>${n}</option>`).join("")}</select>`)}
        <h4>Лист</h4>
        ${field("Название", inp(`type="text" data-sheetset="name" value="${esc(sh.name)}"`))}
        ${field("Формат", `<select data-sheetset="orient"><option value="P"${sh.orient !== "L" ? " selected" : ""}>A4 книжная</option><option value="L"${sh.orient === "L" ? " selected" : ""}>A4 альбомная</option></select>`)}
        ${field("Рамка", `<select data-sheetset="frameOn"><option value="0"${!sh.frameOn ? " selected" : ""}>нет</option><option value="1"${sh.frameOn ? " selected" : ""}>есть (ГОСТ 20/5/5/5)</option></select>`)}
        <h4>Выноски</h4>
        <div class="row" style="margin-top:0"><button data-act="autoLd" title="Номера позиций ко всем деталям без выносок; одинаковые звенья подряд — одной выноской">Выноски ко всем деталям</button><button data-act="clearLd">Убрать номерные</button></div>
        <h4>Действия с листом</h4>
        <div class="row" style="margin-top:0"><button data-act="dupSheet">Копия листа</button>${s.sheets.length > 1 ? '<button class="danger" data-act="delSheet">Удалить лист</button>' : ""}</div>
        <p class="note">Клавиши: <span class="kbd">V</span> выбор, <span class="kbd">L</span> выноска, <span class="kbd">1–6</span> направление, <span class="kbd">R</span> поворот 15°, <span class="kbd">F</span> весь лист, <span class="kbd">Ctrl+Z</span> отмена.</p>`;
      return;
    }
    if (items.length > 1) {
      const els = items.filter(isEl);
      const same = els.length === items.length && items.every((i) => i.tpl === items[0].tpl);
      let html = `<h3>Выделено: ${items.length}</h3>`;
      html += countHtml(els, "Деталей");
      html += posHtml(els);
      if (same) {
        const t = V.tpl(items[0].tpl);
        html += `<h4>Параметры — все «${esc(t.name)}»</h4>`;
        html += (t.params || []).map((p) => field(esc(p.label), inp(`type="text" data-mparam="${esc(p.k)}" value="${esc(items.every((i) => i.params[p.k] === items[0].params[p.k]) ? items[0].params[p.k] ?? "" : "")}" placeholder="разные"`))).join("");
      }
      html += `<div class="row"><button data-act="mkTpl">Шаблон из выделенного</button><button data-act="dup">Дублировать</button><button class="danger" data-act="del">Удалить</button></div>`;
      box.innerHTML = html;
      return;
    }
    const it = items[0];
    if (it.type === "leader") {
      const tg = (it.targets || []).map((t) => (t.id ? V.findItem(t.id) : null)).filter(isEl);
      const auto2 = V.leaderText2(Object.assign({}, it, { text2: "" }));
      box.innerHTML = `<h3>Выноска</h3>
        ${tg.length ? posHtml(tg).replace(/Одна выноска к выделенным|Выноска к детали/, "Ещё одна выноска") : ""}
        <h4>Подпись</h4>
        ${field("Свой текст", inp(`type="text" data-lset="text" value="${esc(it.text || "")}" placeholder="вместо номера: ${esc(V.leaderText(Object.assign({}, it, { text: "" })))}"`))}
        ${field("Вторая строка", inp(`type="text" data-lset="text2" value="${esc(it.text2 || "")}" placeholder="${esc(auto2 ? "авто: " + auto2 : "например, 10шт")}"`))}
        ${field("Высота текста", inp(`type="number" step="0.5" min="1.5" data-lset="size" value="${esc(it.size || 5)}"`))}
        ${field("Полка", `<select data-lset="side"><option value="auto">от деталей</option><option value="left"${it.side === "left" ? " selected" : ""}>влево</option><option value="right"${it.side === "right" ? " selected" : ""}>вправо</option></select>`)}
        <p class="note">Деталей у выноски: ${tg.length}. Номер позиции меняется в поле выше — он запишется в детали и в спецификацию. «Свой текст» — только надпись на этой выноске.</p>
        <p class="note">Вторая строка без своей надписи считается сама: «Nшт» — сумма количеств деталей выноски.</p>
        <div class="row">${it.text2 ? `<button data-act="cnt">Вторая строка — авто${auto2 ? ` («${esc(auto2)}»)` : ""}</button>` : ""}<button class="danger" data-act="del">Удалить</button></div>`;
      return;
    }
    const t = V.tpl(it.tpl);
    const num = sp.byEl.get(it.id);
    const presets = (k) => `<div class="presets">${V.PRESETS.map((p) => `<button data-${k}="${p.a}" title="Клавиша ${p.key}">${p.name}</button>`).join("")}</div>`;
    box.innerHTML = `<h3>${esc(t.name)}${num !== undefined ? `<span class="pos">поз. ${esc(num)}</span>` : ""}</h3>
      ${(t.params || []).map((p) => field(esc(p.label), inp(`type="text" data-param="${esc(p.k)}" value="${esc(it.params[p.k] ?? "")}"`))).join("")}
      ${t.spec && t.spec.on ? qtyHtml(it) + `<label class="chk"><input type="checkbox" data-nospec${it.nospec ? " checked" : ""}> не включать в спецификацию</label>` : ""}
      ${posHtml([it])}
      <h4>На схеме</h4>
      ${field("Направление, °", inp(`type="number" step="${t.free ? "any" : 15}" data-el="dir" value="${f3(it.dir)}"`))}
      ${presets("dir")}
      ${t.dirs === 2 ? field(t.id === "elbow" ? "После поворота, °" : "Ответвление, °", inp(`type="number" step="15" data-el="dir2" value="${f3(it.dir2)}"`)) + presets("dir2") : ""}
      ${t.stretch ? stretchHtml(it, t) : `${t.L > 0 ? `<p class="note">Длина на листе — из шаблона: ${f3(t.L)} мм${t.dirs === 2 ? `, ветка ${f3(t.L2 || 0)} мм` : ""}. Другая длина — другой шаблон (кнопка ниже).</p>` : ""}
      ${it.L !== undefined || it.L2 !== undefined ? `<p class="note">У этой детали своя длина ${f3(V.lenOf(it, t))} мм (старая схема). <button data-act="lenReset">Как в шаблоне</button></p>` : ""}`}
      ${field("Засечки", `<select data-el="tick"><option value="auto">авто</option>${[0, 30, 90, 150].map((a) => `<option value="${a}"${String(it.tick) === String(a) ? " selected" : ""}>${a}°</option>`).join("")}</select>`)}
      <div class="row">${t.chain ? `<button data-act="repeat">Размножить…</button>` : ""}<button data-act="dup">Дублировать</button><button class="danger" data-act="del">Удалить</button></div>
      <div class="row" id="repeatRow" hidden>${inp('type="number" id="repN" min="1" max="99" value="4" style="width:80px"')}<button data-act="repeatGo">Добавить звеньев</button></div>
      <h4>Шаблон</h4>
      <p class="note">Измените параметры выше и сохраните деталь как шаблон — он появится в палитре «${esc(t.cat || "Мои")}».</p>
      <div class="row" style="margin-top:0"><button class="accent" data-act="asTpl">Сохранить как шаблон…</button><button data-act="updTpl" title="Записать текущие параметры в шаблон «${esc(t.name)}» как значения по умолчанию">Обновить шаблон</button></div>
      <div id="asTplForm" hidden>
        ${field("Название", inp(`type="text" id="asTplName" value="${esc(suggestName(it, t))}"`))}
        ${t.L > 0 ? field("Длина на листе, мм", inp(`type="number" id="asTplL" step="0.5" min="0.5" value="${f3(V.lenOf(it, t))}"`)) : ""}
        <div class="row" style="margin-top:4px"><button class="accent" data-act="asTplGo">Сохранить шаблон</button><button data-act="asTplCancel">Отмена</button></div>
      </div>`;
  }
  // длина растягиваемого звена: поле и быстрые доли от стандартного звена
  function stretchHtml(it, t) {
    const r = V.stretchRange(t);
    const L = V.lenOf(it, t);
    if (r.abs) return `${field("Длина на листе, мм", inp(`type="number" step="0.5" min="${f3(r.min)}"${isFinite(r.max) ? ` max="${f3(r.max)}"` : ""} data-el="L" value="${f3(L)}"`))}
      <p class="note">Длина любая: тянется оранжевым квадратом на конце или вписывается здесь.</p>`;
    const fr = [[1 / 3, "1/3"], [1 / 2, "1/2"], [2 / 3, "2/3"]].filter(([k]) => r.base * k >= r.min - 1e-6 && r.base * k <= r.max + 1e-6);
    return `${field("Длина на листе, мм", inp(`type="number" step="0.5" min="${f3(r.min)}" max="${f3(r.max)}" data-el="L" value="${f3(L)}"`))}
      <div class="presets">${fr.map(([k, n]) => `<button data-len="${f3(r.base * k)}" title="${n} стандартного звена">${n} · ${f3(r.base * k)} мм</button>`).join("")}</div>
      <p class="note">Тянется мышью (оранжевый квадрат на конце) от ${f3(r.min)} до ${f3(r.max)} мм — это ${pct(r.min / r.base)}–${pct(r.max / r.base)}% стандартного звена ${f3(r.base)} мм.</p>`;
  }
  // имя нового шаблона по умолчанию: «Звено воздуховода 300x300, 650»
  function suggestName(it, t) {
    const p = it.params || {};
    const parts = [p.size, p.size2 ? "→ " + p.size2 : "", p.len && t.spec && t.spec.area === "duct" ? p.len : "", p.angle ? p.angle + "°" : "", p.mark && t.id !== "duct" ? "" : ""].filter(Boolean);
    return (t.name.replace(/\s*\(.*\)$/, "") + " " + parts.join(", ")).trim();
  }

  // ---------- спецификация ----------
  const specSheetId = () => (ui.specScope === "sheet" ? V.sheet().id : null);
  function renderSpec() {
    const view = V.specView(specSheetId());
    const st = V.scheme.settings;
    const scopeName = ui.specScope === "sheet" ? `лист «${V.sheet().name}»` : "вся схема";
    const std = V.specMode() === "std";
    $("#specTitle").textContent = `Спецификация — ${view.rows.length} поз., ${view.count} дет., ${String(view.total).replace(".", ",")} м²`;
    $("#specScope").value = ui.specScope || "";
    $("#specMode").value = V.specMode();
    const n = (x) => (x === null || x === undefined ? "—" : String(x).replace(".", ","));
    ui.specRowsView = view.rows;
    ui.specMissing = view.missing || [];
    const miss = ui.specMissing.length
      ? `<div class="miss">Без номерной выноски: <b>${ui.specMissing.length} дет.</b> — в стандартном расчёте не учтены. <span class="link" data-sact="showMiss">Показать</span> <span class="link" data-sact="ldMiss">Поставить им выноски</span></div>`
      : "";
    if (!view.rows.length) {
      $("#specBody").innerHTML = miss + `<p class="empty" style="padding:8px 12px">${std ? "Пока нет номерных выносок — позиции считаются по ним. Поставьте выноски или переключитесь на «Расширенный»." : `Пока пусто — поставьте детали на ${ui.specScope === "sheet" ? "этот лист" : "лист"}.`}</p>`;
      return;
    }
    const byName = V.rowsByName(view.rows);
    $("#specBody").innerHTML = miss + `<div class="chips"><span>${esc(scopeName)}, ${std ? "по выноскам" : "по деталям"}: <b>${view.count} дет.</b></span>${byName.map(([nm, k]) => `<span>${esc(nm)} <b>${k}</b></span>`).join("")}</div>
      <table class="st"><thead><tr><th>№</th><th>Наименование</th><th>Размеры</th><th>Длина, мм</th><th>Сталь</th><th>мм</th><th>Фланец</th><th>Кол-во</th><th>Площ. ед., м²</th><th>Общая, м²</th><th>Примечание</th></tr></thead><tbody>${view.rows.map((r, i) => `<tr data-row="${i}"${r.dup ? ' class="dup"' : ""} title="Щелчок — выделить детали этой позиции"><td class="n">${esc(r.num)}${r.manual ? '<span class="hand" title="Номер задан вручную">✎</span>' : ""}</td><td>${esc(r.name)}</td><td>${esc(r.size)}</td><td class="n">${esc(r.len)}</td><td>${esc(st.steel)}</td><td>${esc(st.mm)}</td><td>${esc(st.flange)}</td><td class="n">${r.qty}</td><td class="n">${n(r.unit)}</td><td class="n">${n(r.total)}</td><td>${esc(r.note || "")}</td></tr>`).join("")}<tr class="tot"><td></td><td colspan="6">Итого</td><td class="n">${view.count}</td><td></td><td class="n">${n(view.total)}</td><td></td></tr></tbody></table>`;
  }

  function refreshAll() {
    $("#schemeTitle").value = V.scheme.title;
    renderTabs();
    redraw();
    renderProps();
    renderSpec();
    hint();
  }
  V.onChange((o) => {
    if (o.history) {
      // после отмены/открытия убираем выделение того, чего больше нет
      ui.sel = new Set([...ui.sel].filter((id) => V.findItem(id)));
      if ((V.scheme.cur || 0) >= V.scheme.sheets.length) V.scheme.cur = 0;
    }
    refreshAll();
    if (o.history && ui.lastSheet !== V.sheet().id) { ui.lastSheet = V.sheet().id; fit(); }
  });

  // ---------- инструменты ----------
  function setTool(tool, tplId) {
    ui.tool = tool;
    ui.tpl = tplId || null;
    ui.phase = 0; ui.preview = null; ui.pending = null; ui.start = null; ui.leader = null; ui.snapPort = null;
    ui.from = null; ui.fromPlus = false; ui.endSnap = null; hidePlus();
    // выбор шаблона в палитре всегда начинает со значений шаблона (временные правки сбрасываются)
    if (tool === "place") { const t = V.tpl(tplId); ui.dir = t.dir !== undefined ? t.dir : ui.dir; ui.sel.clear(); ui.placeParams = {}; ui.placeL = undefined; }
    if (tool === "leader") ui.leader = { targets: [] };
    $$(".tool").forEach((b) => b.classList.toggle("on", b.dataset.tool === tool));
    svg.classList.toggle("place", tool === "place");
    svg.classList.toggle("leader", tool === "leader");
    renderPalette();
    redraw();
    renderProps();
    hint();
  }
  function cancelPlace() {
    if (ui.tool === "place" && ui.fromPlus) { setTool("select"); return true; }
    if (ui.tool === "place" && ui.phase) { ui.phase = 0; ui.pending = null; ui.start = null; ui.preview = null; drawOver(); hint(); return true; }
    if (ui.tool === "leader" && ui.leader && ui.leader.targets.length) { ui.leader.targets = []; drawOver(); hint(); return true; }
    return false;
  }

  function nearestFreePort(p, excl) {
    const r = Math.max(1.6, 10 * pxMM());
    let best = null;
    for (const q of V.ports(V.sheet())) {
      if (q.busy || (excl && excl.has(q.el.id))) continue;
      const d = V.dist(p, q.p);
      if (d < r && (!best || d < best.d)) best = Object.assign({ d }, q);
    }
    return best;
  }
  const snapPt = (p) => [V.round(p[0], 0.5), V.round(p[1], 0.5)];

  // временные значения для ставящихся деталей (правая панель в режиме постановки); шаблон не меняется
  function withPlaceValues(el) {
    if (ui.placeParams) for (const k in ui.placeParams) el.params[k] = ui.placeParams[k];
    if (ui.placeL !== undefined) el.L = ui.placeL;
    return el;
  }
  const placeChanged = () => {
    const t = V.tpl(ui.tpl);
    return Object.keys(ui.placeParams || {}).some((k) => { const p = (t.params || []).find((q) => q.k === k); return p && String(ui.placeParams[k]) !== String(p.def); }) || ui.placeL !== undefined;
  };

  function placeMove(p, shift) {
    const t = V.tpl(ui.tpl);
    if (ui.phase === 0) {
      const port = nearestFreePort(p);
      ui.snapPort = port;
      const a = port ? port.p : snapPt(p);
      const d = port && t.id !== "label" && t.id !== "marker" && t.id !== "title" ? port.dir : ui.dir;
      ui.preview = withPlaceValues(V.makeEl(t.id, a[0], a[1], d));
      inheritFrom(ui.preview, port);
      if (t.dirs === 2) ui.preview.dir2 = ui.dir2 !== null ? ui.dir2 : V.norm(d + 90);
    } else if (ui.phase === 1) {
      const v = [p[0] - ui.start[0], p[1] - ui.start[1]];
      const len = Math.hypot(v[0], v[1]);
      // мышь задаёт только направление звена, длина — из шаблона
      let d = ui.dir;
      if (len > 1.2) d = angleOf(t, v, shift);
      ui.endSnap = null;
      // растягиваемое звено (пунктирная связь): конец прилипает к свободному концу трассы, если длина позволяет
      if (t.stretch) {
        const tp = nearestFreePort(p, ui.from && ui.from.el ? new Set([ui.from.el.id]) : null);
        const r = V.stretchRange(t);
        if (tp && V.dist(tp.p, ui.start) > 0.5) {
          const dv = [tp.p[0] - ui.start[0], tp.p[1] - ui.start[1]], Ld = Math.hypot(dv[0], dv[1]);
          if (Ld >= r.min - 1e-6 && Ld <= r.max + 1e-6) ui.endSnap = { port: tp, d: V.norm(Math.round(V.angOf(dv[0], dv[1]) * 100) / 100), L: Math.round(Ld * 1000) / 1000 };
        }
      }
      if (ui.endSnap) d = ui.endSnap.d;
      ui.preview = withPlaceValues(V.makeEl(t.id, ui.start[0], ui.start[1], d));
      inheritFrom(ui.preview, ui.from);
      // растягиваемое звено: мышь задаёт ещё и длину — в пределах шаблона
      if (t.stretch) {
        const u = V.vec(d);
        ui.preview.L = ui.endSnap ? ui.endSnap.L : V.clampStretch(t, len > 1.2 ? v[0] * u[0] + v[1] * u[1] : V.lenOf(ui.preview, t));
      }
      ui.curDir = d;
      ui.snapPort = ui.endSnap ? ui.endSnap.port : null;
    } else if (ui.phase === 2) {
      const el = ui.pending;
      const pv = pivotOf(el, t);
      const v = [p[0] - pv[0], p[1] - pv[1]];
      if (Math.hypot(v[0], v[1]) > 1) el.dir2 = shift ? V.norm(Math.round(V.angOf(v[0], v[1]))) : V.snapAng(V.angOf(v[0], v[1]), 15);
      ui.preview = el;
    }
    drawOver();
  }
  function commitEl(el) {
    const e = V.clone(el);
    e.id = V.uid();
    V.edit(() => V.sheet().items.push(e));
    return e;
  }
  function placeClick(p, shift) {
    const t = V.tpl(ui.tpl);
    placeMove(p, shift);
    if (ui.phase === 0) {
      const el = ui.preview;
      if (!el) return;
      if (t.chain) { ui.from = ui.snapPort ? { el: ui.snapPort.el, id: ui.snapPort.id } : null; ui.start = [el.x, el.y]; ui.dir = el.dir; ui.phase = 1; placeMove(p, shift); }
      else if (t.dirs === 2) { ui.pending = V.clone(el); ui.phase = 2; placeMove(p, shift); }
      else { const e = commitEl(el); ui.dir = el.dir; flashSel(e); }
    } else if (ui.phase === 1) {
      const e = commitEl(ui.preview);
      if (ui.fromPlus) { selectNew(e); return; }
      const out = V.geomOf(e).ports.find((x) => x.id === "b");
      ui.dir = e.dir;
      // пунктир, приставленный концом к трассе, цепочку не продолжает
      if (out && !ui.endSnap) { ui.start = out.p; ui.from = { el: e, id: "b" }; } else { ui.phase = 0; ui.from = null; }
      ui.endSnap = null;
      placeMove(p, shift);
    } else if (ui.phase === 2) {
      const e = commitEl(ui.pending);
      if (ui.fromPlus) { selectNew(e); return; }
      ui.dir2 = null;
      ui.phase = 0; ui.pending = null;
      // после отвода/тройника сразу предлагаем вести трассу дальше
      flashSel(e);
      placeMove(p, shift);
    }
    hint();
  }
  // Угол по мыши: прилипает к 15°, у шаблонов с произвольным углом (free, пунктирная связь) — любой с шагом 0,1°.
  // Shift меняет поведение на противоположное.
  function angleOf(t, v, shift) {
    const a = V.angOf(v[0], v[1]);
    if (shift === !!t.free) return V.snapAng(a, 15);
    const r = Math.round(V.norm(a) * 10) / 10;
    return r >= 360 ? 0 : r;
  }
  // сечение конца, к которому ставится деталь; своё сечение, заданное справа на время постановки, главнее
  function inheritFrom(el, from) {
    if (!el || !from || !from.el) return;
    const t = V.tpl(el.tpl);
    const pp = ui.placeParams || {};
    const def = (t.params || []).find((q) => q.k === "size");
    if (pp.size !== undefined && def && String(pp.size) !== String(def.def)) return;
    V.inheritSize(el, V.portSize(from.el, from.id));
  }
  // деталь поставлена кнопкой «+»: выделить её и вернуться к выбору
  function selectNew(e) {
    setTool("select");
    ui.sel = new Set([e.id]);
    redraw(); renderProps(); hint();
  }
  function flashSel(e) { ui.hl = new Set([e.id]); redraw(); setTimeout(() => { ui.hl.clear(); redraw(); }, 500); }

  // ---------- выноска ----------
  function projT(el, p) {
    const g = V.geomOf(el);
    const line = g.shapes.find((s) => s.t === "line" || s.t === "poly");
    if (!line) return 0.5;
    const a = line.pts[0], b = line.pts[1] || a;
    const d = [b[0] - a[0], b[1] - a[1]], l2 = d[0] * d[0] + d[1] * d[1];
    if (!l2) return 0;
    return Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2));
  }
  function leaderClick(p, id, shift) {
    const it = id ? V.findItem(id) : null;
    if (it && it.type === "el") {
      ui.leader.targets.push({ id: it.id, t: V.round(projT(it, p), 0.05) });
      if (!shift && ui.leader.targets.length === 1) { /* ждём полку */ }
    } else if (!ui.leader.targets.length) {
      ui.leader.targets.push({ x: V.round(p[0], 0.5), y: V.round(p[1], 0.5) });
    } else {
      const ld = { id: V.uid(), type: "leader", targets: ui.leader.targets, sx: V.round(p[0], 0.5), sy: V.round(p[1], 0.5), size: 5, text: "", text2: "", side: "auto" };
      if (ld.targets.every((t) => !t.id)) ld.text = "текст";
      V.edit(() => V.sheet().items.push(ld));
      ui.leader = { targets: [] };
      ui.sel = new Set([ld.id]);
      setTool("select");
      ui.sel = new Set([ld.id]);
      redraw(); renderProps();
    }
    drawOver(); hint();
  }

  // ---------- мышь ----------
  function itemIdAt(e) {
    const g = e.target.closest && e.target.closest("[data-id]");
    return g ? g.getAttribute("data-id") : null;
  }
  svg.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!cancelPlace() && ui.tool !== "select") setTool("select"); });
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoomAt(toMM(e), e.deltaY > 0 ? 1.15 : 1 / 1.15);
  }, { passive: false });
  svg.addEventListener("pointerdown", (e) => {
    const p = toMM(e);
    ui.mouse = p;
    if (e.button === 1 || (e.button === 0 && ui.space)) {
      ui.drag = { kind: "pan", sx: e.clientX, sy: e.clientY, vb: Object.assign({}, ui.vb) };
      svg.setPointerCapture(e.pointerId);
      svg.classList.add("pan");
      return;
    }
    if (e.button !== 0) return;
    if (ui.tool === "place") { placeClick(p, e.shiftKey); return; }
    if (ui.tool === "leader") { leaderClick(p, itemIdAt(e), e.shiftKey); return; }
    const plus = e.target.closest && e.target.closest("[data-plus]");
    if (plus) { e.stopPropagation(); openPlus(plus.getAttribute("data-plus"), e.clientX, e.clientY); return; }
    const h = e.target.getAttribute && e.target.getAttribute("data-handle");
    if (h) {
      ui.drag = { kind: "handle", h, id: [...ui.sel][0], snap: JSON.stringify(V.scheme), moved: false };
      svg.setPointerCapture(e.pointerId);
      return;
    }
    const id = itemIdAt(e);
    if (id) {
      if (e.shiftKey || e.ctrlKey) { if (ui.sel.has(id)) ui.sel.delete(id); else ui.sel.add(id); }
      else if (!ui.sel.has(id)) ui.sel = new Set([id]);
      const orig = {};
      for (const sid of ui.sel) { const it = V.findItem(sid); if (it) orig[sid] = it.type === "leader" ? { sx: it.sx, sy: it.sy, tg: V.clone(it.targets) } : { x: it.x, y: it.y }; }
      ui.drag = { kind: "move", start: p, orig, snap: JSON.stringify(V.scheme), moved: false };
      svg.setPointerCapture(e.pointerId);
      redraw(); renderProps(); hint();
      return;
    }
    if (!e.shiftKey) ui.sel.clear();
    ui.drag = { kind: "box", start: p, cur: null, add: e.shiftKey };
    svg.setPointerCapture(e.pointerId);
    redraw(); renderProps(); hint();
  });
  svg.addEventListener("pointermove", (e) => {
    const p = toMM(e);
    ui.mouse = p;
    $("#coords").textContent = `x ${p[0].toFixed(1)}  y ${p[1].toFixed(1)} мм`;
    const d = ui.drag;
    if (d && d.kind === "pan") {
      const k = pxMM();
      ui.vb.x = d.vb.x - (e.clientX - d.sx) * k;
      ui.vb.y = d.vb.y - (e.clientY - d.sy) * k;
      applyVb();
      drawOver();
      return;
    }
    if (ui.tool === "place") { placeMove(p, e.shiftKey); return; }
    if (ui.tool === "leader") { drawOver(); return; }
    if (!d) {
      const id = itemIdAt(e);
      if (id !== ui.hover) { ui.hover = id; drawOver(); }
      return;
    }
    if (d.kind === "box") { d.cur = p; drawOver(); return; }
    if (d.kind === "move") {
      let dx = V.round(p[0] - d.start[0], 0.5), dy = V.round(p[1] - d.start[1], 0.5);
      if (!d.moved && Math.hypot(dx, dy) < 0.5) return;
      d.moved = true;
      // прилипание порта одиночной детали к свободному порту соседа
      if (ui.sel.size === 1) {
        const it = V.findItem([...ui.sel][0]);
        if (it && it.type === "el") {
          const o = d.orig[it.id];
          it.x = o.x + dx; it.y = o.y + dy;
          let best = null;
          for (const mp of V.geomOf(it).ports) {
            const q = nearestFreePort(mp.p, new Set([it.id]));
            if (q && (!best || q.d < best.d)) best = { d: q.d, ddx: q.p[0] - mp.p[0], ddy: q.p[1] - mp.p[1] };
          }
          if (best) { dx += best.ddx; dy += best.ddy; }
        }
      }
      for (const sid of ui.sel) {
        const it = V.findItem(sid), o = d.orig[sid];
        if (!it || !o) continue;
        if (it.type === "leader") {
          it.sx = o.sx + dx; it.sy = o.sy + dy;
          it.targets = o.tg.map((t) => (t.id ? t : { x: t.x + dx, y: t.y + dy }));
        } else { it.x = V.round(o.x + dx, 0.05); it.y = V.round(o.y + dy, 0.05); }
      }
      V._spec = null;
      redraw();
      return;
    }
    if (d.kind === "handle") {
      const it = V.findItem(d.id);
      if (!it) return;
      d.moved = true;
      if (d.h === "leader") { it.sx = V.round(p[0], 0.5); it.sy = V.round(p[1], 0.5); }
      else {
        const t = V.tpl(it.tpl);
        const base = d.h === "end" ? V.localPoint(it, t, "0") : pivotOf(it, t);
        const v = [p[0] - base[0], p[1] - base[1]];
        if (Math.hypot(v[0], v[1]) > 0.8) {
          const a = d.h === "end" ? angleOf(t, v, e.shiftKey) : e.shiftKey ? V.norm(Math.round(V.angOf(v[0], v[1]))) : V.snapAng(V.angOf(v[0], v[1]), 15);
          if (d.h === "end") {
            it.dir = a;
            // у растягиваемого звена ручка меняет и длину (в пределах шаблона)
            if (t.stretch) { const u = V.vec(a); it.L = V.clampStretch(t, v[0] * u[0] + v[1] * u[1]); }
          } else it.dir2 = a;
        }
      }
      V._spec = null;
      redraw();
    }
  });
  svg.addEventListener("pointerup", (e) => {
    const d = ui.drag;
    ui.drag = null;
    svg.classList.remove("pan");
    if (!d) return;
    if ((d.kind === "move" || d.kind === "handle") && d.moved) {
      V.hist.undo.push(d.snap);
      V.hist.redo = [];
      V.changed();
      renderProps();
      return;
    }
    if (d.kind === "box" && d.cur) {
      const x0 = Math.min(d.start[0], d.cur[0]), x1 = Math.max(d.start[0], d.cur[0]);
      const y0 = Math.min(d.start[1], d.cur[1]), y1 = Math.max(d.start[1], d.cur[1]);
      if (x1 - x0 > 0.5 || y1 - y0 > 0.5) {
        for (const it of V.sheet().items) {
          let b = null;
          try { b = V.shapesBox(V.itemShapes(it)); } catch (err) { b = null; }
          if (b && b[0] >= x0 && b[2] <= x1 && b[1] >= y0 && b[3] <= y1) ui.sel.add(it.id);
        }
      }
      redraw(); renderProps(); hint();
    }
    drawOver();
  });
  svg.addEventListener("dblclick", (e) => {
    if (ui.tool === "place" && ui.phase === 1) { cancelPlace(); return; }
    const id = itemIdAt(e);
    if (id && ui.tool === "select") { const f = $("#props input[data-param], #props input[data-lset]"); if (f) { f.focus(); f.select(); } }
  });
  svg.addEventListener("pointerleave", () => { if (ui.hover) { ui.hover = null; drawOver(); } });

  // ---------- клавиатура ----------
  function inField(e) { const t = e.target; return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable); }
  function delSel() {
    if (!ui.sel.size) return;
    const ids = new Set(ui.sel);
    V.edit(() => {
      for (const sh of V.scheme.sheets) {
        sh.items = sh.items.filter((it) => !ids.has(it.id));
        for (const ld of sh.items) if (ld.type === "leader") ld.targets = ld.targets.filter((t) => !t.id || !ids.has(t.id));
        sh.items = sh.items.filter((it) => it.type !== "leader" || it.targets.length);
      }
    });
    ui.sel.clear();
    renderProps();
  }
  function copySel() {
    const items = [...ui.sel].map(V.findItem).filter(Boolean);
    if (items.length) ui.clip = V.clone(items);
  }
  function paste(offset) {
    if (!ui.clip || !ui.clip.length) return;
    const map = {};
    const fresh = ui.clip.map((it) => { const c = V.clone(it); map[it.id] = c.id = V.uid(); return c; });
    for (const c of fresh) {
      if (c.type === "el") { c.x += offset; c.y += offset; }
      else { c.sx += offset; c.sy += offset; c.targets = c.targets.map((t) => (t.id ? (map[t.id] ? { id: map[t.id], t: t.t } : t) : { x: t.x + offset, y: t.y + offset })); }
    }
    V.edit(() => V.sheet().items.push(...fresh));
    ui.sel = new Set(fresh.map((c) => c.id));
    ui.clip = V.clone(fresh);
    redraw(); renderProps();
  }
  window.addEventListener("keydown", (e) => {
    if (e.key === " " && !inField(e)) { ui.space = true; svg.classList.add("pan"); e.preventDefault(); return; }
    if (inField(e)) { if (e.key === "Escape") e.target.blur(); return; }
    if ($("#tplDlg").open || $("#helpDlg").open) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z" && !e.shiftKey) { e.preventDefault(); V.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); V.redo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === "s") { e.preventDefault(); V.io.save(e.shiftKey); return; }
    if ((e.ctrlKey || e.metaKey) && k === "o") { e.preventDefault(); V.io.open(); return; }
    if ((e.ctrlKey || e.metaKey) && k === "c") { copySel(); return; }
    if ((e.ctrlKey || e.metaKey) && k === "v") { e.preventDefault(); paste(5); return; }
    if ((e.ctrlKey || e.metaKey) && k === "d") { e.preventDefault(); copySel(); paste(5); return; }
    if ((e.ctrlKey || e.metaKey) && k === "a") { e.preventDefault(); ui.sel = new Set(V.sheet().items.map((i) => i.id)); redraw(); renderProps(); return; }
    if (e.key === "Escape") { if (!cancelPlace()) { if (ui.tool !== "select") setTool("select"); else { ui.sel.clear(); redraw(); renderProps(); } } return; }
    if (e.key === "Delete" || e.key === "Backspace") { delSel(); return; }
    if (k === "v" || k === "м") { setTool("select"); return; }
    if (k === "l" || k === "д") { setTool("leader"); return; }
    if (k === "f" || k === "а") { fit(); return; }
    const preset = V.PRESETS.find((p) => p.key === e.key);
    if (preset || k === "r" || k === "к") {
      const delta = (a) => (preset ? preset.a : V.norm(a + (e.shiftKey ? -15 : 15)));
      if (ui.tool === "place") {
        if (ui.phase === 2 && ui.pending) ui.pending.dir2 = delta(ui.pending.dir2);
        else { ui.dir = delta(ui.dir); if (ui.phase === 1) ui.curDir = ui.dir; }
        placeMove(ui.mouse, false);
        hint();
      } else if (ui.sel.size === 1) {
        const it = V.findItem([...ui.sel][0]);
        if (it && it.type === "el") { V.edit(() => { it.dir = delta(it.dir); }); renderProps(); }
      }
      return;
    }
    if (e.key.startsWith("Arrow") && ui.sel.size) {
      e.preventDefault();
      const st = e.shiftKey ? 5 : 0.5;
      const dx = e.key === "ArrowLeft" ? -st : e.key === "ArrowRight" ? st : 0, dy = e.key === "ArrowUp" ? -st : e.key === "ArrowDown" ? st : 0;
      V.edit(() => {
        for (const id of ui.sel) {
          const it = V.findItem(id);
          if (!it) continue;
          if (it.type === "el") { it.x += dx; it.y += dy; } else { it.sx += dx; it.sy += dy; it.targets = it.targets.map((t) => (t.id ? t : { x: t.x + dx, y: t.y + dy })); }
        }
      });
    }
  });
  window.addEventListener("keyup", (e) => { if (e.key === " ") { ui.space = false; svg.classList.remove("pan"); } });

  // ---------- панель свойств: правки ----------
  // детали, к которым относится поле номера: выделенные или детали выбранной выноски
  function posTargets() {
    const items = [...ui.sel].map(V.findItem).filter(Boolean);
    if (items.length === 1 && items[0].type === "leader") return (items[0].targets || []).map((t) => (t.id ? V.findItem(t.id) : null)).filter((x) => x && x.type === "el");
    return items.filter((x) => x.type === "el");
  }
  // записать номер (пусто — автономер); «всем таким же» — и остальным деталям с той же строкой спецификации
  function setPos(els, value, allSame) {
    const val = String(value || "").trim();
    const set = els.slice();
    if (allSame) {
      const keys = new Set(els.map((x) => (V.specOf(x) || {}).key).filter(Boolean));
      for (const sh of V.scheme.sheets) for (const x of sh.items) if (x.type === "el" && !set.includes(x) && keys.has((V.specOf(x) || {}).key)) set.push(x);
    }
    if (!set.length) return;
    V.edit(() => { for (const x of set) { if (val) x.pos = val; else delete x.pos; } });
    V.io.toast(val ? `Номер ${val} — деталей: ${set.length}` : `Автономер — деталей: ${set.length}`);
  }

  $("#props").addEventListener("change", (e) => {
    const el = e.target;
    const it = ui.sel.size === 1 ? V.findItem([...ui.sel][0]) : null;
    if (el.dataset.set) {
      V.edit(() => {
        if (el.dataset.set === "title") V.scheme.title = el.value;
        else V.scheme.settings[el.dataset.set] = el.dataset.set === "std" ? +el.value || 1250 : el.value;
      });
      return;
    }
    if (el.dataset.sheetset) {
      const sh = V.sheet();
      V.edit(() => {
        const k = el.dataset.sheetset;
        sh[k] = k === "frameOn" ? el.value === "1" : el.value;
      });
      if (el.dataset.sheetset === "orient") fit();
      return;
    }
    if (el.id === "posAll") {
      ui.posAll = el.checked;
      const els = posTargets();
      if ($("#ldBtn")) $("#ldBtn").textContent = ldLabel(els);
      if ($("#ldNote")) $("#ldNote").textContent = ldNote(els);
      return;
    }
    if (el.id === "asTplName" || el.id === "asTplL" || el.id === "repN") return;
    if (el.dataset.pos !== undefined) {
      setPos(posTargets(), el.value, $("#posAll") && $("#posAll").checked);
      return;
    }
    if (el.dataset.mparam) {
      if (!el.value) return;
      V.edit(() => { for (const id of ui.sel) { const x = V.findItem(id); if (x && x.params) x.params[el.dataset.mparam] = el.value; } });
      return;
    }
    if (!it) return;
    if (el.dataset.param) V.edit(() => { it.params[el.dataset.param] = el.value; });
    if (el.dataset.el) {
      const k = el.dataset.el;
      V.edit(() => {
        if (k === "tick") { if (el.value === "auto") delete it.tick; else it.tick = +el.value; }
        else if (k === "dir" || k === "dir2") it[k] = V.norm(+el.value || 0);
        else if (k === "L" && V.tpl(it.tpl) && V.tpl(it.tpl).stretch) it.L = V.clampStretch(V.tpl(it.tpl), parseFloat(String(el.value).replace(",", ".")) || 0);
        else it[k] = Math.max(0.5, +el.value || 0.5);
      });
      if (k === "L") renderProps();
    }
    if (el.dataset.lset) V.edit(() => { it[el.dataset.lset] = el.dataset.lset === "size" ? Math.max(1.5, +el.value || 5) : el.value; });
    if (el.hasAttribute("data-nospec")) V.edit(() => { it.nospec = el.checked; });
    if (el.hasAttribute("data-qty")) {
      const n = Math.round(parseFloat(String(el.value).replace(",", ".")) || 1);
      V.edit(() => { if (n > 1) it.qty = n; else delete it.qty; });
      renderProps();
    }
  });
  // временные значения постановки применяются сразу при вводе (до щелчка по листу)
  $("#props").addEventListener("input", (e) => {
    const el = e.target;
    if (ui.tool !== "place" || !ui.tpl) return;
    if (el.dataset.pp === undefined && el.dataset.ppl === undefined) return;
    const t = V.tpl(ui.tpl);
    ui.placeParams = ui.placeParams || {};
    if (el.dataset.pp !== undefined) ui.placeParams[el.dataset.pp] = el.value;
    if (el.dataset.ppl !== undefined) {
      const L = parseFloat(String(el.value).replace(",", "."));
      ui.placeL = isFinite(L) && L > 0 && L !== +t.L ? L : undefined;
    }
    const changed = placeChanged();
    const badge = $("#ppBadge");
    if (badge) { badge.textContent = changed ? "свои значения" : "как в шаблоне"; badge.classList.toggle("tmp", changed); }
    const rb = $('#props [data-act="ppReset"]');
    if (rb) rb.disabled = !changed;
    if (ui.preview) placeMove(ui.mouse, false);
  });
  $("#props").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.id === "ppSaveName") { e.preventDefault(); const b = $('#props [data-act="ppSaveGo"]'); if (b) b.click(); return; }
    if (e.key === "Enter" && (e.target.id === "asTplName" || e.target.id === "asTplL")) { e.preventDefault(); const b = $('#props [data-act="asTplGo"]'); if (b) b.click(); }
  });
  $("#props").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const it = ui.sel.size === 1 ? V.findItem([...ui.sel][0]) : null;
    if (b.dataset.dir !== undefined && it) { V.edit(() => { it.dir = +b.dataset.dir; }); renderProps(); return; }
    if (b.dataset.dir2 !== undefined && it) { V.edit(() => { it.dir2 = +b.dataset.dir2; }); renderProps(); return; }
    if (b.dataset.len !== undefined && it) { const t = V.tpl(it.tpl); V.edit(() => { it.L = t && t.stretch ? V.clampStretch(t, +b.dataset.len) : +b.dataset.len; }); renderProps(); return; }
    const act = b.dataset.act;
    if (act === "del") delSel();
    if (act === "dup") { copySel(); paste(5); }
    if (act === "repeat") { $("#repeatRow").hidden = false; $("#repN").focus(); }
    if (act === "repeatGo" && it) {
      const n = Math.min(99, Math.max(1, +$("#repN").value || 1));
      V.edit(() => {
        let cur = it;
        for (let i = 0; i < n; i++) {
          const out = V.geomOf(cur).ports.find((x) => x.id === "b");
          if (!out) break;
          const c = V.clone(cur); c.id = V.uid(); c.x = out.p[0]; c.y = out.p[1];
          V.sheet().items.push(c);
          cur = c;
        }
      });
    }
    if (act === "cnt" && it) { V.edit(() => { it.text2 = ""; }); renderProps(); }
    if (act === "ldSel") {
      const targets = posTargets();
      if (ui.posAll !== false) {
        // каждой такой детали схемы — своя выноска с тем же номером
        const add = V.leadersEach(withoutLeader(sameEls(targets)));
        if (!add.length) { V.io.toast("У всех таких деталей уже есть выноски"); return; }
        V.edit(() => { for (const a of add) a.sheet.items.push(a.leader); });
        ui.sel = new Set(add.filter((a) => a.sheet === V.sheet()).map((a) => a.leader.id));
        redraw(); renderProps();
        const other = add.filter((a) => a.sheet !== V.sheet()).length;
        V.io.toast(`Выносок: ${add.length}${other ? ` (на других листах: ${other})` : ""} — их можно перетащить`);
        return;
      }
      const els = targets.filter((x) => V.sheet().items.includes(x));
      const ld = V.leaderFor(V.sheet(), els);
      if (!ld) { V.io.toast("Выделите детали на этом листе"); return; }
      V.edit(() => V.sheet().items.push(ld));
      ui.sel = new Set([ld.id]);
      redraw(); renderProps();
      V.io.toast("Выноска поставлена — её можно перетащить");
    }
    if (act === "ppReset") { ui.placeParams = {}; ui.placeL = undefined; renderProps(); if (ui.preview) placeMove(ui.mouse, false); V.io.toast("Значения шаблона восстановлены"); }
    if (act === "ppSave") { $("#ppSaveForm").hidden = false; $("#ppSaveName").focus(); $("#ppSaveName").select(); }
    if (act === "ppSaveCancel") $("#ppSaveForm").hidden = true;
    if (act === "ppSaveGo" && ui.tpl) {
      const name = $("#ppSaveName").value.trim();
      if (!name) { $("#ppSaveName").focus(); return; }
      const t = V.tpl(ui.tpl);
      const params = Object.assign({}, ...(t.params || []).map((p) => ({ [p.k]: p.def })), ui.placeParams || {});
      const id = V.templateFromEl({ tpl: ui.tpl, params, L: ui.placeL }, name, ui.placeL);
      setTool("place", id);
      V.io.toast(`Шаблон «${name}» сохранён и выбран`);
      const b = document.querySelector(`#palList [data-tpl="${CSS.escape(id)}"]`);
      if (b) b.scrollIntoView({ block: "nearest" });
      return;
    }
    if (act === "lenReset" && it) V.edit(() => { delete it.L; delete it.L2; });
    if (act === "asTpl") { $("#asTplForm").hidden = false; $("#asTplName").focus(); $("#asTplName").select(); }
    if (act === "asTplCancel") $("#asTplForm").hidden = true;
    if (act === "asTplGo" && it) {
      const name = $("#asTplName").value.trim();
      if (!name) { $("#asTplName").focus(); return; }
      const L = $("#asTplL") ? +$("#asTplL").value : undefined;
      const id = V.templateFromEl(it, name, L);
      // деталь становится экземпляром нового шаблона
      V.edit(() => { it.tpl = id; delete it.L; delete it.L2; });
      renderPalette();
      V.io.toast(`Шаблон «${name}» добавлен в палитру`);
      const b = document.querySelector(`#palList [data-tpl="${CSS.escape(id)}"]`);
      if (b) { b.scrollIntoView({ block: "nearest" }); b.classList.add("on"); setTimeout(() => b.classList.remove("on"), 1500); }
    }
    if (act === "updTpl" && it) {
      const t = V.tpl(it.tpl);
      if (!window.confirm(`Записать параметры этой детали в шаблон «${t.name}» как значения по умолчанию? Уже стоящие детали не изменятся.`)) return;
      const c = V.prepTpl(t);
      delete c.builtin; delete c.modified; delete c.hidden;
      c.params = (t.params || []).map((p) => Object.assign({}, p, { def: it.params[p.k] !== undefined ? it.params[p.k] : p.def }));
      V.putTemplate(c);
      renderPalette();
      V.io.toast(`Шаблон «${t.name}» обновлён`);
    }
    if (act === "posReset") setPos(posTargets(), "", $("#posAll") && $("#posAll").checked);
    if (act === "posResetAll") {
      if (!window.confirm("Сбросить все ручные номера позиций? Номера снова расставятся автоматически.")) return;
      V.edit(() => { for (const sh of V.scheme.sheets) for (const x of sh.items) delete x.pos; });
    }
    if (act === "autoLd") {
      const add = V.autoLeaders(V.sheet());
      if (!add.length) { V.io.toast("У всех деталей уже есть выноски"); return; }
      V.edit(() => V.sheet().items.push(...add));
      V.io.toast(`Добавлено выносок: ${add.length}`);
    }
    if (act === "clearLd") {
      const n = V.sheet().items.filter((i) => i.type === "leader" && !i.text).length;
      if (!n || !window.confirm(`Убрать номерные выноски с листа (${n} шт.)? Текстовые надписи останутся.`)) return;
      V.edit(() => { const sh = V.sheet(); sh.items = sh.items.filter((i) => !(i.type === "leader" && !i.text)); });
    }
    if (act === "mkTpl") V.tplEditor.fromSelection([...ui.sel].map(V.findItem).filter(Boolean));
    if (act === "delSheet" && V.scheme.sheets.length > 1) {
      if (!window.confirm(`Удалить лист «${V.sheet().name}» со всеми деталями?`)) return;
      V.edit(() => { V.scheme.sheets.splice(V.scheme.cur || 0, 1); V.scheme.cur = 0; });
      setSheet(0);
    }
    if (act === "dupSheet") {
      const c = V.clone(V.sheet()); c.id = V.uid(); c.name += " (копия)";
      const map = {};
      for (const i of c.items) { const n = V.uid(); map[i.id] = n; i.id = n; }
      for (const i of c.items) if (i.type === "leader") i.targets = i.targets.map((t) => (t.id ? { id: map[t.id] || t.id, t: t.t } : t));
      V.edit(() => { V.scheme.sheets.splice((V.scheme.cur || 0) + 1, 0, c); });
      setSheet((V.scheme.cur || 0) + 1);
    }
  });

  // ---------- верхняя панель ----------
  $("#schemeTitle").addEventListener("change", (e) => V.edit(() => { V.scheme.title = e.target.value || "Схема"; }));
  $("#bNew").onclick = () => {
    if (!window.confirm("Начать новую схему? Текущая останется в автосохранении до следующего изменения — сохраните её в файл, если нужна.")) return;
    V.io.resetHandle();
    V.setScheme(V.newScheme());
    ui.sel.clear();
    fit();
  };
  $("#bOpen").onclick = () => V.io.open();
  $("#bSave").onclick = () => V.io.save(false);
  $("#bUndo").onclick = () => V.undo();
  $("#bRedo").onclick = () => V.redo();
  $("#bTpl").onclick = () => V.tplEditor.open();
  $("#bHelp").onclick = () => $("#helpDlg").showModal();
  $("#helpClose").onclick = () => $("#helpDlg").close();
  $("#bExport").onclick = (e) => { e.stopPropagation(); $("#exportMenu").hidden = !$("#exportMenu").hidden; };
  document.addEventListener("click", () => ($("#exportMenu").hidden = true));
  $("#exportMenu").addEventListener("click", (e) => {
    const k = e.target.dataset.exp;
    if (k === "pdf") V.io.print();
    if (k === "svg") V.io.exportSvg();
    if (k === "png") V.io.exportPng();
    if (k === "dxf") V.io.exportDxf();
    if (k === "csv") V.io.specCsv();
  });
  $("#specCopy").onclick = (e) => { e.stopPropagation(); V.io.specCopy(); };
  $("#specCsv").onclick = (e) => { e.stopPropagation(); V.io.specCsv(); };
  function setSpecOpen(open) {
    $("#specPanel").classList.toggle("collapsed", !open);
    $("#specToggle").setAttribute("aria-expanded", open);
    V.store.set("vsb.specOpen", open ? "1" : "0");
    setTimeout(() => { applyVb(); drawOver(); }, 0);
  }
  $("#specToggle").onclick = () => setSpecOpen($("#specPanel").classList.contains("collapsed"));
  if (V.store.get("vsb.specOpen") === "1") setSpecOpen(true);
  $("#specMode").addEventListener("change", (e) => {
    const v = e.target.value === "ext" ? "ext" : "std";
    V.edit(() => { V.scheme.settings.specMode = v; });
    V.io.toast(v === "std" ? "Стандартный расчёт: позиции и количество — по выноскам" : "Расширенный расчёт: все нарисованные детали");
  });
  $("#specBody").addEventListener("click", (e) => {
    const sa = e.target.closest("[data-sact]");
    if (sa) {
      const miss = ui.specMissing || [];
      if (sa.dataset.sact === "showMiss" && miss.length) {
        if (!miss.some((m) => V.sheet().items.includes(m))) { const si = V.scheme.sheets.findIndex((sh) => sh.items.includes(miss[0])); if (si >= 0) setSheet(si); }
        setTool("select");
        ui.sel = new Set(miss.filter((m) => V.sheet().items.includes(m)).map((m) => m.id));
        redraw(); renderProps();
      }
      if (sa.dataset.sact === "ldMiss" && miss.length) {
        const add = V.leadersEach(miss);
        V.edit(() => { for (const a of add) a.sheet.items.push(a.leader); });
        V.io.toast(`Поставлено выносок: ${add.length}`);
      }
      return;
    }
    const tr = e.target.closest("tr[data-row]");
    if (!tr || !ui.specRowsView) return;
    const row = ui.specRowsView[+tr.dataset.row];
    if (!row) return;
    const ids = row.ids || [];
    if (!ids.some((id) => V.sheet().items.some((i) => i.id === id))) {
      const si = V.scheme.sheets.findIndex((sh) => sh.items.some((i) => ids.includes(i.id)));
      if (si >= 0) setSheet(si);
    }
    setTool("select");
    ui.sel = new Set(ids.filter((id) => V.sheet().items.some((i) => i.id === id)));
    redraw(); renderProps();
  });
  ui.specScope = V.store.get("vsb.specScope") === "sheet" ? "sheet" : "";
  $("#specScope").addEventListener("change", (e) => { ui.specScope = e.target.value; V.store.set("vsb.specScope", ui.specScope); renderSpec(); });

  $$(".tool").forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
  $("#palList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tpl]");
    if (!b) return;
    // повторный щелчок по тому же шаблону — вернуть его стандартные значения (выйти из постановки — Esc)
    const again = ui.tool === "place" && ui.tpl === b.dataset.tpl && placeChanged();
    setTool("place", b.dataset.tpl);
    if (again) V.io.toast("Значения шаблона восстановлены");
  });
  $("#palSearch").addEventListener("input", renderPalette);
  // меню «+»: какие детали можно поставить к свободному концу
  const plusMenu = document.createElement("div");
  plusMenu.className = "menu-list plusmenu";
  plusMenu.hidden = true;
  document.body.appendChild(plusMenu);
  function hidePlus() { if (!plusMenu.hidden) { plusMenu.hidden = true; ui.plusOpen = null; drawOver(); } }
  const hasPorts = (t) => { try { return V.geometry(V.makeElFrom(t, 0, 0, 0), t).ports.length > 0; } catch (e) { return false; } };
  function openPlus(key, cx, cy) {
    const [elId, portId] = key.split("|");
    const el = V.findItem(elId);
    if (!el) return;
    ui.plusOpen = { el: elId, id: portId };
    const size = V.portSize(el, portId);
    const cats = {};
    for (const t of V.visibleTemplates()) if (hasPorts(t)) (cats[t.cat || "Прочее"] = cats[t.cat || "Прочее"] || []).push(t);
    const order = ["Трасса", "Фасонные", "Арматура", "Оформление"];
    const names = Object.keys(cats).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
    plusMenu.innerHTML = `<div class="ctx-title">К концу${size ? ` · <b>${esc(size)}</b>` : ""}</div>`
      + names.map((c) => `<div class="pm-cat">${esc(c)}</div>` + cats[c].map((t) => `<button data-pt="${esc(t.id)}">${V.templateIcon(t, 34, 20)}<span>${esc(t.name)}</span></button>`).join("")).join("");
    plusMenu.hidden = false;
    const r = plusMenu.getBoundingClientRect();
    plusMenu.style.left = Math.max(4, Math.min(cx + 8, window.innerWidth - r.width - 8)) + "px";
    plusMenu.style.top = Math.max(4, Math.min(cy - 20, window.innerHeight - r.height - 8)) + "px";
    drawOver();
  }
  plusMenu.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pt]");
    if (!b || !ui.plusOpen) return;
    const el = V.findItem(ui.plusOpen.el);
    const port = el && V.geomOf(el).ports.find((q) => q.id === ui.plusOpen.id);
    hidePlus();
    if (port) placeFromPort(b.dataset.pt, { el, id: port.id, p: port.p, dir: port.dir });
  });
  document.addEventListener("pointerdown", (e) => { if (!plusMenu.hidden && !plusMenu.contains(e.target) && !(e.target.closest && e.target.closest("[data-plus]"))) hidePlus(); }, true);
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") hidePlus(); }, true);

  // Поставить деталь к концу: сечение — от конца. Прямые детали встают сразу и выделяются;
  // у отвода/тройника дальше выбирается направление, у растягиваемых — длина (мышью, затем щелчок)
  function placeFromPort(tplId, port) {
    const t = V.tpl(tplId);
    const from = { el: port.el, id: port.id };
    if (t.stretch && t.chain) {
      setTool("place", tplId);
      Object.assign(ui, { fromPlus: true, from, start: port.p.slice(), dir: port.dir, phase: 1 });
      placeMove([port.p[0] + V.vec(port.dir)[0] * 0.01, port.p[1] + V.vec(port.dir)[1] * 0.01], false);
      hint();
      return;
    }
    const el = V.makeEl(tplId, port.p[0], port.p[1], port.dir);
    V.inheritSize(el, V.portSize(port.el, port.id));
    if (t.dirs === 2) {
      setTool("place", tplId);
      el.dir2 = V.norm(port.dir + 90);
      Object.assign(ui, { fromPlus: true, from, pending: el, preview: el, phase: 2 });
      drawOver(); hint();
      return;
    }
    V.edit(() => V.sheet().items.push(el));
    ui.sel = new Set([el.id]);
    redraw(); renderProps(); hint();
  }

  // меню шаблона по правой кнопке: изменить / удалить из палитры
  const ctx = document.createElement("div");
  ctx.className = "menu-list ctx";
  ctx.hidden = true;
  document.body.appendChild(ctx);
  $("#palList").addEventListener("contextmenu", (e) => {
    const b = e.target.closest("[data-tpl]");
    if (!b) return;
    e.preventDefault();
    const t = V.tpl(b.dataset.tpl);
    ctx.innerHTML = `<div class="ctx-title">${esc(t.name)}</div><button data-c="edit">Изменить шаблон…</button><button data-c="del" class="danger">Удалить из палитры</button>`;
    ctx.dataset.id = t.id;
    ctx.style.left = Math.min(e.clientX, window.innerWidth - 250) + "px";
    ctx.style.top = Math.min(e.clientY, window.innerHeight - 130) + "px";
    ctx.hidden = false;
  });
  ctx.addEventListener("click", (e) => {
    const c = e.target.closest("[data-c]");
    if (!c) return;
    const id = ctx.dataset.id;
    ctx.hidden = true;
    if (c.dataset.c === "edit") V.tplEditor.open(id);
    if (c.dataset.c === "del") V.tplEditor.confirmDelete(id);
  });
  document.addEventListener("click", (e) => { if (!ctx.contains(e.target)) ctx.hidden = true; });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") ctx.hidden = true; }, true);
  $("#tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-sheet]"); if (b) setSheet(+b.dataset.sheet); });
  $("#tabs").addEventListener("dblclick", (e) => {
    const b = e.target.closest("[data-sheet]");
    if (!b) return;
    const sh = V.scheme.sheets[+b.dataset.sheet];
    const name = window.prompt("Название листа", sh.name);
    if (name) V.edit(() => { sh.name = name; });
  });
  $("#bAddSheet").onclick = () => {
    const cur = V.sheet();
    const sh = { id: V.uid(), name: "Лист " + (V.scheme.sheets.length + 1), orient: cur.orient || "P", items: [] };
    V.edit(() => V.scheme.sheets.push(sh));
    setSheet(V.scheme.sheets.length - 1);
  };
  $$('input[name="orient"]').forEach((r) => r.addEventListener("change", () => {
    if (!r.checked) return;
    const sh = V.sheet();
    if (sh.orient === r.value) return;
    V.edit(() => { sh.orient = r.value; });
    fit();
  }));
  $("#cGrid").addEventListener("change", (e) => { ui.grid = e.target.checked; redraw(); });
  $("#bZoomIn").onclick = () => zoomAt([ui.vb.x + ui.vb.w / 2, ui.vb.y + ui.vb.h / 2], 1 / 1.25);
  $("#bZoomOut").onclick = () => zoomAt([ui.vb.x + ui.vb.w / 2, ui.vb.y + ui.vb.h / 2], 1.25);
  $("#bFit").onclick = fit;
  new ResizeObserver(() => { if (ui.vb) { applyVb(); drawOver(); } }).observe(wrap);

  V.editorApi = { refreshAll, renderPalette, redraw, setTool, fit, ui };

  // ---------- запуск ----------
  V.loadLibrary();
  const saved = V.loadAutosave();
  V.setScheme(saved || V.demoScheme());
  ui.lastSheet = V.sheet().id;
  renderPalette();
  fit();
  refreshAll();
  if (!saved) setTimeout(() => V.io.toast("Открыт пример — фрагмент ДВ1а. «Новая» — чистый лист"), 400);
})(VSB);
