'use strict';
// Kopiuje szablony (szkice Arduino) do folderu templates/, żeby weszły do aplikacji.
// Warianty współdzielące szkic (pole `dir` w catalog.json) dostają jedną kopię, a warianty
// zapowiedziane (`soon`) nie mają jeszcze firmware i są pomijane.
// Użycie:  node prepare-templates.js [folder projektów]
const fs = require('fs'), path = require('path');
const { catalog, copyDir } = require('./generator');

const srcRoot = process.argv[2] || 'E:\\Radio Wilma';
const outRoot = path.join(__dirname, 'templates');

const dirSize = d => fs.readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? dirSize(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);

fs.rmSync(outRoot, { recursive: true, force: true });
fs.mkdirSync(outRoot, { recursive: true });
let failed = 0;
const done = new Set();

for (const t of catalog.templates) {
  if (t.soon) { console.log(`POMIN ${t.id}: wariant zapowiedziany (brak firmware)`); continue; }
  const name = t.dir || t.id;
  if (done.has(name)) continue;
  done.add(name);
  const from = path.join(srcRoot, ...t.source.split('/'));
  const ino = path.join(from, t.files.main);
  if (!fs.existsSync(ino)) { console.log(`BRAK  ${name}: nie znaleziono ${ino}`); failed++; continue; }
  const to = path.join(outRoot, name);
  copyDir(from, to);
  console.log(`OK    ${name.padEnd(18)} ${(dirSize(to) / 1048576).toFixed(1)} MB`);
}
console.log(failed ? `\nUWAGA: ${failed} szablon(y) pominięto.` : '\nWszystkie szablony gotowe.');
process.exit(failed ? 1 : 0);
