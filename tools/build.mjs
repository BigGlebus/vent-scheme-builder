// Сборка в один файл: dist/Конструктор схем вентиляции.html и docs/index.html для GitHub Pages (CSS и JS внутри, работает без интернета)
// Запуск: node tools/build.mjs
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");
let html = fs.readFileSync(path.join(src, "index.html"), "utf8");

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => `<style>\n${fs.readFileSync(path.join(src, href), "utf8")}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, s) => {
  const code = fs.readFileSync(path.join(src, s), "utf8").replace(/<\/script/gi, "<\\/script");
  return `<script>\n// ---- ${s} ----\n${code}\n</script>`;
});
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const d = new Date();
const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
html = html.replace("<title>Конструктор схем вентиляции</title>", `<title>Конструктор схем вентиляции</title>\n<meta name="version" content="${pkg.version} от ${stamp}">`);

const outDir = path.join(root, "dist");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, "Конструктор схем вентиляции.html");
fs.writeFileSync(out, html);
// та же страница для GitHub Pages (https://bigglebus.github.io/vent-scheme-builder/)
const docs = path.join(root, "docs");
fs.mkdirSync(docs, { recursive: true });
fs.writeFileSync(path.join(docs, "index.html"), html);
fs.writeFileSync(path.join(docs, ".nojekyll"), "");
console.log("Собрано:", out, "и docs/index.html,", Math.round(html.length / 1024) + " КБ, версия", pkg.version);
