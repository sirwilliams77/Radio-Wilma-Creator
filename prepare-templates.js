'use strict';
// Kopiuje szablony (szkice Arduino) do folderu templates/, żeby weszły do aplikacji.
// Użycie:  node prepare-templates.js [folder WILMA4.0] [Wilma_Kids_FM.zip]
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const { catalog, copyDir } = require('./generator');

const srcRoot = process.argv[2] || 'D:\\WILMA4.0';
const kidsZip = process.argv[3] || 'D:\\RADIO FM\\tkiedrowicz-site\\static\\downloads\\wilma-kids\\Wilma_Kids_FM.zip';
const outRoot = path.join(__dirname, 'templates');

const dirSize = d => fs.readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? dirSize(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);

fs.rmSync(outRoot, { recursive: true, force: true });
fs.mkdirSync(outRoot, { recursive: true });
let tmpKids = null, failed = 0;

for (const t of catalog.templates) {
  let from;
  if (t.source.startsWith('__zip__:')) {
    if (!fs.existsSync(kidsZip)) { console.log(`BRAK  ${t.id}: nie znaleziono ${kidsZip}`); failed++; continue; }
    if (!tmpKids) {
      tmpKids = fs.mkdtempSync(path.join(os.tmpdir(), 'rwc-kids-'));
      const q = s => s.replace(/'/g, "''");
      const r = cp.spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${q(kidsZip)}' -DestinationPath '${q(tmpKids)}' -Force`], { encoding: 'utf8' });
      if (r.status !== 0) { console.log('BŁĄD rozpakowania ZIP: ' + (r.stderr || r.stdout)); failed++; continue; }
    }
    from = path.join(tmpKids, t.source.split('/').slice(1).join('/'));
  } else from = path.join(srcRoot, ...t.source.split('/'));
  const ino = path.join(from, t.files.main);
  if (!fs.existsSync(ino)) { console.log(`BRAK  ${t.id}: nie znaleziono ${ino}`); failed++; continue; }
  const to = path.join(outRoot, t.id);
  copyDir(from, to);
  console.log(`OK    ${t.id.padEnd(18)} ${(dirSize(to) / 1048576).toFixed(1)} MB`);
}
if (tmpKids) fs.rmSync(tmpKids, { recursive: true, force: true });
console.log(failed ? `\nUWAGA: ${failed} szablon(y) pominięto.` : '\nWszystkie szablony gotowe.');
process.exit(failed ? 1 : 0);
