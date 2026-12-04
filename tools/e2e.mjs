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
ok(items.length === 3 && items.every((i) => i.tpl === "duct"), "цепочка из 3 звеньев: " + JSON.stringify(items.map((i) => [i.x, i.y, i.dir, i.L])));
ok(Math.abs(items[1].x - (items[0].x + items[0].L)) < 0.01, "второе звено стыкуется с концом первого");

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
await page.$eval("#posAll", (c) => { c.checked = false; });
await page.$eval("#props input[data-pos]", (el) => { el.value = "25"; el.dispatchEvent(new Event("change", { bubbles: true })); });
const num25 = await page.evaluate((ids) => { const sp = VSB.spec(); const r = sp.rows.find((x) => x.num === 25); return [r && r.qty, ids.map((id) => sp.byEl.get(id))]; }, pickIds);
ok(num25[0] === 2 && num25[1].every((n) => n === 25), "двум выделенным звеньям присвоен №25: " + JSON.stringify(num25));
const oldLeaderTexts = await page.evaluate((ids) => VSB.sheet().items.filter((l) => l.type === "leader" && l.targets.some((t) => ids.includes(t.id))).map((l) => VSB.leaderText(l)), pickIds);
ok(oldLeaderTexts.length > 0 && oldLeaderTexts.some((t) => t.includes("25")), "старые выноски этих звеньев показывают новый номер: " + oldLeaderTexts.join(" | "));
await page.evaluate((ids) => { VSB.ui.sel = new Set(ids); VSB.editorApi.refreshAll(); }, pickIds);
await page.click('#props [data-act="ldSel"]');
const newLd = await page.evaluate(() => { const l = VSB.findItem([...VSB.ui.sel][0]); return l && l.type === "leader" ? [VSB.leaderText(l), l.text2, l.targets.length] : null; });
ok(newLd && newLd[0] === "25" && newLd[1] === "2шт" && newLd[2] === 2, "«Выноска к выделенным»: " + JSON.stringify(newLd));
// номер через выноску: выбрать выноску и вписать номер — меняются её детали
await page.$eval("#props input[data-pos]", (el) => { el.value = "26"; el.dispatchEvent(new Event("change", { bubbles: true })); });
const via = await page.evaluate((ids) => ids.map((id) => VSB.spec().byEl.get(id)), pickIds);
ok(via.every((n) => n === 26), "номер, вписанный в выноске, записался в её детали: " + via.join(","));

// 3) подсчёт деталей
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
const counts = await page.evaluate(() => [VSB.spec().count, VSB.specView(VSB.sheet().id).count, document.querySelector("#props").textContent]);
ok(counts[2].includes(`Во всей схеме: ${counts[0]}`) && counts[2].includes(`на этом листе: ${counts[1]}`), `подсчёт в панели: схема ${counts[0]}, лист ${counts[1]}`);
await page.click("#specToggle");
const titleAll = await page.$eval("#specTitle", (e) => e.textContent);
await page.select("#specScope", "sheet");
const titleSheet = await page.$eval("#specTitle", (e) => e.textContent);
const chips = await page.$$eval("#specBody .chips span", (s) => s.length);
ok(titleAll.includes(`${counts[0]} дет.`) && titleSheet.includes(`${counts[1]} дет.`) && chips > 2, `спецификация: «${titleAll}» → по листу «${titleSheet}», разбивка ${chips - 1} видов`);
await page.select("#specScope", "");

// пример: первый лист со спецификацией
await page.click('[data-sheet="0"]');
await new Promise((r) => setTimeout(r, 200));
await shot("04-demo");
ok(errors.length === 0, "без ошибок в консоли" + (errors.length ? ": " + errors.join(" | ") : ""));

await browser.close();
console.log(fails ? `\nОШИБОК: ${fails}` : "\nВсё в порядке");
process.exit(fails ? 1 : 0);
