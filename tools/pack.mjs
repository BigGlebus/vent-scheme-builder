// Архив для раздачи: программа + инструкция + пример схемы + библиотека шаблонов.
// Запуск: node tools/pack.mjs  → dist/Конструктор схем вентиляции v<версия>.zip
import fs from "fs";
import path from "path";
import vm from "vm";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
execFileSync(process.execPath, [path.join(root, "tools", "build.mjs")], { stdio: "inherit" });
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const appName = "Конструктор схем вентиляции";
const stage = path.join(root, "dist", "pack", appName);
fs.rmSync(path.join(root, "dist", "pack"), { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

// ядро в песочнице: пример схемы и библиотека в тех же форматах, что пишет программа
const mem = {};
const ctx = { console, Math, JSON, setTimeout: () => 0, clearTimeout: () => 0, localStorage: { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } } };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ["core.js", "templates.js", "model.js", "render.js", "demo.js", "io.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, "src", "js", f), "utf8"), ctx, { filename: f });
}
const V = ctx.VSB;
V.loadLibrary();
V.setScheme(V.demoScheme());
const lib = Object.values(V.lib).map((t) => { const c = V.prepTpl(t); delete c.builtin; delete c.modified; return c; });

fs.copyFileSync(path.join(root, "dist", appName + ".html"), path.join(stage, appName + ".html"));
fs.writeFileSync(path.join(stage, "Пример — ДВ1а.json"), V.io.schemeJson());
fs.writeFileSync(path.join(stage, "Библиотека шаблонов.json"), JSON.stringify({ app: "vent-scheme-builder", templates: lib }, null, 1));
const readme = `${appName}, версия ${pkg.version}

КАК ЗАПУСТИТЬ
Распакуйте архив в любую папку и дважды щёлкните файл
«${appName}.html». Установка и интернет не нужны.
Лучше всего работает в Google Chrome или Microsoft Edge. Если файл открылся
в другом браузере: правая кнопка → «Открыть с помощью» → Chrome или Edge.

ЧТО В АРХИВЕ
${appName}.html — сама программа.
Пример — ДВ1а.json — пример схемы. Открыть: кнопка «Открыть» в программе.
Библиотека шаблонов.json — стандартные шаблоны элементов. Нужна, только если
  вы хотите вернуть стандартный набор или передать его коллеге:
  кнопка «Шаблоны» → «Импорт библиотеки».

КАК РАБОТАТЬ
— Лист A4, ориентация «Книжная / Альбомная» — переключатель над листом.
— Трасса: выберите слева «Звено воздуховода», щёлкните начало и ведите мышь.
  Каждый щелчок ставит звено. Esc — закончить.
— Детали стыкуются по зелёным кружкам на свободных концах.
— Направление: клавиши 1–6, R — поворот на 15°, Shift — без привязки угла.
— Выноска: инструмент «Выноска», щелчок по детали, затем место полки.
  Номер позиции ставится сам. Кнопка «Выноски ко всем деталям» — справа,
  когда ничего не выделено.
— Спецификация с площадями — внизу окна, «Копировать в Excel» или CSV.
— Экспорт: PDF (все листы через печать → «Сохранить как PDF»), SVG, PNG, DXF.
— Свои элементы: кнопка «Шаблоны».
— Подробнее — кнопка «?» в правом верхнем углу программы.

СОХРАНЕНИЕ
Работа автоматически сохраняется в браузере, но надёжнее — кнопка «Сохранить»:
получится файл .json. В нём есть и использованные шаблоны, поэтому его можно
передать коллеге.
`;
fs.writeFileSync(path.join(stage, "Как запустить.txt"), "﻿" + readme.replace(/\n/g, "\r\n"));

// zip через .NET: имена в UTF-8 с флагом, «Проводник» Windows показывает кириллицу правильно
const zip = path.join(root, "dist", `${appName} v${pkg.version}.zip`);
fs.rmSync(zip, { force: true });
const ps = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${path.join(root, "dist", "pack").replace(/'/g, "''")}', '${zip.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $false, [System.Text.Encoding]::UTF8)`;
execFileSync("powershell.exe", ["-NoProfile", "-Command", ps], { stdio: "inherit" });
fs.rmSync(path.join(root, "dist", "pack"), { recursive: true, force: true });
console.log("Архив:", zip, Math.round(fs.statSync(zip).size / 1024) + " КБ");
