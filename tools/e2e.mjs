// Сквозная проверка интерфейса в Chrome/Edge без окна (headless).
// Запуск: PUPPETEER_DIR=<папка с node_modules/puppeteer-core> node tools/e2e.mjs [папка-для-скриншотов]
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath, pathToFileURL } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = process.argv[2] || path.join(root, "tools", "out");
fs.mkdirSync(outDir, { recursive: true });
const puppeteer = createRequire(path.join(process.env.PUPPETEER_DIR || root, "x.js"))("puppeteer-core");
const exe = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "  ✓" : "  ✗", m); };

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--window-size=1500,950"] });
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 950 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const file = pathToFileURL(path.join(root, "dist", "Конструктор схем вентиляции.html")).href;
await page.goto(file);
await page.evaluate(() => localStorage.clear());
await page.goto(file);
await new Promise((r) => setTimeout(r, 400));
const shot = (n) => page.screenshot({ path: path.join(outDir, n + ".png") });
await shot("01-start");

const count = () => page.evaluate(() => VSB.sheet().items.length);
ok(errors.length === 0, "загрузка без ошибок" + (errors.length ? ": " + errors.join(" | ") : ""));
ok((await count()) > 40, "открыт пример ДВ1а: элементов на листе " + (await count()));

// мм листа → пиксели экрана
const at = (x, y) => page.evaluate((x, y) => {
  const svg = document.getElementById("cv");
  const p = svg.createSVGPoint(); p.x = x; p.y = y;
  const r = p.matrixTransform(svg.getScreenCTM());
  return [r.x, r.y];
}, x, y);
const click = async (x, y) => { const [cx, cy] = await at(x, y); await page.mouse.move(cx, cy); await page.mouse.click(cx, cy); };
const move = async (x, y) => { const [cx, cy] = await at(x, y); await page.mouse.move(cx, cy, { steps: 4 }); };

// новый лист, альбомный
await page.click("#bAddSheet");
await page.click('input[name="orient"][value="L"]');
const orient = await page.evaluate(() => [VSB.sheet().orient, document.getElementById("cv").getAttribute("viewBox")]);
ok(orient[0] === "L", "новый лист — альбомная ориентация, viewBox " + orient[1]);

// трасса: три звена цепочкой
await page.click('[data-tpl="duct"]');
await click(60, 100);
await move(72, 100);
await click(72, 100);
await move(84, 100);
await click(84, 100);
await move(90, 89.6); // поворот на 60° — звено под углом
await click(90, 89.6);
await page.keyboard.press("Escape");
let items = await page.evaluate(() => VSB.sheet().items.map((i) => ({ tpl: i.tpl, x: i.x, y: i.y, dir: i.dir, L: i.L })));
const tplL = await page.evaluate(() => VSB.lib.duct.L);
ok(items.length === 3 && items.every((i) => i.tpl === "duct" && i.L === undefined), "цепочка из 3 звеньев, длина у всех из шаблона: " + JSON.stringify(items.map((i) => [i.x, i.y, i.dir])));
ok(Math.abs(items[1].x - (items[0].x + tplL)) < 0.01 && items[2].dir === 60, "второе звено стыкуется с концом первого, третье повёрнуто мышью на 60°, длина не меняется");

// отвод в свободный конец первого звена (в начало цепочки) и направление ветки
await page.click('[data-tpl="elbow"]');
await move(60.4, 100.3);
const snapped = await page.evaluate(() => !!VSB.ui.snapPort);
ok(snapped, "отвод прилипает к свободному порту");
await click(60.4, 100.3);
await move(57, 108);
await click(57, 108);
await page.keyboard.press("Escape");
items = await page.evaluate(() => VSB.sheet().items.filter((i) => i.tpl === "elbow").map((i) => [i.x, i.y, i.dir, i.dir2]));
ok(items.length === 1 && items[0][0] === 60 && items[0][1] === 100, "отвод встал в начало трассы: " + JSON.stringify(items));

// выноска к первому звену
await page.click('[data-tool="leader"]');
await click(66, 100);
await click(70, 85);
const ld = await page.evaluate(() => { const l = VSB.sheet().items.find((i) => i.type === "leader"); return l ? [VSB.leaderText(l), l.targets.length] : null; });
ok(ld && ld[0] !== "?" && ld[1] === 1, "выноска получила номер позиции: " + JSON.stringify(ld));
await shot("02-drawn");

// правка сечения в свойствах → спецификация
await page.click('[data-tool="select"]');
await click(78, 100);
await page.waitForSelector('#props input[data-param="size"]');
await page.$eval('#props input[data-param="size"]', (el) => { el.value = "500x400"; el.dispatchEvent(new Event("change", { bubbles: true })); });
const rows = await page.evaluate(() => VSB.spec().rows.filter((r) => r.size === "500x400").length);
ok(rows === 1, "новое сечение появилось в спецификации");

// отмена и возврат
const before = await count();
await page.keyboard.down("Control"); await page.keyboard.press("z"); await page.keyboard.up("Control");
const restored = await page.evaluate(() => VSB.spec().rows.filter((r) => r.size === "500x400").length);
ok(restored === 0 && (await count()) === before, "Ctrl+Z отменяет правку сечения");

// перетаскивание звена с прилипанием
await click(78, 100);
const [sx, sy] = await at(78, 100);
const [tx, ty] = await at(78, 120);
await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(tx, ty, { steps: 6 }); await page.mouse.up();
const moved = await page.evaluate(() => VSB.findItem([...VSB.ui.sel][0]).y);
ok(Math.abs(moved - 120) < 1, "звено перетаскивается: y=" + moved);

// DXF и CSV-строки строятся
const dxf = await page.evaluate(() => VSB.io.dxfText(VSB.scheme.sheets[0]));
ok(dxf.includes("ENTITIES") && dxf.includes("\\U+0414") && dxf.trim().endsWith("EOF"), "DXF собирается, кириллица закодирована (" + Math.round(dxf.length / 1024) + " КБ)");

// редактор шаблонов
await page.click("#bTpl");
await page.click('#tlItems [data-id="trans"]');
await page.waitForSelector("#tlPrev svg");
const prevOk = await page.evaluate(() => document.querySelectorAll("#tlPrev svg polygon").length >= 3);
ok(prevOk, "предпросмотр шаблона «Переход» в трёх направлениях");
await page.$eval('#tlForm textarea[data-f="dsl"]', (el) => { el.value += "\nfoo 1 2"; el.dispatchEvent(new Event("input", { bubbles: true })); });
const err = await page.$eval("#tlErrs", (el) => el.textContent);
ok(err.includes("неизвестная команда"), "ошибка в геометрии подсвечивается: " + err);
await shot("03-tpl-editor");
await page.click("#tlNew");
await page.$eval('#tlForm input[data-f="name"]', (el) => { el.value = "Решётка"; el.dispatchEvent(new Event("input", { bubbles: true })); });
await page.$eval('#tlForm textarea[data-f="dsl"]', (el) => { el.value = "line 0 ; L*u duct\ntick 0\nline L*u-2*v ; L*u+2*v duct\nport a 0 -u"; el.dispatchEvent(new Event("input", { bubbles: true })); });
await page.click('[data-tact="save"]');
const newTpl = await page.evaluate(() => Object.values(VSB.lib).find((t) => t.name === "Решётка"));
ok(!!newTpl, "новый шаблон сохранён в библиотеку: " + (newTpl && newTpl.id));
// своему шаблону можно включить «длина тянется мышью» и задать доли
await page.click('#tlForm input[data-f="stretch.on"]');
await page.waitForSelector('#tlForm input[data-f="stretch.max"]');
await page.click('#tlForm input[data-f="stretch.max"]', { clickCount: 3 });
await page.keyboard.type("1/2");
const stNote = await page.$eval("#tlForm .stretch-row .note", (el) => el.textContent);
await page.click('[data-tact="save"]');
const stSaved = await page.evaluate((id) => VSB.lib[id].stretch, newTpl && newTpl.id);
ok(stSaved && stSaved.ref === "duct" && Math.abs(stSaved.min - 1 / 3) < 1e-9 && stSaved.max === 0.5 && stNote.includes("от 4 до 6 мм"), "в редакторе шаблонов включается растягивание: " + JSON.stringify(stSaved) + " · " + stNote);
await page.click("#tlClose");
const inPal = await page.evaluate((id) => !!document.querySelector(`[data-tpl="${id}"]`), newTpl && newTpl.id);
ok(inPal, "новый шаблон появился в палитре");

// сохранение в файл и повторное открытие (тот же JSON, что пишет «Сохранить»)
const round = await page.evaluate(() => {
  const json = VSB.io.schemeJson();
  const n0 = VSB.scheme.sheets.map((s) => s.items.length).join(",");
  VSB.setScheme(VSB.newScheme());
  VSB.io.loadSchemeText(json);
  return [n0, VSB.scheme.sheets.map((s) => s.items.length).join(","), JSON.parse(json).templates ? Object.keys(JSON.parse(json).templates).length : 0];
});
ok(round[0] === round[1] && round[2] > 5, `схема сохраняется и открывается: листы ${round[1]}, шаблонов внутри файла ${round[2]}`);

// автоматические выноски на листе 3
await page.click('[data-sheet="2"]');
await page.keyboard.press("Escape");
const ldBefore = await page.evaluate(() => VSB.sheet().items.filter((i) => i.type === "leader").length);
await page.click('#props [data-act="autoLd"]');
const ldAfter = await page.evaluate(() => VSB.sheet().items.filter((i) => i.type === "leader").length);
ok(ldAfter > ldBefore, `кнопка «Выноски ко всем деталям»: было ${ldBefore}, стало ${ldAfter}`);

// шаблон из выделенного
await page.keyboard.down("Control"); await page.keyboard.press("a"); await page.keyboard.up("Control");
await page.click('#props [data-act="mkTpl"]');
const fromSel = await page.$eval('#tlForm textarea[data-f="dsl"]', (el) => el.value.split("\n").filter((l) => /^(line|port)/.test(l)).length);
ok(fromSel > 3, "«Шаблон из выделенного» собрал геометрию и порты: строк " + fromSel);
await page.click("#tlClose");

// печать: листы готовятся с правильной ориентацией
const pr = await page.evaluate(() => { window.print = () => {}; VSB.io.print(); return [...document.querySelectorAll("#printArea .pp")].map((d) => d.className); });
ok(pr.length === 3 && pr[1].includes("pp-L") && pr[0].includes("pp-P"), "печать: " + pr.join(" | "));

// PNG строится из SVG
const png = await page.evaluate(() => new Promise((res) => {
  const sh = VSB.sheet();
  const img = new Image();
  img.onload = () => { const c = document.createElement("canvas"); c.width = 300; c.height = 210; c.getContext("2d").drawImage(img, 0, 0, 300, 210); res(c.toDataURL().length); };
  img.onerror = () => res(0);
  img.src = URL.createObjectURL(new Blob([VSB.sheetSvgDoc(sh)], { type: "image/svg+xml" }));
}));
ok(png > 1000, "PNG из листа строится");

page.on("dialog", (d) => d.accept());

// 1) удаление шаблона: правая кнопка в палитре → «Удалить из палитры»
await page.click('[data-sheet="0"]');
await page.keyboard.press("Escape");
const transUsed = await page.evaluate(() => VSB.usage("trans"));
await page.click('#palList [data-tpl="trans"]', { button: "right" });
await page.click('.ctx [data-c="del"]');
const delState = await page.evaluate(() => [!!document.querySelector('#palList [data-tpl="trans"]'), VSB.lib.trans.hidden, VSB.usage("trans")]);
ok(!delState[0] && delState[1] && delState[2] === transUsed && transUsed > 0, `«Переход» убран из палитры, детали на схеме остались (${delState[2]} шт)`);
await page.click("#bTpl");
const hidList = await page.$$eval("#tlItems .tl-item.hid", (b) => b.map((x) => x.textContent));
ok(hidList.some((t) => t.includes("Переход")), "в редакторе шаблонов он в разделе «Удалённые»");
await page.click('#tlItems .tl-item.hid[data-id="trans"]');
await page.click('[data-tact="restore"]');
await page.click("#tlClose");
ok(await page.evaluate(() => !!document.querySelector('#palList [data-tpl="trans"]')), "«Вернуть в палитру» — шаблон снова в палитре");

// 2) номера: выделить два звена и задать номер 25 только им
const pickIds = await page.evaluate(() => VSB.sheet().items.filter((i) => i.tpl === "duct" && i.params.size === "800x500").slice(0, 2).map((i) => i.id));
await page.evaluate((ids) => { VSB.ui.sel = new Set(ids); VSB.editorApi.redraw(); VSB.editorApi.refreshAll(); }, pickIds);
await page.waitForSelector("#props input[data-pos]");
await page.$eval("#posAll", (c) => { c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); });
await page.$eval("#props input[data-pos]", (el) => { el.value = "25"; el.dispatchEvent(new Event("change", { bubbles: true })); });
const num25 = await page.evaluate((ids) => { const sp = VSB.spec(); const r = sp.rows.find((x) => x.num === 25); return [r && r.qty, ids.map((id) => sp.byEl.get(id))]; }, pickIds);
ok(num25[0] === 2 && num25[1].every((n) => n === 25), "двум выделенным звеньям присвоен №25: " + JSON.stringify(num25));
const oldLeaderTexts = await page.evaluate((ids) => VSB.sheet().items.filter((l) => l.type === "leader" && l.targets.some((t) => ids.includes(t.id))).map((l) => VSB.leaderText(l)), pickIds);
ok(oldLeaderTexts.length > 0 && oldLeaderTexts.some((t) => t.includes("25")), "старые выноски этих звеньев показывают новый номер: " + oldLeaderTexts.join(" | "));
await page.evaluate((ids) => { VSB.ui.sel = new Set(ids); VSB.editorApi.refreshAll(); }, pickIds);
await page.click('#props [data-act="ldSel"]');
const newLd = await page.evaluate(() => { const l = VSB.findItem([...VSB.ui.sel][0]); return l && l.type === "leader" ? [VSB.leaderText(l), VSB.leaderText2(l), l.targets.length] : null; });
ok(newLd && newLd[0] === "25" && newLd[1] === "2шт" && newLd[2] === 2, "«Выноска к выделенным»: " + JSON.stringify(newLd));
// номер через выноску: выбрать выноску и вписать номер — меняются её детали
await page.$eval("#props input[data-pos]", (el) => { el.value = "26"; el.dispatchEvent(new Event("change", { bubbles: true })); });
const via = await page.evaluate((ids) => ids.map((id) => VSB.spec().byEl.get(id)), pickIds);
ok(via.every((n) => n === 26), "номер, вписанный в выноске, записался в её детали: " + via.join(","));

// 3) подсчёт деталей
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
const counts = await page.evaluate(() => [VSB.specView(null).count, VSB.specView(VSB.sheet().id).count, document.querySelector("#props").textContent.replace(/s+/g, " ")]);
ok(counts[2].includes(`во всей схеме ${counts[0]} шт`) && counts[2].includes(`на этом листе ${counts[1]} шт`), `подсчёт в панели: схема ${counts[0]}, лист ${counts[1]}`);
await page.click("#specToggle");
const titleAll = await page.$eval("#specTitle", (e) => e.textContent);
await page.select("#specScope", "sheet");
const titleSheet = await page.$eval("#specTitle", (e) => e.textContent);
const chips = await page.$$eval("#specBody .chips span", (s) => s.length);
ok(titleAll.includes(`${counts[0]} дет.`) && titleSheet.includes(`${counts[1]} дет.`) && chips > 2, `спецификация: «${titleAll}» → по листу «${titleSheet}», разбивка ${chips - 1} видов`);
await page.select("#specScope", "");

// 4) каждой одинаковой детали — своя выноска (галочка «и всем таким же»)
await page.click('[data-sheet="0"]');
await page.keyboard.press("Escape");
const sameIds = await page.evaluate(() => {
  const ids = VSB.scheme.sheets.flatMap((s) => s.items).filter((i) => i.tpl === "duct" && i.params.size === "1400x400").map((i) => i.id);
  for (const s of VSB.scheme.sheets) s.items = s.items.filter((i) => !(i.type === "leader" && i.targets.some((t) => ids.includes(t.id))));
  VSB.changed();
  VSB.ui.sel = new Set([ids[0]]);
  VSB.editorApi.refreshAll();
  return ids;
});
await page.waitForSelector("#posAll");
await page.$eval("#posAll", (c) => { c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); });
const btnTxt = await page.$eval("#ldBtn", (b) => b.textContent);
await page.click("#ldBtn");
const each = await page.evaluate((ids) => {
  const lds = VSB.scheme.sheets.flatMap((s) => s.items).filter((l) => l.type === "leader" && l.targets.some((t) => ids.includes(t.id)));
  return [lds.length, lds.every((l) => l.targets.length === 1), [...new Set(lds.map((l) => VSB.leaderText(l)))]];
}, sameIds);
ok(each[0] === sameIds.length && each[1] && each[2].length === 1, `«${btnTxt}»: ${each[0]} выносок по одной детали, номер ${each[2]}`);

// 5) режимы спецификации
await page.keyboard.press("Escape");
const modeStd = await page.evaluate(() => [VSB.specMode(), VSB.specView(null).count]);
await page.select("#specMode", "ext");
const modeExt = await page.evaluate(() => [VSB.specMode(), VSB.scheme.settings.specMode]);
ok(modeStd[0] === "std" && modeExt[0] === "ext", `режим по умолчанию «Стандартный», переключается на «Расширенный»`);
await page.select("#specMode", "std");
await page.evaluate(() => { const sh = VSB.sheet(); const l = sh.items.find((i) => i.type === "leader" && !i.text && i.targets.length === 1); sh.items.splice(sh.items.indexOf(l), 1); VSB.changed(); });
const missTxt = await page.$eval("#specBody", (b) => (b.querySelector(".miss") || {}).textContent || "");
ok(/Без номерной выноски: 1 дет/.test(missTxt), "стандартный расчёт показывает деталь без выноски");
await page.click('#specBody [data-sact="ldMiss"]');
const missAfter = await page.evaluate(() => VSB.specView(null).missing.length);
ok(missAfter === 0 && (await page.evaluate(() => VSB.specView(null).count)) === modeStd[1], "«Поставить им выноски» — расчёт снова полный");

// 6) «Сохранить как шаблон» из правой панели
const ductId = await page.evaluate(() => { const d = VSB.sheet().items.find((i) => i.tpl === "duct"); VSB.ui.sel = new Set([d.id]); VSB.editorApi.refreshAll(); return d.id; });
await page.$eval('#props input[data-param="size"]', (el) => { el.value = "300x300"; el.dispatchEvent(new Event("change", { bubbles: true })); });
await page.click('#props [data-act="asTpl"]');
await page.$eval("#asTplName", (el) => { el.value = "Звено 300x300"; });
await page.$eval("#asTplL", (el) => { el.value = "10"; });
await page.click('#props [data-act="asTplGo"]');
const saved = await page.evaluate((id) => { const t = Object.values(VSB.lib).find((x) => x.name === "Звено 300x300"); const el = VSB.findItem(id); return t ? [t.id, t.L, t.params.find((p) => p.k === "size").def, el.tpl === t.id, !!document.querySelector(`#palList [data-tpl="${t.id}"]`)] : null; }, ductId);
ok(saved && saved[1] === 10 && saved[2] === "300x300" && saved[3] && saved[4], "«Сохранить как шаблон»: " + JSON.stringify(saved));

// 7) начало детали в редакторе шаблонов: щелчок по серой точке
await page.click("#bTpl");
await page.click('#tlItems [data-id="damper"]');
await page.waitForSelector("#tlPrev circle.cand");
const org0 = await page.$eval("#tlOrigin", (el) => el.value);
const cand = await page.$$("#tlPrev circle.cand");
await cand[Math.min(3, cand.length - 1)].click();
const org1 = await page.$eval("#tlOrigin", (el) => el.value);
ok(cand.length > 4 && org0 === "0" && org1 !== "0", `начало детали выбирается щелчком: «${org0}» → «${org1}» (точек на эскизе: ${cand.length})`);
await page.click("#tlClose");

// 8) рамки на листе нет (включается в настройках листа)
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
const frame0 = await page.evaluate(() => document.querySelectorAll('#lStatic rect[stroke="#000"]').length);
await page.select('#props select[data-sheetset="frameOn"]', "1");
const frame1 = await page.evaluate(() => document.querySelectorAll('#lStatic rect[stroke="#000"]').length);
await page.select('#props select[data-sheetset="frameOn"]', "0");
ok(frame0 === 0 && frame1 === 1, "рамки по умолчанию нет, включается в настройках листа");

// 9) временные значения постановки: выбрал шаблон → поменял сечение справа → натыкал → шаблон не изменился
await page.click('[data-sheet="2"]');
await page.keyboard.press("Escape");
await page.click('#palList [data-tpl="duct"]');
await page.waitForSelector('#props input[data-pp="size"]');
const ppDef = await page.$eval('#props input[data-pp="size"]', (el) => el.value);
await page.click('#props input[data-pp="size"]', { clickCount: 3 });
await page.keyboard.type("300x300");
const badge = await page.$eval("#ppBadge", (b) => b.textContent);
const before9 = await page.evaluate(() => VSB.sheet().items.length);
await click(40, 150); await move(52, 150); await click(52, 150); await move(64, 150); await click(64, 150);
await page.keyboard.press("Escape");
const placed = await page.evaluate((n) => VSB.sheet().items.slice(n).map((i) => i.params.size), before9);
const tplDef = await page.evaluate(() => VSB.lib.duct.params.find((p) => p.k === "size").def);
ok(ppDef === "600x300" && badge === "свои значения" && placed.length === 2 && placed.every((s) => s === "300x300") && tplDef === "600x300",
  `временное сечение: справа «${ppDef}» → 300x300, поставлено ${placed.length} звена 300x300, шаблон остался ${tplDef}`);
// повторный щелчок по шаблону — снова стандартное сечение
await page.click('#palList [data-tpl="duct"]');
await page.click('#palList [data-tpl="duct"]');
const ppBack = await page.$eval('#props input[data-pp="size"]', (el) => el.value);
const before10 = await page.evaluate(() => VSB.sheet().items.length);
await click(40, 170); await move(52, 170); await click(52, 170);
await page.keyboard.press("Escape");
const placed2 = await page.evaluate((n) => VSB.sheet().items.slice(n).map((i) => i.params.size), before10);
ok(ppBack === "600x300" && placed2.length === 1 && placed2[0] === "600x300", "щелчок по шаблону в палитре вернул стандартное сечение 600x300");
// временные значения можно сохранить новым шаблоном
await page.click('#palList [data-tpl="duct"]');
await page.click('#props input[data-pp="size"]', { clickCount: 3 });
await page.keyboard.type("250x250");
await page.click('#props [data-act="ppSave"]');
await page.$eval("#ppSaveName", (el) => { el.value = "Звено 250x250"; });
await page.click('#props [data-act="ppSaveGo"]');
const ns = await page.evaluate(() => { const t = Object.values(VSB.lib).find((x) => x.name === "Звено 250x250"); return t ? [VSB.ui.tool, VSB.ui.tpl === t.id, t.params.find((p) => p.k === "size").def, VSB.lib.duct.params.find((p) => p.k === "size").def] : null; });
ok(ns && ns[0] === "place" && ns[1] && ns[2] === "250x250" && ns[3] === "600x300", "временные значения сохранены новым шаблоном и он выбран: " + JSON.stringify(ns));
await page.keyboard.press("Escape");

// 10) растягиваемое звено: длина от мыши в пределах 1/3–2/3 стандартного (12 мм → 4…8 мм)
await page.keyboard.press("Escape");
await page.click('#palList [data-tpl="duct-var"]');
const svNote = await page.$eval("#props", (b) => b.textContent);
const beforeS = await page.evaluate(() => VSB.sheet().items.length);
await click(40, 190);
await move(60, 190); await click(60, 190);   // далеко — упирается в 2/3 (8 мм)
await move(50.5, 190); await click(50.5, 190); // 2,5 мм — не короче 1/3 (4 мм)
await move(57, 190); await click(57, 190);   // 5 мм — как протянули
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
const sLens = await page.evaluate((n) => VSB.sheet().items.slice(n).map((i) => [i.tpl, i.L, Math.round(i.x * 10) / 10]), beforeS);
ok(svNote.includes("от 4 до 8 мм") && sLens.length === 3 && sLens.every((x) => x[0] === "duct-var") && sLens.map((x) => x[1]).join() === "8,4,5" && sLens[1][2] === 48 && sLens[2][2] === 52,
  "звено тянется мышью от 4 до 8 мм, цепочка стыкуется: " + JSON.stringify(sLens));
// выделить последнее звено, потянуть оранжевый квадрат, затем кнопки долей и поле длины
await click(54.5, 190);
await page.waitForSelector('#cv [data-handle="end"]');
const hb = await page.$eval('#cv [data-handle="end"]', (h) => { const r = h.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
const [tx7] = await at(59, 190);
await page.mouse.move(hb[0], hb[1]); await page.mouse.down(); await page.mouse.move(tx7, hb[1], { steps: 6 }); await page.mouse.up();
const afterHandle = await page.evaluate(() => VSB.findItem([...VSB.ui.sel][0]).L);
await page.click('#props button[data-len="6"]');
const afterHalf = await page.evaluate(() => VSB.findItem([...VSB.ui.sel][0]).L);
await page.click('#props input[data-el="L"]', { clickCount: 3 });
await page.keyboard.type("20");
await page.keyboard.press("Tab");
const afterField = await page.evaluate(() => VSB.findItem([...VSB.ui.sel][0]).L);
const fieldShown = await page.$eval('#props input[data-el="L"]', (el) => el.value);
ok(afterHandle === 7 && afterHalf === 6 && afterField === 8 && fieldShown === "8", `ручка → ${afterHandle} мм, кнопка 1/2 → ${afterHalf} мм, ввод 20 → ${afterField} мм (не длиннее 2/3)`);
await shot("05-stretch");
await page.keyboard.press("Escape");

// 11) пожелания v0.6 — на чистом листе
await page.keyboard.press("Escape");
await page.click("#bAddSheet");
const palIds = await page.$$eval("#palList [data-tpl]", (bs) => bs.map((b) => b.dataset.tpl));
ok(!palIds.includes("riser") && !palIds.includes("insert") && !palIds.includes("damper-end") && palIds.includes("damper"), "в палитре нет стояка, короткой вставки и клапана на конце ветки");
// звено 900x500
await page.click('#palList [data-tpl="duct"]');
await page.click('#props input[data-pp="size"]', { clickCount: 3 });
await page.keyboard.type("900x500");
await click(40, 100); await move(52, 100); await click(52, 100);
await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
const items11 = () => page.evaluate(() => VSB.sheet().items.map((i) => ({ id: i.id, tpl: i.tpl, size: i.params.size, size2: i.params.size2, x: Math.round(i.x * 10) / 10, y: Math.round(i.y * 10) / 10, dir: i.dir, dir2: i.dir2, L: i.L })));
const clickPlus = async (id, port) => {
  const c = await page.$eval(`#cv [data-plus="${id}|${port}"] circle`, (n) => { const r = n.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await page.mouse.move(c[0], c[1]); await page.mouse.click(c[0], c[1]);
  await page.waitForSelector(".plusmenu:not([hidden])");
};
let it11 = await items11();
const plusCount = await page.$$eval("#cv [data-plus]", (n) => n.length);
await clickPlus(it11[0].id, "b");
const menuTitle = await page.$eval(".plusmenu .ctx-title", (n) => n.textContent);
await page.click('.plusmenu [data-pt="duct"]');
it11 = await items11();
const selNew = await page.evaluate(() => [...VSB.ui.sel][0]);
ok(plusCount === 2 && menuTitle.includes("900x500") && it11.length === 2 && it11[1].tpl === "duct" && it11[1].size === "900x500" && it11[1].x === 52 && selNew === it11[1].id,
  `«+» на конце: меню «${menuTitle}», новое звено ${it11[1] && it11[1].size} встало к концу и выделено`);
// «+» → отвод: направление поворота мышью, сечение от конца
await clickPlus(it11[1].id, "b");
await page.click('.plusmenu [data-pt="elbow"]');
await move(68, 92); await click(68, 92);
it11 = await items11();
const elb = it11[2];
const tool11 = await page.evaluate(() => VSB.ui.tool);
ok(elb && elb.tpl === "elbow" && elb.size === "900x500" && elb.dir === 0 && elb.dir2 === 90 && tool11 === "select", `«+» → отвод 900x500, поворот вверх (${elb && elb.dir2}°), снова режим выбора`);
// «+» → переход: вход 900x500, к его выходу — звено с сечением выхода
await clickPlus(elb.id, "b");
await page.click('.plusmenu [data-pt="trans"]');
it11 = await items11();
const tr11 = it11[3];
await clickPlus(tr11.id, "b");
const menu2 = await page.$eval(".plusmenu .ctx-title", (n) => n.textContent);
await page.click('.plusmenu [data-pt="duct"]');
it11 = await items11();
ok(tr11.tpl === "trans" && tr11.size === "900x500" && tr11.dir === 90 && it11[4].size === tr11.size2 && menu2.includes(tr11.size2), `«+» → переход 900x500/${tr11.size2}, за ним звено ${it11[4].size} — по выходу перехода`);
// обычная постановка из палитры к зелёному кружку тоже берёт сечение конца, и вся цепочка за ним
await page.keyboard.press("Escape");
await page.click('#palList [data-tpl="duct"]');
const endB = await page.evaluate((id) => VSB.geomOf(VSB.findItem(id)).ports.find((p) => p.id === "b").p, it11[4].id);
await click(endB[0], endB[1]);
await move(endB[0], endB[1] - 12); await click(endB[0], endB[1] - 12);
await move(endB[0], endB[1] - 24); await click(endB[0], endB[1] - 24);
await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
it11 = await items11();
ok(it11.length === 7 && it11.slice(5).every((i) => i.tpl === "duct" && i.size === tr11.size2), "из палитры к концу трассы: оба звена цепочки получили сечение " + tr11.size2);
// пунктирная связь: от конца первого звена до начала второго, любой длины
await page.click('#palList [data-tpl="duct"]');
await click(40, 160); await move(52, 160); await click(52, 160);
await page.keyboard.press("Escape");
await click(85, 160); await move(97, 160); await click(97, 160);
await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
await page.click('#palList [data-tpl="dots"]');
await click(52, 160);
await move(84.6, 160.3); await click(84.6, 160.3);
const dotsSt = await page.evaluate(() => { const d = VSB.sheet().items.filter((i) => i.tpl === "dots"); return [d.length, d[0] && d[0].L, VSB.ui.phase]; });
await page.keyboard.press("Escape");
const dotsBusy = await page.evaluate(() => VSB.ports(VSB.sheet()).filter((p) => p.el.tpl === "dots").every((p) => p.busy));
ok(dotsSt[0] === 1 && dotsSt[1] === 33 && dotsSt[2] === 0 && dotsBusy, `пунктир дотянулся до начала второго участка: ${dotsSt[1]} мм, оба конца состыкованы, цепочка закончилась`);
// пунктир под произвольным углом (без привязки к 15°); у звена угол по-прежнему прилипает
await page.click('#palList [data-tpl="dots"]');
await click(40, 200); await move(60, 207); await click(60, 207);
await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
const freeDots = await page.evaluate(() => { const d = VSB.sheet().items.filter((i) => i.tpl === "dots").pop(); return [d.dir, d.L]; });
const expA = Math.round((360 - Math.atan2(7, 20) * 180 / Math.PI) * 10) / 10;
// ручка на конце тоже крутит пунктир на любой угол
await click(50, 203.5);
await page.waitForSelector('#cv [data-handle="end"]');
const hb2 = await page.$eval('#cv [data-handle="end"]', (h) => { const r = h.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
const to2 = await at(58, 190);
await page.mouse.move(hb2[0], hb2[1]); await page.mouse.down(); await page.mouse.move(to2[0], to2[1], { steps: 6 }); await page.mouse.up();
const freeDots2 = await page.evaluate(() => { const d = VSB.findItem([...VSB.ui.sel][0]); return [d.tpl, d.dir, d.L]; });
const expA2 = Math.round((Math.atan2(10, 18) * 180 / Math.PI) * 10) / 10;
ok(Math.abs(freeDots[0] - expA) < 0.15 && freeDots[0] % 15 !== 0 && freeDots[1] === 21 && freeDots2[0] === "dots" && Math.abs(freeDots2[1] - expA2) < 0.15 && freeDots2[2] === 20.5,
  `пунктир под любым углом: ${freeDots[0]}° (${freeDots[1]} мм), ручкой — ${freeDots2[1]}° (${freeDots2[2]} мм)`);
await page.keyboard.press("Escape");

// количество у детали
await page.keyboard.press("Escape");
const typical = await page.evaluate(() => VSB.sheet().items.find((i) => i.tpl === "duct" && Math.round(i.y) === 160 && Math.round(i.x) === 40).id);
await click(46, 160);
const cnt0 = await page.evaluate(() => VSB.specView(null, "ext").count);
await page.click("#props input[data-qty]", { clickCount: 3 });
await page.keyboard.type("13");
await page.keyboard.press("Tab");
const q11 = await page.evaluate((id) => [VSB.findItem(id).qty, VSB.specView(null, "ext").count, VSB.leaderText2({ targets: [{ id }], text: "", text2: "" })], typical);
const qNote = await page.$eval("#props", (b) => b.textContent);
ok(q11[0] === 13 && q11[1] === cnt0 + 12 && q11[2] === "13шт" && qNote.includes("13 шт"), `количество 13 у звена: в спецификации +12 (${cnt0} → ${q11[1]}), на выноске «${q11[2]}»`);
await shot("06-plus");
await page.keyboard.press("Escape");

// пример: первый лист со спецификацией
await page.click('[data-sheet="0"]');
await new Promise((r) => setTimeout(r, 200));
await shot("04-demo");
ok(errors.length === 0, "без ошибок в консоли" + (errors.length ? ": " + errors.join(" | ") : ""));

await browser.close();
console.log(fails ? `\nОШИБОК: ${fails}` : "\nВсё в порядке");
process.exit(fails ? 1 : 0);
