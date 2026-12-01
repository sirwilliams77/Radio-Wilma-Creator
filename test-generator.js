'use strict';
// Test generatora (8 wariantów Radio Wilma 4.0). Użycie: node test-generator.js [folder templates]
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
assert.deepStrictEqual(gen.catalog.templates.map(t => t.id).sort(), MATRIX.map(m => m[1]).sort());
assert.deepStrictEqual(gen.catalog.displays.map(d => d.id).sort(), ['ili9341', 'ili9488', 'st7796']);
assert.strictEqual(T({ display: 'st7796', touch: true }), undefined);
assert.strictEqual(T({ display: 'ili9488', touch: true, encoderCount: 2 }), undefined);
assert.strictEqual((gen.resolveTemplate({ board: 'esp32s3_n16r8', audio: 'pcm5102a', display: 'ili9488', touch: false, encoders: true }).template || {}).id, 'wilma40-enkoder');  // stare pole logiczne = 2 enkodery
ok('dobór szablonów: 8 wariantów, brak Retro / Kids / FM / GC9A01 / mikrofonu');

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
let ino = read(r.dir, 'Radio_Wilma_4_0_Touch.ino');
assert(/#define I2S_DOUT 38/.test(ino) && /#define TP_CS 39/.test(read(r.dir, 'TouchInput.h')));
assert(fs.existsSync(path.join(r.dir, 'README.md')) && fs.existsSync(path.join(r.dir, 'LICENSE')) && path.basename(r.dir) === 'Radio_Wilma_4_0_Touch');
ok('ILI9488 + dotyk: piny w .ino i TouchInput.h, README, LICENSE, folder = nazwa .ino');
r = gen.generate(touch, tpl, out, null);
assert(path.basename(path.dirname(r.dir)) === 'Radio_Wilma_4_0_Touch_2');
ok('drugie generowanie nie nadpisuje');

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
  assert.deepStrictEqual(gen.catalog.templates.filter(x => x.logo).map(x => x.id).sort(), [...LOGO_IDS].sort(), 'kazdy wariant z logo ma kompresje');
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
  const v1 = gen.validate({ board: r1.board, audio: 'pcm5102a', display: r1.display, touch: !!r1.touch, encoderCount: r1.encoderCount, pins: gen.defaultPins(t1) });
  assert.strictEqual(v1.template && v1.template.id, t1.id);
  assert.deepStrictEqual(v1.errors, t1.soon ? [{ id: 'template_soon' }] : [], 'domyślne piny ' + t1.id);
}
assert(!JSON.stringify(gen.catalog).match(/gc9a01|retro|radiofm|kids|si4703|esp32_classic/i));
ok('katalog: domyślne piny przechodzą walidację, nic z usuniętych projektów');
console.log('\nWSZYSTKO OK:', n, 'grup testów');
