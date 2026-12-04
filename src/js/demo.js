// Демо-схема: фрагмент ДВ1а, собранный из шаблонов библиотеки. Размеры — пример.
(function (V) {
  // Цепочка: ставит элементы друг за другом по выходному порту
  V.chain = function (sheet, start, dir) {
    let p = start, d = dir;
    const api = {
      add(tplId, opts) {
        const el = V.makeEl(tplId, p[0], p[1], d, opts && opts.el);
        if (opts && opts.params) Object.assign(el.params, opts.params);
        sheet.items.push(el);
        const out = V.geomOf(el).ports.find((x) => x.id === "b");
        if (out) { p = out.p; d = out.dir; }
        return el;
      },
      turn(dir2, params, L) {
        return api.add("elbow", { el: Object.assign({ dir2 }, L ? { L: L, L2: L } : {}), params });
      },
      at() { return p; },
      dir() { return d; },
    };
    return api;
  };

  function leader(sheet, el, dx, dy, extra) {
    const ld = Object.assign({ id: V.uid(), type: "leader", targets: [{ id: el.id, t: 0.5 }], sx: 0, sy: 0, size: 5, text: "", text2: "" }, extra || {});
    const p = V.targetPoint(ld.targets[0]);
    ld.sx = V.round(p[0] + dx, 0.5);
    ld.sy = V.round(p[1] + dy, 0.5);
    sheet.items.push(ld);
    return ld;
  }

  V.demoScheme = function () {
    const s = V.newScheme();
    s.title = "ДВ1а (пример)";
    const sh = s.sheets[0];
    sh.name = "ДВ1а — лист 1";
    sh.orient = "P";
    V.scheme = s; // для геометрии выносок

    sh.items.push(V.makeEl("title", 105, 24, 0, { params: { text: "ДВ1а" } }));

    const P0 = [150, 46];
    const riser = V.makeEl("riser", P0[0], P0[1], 90, { params: { size: "1700x650", len: "1250" } });
    sh.items.push(riser);

    const c = V.chain(sh, P0, 210);
    const e2 = c.add("insert", { params: { mark: "Сигмавент-60-НО", size: "750x650", len: "250" } });
    const e3 = c.add("trans", { params: { size: "1700x650", size2: "1400x400" } });
    const e4 = c.add("insert", { params: { mark: "Гибкая вставка", size: "1400x400", len: "150" } });
    const d1 = c.add("duct", { el: { L: 9 }, params: { size: "1400x400", len: "1250" } });
    const at = d1.x, aty = d1.y;
    const dmp = V.makeEl("damper", 0, 0, 0, { params: { mark: "Сигмавент-120-НЗ(КЛ)", size: "1400x400" } });
    const mid = V.geomOf(d1).shapes[0].pts;
    const cx = (mid[0][0] + mid[1][0]) / 2, cy = (mid[0][1] + mid[1][1]) / 2;
    const half = V.vec(0).map((v, i) => 2 * v + 2 * V.vec(30)[i]);
    dmp.x = V.round(cx - half[0], 0.05); dmp.y = V.round(cy - half[1], 0.05);
    sh.items.push(dmp);
    const d2 = c.add("duct", { params: { size: "1400x400", len: "1250" } });
    const el7 = c.turn(250, { size: "1400x400", angle: "45" });
    const d3 = c.add("duct", { el: { L: 11 }, params: { size: "1400x400", len: "1250" } });
    c.add("duct", { el: { L: 11 }, params: { size: "1400x400", len: "1250" } });
    c.turn(210, { size: "1400x400", angle: "45" });
    c.add("duct", { params: { size: "1400x400", len: "1250" } });
    const el9 = c.turn(315, { size: "1400x400", angle: "90" });
    const d5 = c.add("duct", { el: { L: 11 }, params: { size: "1400x400", len: "1250" } });
    c.add("duct", { el: { L: 11 }, params: { size: "1400x400", len: "1250" } });
    c.add("duct", { el: { L: 11 }, params: { size: "1400x400", len: "1250" } });
    c.turn(0, { size: "1400x400", angle: "45" });
    const d6 = c.add("duct", { el: { L: 7 }, params: { size: "1400x400", len: "650" } });
    const el11 = c.turn(210, { size: "1400x400", angle: "90" }, 3);
    c.add("duct", { params: { size: "1400x400", len: "1250" } });
    c.add("duct", { params: { size: "1400x400", len: "1250" } });
    const tee = c.add("tee", { el: { dir2: 180, L: 10, L2: 4 }, params: { size: "1400x400", size2: "700x400", len: "1250", len2: "150" } });
    const tr2 = c.add("trans", { params: { size: "1400x400", size2: "800x500" } });
    const d8 = c.add("duct", { el: { L: 12 }, params: { size: "800x500", len: "1250" } });
    c.add("duct", { el: { L: 12 }, params: { size: "800x500", len: "1250" } });
    const gap1 = c.add("gap", { el: { L: 12 }, params: { count: "" } });
    const dLast = c.add("duct", { el: { L: 12 }, params: { size: "800x500", len: "1250" } });
    const mk = V.makeEl("marker", c.at()[0] - 6, c.at()[1] + 7, 0, { params: { text: "б" } });
    sh.items.push(mk);

    // ответвление тройника на запад
    const br = V.geomOf(tee).ports.find((p) => p.id === "c");
    const cb = V.chain(sh, br.p, br.dir);
    const b1 = cb.add("duct", { el: { L: 12 }, params: { size: "700x400", len: "1250" } });
    cb.add("duct", { el: { L: 12 }, params: { size: "700x400", len: "1250" } });
    cb.add("gap", { el: { L: 14 } });
    cb.add("duct", { el: { L: 12 }, params: { size: "700x400", len: "1250" } });
    const b5 = cb.add("duct", { el: { L: 12 }, params: { size: "700x400", len: "1250" } });
    const bend = cb.turn(30, { size: "700x400", angle: "90" });
    const b6 = cb.add("duct", { el: { L: 12 }, params: { size: "700x300", len: "1250" } });
    cb.add("duct", { el: { L: 12 }, params: { size: "700x300", len: "1250" } });
    const b7 = cb.add("duct", { el: { L: 7 }, params: { size: "700x300", len: "500" } });
    const dend = cb.add("damper-end", { params: { mark: "Сигмавент-120-НЗ(КЛ)", size: "700x300" } });

    // надписи и выноски: «на кровлю» вручную, номера позиций — автоматически
    leader(sh, riser, -16, -6, { targets: [{ id: riser.id, t: 1 }], text: "на кровлю", size: 4 });
    V._spec = null;
    sh.items.push(...V.autoLeaders(sh));
    sh.items.push(V.makeEl("label", 22, 285, 0, { params: { text: "Размеры и марки — пример, проверьте по проекту", h: "2.5" } }));

    // Лист 2 — альбомный: продолжение «б»
    const sh2 = { id: V.uid(), name: "ДВ1а — лист 2", orient: "L", frame: true, items: [] };
    s.sheets.push(sh2);
    sh2.items.push(V.makeEl("title", 148, 22, 0, { params: { text: "ДВ1а" } }));
    sh2.items.push(V.makeEl("marker", 262, 40, 0, { params: { text: "б" } }));
    const c2 = V.chain(sh2, [258, 44], 210);
    const f1 = c2.add("duct", { params: { size: "800x500", len: "1250" } });
    c2.add("duct", { params: { size: "800x500", len: "1250" } });
    c2.add("duct", { params: { size: "800x500", len: "1250" } });
    c2.add("duct", { params: { size: "800x500", len: "1250" } });
    const t2 = c2.add("trans", { params: { size: "800x500", size2: "700x400" } });
    const f2 = c2.turn(180, { size: "700x400", angle: "45" });
    const g1 = c2.add("duct", { params: { size: "700x400", len: "1250" } });
    c2.add("gap", { el: { L: 14 }, params: { count: "" } });
    c2.add("duct", { params: { size: "700x400", len: "1250" } });
    c2.add("duct", { params: { size: "700x400", len: "1250" } });
    const g4 = c2.add("duct", { el: { L: 8 }, params: { size: "700x400", len: "750" } });
    const end2 = c2.add("damper-end", { params: { mark: "Сигмавент-120-НЗ(КЛ)", size: "700x400" } });
    V._spec = null;
    sh2.items.push(...V.autoLeaders(sh2));
    V.scheme = null;
    V._spec = null;
    return s;
  };
})(VSB);
