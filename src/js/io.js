// Файлы: схема .json, экспорт SVG / PNG / DXF / CSV, печать в PDF, библиотека шаблонов
(function (V) {
  const io = (V.io = {});
  let schemeHandle = null; // дескриптор файла для повторного «Сохранить» (Chrome/Edge)

  const safeName = (s) => String(s || "схема").replace(/[\\/:*?"<>|]+/g, "_").trim() || "схема";

  io.toast = function (msg) {
    if (typeof document === "undefined") return;
    let box = document.querySelector(".toasts");
    if (!box) { box = document.createElement("div"); box.className = "toasts"; document.body.appendChild(box); }
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  };

  // Сохранение: диалог «Сохранить как» в Chrome/Edge, иначе обычная загрузка в «Загрузки»
  io.saveFile = async function (name, data, mime, ext, handle) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    if (window.showSaveFilePicker) {
      try {
        const h = handle || (await window.showSaveFilePicker({ suggestedName: name, types: [{ description: ext.toUpperCase(), accept: { [mime]: ["." + ext] } }] }));
        const w = await h.createWritable();
        await w.write(blob);
        await w.close();
        return h;
      } catch (e) {
        if (e && e.name === "AbortError") return null;
        // нет доступа к диалогу — падаем на загрузку
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return "download";
  };

  // ---------- схема ----------
  io.schemeJson = function () {
    const s = V.clone(V.scheme);
    const used = {};
    for (const sh of s.sheets) for (const it of sh.items) if (it.type === "el" && V.lib[it.tpl]) used[it.tpl] = V.prepTpl(V.lib[it.tpl]);
    for (const k in used) { delete used[k].builtin; delete used[k].modified; }
    s.templates = used;
    s.app = "vent-scheme-builder";
    return JSON.stringify(s, null, 1);
  };
  io.save = async function (as) {
    const name = safeName(V.scheme.title) + ".json";
    const h = await io.saveFile(name, io.schemeJson(), "application/json", "json", as ? null : schemeHandle);
    if (h && h !== "download") schemeHandle = h;
    if (h) io.toast(h === "download" ? "Файл схемы сохранён в «Загрузки»" : "Схема сохранена");
  };
  io.resetHandle = () => { schemeHandle = null; };

  io.loadSchemeText = function (text) {
    const s = JSON.parse(text);
    if (!s || !Array.isArray(s.sheets)) throw new Error("это не файл схемы");
    let added = 0, differ = [];
    for (const [id, t] of Object.entries(s.templates || {})) {
      const cur = V.lib[id];
      if (!cur) { V.putTemplate(t); added++; }
      else if (cur.dsl !== t.dsl) differ.push(t.name || id);
    }
    delete s.templates; delete s.app;
    V.setScheme(s);
    const msg = ["Схема открыта"];
    if (added) msg.push(`добавлено шаблонов: ${added}`);
    if (differ.length) msg.push(`у вас другие версии шаблонов: ${differ.slice(0, 3).join(", ")}${differ.length > 3 ? "…" : ""}`);
    io.toast(msg.join(" · "));
  };
  io.open = async function () {
    if (window.showOpenFilePicker) {
      let h = null;
      try { [h] = await window.showOpenFilePicker({ types: [{ description: "Схема", accept: { "application/json": [".json"] } }] }); }
      catch (e) { if (e && e.name === "AbortError") return; h = null; }
      if (h) {
        try { const f = await h.getFile(); io.loadSchemeText(await f.text()); schemeHandle = h; }
        catch (e) { io.toast("Не удалось открыть: " + e.message); }
        return;
      }
    }
    const inp = document.getElementById("fileIn");
    inp.onchange = async () => {
      const f = inp.files[0];
      inp.value = "";
      if (!f) return;
      try { io.loadSchemeText(await f.text()); schemeHandle = null; } catch (e) { io.toast("Не удалось открыть: " + e.message); }
    };
    inp.click();
  };

  // ---------- экспорт ----------
  io.exportSvg = function () {
    const sh = V.sheet();
    io.saveFile(safeName(V.scheme.title + " — " + sh.name) + ".svg", V.sheetSvgDoc(sh), "image/svg+xml", "svg");
  };

  io.exportPng = function () {
    const sh = V.sheet();
    const [W, H] = V.sheetSize(sh);
    const k = 300 / 25.4;
    const img = new Image();
    const url = URL.createObjectURL(new Blob([V.sheetSvgDoc(sh)], { type: "image/svg+xml" }));
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = Math.round(W * k);
      c.height = Math.round(H * k);
      const g = c.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => io.saveFile(safeName(V.scheme.title + " — " + sh.name) + ".png", b, "image/png", "png"), "image/png");
    };
    img.onerror = () => io.toast("Не удалось построить PNG");
    img.src = url;
  };

  // DXF R12: линии, заливки SOLID, тексты; кириллица — последовательностями \U+XXXX
  io.dxfText = function (sheet) {
    const [W, H] = V.sheetSize(sheet);
    const L = [];
    const put = (...a) => { for (let i = 0; i < a.length; i += 2) L.push(String(a[i]), typeof a[i + 1] === "number" ? (Math.round(a[i + 1] * 10000) / 10000).toString() : String(a[i + 1])); };
    const Y = (y) => H - y;
    const enc = (s) => Array.from(String(s)).map((ch) => (ch.charCodeAt(0) < 128 ? ch : "\\U+" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0"))).join("");
    put(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$EXTMIN", 10, 0, 20, 0, 9, "$EXTMAX", 10, W, 20, H, 0, "ENDSEC");
    put(0, "SECTION", 2, "TABLES");
    put(0, "TABLE", 2, "LTYPE", 70, 2);
    put(0, "LTYPE", 2, "CONTINUOUS", 70, 0, 3, "Solid line", 72, 65, 73, 0, 40, 0);
    put(0, "LTYPE", 2, "DOT", 70, 0, 3, "Dot", 72, 65, 73, 2, 40, 2.8, 49, 0.6, 49, -2.2);
    put(0, "ENDTAB");
    put(0, "TABLE", 2, "LAYER", 70, 4);
    for (const [n, c] of [["0", 7], ["TRASSA", 5], ["OFORMLENIE", 7], ["RAMKA", 7]]) put(0, "LAYER", 2, n, 70, 0, 62, c, 6, "CONTINUOUS");
    put(0, "ENDTAB");
    put(0, "TABLE", 2, "STYLE", 70, 1);
    put(0, "STYLE", 2, "STANDARD", 70, 0, 40, 0, 41, 0.8, 50, 15, 71, 0, 42, 5, 3, "txt", 4, "");
    put(0, "ENDTAB", 0, "ENDSEC");
    put(0, "SECTION", 2, "ENTITIES");
    const line = (a, b, layer, dash) => {
      put(0, "LINE", 8, layer);
      if (dash) put(6, "DOT");
      put(10, a[0], 20, Y(a[1]), 30, 0, 11, b[0], 21, Y(b[1]), 31, 0);
    };
    const layerOf = (s) => (s.s === "duct" ? "TRASSA" : "OFORMLENIE");
    const emit = (s) => {
      if (s.t === "line") for (let i = 1; i < s.pts.length; i++) line(s.pts[i - 1], s.pts[i], layerOf(s), s.dash);
      if (s.t === "poly") {
        if (s.fill === "black") {
          for (let i = 1; i < s.pts.length - 1; i++) {
            const a = s.pts[0], b = s.pts[i], c = s.pts[i + 1];
            put(0, "SOLID", 8, layerOf(s), 62, 7, 10, a[0], 20, Y(a[1]), 30, 0, 11, b[0], 21, Y(b[1]), 31, 0, 12, c[0], 22, Y(c[1]), 32, 0, 13, c[0], 23, Y(c[1]), 33, 0);
          }
        }
        const p = s.pts.concat([s.pts[0]]);
        for (let i = 1; i < p.length; i++) line(p[i - 1], p[i], layerOf(s));
      }
      if (s.t === "circle") put(0, "CIRCLE", 8, layerOf(s), 10, s.at[0], 20, Y(s.at[1]), 30, 0, 40, s.r);
      if (s.t === "text") {
        const al = s.anchor === "middle" ? 1 : s.anchor === "end" ? 2 : 0;
        put(0, "TEXT", 8, "OFORMLENIE", 10, s.at[0], 20, Y(s.at[1]), 30, 0, 40, s.size, 1, enc(s.text), 41, 0.8, 51, 15, 7, "STANDARD");
        if (al) put(72, al, 11, s.at[0], 21, Y(s.at[1]), 31, 0);
      }
    };
    if (sheet.frameOn) {
      const f = V.FRAME;
      const r = [[f.left, f.top], [W - f.right, f.top], [W - f.right, H - f.bottom], [f.left, H - f.bottom], [f.left, f.top]];
      for (let i = 1; i < r.length; i++) line(r[i - 1], r[i], "RAMKA");
    }
    for (const it of sheet.items) { let sh = []; try { sh = V.itemShapes(it); } catch (e) { sh = []; } sh.forEach(emit); }
    put(0, "ENDSEC", 0, "EOF");
    return L.join("\r\n") + "\r\n";
  };
  io.exportDxf = function () {
    const sh = V.sheet();
    io.saveFile(safeName(V.scheme.title + " — " + sh.name) + ".dxf", io.dxfText(sh), "application/dxf", "dxf");
  };

  // Печать всех листов: в окне печати выбрать «Сохранить как PDF»
  io.print = function () {
    const area = document.getElementById("printArea");
    area.innerHTML = V.scheme.sheets.map((sh) => {
      const [W, H] = V.sheetSize(sh);
      return `<div class="pp pp-${sh.orient === "L" ? "L" : "P"}"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm">${V.renderSheet(sh, {})}</svg></div>`;
    }).join("");
    setTimeout(() => window.print(), 50);
  };

  // ---------- спецификация ----------
  io.specRows = function () {
    const st = V.scheme.settings || {};
    const sheetOnly = V.ui && V.ui.specScope === "sheet";
    const sp = V.specView(sheetOnly ? V.sheet().id : null);
    const num = (x) => (x === null || x === undefined ? "" : String(x).replace(".", ","));
    const head = ["Номер детали", "Наименование", "Размеры", "Длина, мм", "Сталь (тип)", "Сталь, мм", "Тип фланца", "Кол-во, шт", "Площадь ед., м²", "Общая площадь, м²", "Примечания"];
    const rows = sp.rows.map((r) => [r.num, r.name, r.size, r.len, st.steel || "", st.mm || "", st.flange || "", r.qty, num(r.unit), num(r.total), r.note || ""]);
    rows.push(["", "Итого", "", "", "", "", "", sp.count, "", num(sp.total), ""]);
    return { head, rows, scope: sheetOnly ? "лист «" + V.sheet().name + "»" : "вся схема" };
  };
  io.specCsv = function () {
    const { head, rows, scope } = io.specRows();
    const q = (v) => { const s = String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const title = [V.scheme.title + " — " + scope];
    const text = "﻿" + [title, head].concat(rows).map((r) => r.map(q).join(";")).join("\r\n");
    io.saveFile(safeName(V.scheme.title) + " — спецификация.csv", text, "text/csv", "csv");
  };
  io.specCopy = async function () {
    const { head, rows } = io.specRows();
    const text = [head].concat(rows).map((r) => r.join("\t")).join("\n");
    try { await navigator.clipboard.writeText(text); io.toast("Таблица скопирована — вставьте в Excel"); }
    catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); io.toast("Таблица скопирована — вставьте в Excel"); } catch (e2) { io.toast("Не удалось скопировать"); }
      ta.remove();
    }
  };

  // ---------- библиотека ----------
  io.exportLibrary = function () {
    const all = Object.values(V.lib).map((t) => { const c = V.prepTpl(t); delete c.builtin; delete c.modified; return c; });
    io.saveFile("Библиотека шаблонов.json", JSON.stringify({ app: "vent-scheme-builder", templates: all }, null, 1), "application/json", "json");
  };
  io.importLibrary = function (done) {
    const inp = document.getElementById("fileIn");
    inp.onchange = async () => {
      const f = inp.files[0];
      inp.value = "";
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        const list = Array.isArray(data) ? data : data.templates;
        if (!Array.isArray(list)) throw new Error("в файле нет списка шаблонов");
        let n = 0;
        for (const t of list) {
          if (!t || !t.id || typeof t.dsl !== "string") continue;
          const cur = V.lib[t.id];
          if (cur && cur.dsl === t.dsl && JSON.stringify(cur.params) === JSON.stringify(t.params)) {
            if (cur.hidden) { V.restoreTemplate(t.id); n++; }
            continue;
          }
          V.putTemplate(t);
          n++;
        }
        io.toast(n ? `Загружено шаблонов: ${n}` : "Новых шаблонов в файле нет");
        if (done) done();
      } catch (e) { io.toast("Не удалось загрузить: " + e.message); }
    };
    inp.click();
  };
})(VSB);
