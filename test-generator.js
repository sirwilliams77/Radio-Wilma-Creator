'use strict';
// Test generatora. Użycie: node test-generator.js [folder templates]
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const gen = require('./generator');
const tpl = process.argv[2] || path.join(__dirname, 'templates');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'rwc-'));
const base = (o) => ({ board: 'esp32s3_n16r8', audio: 'pcm5102a', touch: false, encoders: false, mic: false, ...o });
const withPins = (c) => { const t = gen.resolveTemplate(c).template; return { ...c, pins: t ? gen.defaultPins(t) : {} }; };
let n = 0; const ok = (name) => console.log('OK  ', name, ++n);

// 1. rozpoznawanie szablonów
const T = (o) => (gen.resolveTemplate(base(o)).template || {}).id;
assert.strictEqual(T({ display: 'ili9488', touch: true }), 'wilma40-touch');
assert.strictEqual(T({ display: 'ili9488', encoders: true }), 'wilma40-enkoder');
assert.strictEqual(T({ display: 'ili9488', touch: true, encoders: true }), 'wilma40-retro');
assert.strictEqual(T({ display: 'ili9341', touch: true }), 'wilma40-ili9341');
assert.strictEqual(T({ display: 'st7796', encoders: true, line: 'retro' }), 'wilma-st7796');
assert.strictEqual(T({ display: 'ili9341', touch: true, encoders: true, line: 'w40' }), 'wilma40-ili9341-enc');
assert.strictEqual(T({ display: 'st7796', encoders: true, line: 'w40' }), 'wilma40-st7796');
assert.strictEqual(T({ display: 'st7796', encoders: true, mic: true, line: 'retro' }), 'wilma-st7796-mic');
assert.strictEqual(T({ display: 'ili9341', touch: true, board: 'esp32_classic', audio: 'si4703' }), 'radiofm');
assert.deepStrictEqual(gen.candidates(base({ display: 'ili9488', touch: true })).map(t => t.id), ['wilma40-touch', 'wilma-kids']);
ok('dobór szablonów (8 wariantów + dwa kandydaty dla ILI9488+dotyk)');

// 2. walidacja
let v = gen.validate(withPins(base({ display: 'st7796', touch: true, line: 'retro' })));
assert(v.errors.some(e => e.id === 'no_template') && v.nearest.length === 3);
ok('brak szablonu daje podpowiedzi najbliższych');
v = gen.validate({ ...withPins(base({ display: 'ili9488', touch: true })), board: 'esp32_classic' });
assert(v.errors.length);
v = gen.validate({ ...withPins(base({ display: 'ili9488', touch: true })), pins: { ...withPins(base({ display: 'ili9488', touch: true })).pins, I2S_DOUT: 12 } });
assert(v.errors.some(e => e.id === 'gpio_dup'));
v = gen.validate({ ...withPins(base({ display: 'ili9488', touch: true })), pins: { ...withPins(base({ display: 'ili9488', touch: true })).pins, I2S_DOUT: 35 } });
assert(v.errors.some(e => e.id === 'gpio_reserved'));
v = gen.validate(withPins(base({ display: 'ili9488', touch: true, encoders: true })));
assert(!v.errors.length && v.warnings.some(w => w.id === 'gpio_strapping'));
ok('walidacja: duplikaty, zajęte GPIO, ostrzeżenie strapping, wspólne SCK/MOSI dozwolone');
const fm = withPins({ display: 'ili9341', board: 'esp32_classic', audio: 'si4703', touch: true, encoders: false, mic: false });
v = gen.validate(fm); assert.deepStrictEqual(v.errors, []);
v = gen.validate({ ...fm, pins: { ...fm.pins, PIN_SI_RST: 34 } }); assert(v.errors.some(e => e.id === 'gpio_inputonly'));
v = gen.validate({ ...fm, pins: { ...fm.pins, PIN_TFT_BL: -1 } }); assert.deepStrictEqual(v.errors, []);
ok('RADIO FM: GPIO tylko-wejściowe, opcjonalny -1');

// 3. generowanie
const logoBuf = Buffer.alloc(480 * 320 * 2); for (let i = 0; i < 480 * 320; i++) logoBuf.writeUInt16LE(i % 65536, i * 2);
const retro = { ...withPins(base({ display: 'ili9488', touch: true, encoders: true })), wifiSsid: 'Dom"1', wifiPass: 'x\\y', lang: 'en' };
retro.pins.I2S_DOUT = 38; retro.pins.TP_CS = 39;
let r = gen.generate(retro, tpl, out, { w: 480, h: 320, rgb565: logoBuf });
let ino = fs.readFileSync(r.ino, 'utf8'), tp = fs.readFileSync(path.join(r.dir, 'TouchInput.h'), 'utf8');
assert(/#define I2S_DOUT 38/.test(ino) && /#define TP_CS 39/.test(tp) && /#define TFT_SCK 12/.test(ino));
assert(r.logoWritten && fs.readFileSync(path.join(r.dir, 'StartLogo.cpp'), 'utf8').includes('const uint16_t START_LOGO[480 * 320] PROGMEM'));
assert(fs.readFileSync(path.join(r.dir, 'secrets.h'), 'utf8').includes('"Dom\\"1"'));
assert(fs.existsSync(path.join(r.dir, 'README.md')) && path.basename(r.dir) === 'Radio_Wilma' && fs.existsSync(path.join(r.dir, 'Radio_Wilma.ino')));
ok('Retro: piny w .ino i TouchInput.h, StartLogo.cpp, secrets.h, folder = nazwa .ino');
r = gen.generate(retro, tpl, out, null);
assert(path.basename(path.dirname(r.dir)) === 'Radio_Wilma_2' && path.basename(r.dir) === 'Radio_Wilma');
ok('drugie generowanie nie nadpisuje (Radio_Wilma_2/Radio_Wilma)');
assert.throws(() => gen.generate(retro, tpl, out, { w: 320, h: 240, rgb565: Buffer.alloc(320 * 240 * 2) }), /logo_size/);
ok('logo o złym rozmiarze odrzucone');

const mic = withPins(base({ display: 'st7796', encoders: true, mic: true, line: 'retro' })); mic.pins.MIC_SD = 38;
r = gen.generate(mic, tpl, out, null);
assert(/#define MIC_SD 38/.test(fs.readFileSync(path.join(r.dir, 'VoiceControl.h'), 'utf8')));
ok('ST7796 + mikrofon: VoiceControl.h');
const rf = { ...fm }; rf.pins.PIN_TFT_BL = 4; rf.pins.PIN_TOUCH_CS = 25;
r = gen.generate(rf, tpl, out, null);
const cfgh = fs.readFileSync(path.join(r.dir, 'config.h'), 'utf8');
assert(/#define PIN_TFT_BL\s+4\b/.test(cfgh) && /#define PIN_TOUCH_CS\s+25\b/.test(cfgh) && /#define PIN_SPI_SCK\s+18\b/.test(cfgh));
assert(fs.existsSync(path.join(r.dir, 'RadioFM.ino')) && path.basename(r.dir) === 'RadioFM');
ok('RADIO FM: piny w config.h (z komentarzami zachowanymi)');
const kids = withPins(base({ display: 'ili9488', touch: true, encoders: false })); kids.templateId = 'wilma-kids'; kids.pins.I2S_BCLK = 40;
r = gen.generate(kids, tpl, out, null);
assert(r.template === 'wilma-kids' && /#define I2S_BCLK 40/.test(fs.readFileSync(r.ino, 'utf8')) && path.basename(r.dir) === 'Radio_Wilma_Kids_FM_Touch');
ok('Wilma Kids');
const missing = log => log.filter(l => !l.found);
for (const x of [retro, mic, rf, kids]) { const rr = gen.generate(x, tpl, out, null); const m = missing(rr.log); assert.strictEqual(m.length, 0, 'nie znaleziono define: ' + m.map(z => z.file + ':' + z.name).join(', ')); }
ok('wszystkie define z katalogu znalezione w plikach szablonów');

// 12. Retro bez dotyku: atrapa TouchInput.h, brak pinów TP_*, brak biblioteki XPT2046
{
  const c = withPins(base({ display: 'ili9488', encoders: true, line: 'retro' }));
  const r = gen.resolveTemplate(c);
  assert.strictEqual(r.template.id, 'wilma40-retro-notouch');
  const res = gen.generate({ ...c, lang: 'pl' }, tpl, out, null);
  const th = fs.readFileSync(path.join(res.dir, 'TouchInput.h'), 'utf8');
  assert(/touchPoll\(int16_t &, int16_t &\) \{ return false; \}/.test(th) && !th.includes('XPT2046'));
  assert(!res.libs.some(l => /XPT2046/.test(l)));
  assert(!Object.keys(c.pins).some(k => k.startsWith('TP_')));
  const ino = fs.readFileSync(res.ino, 'utf8');
  assert(/#define TFT_SCK 12/.test(ino));
  // z dotykiem w Retro nadal oryginał
  const c2 = withPins(base({ display: 'ili9488', encoders: true, touch: true, line: 'retro' }));
  assert.strictEqual(gen.resolveTemplate(c2).template.id, 'wilma40-retro');
  ok('Retro bez dotyku (atrapa TouchInput.h)');
}

// 13. Retro ILI9341 (beta): łatki w .ino/WebPanel/RadioUi.h, podmiana RadioUi.cpp i czcionek, wymagane logo
{
  const c = withPins(base({ display: 'ili9341', encoders: true, line: 'retro' }));
  assert.strictEqual(gen.resolveTemplate(c).template.id, 'wilma-ili9341-retro');
  assert.throws(() => gen.generate({ ...c, lang: 'pl' }, tpl, out, null), e => e.details[0].id === 'logo_required');
  const logo = { w: 320, h: 240, rgb565: Buffer.alloc(320 * 240 * 2) };
  const res = gen.generate({ ...c, lang: 'pl' }, tpl, out, logo);
  const ino = fs.readFileSync(res.ino, 'utf8');
  assert(/new Arduino_ILI9341\(displayBus, TFT_RST, 1\)/.test(ino) && !ino.includes('Arduino_ILI9488_18bit'));
  assert(ino.includes('#define TFT_SPI_HZ 10000000') && ino.includes('SWRESET') && ino.includes('display->invertDisplay(TFT_INVERT)'));
  const web = fs.readFileSync(path.join(res.dir, 'WebPanel.cpp'), 'utf8');
  assert(web.includes('W = 320, H = 240') && web.includes('c.height=w*3/4') && !web.includes('width="480"'));
  const ui = fs.readFileSync(path.join(res.dir, 'RadioUi.cpp'), 'utf8');
  assert(ui.includes('SCREEN_W = 320') && ui.includes('SCREEN_H = 240'));
  assert(fs.readFileSync(path.join(res.dir, 'StartLogo.h'), 'utf8').includes('320 * 240'));
  assert(/START_LOGO\[320 \* 240\]/.test(fs.readFileSync(path.join(res.dir, 'StartLogo.cpp'), 'utf8')));
  assert(!fs.readFileSync(path.join(res.dir, 'TouchInput.h'), 'utf8').includes('XPT2046'));
  assert(!Object.keys(c.pins).some(k => k.startsWith('TP_')));
  ok('Retro ILI9341 (łatki, RadioUi 320x240, logo wymagane)');
}
console.log('\nWSZYSTKO OK:', n, 'grup testów');
