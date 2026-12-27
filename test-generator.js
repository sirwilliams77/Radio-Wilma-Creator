'use strict';
// Test generatora (warianty Wilma, Retro i Kaseta). Użycie: node test-generator.js [folder templates]
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const gen = require('./generator');
const tpl = process.argv[2] || path.join(__dirname, 'templates');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'rwc-'));
const base = (o) => ({ board: 'esp32s3_n16r8', audio: 'pcm5102a', touch: false, encoderCount: 0, ...o });
const withPins = (c) => { const t = gen.resolveTemplate(c).template; return { ...c, pins: t ? gen.defaultPins(t) : {} }; };
const read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8');
let n = 0; const ok = (name) => console.log('OK  ', ++n, name);

// 1. rozpoznawanie szablonów: dokładnie osiem wariantów z tabeli
const T = (o) => (gen.resolveTemplate(base(o)).template || {}).id;
const MATRIX = [
  [{ display: 'ili9488', touch: true }, 'wilma40-touch'],
  [{ display: 'ili9488', encoderCount: 1 }, 'wilma40-enkoder-1'],
  [{ display: 'ili9488', encoderCount: 2 }, 'wilma40-enkoder'],
  [{ display: 'st7796', encoderCount: 1 }, 'wilma40-st7796-1'],
  [{ display: 'st7796', encoderCount: 2 }, 'wilma40-st7796'],
  [{ display: 'ili9341', touch: true }, 'wilma40-ili9341'],
  [{ display: 'ili9341', encoderCount: 1 }, 'wilma40-ili9341-enc1'],
  [{ display: 'ili9341', encoderCount: 2 }, 'wilma40-ili9341-enc2']
];
for (const [cfg, id] of MATRIX) assert.strictEqual(T(cfg), id, JSON.stringify(cfg));
// Retro i Kaseta wybiera się osobno (pole style); ten sam ekran i sterowanie bez style daje wariant Wilma
const TS = (style, o) => (gen.resolveTemplate({ ...base(o), style }).template || {}).id;
const STYLED = [
  ['retro', { display: 'ili9488', touch: true }, 'retro-ili9488'],
  ['retro', { display: 'ili9488', encoderCount: 2 }, 'retro-ili9488-enc'],
  ['retro', { display: 'st7796', encoderCount: 2 }, 'retro-st7796'],
  ['retro', { display: 'ili9488', encoderCount: 1 }, 'retro-ili9488-enc1'],
  ['retro', { display: 'st7796', encoderCount: 1 }, 'retro-st7796-1'],
  ['kaseta', { display: 'ili9341', encoderCount: 1 }, 'kaseta-ili9341-1'],
  ['kaseta', { display: 'ili9341', encoderCount: 2 }, 'kaseta-ili9341-2'],
  ['kaseta', { display: 'st7796', encoderCount: 1 }, 'kaseta-st7796-1'],
  ['kaseta', { display: 'st7796', encoderCount: 2 }, 'kaseta-st7796-2'],
  ['kaseta', { display: 'ili9488', encoderCount: 1 }, 'kaseta-ili9488-1'],
  ['kaseta', { display: 'ili9488', encoderCount: 2 }, 'kaseta-ili9488-2']
];
for (const [st, cfg, id] of STYLED) assert.strictEqual(TS(st, cfg), id, st + JSON.stringify(cfg));
assert.strictEqual(TS('retro', { display: 'st7796', encoderCount: 1 }), 'retro-st7796-1');
assert.strictEqual(TS('retro', { display: 'ili9488', encoderCount: 1 }), 'retro-ili9488-enc1');
assert.strictEqual(TS('kaseta', { display: 'ili9488', touch: true }), undefined);  // Kaseta nie ma dotyku
assert.deepStrictEqual(gen.catalog.templates.map(t => t.id).sort(), MATRIX.map(m => m[1]).concat(STYLED.map(m => m[2])).sort());
assert.deepStrictEqual(gen.catalog.displays.map(d => d.id).sort(), ['ili9341', 'ili9488', 'st7796']);
assert.strictEqual(T({ display: 'st7796', touch: true }), undefined);
assert.strictEqual(T({ display: 'ili9488', touch: true, encoderCount: 2 }), undefined);
assert.strictEqual((gen.resolveTemplate({ board: 'esp32s3_n16r8', audio: 'pcm5102a', display: 'ili9488', touch: false, encoders: true }).template || {}).id, 'wilma40-enkoder');  // stare pole logiczne = 2 enkodery
ok('dobór szablonów: 8 wariantów Wilma + 5 Retro + 6 Kaseta, brak Kids / FM / GC9A01 / mikrofonu');

// 2. walidacja
let v = gen.validate(withPins(base({ display: 'st7796', touch: true })));
assert(v.errors.some(e => e.id === 'no_template') && v.nearest.length === 3);
assert(v.nearest.every(x => !gen.catalog.templates.find(t => t.id === x.id).soon));
assert(v.nearest[0].diffs.length === 1);
ok('brak szablonu daje podpowiedzi najbliższych (bez wariantów „wkrótce")');
const tp = withPins(base({ display: 'ili9488', touch: true }));
assert(gen.validate({ ...tp, pins: { ...tp.pins, I2S_DOUT: 12 } }).errors.some(e => e.id === 'gpio_dup'));
assert(gen.validate({ ...tp, pins: { ...tp.pins, I2S_DOUT: 35 } }).errors.some(e => e.id === 'gpio_reserved'));
ok('walidacja: duplikaty i zajęte GPIO');
// mechanizm „wkrótce": szablon oznaczony soon jest dobierany, ale nie da się go wygenerować
{
  const t1 = gen.catalog.templates.find(x => x.id === 'wilma40-ili9341-enc1');
  assert(!t1.soon);
  t1.soon = true;
  const c = { board: 'esp32s3_n16r8', audio: 'pcm5102a', display: 'ili9341', touch: false, encoderCount: 1, pins: gen.defaultPins(t1) };
  v = gen.validate(c);
  assert.deepStrictEqual(v.errors, [{ id: 'template_soon' }]);
  assert.throws(() => gen.generate(c, tpl, out, null));
  assert(gen.nearest(c).every(x => x.id !== t1.id));
  delete t1.soon;
  assert.deepStrictEqual(gen.validate(c).errors, []);
}
ok('szablon oznaczony „soon" jest dobierany, ale niegenerowalny; bez flagi działa');

// 3. ILI9488 + dotyk
const logoBuf = Buffer.alloc(480 * 320 * 2); for (let i = 0; i < 480 * 320; i++) logoBuf.writeUInt16LE(i % 65536, i * 2);
const touch = { ...withPins(base({ display: 'ili9488', touch: true })), wifiSsid: 'Dom"1', wifiPass: 'x\\y', lang: 'en' };
touch.pins.I2S_DOUT = 38; touch.pins.TP_CS = 39;
let r = gen.generate(touch, tpl, out, { w: 480, h: 320, rgb565: logoBuf });
let ino = read(r.dir, 'Radio_Wilma_Touch.ino');
assert(/#define I2S_DOUT 38/.test(ino) && /#define TP_CS 39/.test(read(r.dir, 'TouchInput.h')));
assert(fs.existsSync(path.join(r.dir, 'README.md')) && fs.existsSync(path.join(r.dir, 'LICENSE')) && path.basename(r.dir) === 'Radio_Wilma_Touch');
ok('ILI9488 + dotyk: piny w .ino i TouchInput.h, README, LICENSE, folder = nazwa .ino');
r = gen.generate(touch, tpl, out, null);
assert(path.basename(path.dirname(r.dir)) === 'Radio_Wilma_Touch_2');
ok('drugie generowanie nie nadpisuje');
// RST wyświetlacza może być -1 (reset na stałe do 3V3 lub EN): walidacja przepuszcza, szkic dostaje #define TFT_RST -1
{
  const c = withPins(base({ display: 'ili9488', touch: true })); c.pins.TFT_RST = -1;
  assert.deepStrictEqual(gen.validate(c).errors, []);
  assert(gen.validate({ ...c, pins: { ...c.pins, TFT_SCK: -1 } }).errors.some(e => e.id === 'gpio_range'));  // inne piny nadal wymagane
  const rr = gen.generate(c, tpl, out, null);
  assert(/^#define TFT_RST -1$/m.test(read(rr.dir, 'Radio_Wilma_Touch.ino')));
}
ok('TFT_RST = -1: walidacja przepuszcza, #define w szkicu, pozostałe piny nadal wymagane');

// 4. szkic Enkoder: ENC_COUNT 1 / 2, ekran, README
const gens = {};
const mainOf = id => gen.catalog.templates.find(x => x.id === id).files.main;
for (const [cfg, id] of MATRIX.filter(m => /enkoder|st7796|enc/.test(m[1]))) {
  const c = { ...withPins(base(cfg)), lang: 'pl' };
  const res = gen.generate(c, tpl, out, null);
  gens[id] = { c, res, ino: read(res.dir, mainOf(id)), readme: read(res.dir, 'README.md') };
}
const ENC_IDS = Object.keys(gens);
const countOf = id => (/^#define ENC_COUNT (\d)/m.exec(gens[id].ino) || [])[1];
assert.strictEqual(ENC_IDS.length, 6);
for (const id of ENC_IDS) assert.strictEqual(countOf(id), /-1$|enc1$/.test(id) ? '1' : '2', id);
for (const id of ENC_IDS.filter(x => /-1$|enc1$/.test(x))) {
  assert(!Object.keys(gens[id].c.pins).some(k => k.startsWith('ENC2_')));
  assert(gens[id].readme.includes('Sterowanie jednym enkoderem'));
  assert(!gens[id].readme.includes('Wariant z jednym enkoderem'));
}
for (const id of ENC_IDS.filter(x => !/-1$|enc1$/.test(x))) assert(Object.keys(gens[id].c.pins).includes('ENC2_BTNL'));
for (const id of ENC_IDS) assert.deepStrictEqual(gens[id].res.log.filter(l => !l.found).map(l => l.name), [], id + ': brak define');
ok('ENC_COUNT 1 / 2, piny enkodera 2 tylko przy dwóch, README bez ręcznej instrukcji');
for (const id of ['wilma40-st7796', 'wilma40-st7796-1']) assert(gens[id].ino.includes('Arduino_ST7796(') && !gens[id].ino.includes('Arduino_ILI9488_18bit(displayBus'));
for (const id of ['wilma40-enkoder', 'wilma40-enkoder-1']) assert(gens[id].ino.includes('Arduino_ILI9488_18bit(displayBus') && !gens[id].ino.includes('Arduino_ST7796('));
ok('łatka ekranu ST7796 tylko w wariantach ST7796');

for (const id of ['wilma40-ili9341-enc1', 'wilma40-ili9341-enc2']) {
  const g = gens[id];
  assert(g.ino.includes('new Arduino_ILI9341(') && g.ino.includes('#define TFT_SPI_HZ 10000000') && /#define TFT_SCK 12/.test(g.ino), id);
  assert(!g.ino.includes('TouchInput') && !fs.existsSync(path.join(g.res.dir, 'TouchInput.h')), id + ': bez dotyku');
  assert(path.basename(g.res.dir) === 'ILI9341T_Enkoder' && g.readme.includes('ILI9341') && !/XPT2046|kalibracj/i.test(g.readme), id);
  assert(g.readme.includes('Orientacja i ekran'), id + ': sekcja orientacji');
  assert(g.res.libs.every(l => !/XPT2046/.test(l)), id + ': biblioteki bez XPT2046');
  assert.deepStrictEqual(g.res.log.filter(l => !l.found).map(l => l.name), [], id + ': nie znaleziono define');
}
ok('ILI9341 + enkodery: ekran ILI9341, bez dotyku, README bez kalibracji, folder = ILI9341T_Enkoder');

// logo skompresowane (szablony logoZ): rozpakowane = dokladnie obraz wejsciowy; bez logo uzytkownika zostaje logo z szablonu
{
  const zlib = require('zlib');
  const mk = (w, h) => { const img = Buffer.alloc(w * h * 2); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.writeUInt16LE((((x >> 4) & 31) << 11) | (((y >> 3) & 63) << 5) | ((x + y) >> 6 & 31), (y * w + x) * 2); return img; };  // gładki gradient jak prawdziwe logo
  const LOGO_IDS = ['wilma40-touch', 'wilma40-enkoder-1', 'wilma40-enkoder', 'wilma40-st7796-1', 'wilma40-st7796', 'wilma40-ili9341', 'wilma40-ili9341-enc1', 'wilma40-ili9341-enc2'];
  const RETRO_LOGO_IDS = ['retro-ili9488', 'retro-ili9488-enc', 'retro-ili9488-enc1'];  // Retro ILI9488: to samo skompresowane logo z mikrofonem (sprawdzane w grupie 7)
  assert.deepStrictEqual(gen.catalog.templates.filter(x => x.logo && x.logoZ).map(x => x.id).sort(), [...LOGO_IDS, ...RETRO_LOGO_IDS].sort(), 'kazdy wariant z logo ma kompresje');
  for (const id of LOGO_IDS) {
    const t1 = gen.catalog.templates.find(x => x.id === id); assert(t1.logoZ, id + ' logoZ');
    const w = t1.logo.w, h = t1.logo.h, img = mk(w, h);
    const cfgL = { ...withPins(base(MATRIX.find(m => m[1] === id)[0])), lang: 'pl' };
    const res = gen.generate(cfgL, tpl, out, { w, h, rgb565: img });
    const cpp = read(res.dir, 'StartLogo.cpp');
    assert(cpp.includes('START_LOGO_Z[]') && !cpp.includes('START_LOGO['), id);
    const bytes = Buffer.from((cpp.split('START_LOGO_Z[]')[1].split('};')[0].match(/0x[0-9A-F]{2}\b/g) || []).map(x => parseInt(x, 16)));
    assert.strictEqual(Number(/START_LOGO_Z_LEN = (\d+)/.exec(cpp)[1]), bytes.length, id);
    assert(zlib.inflateRawSync(bytes).equals(img), id + ': rozpakowane logo = obraz wejsciowy');
    assert(bytes.length < w * h * 2 / 2, id + ': mniejsze niz polowa surowych danych');
    assert(read(res.dir, 'StartLogo.h').includes('START_LOGO_Z') && fs.existsSync(path.join(res.dir, 'Inflate.h')), id + ': StartLogo.h i Inflate.h');
    assert(read(res.dir, mainOf(id)).includes('inflateRaw(START_LOGO_Z'), id + ': szkic rozpakowuje logo');
  }
  const noLogo = gen.generate({ ...withPins(base({ display: 'ili9488', encoderCount: 2 })), lang: 'pl' }, tpl, out, null);
  assert(read(noLogo.dir, 'StartLogo.cpp').includes('START_LOGO_Z[]'), 'logo domyslne tez skompresowane');
}
ok('logo skompresowane: rozpakowanie = obraz, mniejsze niz polowa, szkic i naglowek spojne');

// 5. ILI9341 + dotyk
{
  const c = { ...withPins(base({ display: 'ili9341', touch: true })), lang: 'pl' };
  const res = gen.generate(c, tpl, out, { w: 320, h: 240, rgb565: Buffer.alloc(320 * 240 * 2) });
  assert(path.basename(res.dir) === 'ILI9341T' && read(res.dir, 'StartLogo.cpp').includes('START_LOGO_Z[]') && fs.existsSync(path.join(res.dir, 'Inflate.h')));
}
ok('ILI9341 + dotyk: 320×240, logo');

// 6. katalog
for (const t1 of gen.catalog.templates) {
  for (const id of t1.pins) assert(gen.catalog.pinDefs[id], t1.id + ': brak pinDefs ' + id);
  const r1 = t1.requires;
  const v1 = gen.validate({ board: r1.board, audio: 'pcm5102a', display: r1.display, touch: !!r1.touch, encoderCount: r1.encoderCount, style: t1.style, pins: gen.defaultPins(t1) });
  assert.strictEqual(v1.template && v1.template.id, t1.id);
  assert.deepStrictEqual(v1.errors, t1.soon ? [{ id: 'template_soon' }] : [], 'domyślne piny ' + t1.id);
}
assert(!JSON.stringify(gen.catalog).match(/gc9a01|radiofm|kids|si4703|esp32_classic/i));
ok('katalog: domyślne piny przechodzą walidację, nic z usuniętych projektów');

// 7. Retro i Kaseta: piny, łatki ekranu i enkoderów, README bez nieprawdziwych sekcji
{
  const mk = (style, o) => { const c = { ...base(o), style }; return { ...c, pins: gen.defaultPins(gen.resolveTemplate(c).template) }; };
  let r = gen.generate(mk('retro', { display: 'ili9488', touch: true }), tpl, out, { w: 480, h: 320, rgb565: logoBuf });
  assert(read(r.dir, 'Radio_Wilma.ino').includes('Arduino_ILI9488_18bit') && read(r.dir, 'TouchInput.h').includes('#define TP_CS 8'));
  assert(read(r.dir, 'StartLogo.cpp').includes('START_LOGO_Z[]') && !read(r.dir, 'StartLogo.cpp').includes('START_LOGO[') && fs.existsSync(path.join(r.dir, 'Inflate.h')) && read(r.dir, 'Radio_Wilma.ino').includes('inflateRaw(START_LOGO_Z') && path.basename(r.dir) === 'Radio_Wilma');
  assert(require('zlib').inflateRawSync(Buffer.from((read(r.dir, 'StartLogo.cpp').split('START_LOGO_Z[]')[1].split('};')[0].match(/0x[0-9A-F]{2}\b/g) || []).map(x => parseInt(x, 16)))).equals(logoBuf), 'Retro: rozpakowane logo = obraz wejsciowy');
  let rd = read(r.dir, 'README.md');
  assert(rd.includes('dotyk XPT2046 + 2 enkodery') && rd.includes('Retro ILI9488') && rd.includes('Pogoda'));
  // Retro ILI9488 bez dotyku: zaślepka TouchInput.h, bez pinów TP_ i biblioteki XPT2046, README bez opisu dotyku
  const rc = mk('retro', { display: 'ili9488', encoderCount: 2 });
  assert(!Object.keys(rc.pins).some(k => k.startsWith('TP_')) && rc.pins.ENC2_BTNL !== undefined);
  r = gen.generate({ ...rc, lang: 'pl' }, tpl, out, { w: 480, h: 320, rgb565: logoBuf });
  assert(read(r.dir, 'TouchInput.h').includes('BEZ DOTYKU') && !read(r.dir, 'TouchInput.h').includes('XPT2046_Touchscreen.h'));
  assert(read(r.dir, 'Radio_Wilma.ino').includes('Arduino_ILI9488_18bit') && read(r.dir, 'StartLogo.cpp').includes('START_LOGO_Z[]'));
  assert(r.libs.every(l => !/XPT2046/.test(l)) && r.log.every(l => l.found));
  rd = read(r.dir, 'README.md');
  assert(!/dotyk|dotknię|kalibracj|XPT2046|T_IRQ/i.test(rd) && rd.includes('| Enkoder | Efekt |'));
  r = gen.generate(mk('retro', { display: 'st7796', encoderCount: 2 }), tpl, out, null);
  assert(read(r.dir, 'Radio_Wilma.ino').includes('Arduino_ST7796') && !fs.existsSync(path.join(r.dir, 'TouchInput.h')));
  // Retro z jednym enkoderem: ENC_COUNT 1, bez pinów ENC2, README z opisem jednej gałki
  for (const [d, id] of [['ili9488', 'retro-ili9488-enc1'], ['st7796', 'retro-st7796-1']]) {
    const c1 = mk('retro', { display: d, encoderCount: 1 });
    assert(c1.pins.ENC2_BTNL === undefined && c1.pins.ENC_BTNL !== undefined);
    r = gen.generate({ ...c1, lang: 'pl' }, tpl, out, null);
    const ino = read(r.dir, 'Radio_Wilma.ino');
    assert(/^#define ENC_COUNT 1 /m.test(ino) && /^#if ENC_COUNT == 2$/m.test(ino) && r.log.every(l => l.found), id);
    rd = read(r.dir, 'README.md');
    assert(rd.includes('Sterowanie jednym enkoderem') && !rd.includes('| Enkoder | Efekt |') && !/ENC2_BTNL \d+/.test(rd), id);
  }
  const kas = (d, e) => gen.generate(mk('kaseta', { display: d, encoderCount: e }), tpl, out, null);
  r = kas('ili9341', 1);
  let dc = read(r.dir, 'DisplayConfig.h');
  assert(/^#define DISPLAY_MODEL DISPLAY_ILI9341$/m.test(dc) && /^#define ENC_COUNT 1 /m.test(dc) && path.basename(r.dir) === 'Radio_Wilma_Kaseta');
  assert(!/ENC2_BTNL \d+/.test(read(r.dir, 'README.md')) && !read(r.dir, 'README.md').includes('Zegar i pogoda') && !read(r.dir, 'README.md').includes('Sterowanie jednym enkoderem'));
  r = kas('st7796', 2);
  dc = read(r.dir, 'DisplayConfig.h');
  assert(/^#define DISPLAY_MODEL DISPLAY_ST7796$/m.test(dc) && /^#define ENC_COUNT 2 /m.test(dc) && read(r.dir, 'README.md').includes('ENC2_BTNL'));
  r = kas('ili9488', 2);
  assert(/^#define DISPLAY_MODEL DISPLAY_ILI9488$/m.test(read(r.dir, 'DisplayConfig.h')));
  // zmiana pinów trafia do szkicu Kasety
  const c = mk('kaseta', { display: 'st7796', encoderCount: 1 }); c.pins.I2S_DOUT = 38;
  r = gen.generate(c, tpl, out, null);
  assert(/^#define I2S_DOUT 38$/m.test(read(r.dir, 'Radio_Wilma_Kaseta.ino')));
}
ok('Retro (ILI9488 dotyk + 2 enkodery, ST7796) i Kaseta (3 ekrany × 1–2 enkodery): łatki, piny, README');
// 8. Wilma ST7796: jawna prędkość SPI (bez niej część modułów daje biały ekran); inne ekrany bez zmian; brak pola „odwrócone kolory” (jest przełącznik w panelu WWW)
{
  const c1 = { ...withPins(base({ display: 'st7796', encoderCount: 2 })), lang: 'pl' };
  const r1 = gen.generate(c1, tpl, out, null);
  const ino1 = read(r1.dir, 'Radio_Wilma_Enkoder.ino');
  assert(ino1.includes('display->begin(TFT_SPI_HZ)') && !ino1.includes('display->begin()'), 'Wilma ST7796: jawna prędkość SPI');
  assert(ino1.includes('new Arduino_ST7796(displayBus, TFT_RST, 1)'), 'Wilma ST7796: konstruktor bez wymuszonej inwersji');
  assert(!('invertColors' in JSON.parse(read(r1.dir, 'kreator_config.json'))), 'brak pola invertColors w konfiguracji');
  assert(!read(r1.dir, 'README.md').includes('odwrócone (panel IPS)'));
  const c9 = { ...withPins(base({ display: 'ili9488', encoderCount: 2 })), lang: 'pl' };
  const r9 = gen.generate(c9, tpl, out, null);
  assert(read(r9.dir, 'Radio_Wilma_Enkoder.ino').includes('Arduino_ILI9488_18bit(displayBus, TFT_RST, 1);'));
  assert(gen.invertPatchFor === undefined && !('invertPatches' in gen.catalog), 'mechanizm odwróconych kolorów w Kreatorze usunięty');
}
ok('Wilma ST7796: jawne TFT_SPI_HZ, konstruktor bez inwersji, ILI9488 bez zmian, pole odwróconych kolorów usunięte');
// 9. sprawdzanie nowszej wersji: porównanie numerów, odporność na złe odpowiedzi, pakowanie updater.js
(async () => {
  const upd = require('./updater');
  assert.deepStrictEqual(upd.parseVersion('v0.6.4'), [0, 6, 4]);
  assert.strictEqual(upd.parseVersion('latest'), null);
  assert(upd.isNewer('0.6.4', '0.6.3') && upd.isNewer('v0.7.0', '0.6.9') && upd.isNewer('1.0.0', '0.99.99') && upd.isNewer('0.10.0', '0.9.9'));
  assert(!upd.isNewer('0.6.3', '0.6.3') && !upd.isNewer('0.6.2', '0.6.3'));
  assert(!upd.isNewer('x', '0.6.3') && !upd.isNewer('0.6.4', 'x'));
  const rel = (tag, url) => async () => ({ status: 200, body: JSON.stringify({ tag_name: tag, html_url: url }) });
  const good = 'https://github.com/sirwilliams77/Radio-Wilma-Creator/releases/tag/v0.6.4';
  assert.deepStrictEqual(await upd.checkLatest('0.6.3', rel('v0.6.4', good)), { ok: true, latest: '0.6.4', url: good, newer: true });
  assert.strictEqual((await upd.checkLatest('0.6.4', rel('v0.6.4', good))).newer, false);
  assert.strictEqual((await upd.checkLatest('0.7.0', rel('v0.6.4', good))).newer, false);
  assert.strictEqual((await upd.checkLatest('0.6.3', rel('v0.6.4', 'https://evil.example/x'))).url, upd.PAGE_PREFIX + '/latest');  // obcy adres jest zastępowany stroną wydań
  for (const bad of [async () => ({ status: 404, body: '{}' }), async () => ({ status: 200, body: 'nie json' }), rel('nightly', good), async () => { throw new Error('offline'); }, async () => null])
    assert.deepStrictEqual(await upd.checkLatest('0.6.3', bad), { ok: false });
  // każdy plik wczytywany przez require('./...') w main.js i preload.js musi trafić do instalatora
  const pkg = JSON.parse(read(__dirname, 'package.json'));
  for (const f of ['main.js', 'preload.js']) for (const m of read(__dirname, f).matchAll(/require\('\.\/([\w.-]+)'\)/g)) {
    const need = fs.existsSync(path.join(__dirname, m[1])) ? m[1] : m[1] + '.js';
    assert(pkg.build.files.includes(need), 'brak w build.files: ' + need);
  }
  assert(/data-act="updopen"/.test(read(__dirname, 'renderer/app.js')) && /"upd\.msg"/.test(read(__dirname, 'renderer/i18n.js')));
})().then(() => {
  ok('sprawdzanie wersji: porównanie, zły JSON / 404 / brak sieci / obcy adres, updater.js w build.files');
  console.log('\nWSZYSTKO OK:', n, 'grup testów');
}).catch(e => { console.error(e); process.exit(1); });
