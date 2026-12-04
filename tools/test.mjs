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
