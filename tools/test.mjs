// Автопроверка ядра без браузера: демо-схема → спецификация → SVG листов (+ PNG, если есть resvg).
// Запуск: node tools/test.mjs [папка-для-картинок]
import fs from "fs";
import path from "path";
import vm from "vm";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = process.argv[2] || path.join(root, "tools", "out");
fs.mkdirSync(outDir, { recursive: true });

const mem = {};
const ctx = { console, Math, JSON, setTimeout: () => 0, clearTimeout: () => 0, localStorage: { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } } };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ["core.js", "templates.js", "model.js", "render.js", "demo.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, "src", "js", f), "utf8"), ctx, { filename: f });
}
const V = ctx.VSB;
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log("  ✗", msg); } else console.log("  ✓", msg); };

console.log("Шаблоны:");
V.loadLibrary();
for (const t of V.DEFAULT_TEMPLATES) {
  const p = V.parseDSL(t.dsl);
  ok(p.errors.length === 0, `${t.id}: ${p.prims.length} фигур, ${p.ports.length} портов${p.errors.length ? " — " + p.errors.join("; ") : ""}`);
}

console.log("Выражения:");
const env = { L: 10, L2: 4, T: 4, u: [1, 0], v: [0, 1], w: [0, -1] };
const pt = V.point("L*u + 2*v - L2/2*w", env);
ok(Math.abs(pt[0] - 10) < 1e-9 && Math.abs(pt[1] - 4) < 1e-9, `L*u + 2*v - L2/2*w = ${pt}`);
let err = "";
try { V.point("L*u*v", env); } catch (e) { err = e.message; }
ok(err.includes("нельзя"), `ошибка на «L*u*v»: ${err}`);

console.log("Демо-схема:");
V.setScheme(V.demoScheme());
const sp = V.spec();
ok(sp.rows.length > 10, `позиций в спецификации: ${sp.rows.length}, площадь ${sp.total} м²`);
for (const r of sp.rows) console.log(`     ${String(r.num).padStart(2)} ${r.name.padEnd(24)} ${String(r.size).padEnd(26)} ${String(r.len).padStart(5)} x${r.qty} ${r.unit ?? "—"} ${r.total ?? "—"}`);

// стыковка: у звеньев цепочки порты совпадают
const sh = V.scheme.sheets[0];
const ports = V.ports(sh);
const busy = ports.filter((p) => p.busy).length;
ok(busy > 20, `состыкованных портов на листе 1: ${busy} из ${ports.length}`);

// выноски получают номера
const lds = sh.items.filter((i) => i.type === "leader");
const auto = lds.filter((l) => !l.text).map((l) => V.leaderText(l));
ok(auto.every((t) => t !== "?"), `номера выносок: ${auto.join(" ")}`);

// площади по формулам helpeng (сверка с примером заказчика)
const a1 = V.round2(V.AREA.elbow({ size: "600x300", angle: "90" }));
const a2 = V.round2(V.AREA.trans({ size: "600x300", size2: "600x250" }));
const a3 = V.round2(V.AREA.tee({ size: "400x250", size2: "300x200", len: "1250", len2: "450" }));
ok(a1 === 1.17 && a2 === 0.7 && a3 === 2.02, `отвод 1,17 / переход 0,70 / тройник 2,02: ${a1} / ${a2} / ${a3}`);

console.log("Ручные номера:");
{
  const sp0 = V.spec();
  const ducts = V.scheme.sheets[0].items.filter((i) => i.tpl === "duct" && i.params.size === "1400x400" && i.params.len === "1250");
  const tee = V.scheme.sheets[0].items.find((i) => i.tpl === "tee");
  // всем одинаковым звеньям — номер 3, тройнику — 40
  ducts.forEach((d) => (d.pos = "3"));
  tee.pos = "40";
  V._spec = null;
  const sp = V.spec();
  const rowDuct = sp.rows.find((r) => r.manual === "3"), rowTee = sp.rows.find((r) => r.manual === "40");
  ok(rowDuct && rowDuct.qty === ducts.length && sp.byEl.get(ducts[0].id) === 3, `звенья 1400x400 получили №3 (${rowDuct && rowDuct.qty} шт)`);
  ok(rowTee && sp.byEl.get(tee.id) === 40, "тройник получил №40");
  const autos = sp.rows.filter((r) => !r.manual).map((r) => r.num);
  ok(!autos.includes(3) && !autos.includes(40) && autos[0] === 1, "автономера пропускают занятые: " + autos.join(","));
  const nums = sp.rows.map((r) => r.num);
  ok(nums.every((n, i) => i === 0 || (+nums[i - 1] || 0) <= (+n || 0)), "позиции отсортированы по номеру");
  // повтор номера на разных деталях помечается
  const tr = V.scheme.sheets[0].items.find((i) => i.tpl === "trans");
  tr.pos = "40";
  V._spec = null;
  const dup = V.spec().rows.filter((r) => r.num === 40);
  ok(dup.length === 2 && dup.every((r) => r.dup && r.note.includes("номер повторяется")), "одинаковый номер у разных деталей помечен");
  // сброс — вернулись к автонумерации
  for (const sh of V.scheme.sheets) for (const it of sh.items) delete it.pos;
  V._spec = null;
  ok(V.spec().rows.length === sp0.rows.length, "после сброса ручных номеров — как было");
}

console.log("Подсчёт деталей:");
{
  V._spec = null;
  const sp = V.spec();
  const s1 = V.scheme.sheets[0].id, s2 = V.scheme.sheets[1].id;
  const v1 = V.specView(s1), v2 = V.specView(s2);
  ok(v1.count + v2.count === sp.count, `деталей: всего ${sp.count} = лист 1 ${v1.count} + лист 2 ${v2.count}`);
  const byName = V.countByName(V.scheme.sheets[0].items);
  ok(byName.all === v1.count, "разбивка по наименованиям сходится: " + byName.list.slice(0, 4).map(([n, c]) => `${n} ${c}`).join(", "));
}

console.log("Удаление шаблонов:");
{
  const used = V.usage("trans");
  V.deleteTemplate("trans");
  ok(V.lib.trans && V.lib.trans.hidden && !V.visibleTemplates().some((t) => t.id === "trans"), "стандартный «Переход» скрыт из палитры");
  const tr = V.scheme.sheets[0].items.find((i) => i.tpl === "trans");
  ok(V.geomOf(tr).shapes.length > 0 && used > 0, `детали удалённого шаблона на схеме рисуются (${used} шт)`);
  V.restoreTemplate("trans");
  ok(!V.lib.trans.hidden, "шаблон возвращён");
  V.putTemplate({ id: "my-x", name: "Мой", cat: "Мои", dirs: 1, L: 5, params: [], spec: { on: false }, dsl: "line 0 ; L*u duct" });
  V.deleteTemplate("my-x");
  V.purgeTemplate("my-x");
  ok(!V.lib["my-x"], "свой шаблон удалён насовсем");
}

console.log("Выноска к выделенным:");
{
  const sh = V.scheme.sheets[0];
  const pick = sh.items.filter((i) => i.tpl === "duct").slice(0, 3);
  const ld = V.leaderFor(sh, pick);
  ok(ld && ld.targets.length === 3 && isFinite(ld.sx), `выноска к 3 звеньям, полка в (${ld && ld.sx}; ${ld && ld.sy})`);
}

console.log("Ромб на трассе и начало детали:");
{
  const t = V.lib.damper;
  for (const dir of [0, 30]) {
    const el = V.makeEl("damper", 100, 100, dir);
    const g = V.geomOf(el);
    const pa = g.ports.find((p) => p.id === "a").p, pb = g.ports.find((p) => p.id === "b").p;
    const poly = g.shapes.find((s) => s.t === "poly").pts;
    const midA = [(poly[0][0] + poly[1][0]) / 2, (poly[0][1] + poly[1][1]) / 2];
    const midB = [(poly[2][0] + poly[3][0]) / 2, (poly[2][1] + poly[3][1]) / 2];
    ok(V.dist(pa, [100, 100]) < 1e-6 && V.dist(pa, midA) < 1e-6 && V.dist(pb, midB) < 1e-6, `трасса ${dir}°: начало и порт a — середина входной стороны, порт b — середина противоположной`);
  }
  // своё начало детали: точка шаблона становится точкой постановки
  const moved = Object.assign(V.prepTpl(t), { id: "damper-o", origin: "(-2*v + 2*v)/2 + L*u" });
  const el = V.makeElFrom(moved, 50, 50, 0);
  const pb = V.geometry(el, moved).ports.find((p) => p.id === "b").p;
  ok(V.dist(pb, [50, 50]) < 1e-6, "поле «Начало детали» переносит точку постановки (в порт b)");
}

console.log("Длина из шаблона и шаблон из детали:");
{
  const el = V.makeEl("duct", 0, 0, 0);
  ok(el.L === undefined && V.lenOf(el, V.lib.duct) === V.lib.duct.L, "новое звено берёт длину из шаблона (" + V.lib.duct.L + " мм)");
  ok(V.lib["duct-short"] && V.lib["duct-short"].L < V.lib.duct.L, "есть короткое звено «св.фл.» своим шаблоном");
  el.params.size = "300x300"; el.params.len = "650";
  const id = V.templateFromEl(el, "Звено 300x300", 8);
  const nt = V.lib[id];
  ok(nt && nt.name === "Звено 300x300" && nt.L === 8 && nt.params.find((p) => p.k === "size").def === "300x300" && nt.params.find((p) => p.k === "len").def === "650", "«Сохранить как шаблон»: новый шаблон с параметрами детали и своей длиной");
  V.purgeTemplate(id);
}

console.log("Растягиваемое звено (1/3–2/3):");
{
  const t = V.lib["duct-var"];
  const r = V.stretchRange(t);
  ok(t && r && Math.abs(r.min - V.lib.duct.L / 3) < 1e-9 && Math.abs(r.max - (V.lib.duct.L * 2) / 3) < 1e-9, `диапазон от ${r && r.min} до ${r && r.max} мм — треть и две трети звена ${V.lib.duct.L} мм`);
  ok(V.clampStretch(t, 1) === r.min && V.clampStretch(t, 100) === r.max && V.clampStretch(t, 5.3) === 5.5, "длина зажимается в диапазон и прилипает к 0,5 мм");
  ok(V.stretchRange(V.lib.duct) === null && V.clampStretch(V.lib.duct, 3) === 3, "обычное звено не тянется");
  const el = V.makeEl("duct-var", 0, 0, 0);
  el.L = V.clampStretch(t, 5);
  const pb = V.geometry(el, t).ports.find((p) => p.id === "b").p;
  ok(Math.abs(pb[0] - 5) < 1e-9 && Math.abs(pb[1]) < 1e-9, "порт «b» стоит на конце протянутого звена (5 мм)");
  const id = V.templateFromEl(el, "Короткое 300x300", 6);
  ok(V.lib[id] && V.lib[id].stretch && V.lib[id].L === 6, "шаблон из такого звена тоже тянется");
  V.purgeTemplate(id);
  const L0 = V.lib.duct.L;
  V.lib.duct.L = 15;
  ok(V.stretchRange(t).max === 10, "диапазон следует за длиной стандартного звена (15 мм → до 10 мм)");
  V.lib.duct.L = L0;
}

console.log("Режимы спецификации:");
{
  V._spec = null;
  const sh = V.scheme.sheets[0];
  const ext = V.specView(null, "ext"), std = V.specView(null, "std");
  ok(V.specMode() === "std", "по умолчанию — стандартный расчёт");
  ok(std.count === ext.count && std.missing.length === 0, `пример: у всех деталей выноски — стандартный ${std.count} = расширенный ${ext.count}`);
  // выноска «10шт» на звеньях с разрывом считает 10, даже если нарисовано меньше
  const ld = sh.items.find((i) => i.type === "leader" && !i.text && i.targets.length >= 2);
  const num = V.spec().byEl.get(ld.targets[0].id);
  const before = std.rows.find((r) => r.num === num).qty;
  const save2 = ld.text2;
  ld.text2 = "10шт";
  V._spec = null;
  const after = V.specView(null, "std").rows.find((r) => r.num === num).qty;
  ok(after === before - ld.targets.length + 10, `«10шт» на выноске: позиция ${num} — ${before} → ${after} шт`);
  ld.text2 = save2;
  // деталь без выноски в стандартном расчёте не учтена и попадает в список «без выноски»
  const lone = sh.items.find((i) => i.type === "leader" && !i.text && i.targets.length === 1);
  sh.items.splice(sh.items.indexOf(lone), 1);
  V._spec = null;
  const std2 = V.specView(null, "std");
  ok(std2.missing.length === 1 && std2.count === std.count - 1, `деталь без выноски: не учтена (${std2.count} шт), в списке «без выноски»: ${std2.missing.length}`);
  // «выноски каждой детали»: ставится только недостающая
  const add = V.leadersEach(std2.missing);
  ok(add.length === 1 && add[0].leader.targets[0].id === std2.missing[0].id, "«Выноски ко всем таким деталям» добавляют только недостающие");
  sh.items.push(add[0].leader);
  V._spec = null;
  ok(V.specView(null, "std").count === std.count, "после этого стандартный расчёт снова полный");
  // каждой одинаковой детали — своя выноска с одним номером
  const sameDucts = V.scheme.sheets.flatMap((s) => s.items).filter((i) => i.tpl === "duct" && i.params.size === "1400x400");
  for (const s2 of V.scheme.sheets) s2.items = s2.items.filter((i) => !(i.type === "leader" && i.targets.some((t) => sameDucts.some((d) => d.id === t.id))));
  V._spec = null;
  const each = V.leadersEach(sameDucts);
  const nums = new Set(each.map((a) => V.leaderText(a.leader)));
  ok(each.length === sameDucts.length && nums.size === 1, `одинаковым звеньям — по своей выноске (${each.length} шт) с одним номером ${[...nums][0]}`);
  for (const a of each) a.sheet.items.push(a.leader);
  V._spec = null;
}

console.log("Пожелания v0.6:");
{
  // стояк, короткая вставка и клапан на конце ветки — по умолчанию в «Удалённых», но схемы с ними рисуются
  const off = ["riser", "insert", "damper-end"];
  ok(off.every((id) => V.lib[id] && V.lib[id].hidden) && !V.visibleTemplates().some((t) => off.includes(t.id)), "стояк, короткая вставка и клапан на конце убраны из палитры");
  ok(V.usage("insert") > 0 && V.sheetSvgDoc(V.scheme.sheets[0]).length > 1000, `пример ДВ1а с ними по-прежнему рисуется (вставок на схеме: ${V.usage("insert")})`);
  V.restoreTemplate("riser");
  V.loadLibrary();
  ok(!V.lib.riser.hidden, "возвращённый шаблон после перезагрузки остаётся в палитре");
  V.deleteTemplate("riser");

  // сечение конца: у перехода выход — size2, у тройника ответвление — size2
  const tr = V.makeEl("trans", 0, 0, 0, { params: { size: "900x500", size2: "600x300", len: "350" } });
  const tee = V.makeEl("tee", 0, 0, 0, { params: { size: "900x500", size2: "400x200", len: "1250", len2: "100" } });
  ok(V.portSize(tr, "a") === "900x500" && V.portSize(tr, "b") === "600x300", "переход: вход 900x500, выход 600x300");
  ok(V.portSize(tee, "b") === "900x500" && V.portSize(tee, "c") === "400x200", "тройник: проход 900x500, ответвление 400x200");
  const nd = V.makeEl("duct", 0, 0, 0);
  ok(V.inheritSize(nd, V.portSize(tr, "b")) && nd.params.size === "600x300", "звено, приставленное к выходу перехода, получает 600x300");
  const nt = V.makeEl("trans", 0, 0, 0);
  V.inheritSize(nt, "900x500");
  ok(nt.params.size === "900x500" && nt.params.size2 === V.lib.trans.params.find((p) => p.k === "size2").def, "у перехода наследуется вход, выход остаётся из шаблона");
  ok(!V.inheritSize(V.makeEl("label", 0, 0, 0), "900x500"), "надписи сечение не передаётся");

  // пунктирная связь: любая длина, стыкуется концами
  const dots = V.lib.dots, rd = V.stretchRange(dots);
  ok(rd && rd.abs && rd.min === 0.5 && rd.max === Infinity && V.clampStretch(dots, 137) === 137 && V.clampStretch(dots, 0) === 0.5, "пунктир тянется от 0,5 мм без верхней границы");
  ok(V.geomOf(Object.assign(V.makeEl("dots", 0, 0, 0), { L: 33 })).ports.length === 2, "у пунктира два конца для стыковки");
  ok(V.lib.dots.free === true && !V.lib.duct.free, "у пунктира произвольный угол, у звена — привязка к 15°");

  // количество у детали: типовое звено за 13
  V._spec = null;
  const sh = V.scheme.sheets[0];
  const ext0 = V.specView(null, "ext").count, std0 = V.specView(null, "std").count;
  const one = sh.items.find((i) => i.type === "leader" && !i.text && !i.text2 && i.targets.length === 1 && V.findItem(i.targets[0].id).tpl === "duct");
  const el = V.findItem(one.targets[0].id);
  el.qty = 13;
  V._spec = null;
  const ext1 = V.specView(null, "ext").count, std1 = V.specView(null, "std").count;
  ok(ext1 === ext0 + 12 && std1 === std0 + 12, `деталь «×13»: расширенный ${ext0} → ${ext1}, стандартный ${std0} → ${std1}`);
  ok(V.leaderText2(one) === "13шт" && V.leaderGeom(one).texts.length === 2, "на её выноске сама появилась вторая строка «13шт»");
  ok(V.countByName([el]).all === 13, "подсчёт деталей учитывает количество");
  one.text2 = "15шт";
  V._spec = null;
  ok(V.specView(null, "std").count === std0 + 14, "своя надпись «15шт» на выноске главнее количества");
  one.text2 = "";
  delete el.qty;
  V._spec = null;
  ok(V.specView(null, "std").count === std0 && V.leaderText2(one) === "", "без количества — как раньше");
}

console.log("Отрисовка:");
let resvg = null;
try { resvg = createRequire(path.join(process.env.RESVG_DIR || root, "x.js"))("@resvg/resvg-js"); } catch (e) { /* без PNG */ }
V.scheme.sheets.forEach((s, i) => {
  const svg = V.sheetSvgDoc(s);
  fs.writeFileSync(path.join(outDir, `sheet${i + 1}.svg`), svg);
  ok(svg.length > 1000 && !svg.includes("NaN"), `лист ${i + 1} (${s.orient === "L" ? "альбомный" : "книжный"}): SVG ${svg.length} байт, без NaN`);
  if (resvg) {
    const png = new resvg.Resvg(svg, { fitTo: { mode: "width", value: s.orient === "L" ? 1600 : 1130 }, font: { loadSystemFonts: true, defaultFontFamily: "Arial" } }).render().asPng();
    fs.writeFileSync(path.join(outDir, `sheet${i + 1}.png`), png);
  }
});

// иконки палитры
for (const t of Object.values(V.lib)) {
  const icon = V.templateIcon(t, 40, 28);
  if (icon.includes("NaN")) ok(false, `иконка ${t.id} с NaN`);
}
ok(true, "иконки палитры без NaN");

console.log(fails ? `\nОШИБОК: ${fails}` : "\nВсё в порядке");
process.exit(fails ? 1 : 0);
