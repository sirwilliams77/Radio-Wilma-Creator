'use strict';
// Radio Wilma Creator: dobór szablonu, walidacja pinów i generowanie szkicu Arduino.
// Komunikaty walidacji to kody {id, ...parametry}; tekst składa interfejs (PL/EN).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const catalog = require('./catalog.json');

const SKIP_DIRS = new Set(['build', '.git', 'tools', '__MACOSX']);
const SKIP_EXT = new Set(['.elf', '.map', '.bin']);

const byId = (arr, id) => arr.find(x => x.id === id);

function audioKind(cfg) {
  const a = byId(catalog.audio, cfg.audio);
  return a ? a.kind : null;
}

// Liczba enkoderów (0, 1, 2). Stare pole logiczne `encoders` znaczy dwa enkodery.
const encCount = x => (x.encoderCount !== undefined ? Number(x.encoderCount) : (x.encoders ? 2 : 0));

// Szablony, których wymagania zgadzają się dokładnie z wybranymi częściami.
function candidates(cfg) {
  const kind = audioKind(cfg);
  return catalog.templates.filter(t => {
    const r = t.requires;
    return r.display === cfg.display && r.board === cfg.board && r.audioKind === kind &&
      !!r.touch === !!cfg.touch && encCount(r) === encCount(cfg) && (t.style || 'wilma') === (cfg.style || 'wilma');
  });
}

function resolveTemplate(cfg) {
  const c = candidates(cfg);
  if (!c.length) return { template: null, candidates: c };
  const chosen = c.find(t => t.id === cfg.templateId) || c[0];
  return { template: chosen, candidates: c };
}

// Najbliższe szablony i różnice (do podpowiedzi „czego brakuje”).
function nearest(cfg, n = 3) {
  const pool = catalog.templates.filter(t => !t.future && !t.soon && (t.style || 'wilma') === (cfg.style || 'wilma'));
  const kind = audioKind(cfg);
  const cur = { display: cfg.display, board: cfg.board, audioKind: kind, touch: !!cfg.touch, encoderCount: encCount(cfg) };
  return pool.map(t => {
    const r = Object.assign({}, t.requires, { encoderCount: encCount(t.requires) });
    const diffs = Object.keys(cur).filter(k => (k === 'display' || k === 'board' || k === 'audioKind' || k === 'encoderCount') ? r[k] !== cur[k] : !!r[k] !== cur[k]);
    return { id: t.id, diffs };
  }).sort((a, b) => a.diffs.length - b.diffs.length).slice(0, n);
}

function defaultPins(tpl) {
  const p = {};
  for (const id of tpl.pins) p[id] = (tpl.pinDefaults && tpl.pinDefaults[id] !== undefined) ? tpl.pinDefaults[id] : catalog.pinDefs[id].def;
  return p;
}

function validate(cfg) {
  const errors = [], warnings = [];
  const board = byId(catalog.boards, cfg.board);
  const audio = byId(catalog.audio, cfg.audio);
  if (!board) errors.push({ id: 'no_board' });
  else if (!board.supported) errors.push({ id: 'board_unsupported', board: board.id });
  if (!audio) errors.push({ id: 'no_audio' });
  else if (!audio.supported) errors.push({ id: 'audio_unsupported', audio: audio.id });
  if (!byId(catalog.displays, cfg.display)) errors.push({ id: 'no_display' });

  const { template, candidates: cands } = resolveTemplate(cfg);
  let near = [];
  if (!template && !errors.length) { errors.push({ id: 'no_template' }); near = nearest(cfg); }
  if (template && template.soon) errors.push({ id: 'template_soon' });  // wariant zapowiedziany: firmware jeszcze nie istnieje

  if (template && board && board.supported) {
    const seen = new Map();
    for (const id of template.pins) {
      const def = catalog.pinDefs[id];
      const v = Number((cfg.pins || {})[id]);
      if (v === -1 && def.optional) continue;
      if (!Number.isInteger(v) || v < 0 || v > board.maxGpio) { errors.push({ id: 'gpio_range', pin: id, max: board.maxGpio }); continue; }
      if (board.reserved.includes(v)) errors.push({ id: 'gpio_reserved', pin: id, gpio: v });
      if (def.dir !== 'in' && board.inputOnly.includes(v)) errors.push({ id: 'gpio_inputonly', pin: id, gpio: v });
      if (board.strapping.includes(v)) warnings.push({ id: 'gpio_strapping', pin: id, gpio: v });
      if (seen.has(v)) {
        const other = seen.get(v);
        const od = catalog.pinDefs[other];
        const shared = def.share && od.share && def.share === od.share;
        if (!shared) errors.push({ id: 'gpio_dup', gpio: v, a: other, b: id });
      } else seen.set(v, id);
    }
    const p = cfg.pins || {};
    if (p.TP_SCK !== undefined && p.TFT_SCK !== undefined && template.pins.includes('TP_SCK') && Number(p.TP_SCK) !== Number(p.TFT_SCK)) warnings.push({ id: 'touch_spi_differs', pin: 'TP_SCK' });
    if (p.TP_MOSI !== undefined && p.TFT_MOSI !== undefined && template.pins.includes('TP_MOSI') && Number(p.TP_MOSI) !== Number(p.TFT_MOSI)) warnings.push({ id: 'touch_spi_differs', pin: 'TP_MOSI' });
  }
  return { errors, warnings, template, candidates: cands.map(c => c.id), nearest: near };
}

function setDefine(text, name, value) {
  const re = new RegExp(`^(\\s*#define\\s+${name}\\s+)(-?[A-Za-z0-9_]+)`, 'm');
  if (!re.test(text)) return { text, found: false };
  return { text: text.replace(re, (_m, a) => `${a}${value}`), found: true };
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else if (!SKIP_EXT.has(path.extname(e.name).toLowerCase())) fs.copyFileSync(s, d);
  }
}

// Zwraca ścieżkę folderu szkicu, który jeszcze nie istnieje. Arduino wymaga, by folder = nazwa .ino.
function freshSketchDir(outRoot, stem) {
  let parent = outRoot, n = 1;
  while (fs.existsSync(path.join(parent, stem))) { n += 1; parent = path.join(outRoot, `${stem}_${n}`); }
  fs.mkdirSync(parent, { recursive: true });
  return path.join(parent, stem);
}

// StartLogo.cpp w wersji skompresowanej (szablony z flagą logoZ): surowy deflate obrazu RGB565 little-endian,
// który szkic rozpakowuje przez Inflate.h. Zajmuje ok. 1/5 flasha tego, co tablica nieskompresowana.
function logoZCpp(w, h, bytes) {
  const z = zlib.deflateRawSync(bytes, { level: 9 });
  const rows = [];
  for (let i = 0; i < z.length; i += 16) rows.push(Array.from(z.subarray(i, Math.min(i + 16, z.length)), b => '0x' + b.toString(16).toUpperCase().padStart(2, '0')).join(', '));
  return `// Dane logo startowego: surowy deflate (RFC 1951) obrazu ${w}x${h} RGB565, bajty little-endian.\n// Rozpakowuje je inflateRaw() z Inflate.h tuz przed rysowaniem. Wygenerowane przez Radio Wilma Creator.\n// Osobny plik .cpp, zeby szkic kompilowal sie szybko.\n#include "StartLogo.h"\nconst uint8_t START_LOGO_Z[] PROGMEM = {\n  ${rows.join(',\n  ')}\n};\nconst uint32_t START_LOGO_Z_LEN = ${z.length};\n`;
}

// Zapisuje StartLogo.cpp: tablica RGB565 (host-endian), 16 wartości w wierszu, jak w oryginalnych szkicach.
function logoCpp(w, h, u16) {
  const lines = [];
  for (let i = 0; i < u16.length; i += 16) {
    let row = '';
    for (let j = i; j < Math.min(i + 16, u16.length); j++) row += (j > i ? ',' : '') + '0x' + u16[j].toString(16).toUpperCase().padStart(4, '0');
    lines.push(row);
  }
  return `// Dane logo startowego (osobny plik .cpp, żeby szkic kompilował się szybko).\n// Wygenerowane przez Radio Wilma Creator.\n#include "StartLogo.h"\nconst uint16_t START_LOGO[${w} * ${h}] PROGMEM = {\n${lines.join(',\n')}\n};\n`;
}


const LIBS = ['GFX Library for Arduino (moononournation)', 'ESP32-audioI2S 4.0.0 (schreibfaul1)'];
function libsFor(tpl, cfg) {
  const l = [...LIBS];
  if (cfg.touch) l.push('XPT2046_Touchscreen (Paul Stoffregen)');
  return l;
}
function arduinoSettings(tpl) {
  if (tpl.settings) return tpl.settings;
  if (tpl.requires.board === 'esp32_classic') return [['Board', 'ESP32 Dev Module'], ['Flash', '4MB (default)'], ['Upload speed', '921600']];
  return [['Board', 'ESP32S3 Dev Module'], ['Flash Size', '16MB'], ['Flash Mode', 'QIO 80MHz'], ['PSRAM', 'OPI PSRAM'], ['Partition Scheme', '16M Flash (3MB APP/9.9MB FATFS)']];
}
// ---------------------------------------------------------------------------
// README.md generated for every sketch: facts come from the configuration, the author's own sections
// (controls, web panel, screensaver, power, licences) are taken from the template README; old
// "start logo", change-log, file-list and wiring sections are dropped because they no longer apply.
const KEEP_SECTION = /^(Sterowanie|Pilot|Wzmacniacz|Wi-Fi i panel|Uwagi|Wygaszacz|Panel WWW|Wyszukiwanie stacji|Podgl[aą]d ekranu|Orientacja i (dotyk|ekran)|Zasilanie|Licencj|Bezpiecze[nń]stwo po[lł][aą]cze[nń])/i;
// Szkic Retro bez dotyku: z opisu zostają tylko enkodery (usuwamy tabelę gestów, kalibrację i licencję biblioteki dotyku).
function stripTouch(b) {
  b = b.replace(/\| Dotyk \| Efekt \|[\s\S]*?\n\n/, '');
  b = b.replace(/; dotyk obraca się razem z obrazem/g, '');
  b = b.replace(/pierwszy dotyk lub obrót/g, 'pierwszy obrót');
  b = b.replace(/ostatnie dotknięcia, obroty enkoderów/g, 'ostatnie obroty enkoderów');
  b = b.replace(/Pomaga szukać\s+fałszywych dotknięć[\s\S]*?`TouchInput\.h`\./, 'Pomaga szukać problemów bez monitora portu.');
  b = b.replace(/bez dotyku i bez obrotu pokrętłem/g, 'bez obrotu pokrętłem');
  b = b.replace(/Pierwszy dotyk ekranu albo pierwszy obrót pokrętłem/g, 'Pierwszy obrót pokrętłem');
  b = b.replace(/a ten sam dotyk lub obrót/g, 'a ten sam obrót');
  b = b.replace(/^Linie dotyku dzielą[^\n]*\n\n?/gm, '');
  b = b.replace(/^\| XPT2046_Touchscreen[^\n]*\n/gm, '');
  return b;
}

function keptSections(srcDir, tpl) {
  const fp = path.join(srcDir, 'README.md');
  if (!fs.existsSync(fp)) return [];
  const lines = fs.readFileSync(fp, 'utf8').split(/\r?\n/);
  const out = []; let cur = null;
  for (const line of lines) {
    const m = /^## (.*)$/.exec(line);
    if (m) {
      const title = m[1].replace(/\s*\((od wersji|since version)[^)]*\)\s*/i, '').trim();
      const oneEnc = encCount(tpl.requires) === 1 && ['wilma', 'retro'].includes(tpl.style || 'wilma');  // jeden enkoder ma własny opis sterowania (readmeMd)
      const keep = (KEEP_SECTION.test(title) || /^Pogoda$/i.test(title)) && !(oneEnc && /^Sterowanie/i.test(title));
      cur = keep ? { title, body: [] } : null;
      if (cur) out.push(cur);
    } else if (cur) cur.body.push(line);
  }
  return out.map(x => {
    let b = x.body.join('\n');
    if (tpl.noTouch) b = stripTouch(b);
    b = b.replace(/^- [^\n]*nie pokazuje już[^\n]*\n(?:[ \t]+[^\n]*\n?)*/gim, '');                 // history remark; the generated "Clock and weather" section says it
    b = b.replace(/### Wariant z jednym enkoderem[\s\S]*$/, '');                                 // instrukcja ręcznej zmiany ENC_COUNT: kreator robi to sam
    b = b.replace(/\s*Nowości w wersji [0-9.]+:?/g, ' Najważniejsze funkcje:');
    b = b.replace(/\s*Zmiany w wersji[^\n]*\n/g, '\n');
    return `## ${x.title}\n${b.replace(/\s+$/, '')}\n`;
  });
}

function readmeMd(cfg, tpl, srcDir, logo, appVersion) {
  const pl = cfg.lang !== 'en', encN = encCount(tpl.requires) || tpl.extraEncoders || 0;  // Retro ILI9488: dotyk i dwa enkodery naraz
  const disp = (catalog.displays || []).find(d => d.id === cfg.display) || {};
  const ctl = [cfg.touch && (pl ? 'dotyk XPT2046' : 'XPT2046 touch'), encN === 1 && (pl ? '1 enkoder' : '1 encoder'), encN === 2 && (pl ? '2 enkodery' : '2 encoders')].filter(Boolean).join(' + ') || (pl ? 'brak' : 'none');
  const T = (a, b) => (pl ? a : b);
  const beta = tpl.beta ? T('\n> **Wersja beta.** Układ ekranu 320×240 jest nowy i nie był jeszcze sprawdzony na sprzęcie. Jeśli coś wygląda źle, zgłoś to.\n', '\n> **Beta.** The 320x240 screen layout is new and has not been tested on hardware yet. Please report anything that looks wrong.\n') : '';
  const rows = tpl.pins.map(id => `| ${(tpl.defineNames && tpl.defineNames[id]) || id} | ${cfg.pins[id]} |`).join('\n');
  const st = arduinoSettings(tpl).map(([a, b]) => `- ${a}: **${b}**`).join('\n');
  const lb = libsFor(tpl, cfg).map(x => `- ${x}`).join('\n');
  const title = T('Radio Wilma: ', 'Radio Wilma: ') + (tpl.style === 'retro' ? 'Retro ' : tpl.style === 'kaseta' ? 'Kaseta ' : '') + `${(disp.id || cfg.display || '').toUpperCase()} ${disp.w || ''}×${disp.h || ''}`;
  let m = `# ${title}\n\n${T('Szkic wygenerowany przez **Radio Wilma Creator**', 'Sketch generated by **Radio Wilma Creator**')}${appVersion ? ' ' + appVersion : ''} (${T('szablon', 'template')} \`${tpl.id}\`).\n${beta}\n`;
  m += `## ${T('Twój zestaw', 'Your parts')}\n\n| | |\n|---|---|\n| ${T('Płytka', 'Board')} | ${cfg.board === 'esp32s3_n16r8' ? 'ESP32-S3 N16R8' : (cfg.board === 'esp32_classic' ? 'ESP32 (classic)' : cfg.board)} |\n| ${T('Wyświetlacz', 'Display')} | ${(disp.id || cfg.display).toUpperCase()} ${disp.w}×${disp.h} |\n| ${T('Dźwięk', 'Audio')} | ${String(cfg.audio).toUpperCase()} |\n| ${T('Sterowanie', 'Controls')} | ${ctl} |\n\n`;
  m += `## ${T('Piny', 'Pins')}\n\n${T('To są piny zapisane w szkicu (zmienisz je w Kreatorze i wygenerujesz szkic ponownie albo ręcznie w pliku .ino).', 'These are the pins written into the sketch (change them in the Creator and generate again, or edit the .ino by hand).')}\n\n| ${T('Sygnał', 'Signal')} | GPIO |\n|---|---|\n${rows}\n\n`;
  m += `## ${T('Kompilacja (Arduino IDE)', 'Building (Arduino IDE)')}\n\n${st}\n\n${T('Folder szkicu musi nazywać się', 'The sketch folder must be named')} **${tpl.sketch}** (${T('jak plik .ino', 'same as the .ino file')}).\n\n${T('Biblioteki (Menedżer bibliotek):', 'Libraries (Library Manager):')}\n${lb}\n\n`;
  const logoTxt = logo ? T(`Przy uruchomieniu przez 3 s pokazuje się logo wgrane w Kreatorze (${logo.w}×${logo.h} pikseli). Obraz jest w pliku \`StartLogo.cpp\`, a czas wyświetlania to stała \`START_LOGO_MS\` w \`StartLogo.h\`. Żeby zmienić logo, wygeneruj szkic jeszcze raz w Kreatorze z innym obrazem.`, `At start-up the logo you chose in the Creator (${logo.w}×${logo.h} pixels) is shown for 3 s. The image is in \`StartLogo.cpp\`; the display time is \`START_LOGO_MS\` in \`StartLogo.h\`. To change it, generate the sketch again in the Creator with another image.`) : T('Ten szkic nie ma ekranu startowego z logo.', 'This sketch has no start-up logo screen.');
  m += `## ${T('Ekran startowy', 'Start screen')}\n\n${logoTxt}\n\n`;
  if (!tpl.noWeather) m += `## ${T('Zegar i pogoda', 'Clock and weather')}\n\n${T('Ekran główny pokazuje zegar, datę, temperaturę i miejscowość oraz animowaną ikonę pogody. Dane pochodzą z [Open-Meteo](https://open-meteo.com/) (bezpłatne, bez klucza). Miejscowość i animację ustawisz w panelu WWW: Ustawienia → Pogoda. Czas jest ustawiany z internetu (NTP), strefa czasowa jest zapisana w szkicu (stała `TIME_ZONE`).', 'The main screen shows the clock, the date, the temperature and place, and an animated weather icon. The data comes from [Open-Meteo](https://open-meteo.com/) (free, no key). Set the place and the animation in the web panel: Settings → Weather. The time comes from the internet (NTP); the time zone is the `TIME_ZONE` constant in the sketch.')}\n\n`;
  if (encN === 1 && (tpl.style || 'wilma') === 'wilma') m += `## ${T('Sterowanie jednym enkoderem', 'One-encoder controls')}\n\n${T('**Klik** przechodzi po kolei: Stacje → Głośność → Dół → Środek → Góra → znów Stacje. **Obrót** zmienia to, co jest podświetlone: stację (radio łączy się po chwili spoczynku gałki), głośność albo wybrany ton. Obrót na ekranie głównym od razu zmienia głośność. **Przytrzymanie 0,8 s** wycisza i włącza dźwięk; obrót głośności zdejmuje też wyciszenie. Ekrany wracają do głównego po 2 s bez użycia gałki. Tony „Płasko” ustawisz w panelu WWW (Korektor tonów). Podłączasz tylko enkoder 1; kreator ustawił w szkicu jeden enkoder (`ENC_COUNT 1`).', '**A click** steps through Stations → Volume → Low → Mid → High → Stations. **Turning** changes what is highlighted: a station (the radio connects after the knob rests for a moment), the volume or the chosen tone. Turning on the main screen changes the volume at once. **Holding for 0.8 s** mutes and unmutes; turning the volume also lifts the mute. The screens go back to the main screen after 2 s without use. Reset the tones to flat in the web panel (Tone corrector). You connect encoder 1 only; the Creator set the sketch to one encoder (`ENC_COUNT 1`).')}\n\n`;
  if (encN === 1 && tpl.style === 'retro') m += `## ${T('Sterowanie jednym enkoderem', 'One-encoder controls')}\n\n${T('**Klik** przechodzi po kolei: Stacje → Głośność → Dół → Środek → Góra → znów Stacje. **Obrót** zmienia to, co jest podświetlone: stację (radio łączy się po chwili spoczynku gałki), głośność albo wybrany ton. Obrót na ekranie głównym od razu zmienia głośność. **Przytrzymanie 0,8 s** wycisza i włącza dźwięk; obrót głośności zdejmuje też wyciszenie. Ekrany wracają do głównego po 2 s bez użycia gałki. Tony „Płasko” ustawisz w panelu WWW (Korektor tonów). Podłączasz tylko enkoder 1 (S1 / S2 / KEY); kreator ustawił w szkicu jeden enkoder (`ENC_COUNT 1`).', '**A click** steps through Stations → Volume → Low → Mid → High → Stations. **Turning** changes what is highlighted: a station (the radio connects after the knob rests for a moment), the volume or the chosen tone. Turning on the main screen changes the volume at once. **Holding for 0.8 s** mutes and unmutes; turning the volume also lifts the mute. The screens go back to the main screen after 2 s without use. Reset the tones to flat in the web panel (Tone corrector). You connect encoder 1 only (S1 / S2 / KEY); the Creator set the sketch to one encoder (`ENC_COUNT 1`).')}\n\n`;
  if (!pl) m += `> The sections below are the author's original description (in Polish).\n\n`;
  m += keptSections(srcDir, tpl).join('\n');
  return m.replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '') + '\n';
}


function applyLicense(dstDir) {
  if (!fs.existsSync(path.join(dstDir, 'LICENSE'))) fs.copyFileSync(path.join(__dirname, 'stubs', 'LICENSE-GPL-3.0.txt'), path.join(dstDir, 'LICENSE'));
}

function applyPatch(dstDir, p) {  // exact text replacement in the copied sketch (CRLF-tolerant); a missing marker is an error
  const fp = path.join(dstDir, p.file);
  const text = fs.readFileSync(fp, 'utf8');
  const crlf = text.includes('\r\n');
  const fix = x => (crlf ? x.replace(/\r?\n/g, '\r\n') : x);
  const find = fix(p.find);
  if (!text.includes(find)) { const e = new Error('patch_failed'); e.details = [{ id: 'patch_failed', file: p.file, text: p.find.slice(0, 60) }]; throw e; }
  fs.writeFileSync(fp, text.replace(find, () => fix(p.replace)));
}

function logoH(w, h) {
  return `#pragma once\n// Start logo ${w}x${h}, RGB565. Data lives in StartLogo.cpp (generated by Radio Wilma Creator).\n#include <stdint.h>\n#include <pgmspace.h>\nstatic const uint16_t START_LOGO_W = ${w}, START_LOGO_H = ${h};\nstatic const uint32_t START_LOGO_MS = 3000;  // how long the logo is visible\nextern const uint16_t START_LOGO[${w} * ${h}];\n`;
}

// logo: { w, h, rgb565: Buffer (little-endian uint16) } lub null
function generate(cfg, templatesRoot, outRoot, logo) {
  const v = validate(cfg);
  if (v.errors.length) { const e = new Error('validation'); e.details = v.errors; throw e; }
  const tpl = v.template;
  const srcDir = path.join(templatesRoot, tpl.dir || tpl.id);  // kilka wariantów może dzielić jeden folder szkicu
  const mainSrc = path.join(srcDir, tpl.files.main);
  if (!fs.existsSync(mainSrc)) { const e = new Error('template_missing'); e.details = [{ id: 'template_missing', path: mainSrc }]; throw e; }

  const dstDir = freshSketchDir(outRoot, tpl.sketch);
  copyDir(srcDir, dstDir);
  for (const [target, stub] of Object.entries(tpl.overrides || {})) fs.copyFileSync(path.join(__dirname, stub), path.join(dstDir, target));
  for (const p of tpl.patches || []) applyPatch(dstDir, p);
  applyLicense(dstDir);
  if (tpl.logoRequired && !logo) { const e = new Error('logo_required'); e.details = [{ id: 'logo_required' }]; throw e; }
  const log = [];

  const cache = {};
  const load = key => { const f = tpl.files[key]; const fp = path.join(dstDir, f); if (!cache[key]) cache[key] = { fp, text: fs.readFileSync(fp, 'utf8'), dirty: false, f }; return cache[key]; };
  for (const id of tpl.pins) {
    const def = catalog.pinDefs[id];
    const doc = load(def.file);
    const defName = (tpl.defineNames && tpl.defineNames[id]) || id;  // the sketch may use another #define name than the catalog id
    const r = setDefine(doc.text, defName, Number((cfg.pins || {})[id]));
    doc.text = r.text; doc.dirty = doc.dirty || r.found;
    log.push({ file: doc.f, name: defName, value: Number(cfg.pins[id]), found: r.found });
  }
  if (tpl.pins.includes('AMP_PIN') && Number((cfg.pins || {}).AMP_PIN) >= 0) {  // wzmacniacz włączony: poziom aktywny
    const doc = load(catalog.pinDefs.AMP_PIN.file);
    const r = setDefine(doc.text, 'AMP_ACTIVE_LOW', cfg.ampLow ? 1 : 0);
    doc.text = r.text; doc.dirty = doc.dirty || r.found;
    log.push({ file: doc.f, name: 'AMP_ACTIVE_LOW', value: cfg.ampLow ? 1 : 0, found: r.found });
  }
  for (const k of Object.keys(cache)) if (cache[k].dirty) fs.writeFileSync(cache[k].fp, cache[k].text);

  let logoWritten = false;
  if (tpl.logo && logo) {
    if (logo.w !== tpl.logo.w || logo.h !== tpl.logo.h) { const e = new Error('logo_size'); e.details = [{ id: 'logo_size', want: `${tpl.logo.w}x${tpl.logo.h}`, got: `${logo.w}x${logo.h}` }]; throw e; }
    const buf = Buffer.from(logo.rgb565);
    if (buf.length !== logo.w * logo.h * 2) { const e = new Error('logo_size'); e.details = [{ id: 'logo_size', want: String(logo.w * logo.h * 2), got: String(buf.length) }]; throw e; }
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2);
    fs.writeFileSync(path.join(dstDir, 'StartLogo.cpp'), tpl.logoZ ? logoZCpp(logo.w, logo.h, buf) : logoCpp(logo.w, logo.h, u16));
    if (tpl.logoHeader) fs.writeFileSync(path.join(dstDir, 'StartLogo.h'), logoH(logo.w, logo.h));
    for (const p of tpl.logoPatches || []) applyPatch(dstDir, p);  // the sketch gets a hook that draws the logo
    logoWritten = true;
  }

  if (cfg.wifiSsid) {
    const q = s => JSON.stringify(String(s));
    fs.writeFileSync(path.join(dstDir, 'secrets.h'), `#pragma once\n#define WIFI_SSID ${q(cfg.wifiSsid)}\n#define WIFI_PASSWORD ${q(cfg.wifiPass || '')}\n`);
  }

  const summary = { template: tpl.id, display: cfg.display, board: cfg.board, audio: cfg.audio, touch: !!cfg.touch, encoderCount: encCount(tpl.requires), pins: cfg.pins };
  fs.writeFileSync(path.join(dstDir, 'kreator_config.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(path.join(dstDir, 'README.md'), readmeMd(cfg, tpl, srcDir, tpl.logo && logo ? logo : null, cfg.appVersion));
  return { dir: dstDir, ino: path.join(dstDir, tpl.files.main), template: tpl.id, libs: libsFor(tpl, cfg), settings: arduinoSettings(tpl), log, warnings: v.warnings, logoWritten, wifiWritten: !!cfg.wifiSsid };
}

module.exports = { logoZCpp, encCount, readmeMd, catalog, validate, resolveTemplate, candidates, nearest, defaultPins, generate, logoCpp, setDefine, copyDir };
