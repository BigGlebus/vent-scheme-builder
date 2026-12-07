// Редактор шаблонов: правка, создание, копия, удаление, импорт/экспорт, «шаблон из выделенного»
(function (V) {
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = V.esc;
  const dlg = $("#tplDlg");
  const st = { cur: null, isNew: false, dirty: false };
  const f3 = (n) => Math.round(n * 1000) / 1000;

  const SYNTAX = `<details class="syntax"><summary>Язык описания геометрии</summary>
<p class="hl"><b>Начало детали</b> — точка, которой деталь ставится на лист и пристыковывается к свободному концу трассы (красный крестик на эскизе). По умолчанию это точка <code>0</code>, от неё отсчитываются все остальные точки. Поменять начало: щёлкните серую точку на эскизе (вершину, середину стороны, порт) или впишите выражение в поле «Начало детали», например <code>2*v</code> или <code>(0 + 4*x)/2</code>. Порт <code>a</code> обычно ставят в начало, порт <code>b</code> — на другой конец.</p>
<p>Каждая строка — одна фигура. Точки пишутся как сумма направлений с длинами, через «;».</p>
<p><b>Направления:</b> <code>u</code> — вдоль элемента, <code>v</code> — ось засечки, <code>w</code> — второе направление (отвод, ответвление), <code>vw</code> — засечка второго направления, <code>x</code> — горизонталь, <code>y</code> — ось 30°, <code>z</code> — вверх. <b>Длины:</b> <code>L</code>, <code>L2</code> — длины на листе, <code>T</code> — длина засечки, числа в мм, а также числовые параметры по ключу.</p>
<p><code>line 0 ; L*u duct</code> — линия трассы (синяя); <code>ink</code> — тонкая чёрная, <code>dash</code> — пунктир.<br>
<code>poly 0 ; 4*x ; 4*x+4*y ; 4*y fill=black</code> — многоугольник (ромб клапана).<br>
<code>tick L*u</code> — засечка стыка, <code>axis=x</code> — по другой оси.<br>
<code>text 2*z "{mark}" size=3.5 anchor=middle</code> — надпись, в фигурных скобках — параметр.<br>
<code>circle L/2*u r=1</code> — окружность.<br>
<code>port b L*u u</code> — точка стыковки: имя, точка, направление выхода. Порт <code>b</code> продолжает цепочку. <code>size=size2</code> в конце — сечение этого конца берётся из параметра size2 (по умолчанию size): его получит деталь, поставленная сюда.</p>
<p><code>#</code> — комментарий до конца строки.</p></details>`;

  function list() {
    const cats = {};
    for (const t of V.visibleTemplates()) (cats[t.cat || "Прочее"] = cats[t.cat || "Прочее"] || []).push(t);
    const item = (t, cls) => `<button class="tl-item${cls || ""}${st.cur && st.cur.id === t.id && !st.isNew ? " on" : ""}" data-id="${esc(t.id)}"><span>${esc(t.name)}</span>${!t.builtin ? `<small>${t.modified ? "изменён" : "свой"}</small>` : ""}</button>`;
    const hidden = Object.values(V.lib).filter((t) => t.hidden);
    $("#tlItems").innerHTML = Object.keys(cats).sort().map((c) => `<div class="cat">${esc(c)}</div>` + cats[c].map((t) => item(t)).join("")).join("")
      + (hidden.length ? `<div class="cat">Удалённые (${hidden.length})</div>` + hidden.map((t) => item(t, " hid")).join("") : "");
  }

  // Удаление из палитры: детали на схемах остаются, шаблон можно вернуть из «Удалённых»
  function confirmDelete(id) {
    const t = V.lib[id];
    if (!t) return false;
    const n = V.usage(id);
    const msg = `Удалить шаблон «${t.name}» из палитры?` + (n ? `\nНа текущей схеме таких деталей: ${n} — они останутся на месте.` : "") + "\nВернуть шаблон можно в «Шаблоны» → «Удалённые».";
    if (!window.confirm(msg)) return false;
    V.deleteTemplate(id);
    afterLib();
    if (dlg.open) { if (st.cur && st.cur.id === id) select(id); else list(); }
    V.io.toast(`Шаблон «${t.name}» удалён из палитры`);
    return true;
  }

  function form() {
    const t = st.cur;
    if (!t) { $("#tlForm").innerHTML = `<p class="empty">Выберите шаблон слева или создайте новый.</p>`; return; }
    const lib = V.lib[t.id];
    const cats = [...new Set(Object.values(V.lib).map((x) => x.cat).filter(Boolean))];
    const field = (label, html, cls) => `<div class="field ${cls || ""}"><label>${label}</label>${html}</div>`;
    const sp = t.spec || { on: false };
    $("#tlForm").innerHTML = `
      <div>
        ${field("Название", `<input type="text" data-f="name" value="${esc(t.name || "")}">`)}
        ${field("Категория", `<input type="text" data-f="cat" list="tlCats" value="${esc(t.cat || "")}"><datalist id="tlCats">${cats.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`)}
        ${field("Код", `<input type="text" data-f="id" value="${esc(t.id)}"${st.isNew ? "" : " readonly"} title="Латиница, цифры, дефис">`)}
        ${field("Направлений", `<select data-f="dirs"><option value="1"${t.dirs !== 2 ? " selected" : ""}>одно</option><option value="2"${t.dirs === 2 ? " selected" : ""}>два (отвод, ответвление)</option></select>`)}
        ${field("L на листе, мм", `<input type="number" step="0.5" data-f="L" value="${esc(t.L ?? 10)}">`)}
        ${t.dirs === 2 ? field("L2 на листе, мм", `<input type="number" step="0.5" data-f="L2" value="${esc(t.L2 ?? 5)}">`) + field("Начало ветки", `<input type="text" data-f="pivot" value="${esc(t.pivot || "L*u")}" title="Точка, от которой отсчитывается второе направление">`) : ""}
        ${field("Направление, °", `<input type="number" step="15" data-f="dir" value="${esc(t.dir ?? "")}" placeholder="как у трассы">`)}
        <label class="chk"><input type="checkbox" data-f="chain"${t.chain ? " checked" : ""}> рисовать цепочкой (как звенья трассы)</label>
        <label class="chk"><input type="checkbox" data-f="free"${t.free ? " checked" : ""}> произвольный угол (без привязки к 15°)</label>
        <label class="chk"><input type="checkbox" data-f="stretch.on"${t.stretch ? " checked" : ""}> длина тянется мышью (метка коротких узлов)</label>
        ${t.stretch ? `<div class="stretch-row">
          ${field("от длины шаблона", `<select data-f="stretch.ref"><option value=""${absMode(t) ? " selected" : ""}>— любая, в мм листа</option>${Object.values(V.lib).filter((x) => +x.L > 0 && !x.stretch).map((x) => `<option value="${esc(x.id)}"${!absMode(t) && (t.stretch.ref || "duct") === x.id ? " selected" : ""}>${esc(x.name)} · ${esc(x.L)} мм</option>`).join("")}</select>`)}
          ${absMode(t)
            ? field("не короче, мм", `<input type="text" data-f="stretch.min" value="${esc(t.stretch.min ?? "")}" placeholder="0.5">`) + field("не длиннее, мм", `<input type="text" data-f="stretch.max" value="${esc(t.stretch.max ?? "")}" placeholder="без ограничения">`)
            : field("не короче", `<input type="text" data-f="stretch.min" value="${esc(fracText(t.stretch.min ?? 1 / 3))}" placeholder="1/3" title="Доля длины выбранного шаблона: 1/3, 0.4 и т.п.">`) + field("не длиннее", `<input type="text" data-f="stretch.max" value="${esc(fracText(t.stretch.max ?? 2 / 3))}" placeholder="2/3" title="Доля длины выбранного шаблона">`)}
          <p class="note">${stretchText(t)}</p>
        </div>` : ""}
      </div>
      <div>
        <label class="chk" style="margin:8px 0 10px"><input type="checkbox" data-f="spec.on"${sp.on ? " checked" : ""}> включать в спецификацию</label>
        ${field("Наименование", `<input type="text" data-f="spec.name" value="${esc(sp.name || "")}" placeholder="например, Отвод {angle}°">`)}
        ${field("Размеры", `<input type="text" data-f="spec.sizeFmt" value="${esc(sp.sizeFmt || "")}" placeholder="{size}">`)}
        ${field("Площадь", `<select data-f="spec.area">${Object.entries(V.AREA_NAMES).map(([k, n]) => `<option value="${k}"${(sp.area || "none") === k ? " selected" : ""}>${n}</option>`).join("")}</select>`)}
        ${field("Станд. длина", `<input type="number" data-f="spec.std" value="${esc(sp.std ?? "")}" placeholder="для «св.фл.»">`)}
        <p class="note">Площадь берёт параметры: прямой — size, len; отвод — size, angle; переход — size, size2; тройник — size, size2, len, len2. Размер «600x300» или «Ø200».</p>
      </div>
      <div class="full">
        <h4>Параметры</h4>
        <table class="ptab"><tbody id="tlParams">${(t.params || []).map((p, i) => `<tr><td><input type="text" data-p="${i}" data-pk="k" value="${esc(p.k)}" placeholder="ключ"></td><td><input type="text" data-p="${i}" data-pk="label" value="${esc(p.label)}" placeholder="подпись"></td><td><input type="text" data-p="${i}" data-pk="def" value="${esc(p.def ?? "")}" placeholder="по умолчанию"></td><td><button class="ghost" data-pdel="${i}" title="Удалить">×</button></td></tr>`).join("")}</tbody></table>
        <button data-tact="padd">+ параметр</button>
      </div>
      <div class="full">
        <h4>Геометрия</h4>
        <div class="origin-row">
          <label for="tlOrigin"><b>Начало детали</b></label>
          <input type="text" id="tlOrigin" data-f="origin" value="${esc(t.origin || "0")}" title="Точка, которой деталь ставится на лист и к свободному концу трассы">
          <button data-tact="org0" title="Вернуть начало в точку 0">в точку 0</button>
          <span class="note">Красный крестик — начало. Щёлкните серую точку на эскизе, чтобы перенести его туда.</span>
        </div>
        <div class="tl-prev" id="tlPrev"></div>
        <textarea data-f="dsl" spellcheck="false" style="margin-top:10px">${esc(t.dsl || "")}</textarea>
        <div class="errs" id="tlErrs"></div>
        ${SYNTAX}
      </div>
      <div class="full row">
        <button class="accent" data-tact="save">Сохранить шаблон</button>
        <button data-tact="copy">Сделать копию</button>
        ${lib && !st.isNew ? (lib.hidden
          ? `<button data-tact="restore">Вернуть в палитру</button>${!lib.builtin && !lib.modified ? `<button class="danger" data-tact="purge">Удалить насовсем</button>` : ""}`
          : `<button class="danger" data-tact="del">Удалить шаблон</button>${lib.modified ? `<button data-tact="reset">Вернуть стандартный вид</button>` : ""}`) : ""}
        ${lib && lib.hidden ? `<span class="note">Шаблон удалён из палитры.</span>` : ""}
        <span class="note" id="tlState"></span>
      </div>`;
    preview();
  }

  // доли для растягиваемой длины: «1/3» ⇄ 0.333…
  const fracVal = (v) => { const m = String(v).replace(",", ".").match(/^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/); const f = m ? +m[1] / +m[2] : +String(v).replace(",", "."); return isFinite(f) ? f : 0; };
  const fracText = (f) => { for (const [n, d] of [[1, 3], [2, 3], [1, 2], [1, 4], [3, 4]]) if (Math.abs(f - n / d) < 1e-6) return `${n}/${d}`; return String(Math.round(f * 1000) / 1000); };
  const absMode = (t) => t.stretch && (t.stretch.ref === "" || t.stretch.ref === null);
  function stretchText(t) {
    const r = V.stretchRange(t);
    if (!r) return "";
    const mm = (x) => Math.round(x * 10) / 10;
    const range = isFinite(r.max) ? `от ${mm(r.min)} до ${mm(r.max)} мм` : `от ${mm(r.min)} мм, без ограничения сверху`;
    return `На листе — ${range}. Значение «L на листе» — длина в палитре и до протяжки.`;
  }

  function readForm() {
    const t = st.cur;
    let modeSwitched = false; // доли ⇄ мм: старые границы не переносим
    for (const el of $("#tlForm").querySelectorAll("[data-f]")) {
      const k = el.dataset.f;
      let v = el.type === "checkbox" ? el.checked : el.value;
      if (k === "dirs") v = +v;
      if ((k === "L" || k === "L2") && v !== "") v = +v;
      if (k === "dir") v = v === "" ? undefined : +v;
      if (k.startsWith("stretch.")) {
        const sk = k.slice(8);
        if (sk === "on") { if (v) t.stretch = t.stretch || { ref: "duct", min: 1 / 3, max: 2 / 3 }; else delete t.stretch; continue; }
        if (!t.stretch) continue;
        if (sk === "min" || sk === "max") {
          if (modeSwitched) continue;
          if (String(v).trim() === "") { delete t.stretch[sk]; continue; }
          const f = fracVal(v); if (f > 0) t.stretch[sk] = f; continue;
        }
        if (sk === "ref") {
          const was = absMode(t);
          t.stretch.ref = v;
          if (was !== absMode(t)) { modeSwitched = true; delete t.stretch.min; delete t.stretch.max; }
          continue;
        }
        t.stretch[sk] = v;
        continue;
      }
      if (k.startsWith("spec.")) {
        t.spec = t.spec || {};
        const sk = k.slice(5);
        if (sk === "std") v = v === "" ? undefined : +v;
        t.spec[sk] = v;
      } else t[k] = v;
    }
    for (const el of $("#tlForm").querySelectorAll("[data-p]")) t.params[+el.dataset.p][el.dataset.pk] = el.value;
    if (t.dirs !== 2) { delete t.L2; delete t.pivot; }
    if (t.dir === undefined) delete t.dir;
    if (!t.free) delete t.free;
    if (!t.origin || String(t.origin).trim() === "" || String(t.origin).trim() === "0") delete t.origin;
  }

  // Точки-кандидаты для начала детали: вершины, середины сторон, центры засечек и надписей, порты
  function originCandidates(parsed) {
    const out = [{ expr: "0", what: "точка 0" }];
    for (const pr of parsed.prims) {
      const pts = pr.pts || [];
      pts.forEach((p, i) => out.push({ expr: p, what: pr.t === "tick" ? "засечка" : pr.t === "text" ? "надпись" : "вершина" }));
      if (pr.t === "line" || pr.t === "poly") {
        const n = pts.length;
        for (let i = 1; i < n + (pr.t === "poly" ? 1 : 0); i++) {
          const a = pts[i - 1], b = pts[i % n];
          out.push({ expr: `(${a} + ${b})/2`, what: "середина стороны" });
        }
      }
    }
    for (const p of parsed.ports) out.push({ expr: p.at, what: "порт " + p.id });
    return out;
  }

  function preview() {
    const t = V.prepTpl(st.cur);
    const parsed = V.parseDSL(t.dsl);
    $("#tlErrs").textContent = parsed.errors.join("\n");
    const dirs = t.dirs === 2 ? [[0, 90], [30, 90], [210, 0]] : [[t.dir !== undefined ? t.dir : 0], [30], [90]];
    let x = 0;
    const parts = [];
    let y0 = Infinity, y1 = -Infinity;
    const cands = originCandidates(parsed);
    for (const d of dirs) {
      const el = V.makeElFrom(t, 0, 0, d[0]);
      if (t.dirs === 2) el.dir2 = d[1];
      let g;
      try { g = V.geometry(el, t, { pos: "1" }); } catch (e) { g = { shapes: [], ports: [] }; }
      const b = V.shapesBox(g.shapes.concat(g.ports.map((p) => ({ t: "circle", at: p.p, r: 1 })))) || [-2, -2, 2, 2];
      const dx = x - b[0];
      // серые точки: щелчок переносит начало детали сюда
      const seen = new Set();
      const dots = [];
      for (const c of cands) {
        let p;
        try { p = V.localPoint(el, t, c.expr); } catch (e) { continue; }
        const k = Math.round(p[0] * 20) + ":" + Math.round(p[1] * 20);
        if (seen.has(k)) continue;
        seen.add(k);
        dots.push(`<circle class="cand" data-org="${esc(c.expr)}" cx="${f3(p[0])}" cy="${f3(p[1])}" r="0.75"><title>${esc(c.what)}: ${esc(c.expr)}</title></circle>`);
      }
      parts.push(`<g transform="translate(${f3(dx)} 0)">${g.shapes.map((s) => V.shapeSvg(s)).join("")}${g.ports.map((p) => `<circle cx="${f3(p.p[0])}" cy="${f3(p.p[1])}" r="0.8" fill="#fff" stroke="#1e9e63" stroke-width="0.3"/><text x="${f3(p.p[0] + 1)}" y="${f3(p.p[1] - 1)}" font-size="2.4" fill="#1e9e63">${esc(p.id)}</text>`).join("")}${dots.join("")}<path d="M-1.6 0 H1.6 M0 -1.6 V1.6" stroke="#c0392b" stroke-width="0.35" pointer-events="none"/><circle cx="0" cy="0" r="1.1" fill="none" stroke="#c0392b" stroke-width="0.25" pointer-events="none"/></g>`);
      x = dx + b[2] + 10;
      y0 = Math.min(y0, b[1]); y1 = Math.max(y1, b[3]);
    }
    const pad = 4;
    $("#tlPrev").innerHTML = `<svg viewBox="${-pad} ${f3(y0 - pad)} ${f3(x - 10 + 2 * pad)} ${f3(y1 - y0 + 2 * pad)}" preserveAspectRatio="xMidYMid meet">${parts.join("")}</svg>`;
  }

  function select(id) {
    st.cur = V.prepTpl(V.lib[id]);
    delete st.cur.builtin; delete st.cur.modified;
    st.cur.params = st.cur.params || [];
    st.isNew = false;
    list(); form();
  }
  function newTpl(base) {
    const t = base ? V.prepTpl(base) : { name: "Новый элемент", cat: "Мои", dirs: 1, L: 10, chain: false, params: [{ k: "size", label: "Сечение", def: "600x300" }], spec: { on: false, name: "", area: "none" }, dsl: "line 0 ; L*u duct\ntick 0\ntick L*u\nport a 0 -u\nport b L*u u" };
    delete t.builtin; delete t.modified;
    t.params = t.params || [];
    let id = (base ? base.id + "-copy" : "my-" + V.uid().slice(0, 5));
    while (V.lib[id]) id += "1";
    t.id = id;
    if (base) t.name = base.name + " (копия)";
    st.cur = t; st.isNew = true;
    list(); form();
  }

  function save() {
    readForm();
    const t = st.cur;
    if (!/^[A-Za-z0-9_-]+$/.test(t.id)) { V.io.toast("Код шаблона: латиница, цифры, дефис"); return; }
    if (st.isNew && V.lib[t.id]) { V.io.toast("Шаблон с таким кодом уже есть"); return; }
    const parsed = V.parseDSL(t.dsl);
    if (parsed.errors.length) { V.io.toast("Исправьте ошибки в геометрии"); return; }
    if (!t.name) t.name = t.id;
    V.putTemplate(t);
    st.isNew = false;
    afterLib();
    select(t.id);
    $("#tlState").textContent = "Сохранено";
  }
  function afterLib() {
    V._spec = null;
    if (V.editorApi) { V.editorApi.renderPalette(); V.editorApi.refreshAll(); }
  }

  $("#tlItems").addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) select(b.dataset.id); });
  $("#tlNew").onclick = () => newTpl(null);
  $("#tlClose").onclick = () => dlg.close();
  $("#tlExport").onclick = () => V.io.exportLibrary();
  $("#tlImport").onclick = () => V.io.importLibrary(() => { afterLib(); list(); if (st.cur && V.lib[st.cur.id]) select(st.cur.id); });
  $("#tlForm").addEventListener("input", (e) => {
    if (!st.cur) return;
    readForm();
    if (e.target.dataset.f === "dirs" || e.target.dataset.f === "stretch.on" || e.target.dataset.f === "stretch.ref") { form(); return; }
    const sn = $("#tlForm .stretch-row .note");
    if (sn) sn.textContent = stretchText(st.cur);
    preview();
    $("#tlState").textContent = "Есть несохранённые изменения";
  });
  $("#tlForm").addEventListener("change", (e) => { const f = e.target.dataset.f; if (f === "dirs" || f === "stretch.on" || f === "stretch.ref") { readForm(); form(); } });
  function setOrigin(expr) {
    $("#tlOrigin").value = expr;
    readForm();
    preview();
    $("#tlState").textContent = "Начало перенесено — сохраните шаблон";
  }
  $("#tlForm").addEventListener("click", (e) => {
    const c = e.target.closest && e.target.closest("[data-org]");
    if (c && st.cur) { setOrigin(c.getAttribute("data-org")); return; }
    const b = e.target.closest("button");
    if (!b || !st.cur) return;
    if (b.dataset.pdel !== undefined) { readForm(); st.cur.params.splice(+b.dataset.pdel, 1); form(); return; }
    const a = b.dataset.tact;
    if (a === "org0") { setOrigin("0"); return; }
    if (a === "padd") { readForm(); st.cur.params.push({ k: "p" + (st.cur.params.length + 1), label: "Параметр", def: "" }); form(); }
    if (a === "save") save();
    if (a === "copy") { readForm(); newTpl(st.cur); }
    const id = st.cur.id;
    if (a === "del") confirmDelete(id);
    if (a === "restore") { V.restoreTemplate(id); afterLib(); select(id); V.io.toast("Шаблон снова в палитре"); }
    if (a === "reset") {
      if (!window.confirm("Вернуть стандартный вид шаблона? Ваши изменения в нём пропадут.")) return;
      V.removeTemplate(id); afterLib(); select(id);
    }
    if (a === "purge") {
      const n = V.usage(id);
      if (!window.confirm(`Удалить шаблон «${V.lib[id].name}» насовсем?` + (n ? `\nНа схеме ${n} таких деталей — без шаблона они станут заглушками «?». Схемы, сохранённые в файлы, хранят шаблон в себе.` : ""))) return;
      V.purgeTemplate(id); afterLib();
      st.cur = null; list(); form();
    }
  });

  V.tplEditor = {
    confirmDelete,
    open(id) {
      dlg.showModal();
      if (id && V.lib[id]) select(id);
      else if (!st.cur) { const first = Object.values(V.lib)[0]; if (first) select(first.id); }
      else { list(); form(); }
    },
    // Составной шаблон из выделенных деталей: геометрия в осях x/z относительно первой детали
    fromSelection(items) {
      const els = items.filter((i) => i.type === "el");
      if (!els.length) { V.io.toast("Выделите детали (выноски в шаблон не попадают)"); return; }
      const o = [els[0].x, els[0].y];
      const P = (p) => {
        const dx = f3(p[0] - o[0]), dz = f3(o[1] - p[1]);
        return `${dx}*x${dz < 0 ? "-" : "+"}${Math.abs(dz)}*z`;
      };
      const lines = [];
      for (const el of els) {
        for (const s of V.geomOf(el).shapes) {
          const style = (s.s || "duct") + (s.dash ? " dash" : "");
          if (s.t === "line") lines.push(`line ${s.pts.map(P).join(" ; ")} ${style}`);
          if (s.t === "poly") lines.push(`poly ${s.pts.map(P).join(" ; ")} ${s.s || "duct"}${s.fill && s.fill !== "none" ? " fill=" + s.fill : ""}`);
          if (s.t === "circle") lines.push(`circle ${P(s.at)} r=${s.r}${s.fill && s.fill !== "none" ? " fill=" + s.fill : ""}`);
          if (s.t === "text") lines.push(`text ${P(s.at)} "${String(s.text).replace(/"/g, "'")}" size=${s.size} anchor=${s.anchor}`);
        }
      }
      // свободные порты выделения становятся портами шаблона
      const ids = new Set(els.map((e) => e.id));
      const all = [];
      for (const el of els) for (const p of V.geomOf(el).ports) all.push({ el, p });
      let n = 0;
      for (const a of all) {
        if (all.some((b) => b.el !== a.el && V.dist(a.p.p, b.p.p) < 0.4)) continue;
        const v = V.vec(a.p.dir);
        lines.push(`port ${n === 0 ? "a" : n === 1 ? "b" : "p" + n} ${P(a.p.p)} ${f3(v[0])}*x${-v[1] < 0 ? "-" : "+"}${Math.abs(f3(-v[1]))}*z`);
        n++;
      }
      void ids;
      dlg.showModal();
      newTpl(null);
      Object.assign(st.cur, { name: "Узел из выделенного", cat: "Мои", L: 0, chain: false, params: [], spec: { on: false, area: "none" }, dsl: "# узел собран из деталей схемы; не поворачивается вместе с трассой\n" + lines.join("\n") });
      form();
    },
  };
})(VSB);
