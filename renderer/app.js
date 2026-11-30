'use strict';
// Radio Wilma Creator: interfejs kreatora (5 kroków). Bez frameworków, HTML składany z szablonów.
const GROUP_COLOR = { tft: '#FF3D8B', audio: '#19D3F3', tuner: '#B6F23A', touch: '#FFB020', enc1: '#7C5CFF', enc2: '#C084FC', mic: '#FF7A59' };
const GROUP_ORDER = ['tft', 'audio', 'tuner', 'touch', 'enc1', 'enc2', 'mic'];
const SIG = {
  TFT_SCK: 'SCK', TFT_MOSI: 'MOSI', TFT_DC: 'DC', TFT_CS: 'CS', TFT_RST: 'RST', BRIGHTNESS_PIN: 'PWM',
  I2S_BCLK: 'BCLK', I2S_LRC: 'LRC', I2S_DOUT: 'DIN',
  ENC_BTNL: 'S1', ENC_BTNR: 'S2', ENC_BTNB: 'KEY', ENC2_BTNL: 'S1', ENC2_BTNR: 'S2', ENC2_BTNB: 'KEY',
  TP_SCK: 'T_CLK', TP_MOSI: 'T_DIN', TP_MISO: 'T_DO', TP_CS: 'T_CS',
  MIC_SCK: 'SCK', MIC_WS: 'WS', MIC_SD: 'SD',
  PIN_SPI_SCK: 'SCK', PIN_SPI_MISO: 'MISO', PIN_SPI_MOSI: 'MOSI', PIN_TFT_CS: 'CS', PIN_TFT_DC: 'DC', PIN_TFT_RST: 'RST', PIN_TFT_BL: 'BL',
  PIN_TOUCH_CS: 'T_CS', PIN_I2C_SDA: 'SDA', PIN_I2C_SCL: 'SCL', PIN_SI_RST: 'RST'
};
const sigOf = id => { const tp = (typeof ST !== 'undefined' && ST.V && ST.V.template) ? ST.V.template : null; return (tp && tp.sigOverride && tp.sigOverride[id]) || SIG[id]; };
const CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0E0B1A" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';

const ST = {
  lang: 'pl', step: 0, line: null, cat: null, avail: {}, version: '', outDir: '', defaultLogo: '',
  parts: { display: 'ili9488', board: 'esp32s3_n16r8', audio: 'pcm5102a', touch: true, encoders: false, mic: false },
  templateId: null, pins: {}, V: null,
  logo: { url: '', name: '', fit: 'contain', bg: 'blur', color: '#101030' },
  ssid: '', wpass: '', filter: 'all', q: '', busy: false, result: null
};
const IMGS = new Map();

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tplById = id => ST.cat.templates.find(x => x.id === id);
const curTpl = () => (ST.V && ST.V.template) ? ST.V.template : null;
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };

function pinLabel(id) {
  if (!id || !ST.cat.pinDefs[id]) return String(id || '');
  return `${t('pg.' + ST.cat.pinDefs[id].group)}: ${t('sig.' + sigOf(id))}`;
}
function msg(m) {
  return t('m.' + m.id, { ...m, pin: pinLabel(m.pin), a: pinLabel(m.a), b: pinLabel(m.b), message: m.message || '' });
}

/* ---------- logika ---------- */
function cfg() {
  return { ...ST.parts, line: ST.line, templateId: ST.templateId, pins: ST.pins, wifiSsid: ST.ssid.trim(), wifiPass: ST.wpass, lang: ST.lang };
}
function defaultPins(tpl) { const p = {}; for (const id of tpl.pins) p[id] = (tpl.pinDefaults && tpl.pinDefaults[id] !== undefined) ? tpl.pinDefaults[id] : ST.cat.pinDefs[id].def; return p; }

async function refresh() {
  let V = await window.rwc.validate({ ...cfg(), pins: {} });
  if (V.template) {
    const tpl = V.template;
    const next = defaultPins(tpl);
    for (const id of tpl.pins) if (ST.pins[id] !== undefined && ST.templateFamily === tpl.family) next[id] = ST.pins[id];
    ST.pins = next; ST.templateId = tpl.id; ST.templateFamily = tpl.family;
    V = await window.rwc.validate(cfg());
  }
  ST.V = V;
  render();
}

function selectTemplate(id, goStep) {
  const tpl = tplById(id); if (!tpl) return;
  const r = tpl.requires;
  const kindOf = a => (ST.cat.audio.find(x => x.id === a) || {}).kind;
  ST.parts.display = r.display; ST.parts.board = r.board; ST.parts.touch = !!r.touch; ST.parts.encoders = !!r.encoders; ST.parts.mic = false;
  if (r.audioKind === 'tuner') ST.parts.audio = 'si4703';
  else if (kindOf(ST.parts.audio) !== 'i2s') ST.parts.audio = 'pcm5102a';
  ST.templateId = id; ST.pins = defaultPins(tpl); ST.templateFamily = tpl.family; ST.result = null;
  if (goStep !== undefined) ST.step = goStep;
  return refresh();
}

function setPart(kind, id) {
  const P = ST.parts, audioKind = a => (ST.cat.audio.find(x => x.id === a) || {}).kind;
  if (kind === 'display') P.display = id;
  if (kind === 'board') { P.board = id; if (id === 'esp32_classic' && audioKind(P.audio) === 'i2s') P.audio = 'si4703'; if (id !== 'esp32_classic' && audioKind(P.audio) === 'tuner') P.audio = 'pcm5102a'; }
  if (kind === 'audio') { P.audio = id; if (audioKind(id) === 'tuner') P.board = 'esp32_classic'; else if (P.board === 'esp32_classic' && ST.line !== 'round') P.board = 'esp32s3_n16r8'; }
  if (kind === 'ctl') P[id] = !P[id];
  if (ST.line === 'retro') { P.encoders = true; if (P.display !== 'ili9488') P.touch = false; }
  ST.templateId = null; ST.result = null;
  return refresh();
}

function go(n) {
  if (n > 1 && !(ST.V && ST.V.template)) n = 1;
  ST.step = n; ST.result = null; render();
  const m = document.querySelector('.main'); if (m) m.scrollTop = 0;
}

/* ---------- logo ---------- */
function loadImg(url) {
  return new Promise(res => {
    if (!url) return res(null);
    if (IMGS.has(url)) return res(IMGS.get(url));
    const im = new Image();
    im.onload = () => { IMGS.set(url, im); res(im); };
    im.onerror = () => res(null);
    im.src = url;
  });
}
function drawLogo(ctx, img, w, h) {
  const { fit, bg, color } = ST.logo;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  if (!img) return;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (fit === 'stretch') { ctx.drawImage(img, 0, 0, w, h); return; }
  if (fit === 'cover') { const s = Math.max(w / iw, h / ih); ctx.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s); return; }
  if (bg === 'color') { ctx.fillStyle = color; ctx.fillRect(0, 0, w, h); }
  else if (bg === 'blur') {
    const s = Math.max(w / iw, h / ih) * 1.25;
    ctx.save(); ctx.filter = `blur(${Math.round(Math.max(w, h) / 28)}px)`;
    ctx.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s); ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, w, h);
  }
  const s = Math.min(w / iw, h / ih);
  ctx.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);
}
async function paintPreview() {
  const cv = $('pv'); const tpl = curTpl();
  if (!cv || !tpl || !tpl.logo) return;
  const img = await loadImg(ST.logo.url);
  const c = $('pv'); if (!c) return;
  drawLogo(c.getContext('2d'), img, tpl.logo.w, tpl.logo.h);
}
async function makeLogo(w, h) {
  const img = await loadImg(ST.logo.url);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d'); drawLogo(ctx, img, w, h);
  const d = ctx.getImageData(0, 0, w, h).data, bytes = new Uint8Array(w * h * 2);
  for (let i = 0; i < w * h; i++) {
    const v = ((d[i * 4] & 0xF8) << 8) | ((d[i * 4 + 1] & 0xFC) << 3) | (d[i * 4 + 2] >> 3);
    bytes[i * 2] = v & 255; bytes[i * 2 + 1] = v >> 8;
  }
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { w, h, b64: btoa(bin) };
}
function setLogoFromFile(file) {
  if (!file || !/^image\//.test(file.type)) return;
  const fr = new FileReader();
  fr.onload = () => { ST.logo.url = String(fr.result); ST.logo.name = file.name; render(); };
  fr.readAsDataURL(file);
}

/* ---------- widoki ---------- */
function sidebar() {
  const steps = [0, 1, 2, 3, 4].map(i => {
    const cls = i === ST.step ? 'active' : (i < ST.step ? 'done' : '');
    const n = i < ST.step ? CHECK : String(i + 1);
    return `<button class="step ${cls}" data-act="go" data-arg="${i}"><span class="n">${n}</span><span><b>${t('step.' + i)}</b><small>${t('step.' + i + 's')}</small></span></button>`;
  }).join('');
  return `<aside class="side"><div class="brand"><img src="../assets/appicon.png" alt=""><b>RADIO WILMA<br><span>CREATOR</span></b></div>
<nav class="steps">${steps}</nav>
<div class="help">${t('app.help')}<div class="row"><span>${t('app.version', { v: esc(ST.version) })}</span><span class="langs" role="group" aria-label="${t('lang')}"><button class="${ST.lang === 'pl' ? 'on' : ''}" data-act="lang" data-arg="pl">PL</button><button class="${ST.lang === 'en' ? 'on' : ''}" data-act="lang" data-arg="en">EN</button></span></div></div></aside>`;
}

const PREV_FILE = {"wilma-st7796": "wilma-st7796-retro", "wilma40-st7796": "wilma40-enkoder", "wilma40-ili9341-enc": "wilma40-ili9341"};
const prev = id => `../assets/previews/${PREV_FILE[id] || id}.jpg`;
function mini(c, txt) {
  return `<div class="mini" style="border-color:${c}"><i style="background:${c}"></i><b style="color:${c}">${txt || '93.3'}</b><u style="background:${c}"></u></div>`;
}

const LINES = [
  { id: 'w40', accent: '#19D3F3', img: 'wilma40-touch' },
  { id: 'retro', accent: '#FFB020', img: 'wilma40-retro' },
  { id: 'round', accent: '#19D3F3', img: 'wilma-gc9a01' },
  { id: 'fm', accent: '#B6F23A', img: 'radiofm' },
  { id: 'android', accent: '#8AB4FF', img: 'android' }
];
const lineTpls = line => ST.cat.templates.filter(x => x.line === line && !x.future);

function viewProjects() {
  const cards = LINES.map(L => {
    const isApp = L.id === 'android';
    const ok = isApp || lineTpls(L.id).some(x => ST.avail[x.id] !== false);
    const badge = isApp ? `<span class="chip blue">${t('badge.apk')}</span>` : (ok ? `<span class="chip lime">${t('badge.ready')}</span>` : `<span class="chip amb">${t('badge.missing')}</span>`);
    return `<button class="card ${ok ? '' : 'off'}" ${ok ? `data-act="${isApp ? 'android' : 'line'}" data-arg="${L.id}"` : 'disabled'}><div class="top" style="border-bottom:3px solid ${L.accent}"><img src="${prev(L.img)}" alt="" ${isApp ? 'style="object-position:top"' : ''}></div><div class="body"><h3>${t('line.' + L.id)}</h3><div class="d">${t('line.' + L.id + '.d')}</div><div>${badge}</div></div></button>`;
  }).join('');
  return `<h1 class="title">${t('s0.title')}</h1><p class="sub">${t('s0.sub')}</p><div class="cards lines">${cards}</div>`;
}

function tile(act, arg, sel, off, name, note, color, lock, artHtml) {
  return `<button class="tile ${sel ? 'sel' : ''} ${off ? 'off' : ''} ${lock ? 'lock' : ''}" ${off || lock ? 'disabled' : `data-act="${act}" data-arg="${arg}"`} aria-pressed="${sel ? 'true' : 'false'}">${sel ? `<span class="ck">${CHECK}</span>` : ''}<span class="art" style="background:${artHtml ? '#1B1633' : color}">${artHtml || ''}</span><b>${name}</b><small>${note}</small></button>`;
}
function ctlSummary() {
  const l = []; if (ST.parts.touch) l.push(t('sum.touch')); if (ST.parts.encoders) l.push(t(ST.line === 'round' ? 'sum.encoder1' : 'sum.encoders')); if (ST.parts.mic) l.push(t('sum.mic'));
  return l.length ? l.join(' + ') : t('sum.none');
}

function viewParts() {
  const P = ST.parts, V = ST.V, C = ST.cat;
  const LT = lineTpls(ST.line), R = k => new Set(LT.map(x => x.requires[k]));
  let dv = R('display'), bv = R('board'), kv = R('audioKind'), tv = R('touch'), ev = R('encoders');
  if (ST.line === 'retro') { dv = new Set(C.displays.map(d => d.id)); tv = new Set(P.display === 'ili9488' ? [true, false] : [false]); ev = new Set([true]); }
  const one = (set, n) => set.size === 1 ? n : 0;
  const disp = C.displays.filter(d => dv.has(d.id)).map(d => tile('part', 'display:' + d.id, P.display === d.id, false, t('disp.' + d.id), t('disp.' + d.id + '.n'), '#FF3D8B', dv.size === 1)).join('');
  const brd = C.boards.filter(b => bv.has(b.id)).map(b => tile('part', 'board:' + b.id, P.board === b.id, false, t('board.' + b.id), t('board.' + b.id + '.n'), '#FFB020', bv.size === 1, b.id === 'esp32s3_n16r8' ? boardMini() : '')).join('');
  const aud = C.audio.filter(x => x.supported && kv.has(x.kind) && (x.kind === 'tuner' || true)).map(x => tile('part', 'audio:' + x.id, P.audio === x.id, false, t('audio.' + x.id), t('audio.' + x.id + '.n'), '#19D3F3', C.audio.filter(y => y.supported && kv.has(y.kind)).length === 1)).join('');
  const ctlDefs = [['touch', tv], ['encoders', ev]].filter(([, set]) => set.has(true));
  const ctl = ctlDefs.map(([c, set]) => tile('part', 'ctl:' + c, !!P[c], false, t('ctl.' + (c === 'encoders' && ST.line === 'round' ? 'encoder1' : c)), t('ctl.' + (c === 'encoders' && ST.line === 'round' ? 'encoder1' : c) + '.n'), '#FF7A59', set.size === 1)).join('');
  const tpl = curTpl();
  const li = (ok, txt) => `<div class="li"><span class="dot ${ok ? '' : 'x'}">${ok ? CHECK : '!'}</span><span>${txt}</span></div>`;
  const ok = !!tpl;
  let right = `<h2>${t('sum.title')}</h2><div style="display:flex;flex-direction:column;gap:10px">${li(ok, t('disp.' + P.display))}${li(ok, t('board.' + P.board))}${li(ok, t('audio.' + P.audio))}${li(ok, ctlSummary())}</div><div class="hr"></div>`;
  if (tpl) {
    right += (tpl.beta ? `<div class="note warn">${t('beta.note')}</div>` : '') + `<div class="screen" style="border-color:${tpl.accent}"><img src="${prev(tpl.id)}" alt=""><small>${t('prev.screen')}</small></div><div class="matchbox"><small>${t('sum.match')}</small><b style="color:${tpl.accent}">${esc(projName(tpl.id))}</b><span style="color:var(--mut);font-size:13px">${esc(projDesc(tpl.id))}</span></div>`;
    if (V.candidates.length > 1) right += `<div><small style="color:var(--mut);letter-spacing:.06em">${t('sum.variant')}</small><div class="chips" style="margin-top:6px">${V.candidates.map(id => `<button class="chip ${id === tpl.id ? 'on' : ''}" data-act="variant" data-arg="${id}">${esc(projName(id))}</button>`).join('')}</div></div>`;
  } else {
    right += `<div class="note err">${t('sum.nomatch')}</div>`;
    right += V.errors.filter(e => e.id !== 'no_template').map(e => `<div class="note err">${esc(msg(e))}</div>`).join('');
    if (V.nearest && V.nearest.length) {
      right += `<small style="color:var(--mut);letter-spacing:.06em">${t('sum.nearest').toUpperCase()}</small>` + V.nearest.filter(n => !tplById(n.id).future).map(n => {
        const d = n.diffs.map(k => t('diff.' + k)).join(', ');
        return `<div class="matchbox"><b style="color:${tplById(n.id).accent}">${esc(projName(n.id))}</b><span style="color:var(--mut);font-size:13px">${t('sum.fix', { d })}</span><button class="btn small cy" data-act="project" data-arg="${n.id}" data-stay="1">${t('sum.use')}</button></div>`;
      }).join('');
    }
  }
  if (V) right += V.warnings.map(w => `<div class="note warn">${esc(msg(w))}</div>`).join('');
  right += `<div class="nav"><button class="btn" data-act="go" data-arg="0">${t('btn.back')}</button><button class="btn primary" data-act="go" data-arg="2" ${ok ? '' : 'disabled'}>${t('btn.next')}</button></div>`;
  return `<h1 class="title">${t('s1.title')}</h1><p class="sub">${t('line.' + ST.line)} · ${t('s1.sub')}</p>
<div class="cols"><div class="grow">
<div class="gtitle">${t('g.display')}</div><div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))">${disp}</div>
<div class="gtitle">${t('g.board')}</div><div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))">${brd}</div>
<div class="gtitle">${t('g.audio')}</div><div class="tiles" style="grid-template-columns:repeat(2,minmax(0,1fr))">${aud}</div>
${ctl ? `<div class="gtitle">${t('g.controls')}</div><div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))">${ctl}</div>` : ''}
</div><div class="panelbox">${right}</div></div>`;
}

function viewLook() {
  const tpl = curTpl();
  const nav = `<div class="nav"><button class="btn" data-act="go" data-arg="1">${t('btn.back')}</button><button class="btn primary" data-act="go" data-arg="3">${t('btn.next')}</button></div>`;
  if (!tpl.logo) {
    return `<h1 class="title">${t('s2.title')}</h1><p class="sub">${t('s2.sub')}</p><div class="box" style="max-width:640px"><h3>${t('nologo.title')}</h3><div class="sub" style="margin:0">${t('nologo.text')}</div></div><div style="max-width:420px;margin-top:20px">${nav}</div>`;
  }
  const L = ST.logo, seg = (act, items, cur) => `<div class="seg">${items.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-act="${act}" data-arg="${k}">${t(l)}</button>`).join('')}</div>`;
  const sizes = ST.cat.templates.filter(x => x.logo).map(x => `${x.logo.w}x${x.logo.h}`).filter((v, i, a) => a.indexOf(v) === i);
  const resCard = s => { const [w, h] = s.split('x').map(Number), me = w === tpl.logo.w && h === tpl.logo.h; return `<div class="res ${me ? 'sel' : ''}"><i style="width:${Math.round(w / 6.4)}px;height:${Math.round(h / 6.4)}px"></i><div><b>${w}×${h}</b><br><span class="chip ${me ? 'lime' : ''}">${me ? t('res.you') : t('res.also')}</span><div style="color:var(--mut);font-size:12px;margin-top:4px">${(w * h * 2 / 1024).toFixed(0)} KB</div></div></div>`; };
  return `<h1 class="title">${t('s2.title')}</h1><p class="sub">${t('s2.sub')}</p>
<div class="look"><div class="l">
<div class="drop" id="drop" data-act="pick"><div class="ic"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#0E0B1A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M5 20h14"/></svg></div><b>${t('logo.drop')}</b><small style="color:var(--mut)">${t('logo.dropn')}</small></div>
<div style="color:var(--mut);font-size:12.5px">${t('logo.current', { n: esc(L.name) })}${L.url === ST.defaultLogo ? '' : ` · <a href="#" data-act="defaultLogo" style="color:var(--cyan)">${t('logo.default')}</a>`}</div>
<div class="box"><h3>${t('fit.title')}</h3>${seg('fit', [['cover', 'fit.cover'], ['contain', 'fit.contain'], ['stretch', 'fit.stretch']], L.fit)}
${L.fit === 'contain' ? `<h3>${t('bg.title')}</h3>${seg('bg', [['blur', 'bg.blur'], ['black', 'bg.black'], ['color', 'bg.color']], L.bg)}${L.bg === 'color' ? `<input type="color" id="bgcolor" value="${L.color}" aria-label="${t('bg.color')}">` : ''}` : ''}</div></div>
<div class="c"><div class="device" style="width:100%;max-width:${Math.min(660, tpl.logo.w * 1.4)}px"><canvas id="pv" width="${tpl.logo.w}" height="${tpl.logo.h}"></canvas></div><div style="color:var(--mut);text-align:center"><b style="color:var(--txt)">${t('prev.title', { w: tpl.logo.w, h: tpl.logo.h })}</b><br>${t('prev.note')}</div></div>
<div class="r"><h3 style="font-size:18px">${t('res.title')}</h3><div style="color:var(--mut);font-size:13px">${t('res.text')}</div>${sizes.map(resCard).join('')}<div class="note info">${t('res.result', { kb: (tpl.logo.w * tpl.logo.h * 2 / 1024).toFixed(0) })}</div>${nav}</div></div>`;
}


/* rysunki: płytka ESP32-S3 (tylko ona, inne mają inny układ pinów) i wyświetlacz z listwą pinów, oba z numerami GPIO */
function boardBox(tpl, bad) {
  const uses = {}, badG = new Set(), wired = {};
  tpl.pins.forEach(id => {
    const n = Number(ST.pins[id]); if (!(n >= 0)) return;
    const def = ST.cat.pinDefs[id], sig = (id === 'PIN_TFT_BL' ? t('sig.BL') : t('sig.' + sigOf(id))).split(' (')[0];
    const first = !uses[n];
    (uses[n] = uses[n] || []).push({ color: GROUP_COLOR[def.group], text: first ? t('pgs.' + def.group) + ' · ' + sig : t('pgs.' + def.group) });
    if (DISP_SIGNAL[id]) wired[DISP_SIGNAL[id]] = { gpio: n, color: GROUP_COLOR[def.group] };
    if (bad.has(id)) badG.add(n);
  });
  ST.V.errors.forEach(e => { if (e.gpio !== undefined) badG.add(Number(e.gpio)); });
  const T = { strap: t('brd.strap'), reset: t('brd.reset'), boot: t('brd.boot'), uartPort: t('brd.uart'), usbPort: t('brd.usb'), unused: t('brd.unused') };
  const d = ST.cat.displays.find(x => x.id === ST.parts.display);
  const dinfo = { name: d.id.toUpperCase(), w: d.w, h: d.h, round: !!d.round, hdr: d.id === 'gc9a01' ? DISP_HDR_GC9A01 : (d.id === 'st7796' ? DISP_HDR9 : DISP_HDR14) };
  const hasBoard = ST.parts.board === 'esp32s3_n16r8';
  const left = hasBoard ? `<div class="drw brd"><h3>${t('brd.title')}</h3>${boardSvg(uses, badG, T, false)}</div>` : '';
  return `<div class="box" style="margin-top:22px"><div style="color:var(--mut);font-size:13px;margin-bottom:12px">${t('brd.note')}</div><div class="drawings">${left}<div class="drw disp"><h3>${t('brd.disp', { n: dinfo.name })}</h3>${displaySvg(dinfo, wired, T)}<div style="color:var(--mut);font-size:12px;margin-top:6px">${t('brd.dispnote')}</div></div></div></div>`;
}

function viewPins() {
  const tpl = curTpl(), V = ST.V;
  const bad = new Set(); V.errors.forEach(e => ['pin', 'a', 'b'].forEach(k => e[k] && bad.add(e[k])));
  const groups = GROUP_ORDER.filter(g => tpl.pins.some(id => ST.cat.pinDefs[id].group === g));
  const cards = groups.map(g => `<div class="pcard"><h3><i style="background:${GROUP_COLOR[g]}"></i>${t('pg.' + g)}</h3>${tpl.pins.filter(id => ST.cat.pinDefs[id].group === g).map(id => {
    const def = ST.cat.pinDefs[id], sig = id === 'PIN_TFT_BL' ? t('sig.BL') : t('sig.' + sigOf(id));
    return `<div class="prow"><div>${sig}<small>${id}${def.share && tpl.pins.some(o => o !== id && ST.cat.pinDefs[o].share === def.share) ? ' · ' + t('shared') : ''}</small></div><input class="pin ${bad.has(id) ? 'bad' : ''}" type="number" min="${def.optional ? -1 : 0}" max="48" value="${ST.pins[id]}" data-pin="${id}" aria-label="${esc(pinLabel(id))}"></div>`;
  }).join('')}</div>`).join('');
  const rows = tpl.pins.filter(id => ST.pins[id] >= 0).map(id => ({ id, n: Number(ST.pins[id]) })).sort((a, b) => a.n - b.n)
    .map(r => `<tr><td>GPIO ${r.n}</td><td><i style="background:${GROUP_COLOR[ST.cat.pinDefs[r.id].group]}"></i>${esc(pinLabel(r.id))}</td></tr>`).join('');
  const notes = V.errors.map(e => `<div class="note err">${esc(msg(e))}</div>`).join('') + V.warnings.map(w => `<div class="note warn">${esc(msg(w))}</div>`).join('');
  return `<h1 class="title">${t('s3.title')}</h1><p class="sub">${t('s3.sub')}</p>
<div class="cols"><div class="grow"><div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px">${notes}</div><div class="pgrid">${cards}</div>
<div style="margin-top:18px"><button class="btn small" data-act="resetpins">${t('s3.reset')}</button></div></div>
<div class="map"><div class="box"><h3>${t('s3.map')}</h3><div style="color:var(--mut);font-size:12.5px">${t('s3.mapn')}</div><table>${rows}</table></div>
<div class="nav" style="margin-top:14px"><button class="btn" data-act="go" data-arg="2">${t('btn.back')}</button><button class="btn primary" data-act="go" data-arg="4" ${V.errors.length ? 'disabled' : ''}>${t('btn.next')}</button></div></div></div>${boardBox(tpl, bad)}`;
}

function stepRow(state, title, sub) {
  const ic = state === 'done' ? CHECK : '';
  return `<div class="pstep ${state}"><span class="ic">${ic}</span><span><b>${title}</b><small>${sub}</small></span></div>`;
}

function viewGenerate() {
  const tpl = curTpl(), V = ST.V, P = ST.parts, R = ST.result;
  const done = R && R.ok, busy = ST.busy;
  const sm = (k, v, c) => `<div class="sum"><small>${t(k)}</small><b style="${c ? 'color:' + c : ''}">${v}</b></div>`;
  const sums = `<div class="sums">${sm('k.project', esc(projName(tpl.id)), tpl.accent)}${sm('k.display', t('disp.' + P.display))}${sm('k.board', t('board.' + P.board))}${sm('k.sound', t('audio.' + P.audio))}</div>`;
  const okc = V.errors.length === 0;
  const pipe = `<div class="pipe"><h2 style="font-size:22px">${t('pipe.title')}</h2>
${stepRow(okc ? 'done' : 'todo', t('pipe.check'), t('pipe.check.s'))}
${tpl.logo ? stepRow(done ? 'done' : (busy ? 'run' : 'todo'), t('pipe.logo'), t('pipe.logo.s', { w: tpl.logo.w, h: tpl.logo.h })) : stepRow('done', t('pipe.logo.none'), t('pipe.logo.none.s'))}
${stepRow(done ? 'done' : (busy ? 'run' : 'todo'), t('pipe.sketch', { n: esc(tpl.sketch) }), t('pipe.sketch.s'))}
${stepRow('soon', t('pipe.upload'), t('pipe.upload.s'))}</div>`;
  let res = '';
  if (R && R.ok) {
    const miss = R.log.filter(l => !l.found).map(l => l.name);
    res = `<div class="note ok result"><b>${t('res.ok')}</b><div style="word-break:break-all;margin-top:4px">${esc(R.dir)}</div>
<div style="margin-top:10px"><b>${t('res.settings')}</b><ul>${R.settings.map(([a, b]) => `<li>${esc(a)}: <b style="color:var(--txt)">${esc(b)}</b></li>`).join('')}</ul></div>
<div style="margin-top:10px"><b>${t('res.libs')}</b><ul>${R.libs.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div></div>
${miss.length ? `<div class="note warn">${esc(t('res.warnDef', { l: miss.join(', ') }))}</div>` : ''}${R.warnings.map(w => `<div class="note warn">${esc(msg(w))}</div>`).join('')}
<div class="nav"><button class="btn cy" data-act="openino">${t('res.open')}</button><button class="btn" data-act="showdir">${t('res.folder')}</button></div>`;
  } else if (R) {
    res = `<div class="note err"><b>${t('res.fail')}</b>${R.details.map(d => `<div>${esc(msg(d))}</div>`).join('')}</div>`;
  }
  const panel = `<div class="panelbox">
<div><b>${t('out.title')}</b><div class="outrow" style="margin-top:8px"><code>${esc(ST.outDir)}</code><button class="btn small" data-act="pickout">${t('out.pick')}</button></div></div>
<details><summary>${t('wifi.title')}</summary><div class="row" style="margin-top:12px"><label class="field">${t('wifi.ssid')}<input id="ssid" value="${esc(ST.ssid)}" autocomplete="off"></label><label class="field">${t('wifi.pass')}<input id="wpass" type="password" value="${esc(ST.wpass)}" autocomplete="off"></label></div><div style="color:var(--mut);font-size:12.5px;margin-top:10px">${t('wifi.warn')}</div></details>
<button class="btn primary" style="height:56px;font-size:17px" data-act="generate" ${busy || V.errors.length ? 'disabled' : ''}>${busy ? t('go.busy') : t('go')}</button>
<button class="btn" disabled>${t('go.upload')} · ${t('go.soon')}</button>
<div class="result" style="display:flex;flex-direction:column;gap:10px">${res}</div>
<div class="nav"><button class="btn" data-act="go" data-arg="3">${t('btn.back')}</button></div></div>`;
  const shot = (tpl.beta ? `<div class="note warn">${t('beta.note')}</div>` : '') + `<div class="screen big" style="border-color:${tpl.accent}"><img src="${prev(tpl.id)}" alt=""><small>${t('prev.screen')}</small></div>`;
  return `<h1 class="title">${t('s4.title')}</h1><p class="sub">${t('s4.sub')}</p><div class="cols"><div class="grow" style="display:flex;flex-direction:column;gap:18px">${shot}${sums}${pipe}</div>${panel}</div>`;
}

function render() {
  const views = [viewProjects, viewParts, viewLook, viewPins, viewGenerate];
  let body = '';
  try { body = ST.cat ? views[ST.step]() : ''; } catch (e) { body = `<div class="note err">UI error: ${esc(e.message)}</div>`; if (typeof console !== 'undefined') console.error(e); }
  const prevScroll = (document.querySelector && document.querySelector('.main')) ? document.querySelector('.main').scrollTop : 0;
  $('app').innerHTML = sidebar() + `<main class="main">${body}</main>`;
  const m = document.querySelector('.main'); if (m && ST.step === prevStep) m.scrollTop = prevScroll;
  prevStep = ST.step;
  afterRender();
}
let prevStep = -1;

function afterRender() {
  if (ST.step === 2) paintPreview();
  const dz = $('drop');
  if (dz && dz.addEventListener) {
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('hot'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('hot'));
    dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('hot'); setLogoFromFile(e.dataTransfer.files[0]); });
  }
}

/* ---------- zdarzenia ---------- */
async function onAct(el) {
  const act = el.dataset.act, arg = el.dataset.arg;
  switch (act) {
    case 'go': return go(Number(arg));
    case 'lang': ST.lang = arg; setLang(arg); store.set('rwc.lang', arg); document.documentElement.lang = arg; return render();
    case 'filter': ST.filter = arg; return render();
    case 'project': return selectTemplate(arg, el.dataset.stay ? 1 : 1);
    case 'line': { ST.line = arg; const first = lineTpls(arg).find(x => ST.avail[x.id] !== false) || lineTpls(arg)[0]; return selectTemplate(first.id, 1); }
    case 'android': return window.rwc.openExternal(ST.cat.links.android);
    case 'part': { const [k, id] = arg.split(':'); return setPart(k, id); }
    case 'variant': ST.templateId = arg; ST.pins = {}; ST.templateFamily = null; return refresh();
    case 'fit': ST.logo.fit = arg; return render();
    case 'bg': ST.logo.bg = arg; return render();
    case 'pick': { const r = await window.rwc.pickImage(t('logo.drop')); if (r && r.url) { ST.logo.url = r.url; ST.logo.name = r.name; render(); } return; }
    case 'defaultLogo': ST.logo.url = ST.defaultLogo; ST.logo.name = 'Radio Wilma'; return render();
    case 'resetpins': ST.pins = defaultPins(curTpl()); return refresh();
    case 'pickout': { const d = await window.rwc.pickDir(t('out.title')); if (d) { ST.outDir = d; store.set('rwc.out', d); render(); } return; }
    case 'openino': return window.rwc.openPath(ST.result.ino);
    case 'showdir': return window.rwc.showItem(ST.result.ino);
    case 'generate': return generate();
  }
}

async function generate() {
  if (ST.busy) return;
  const tpl = curTpl(); ST.busy = true; ST.result = null; render();
  try {
    const logo = tpl.logo ? await makeLogo(tpl.logo.w, tpl.logo.h) : null;
    ST.result = await window.rwc.generate(cfg(), ST.outDir, logo);
  } catch (e) { ST.result = { ok: false, details: [{ id: 'unknown', message: e.message }] }; }
  ST.busy = false; render();
}

function wire() {
  const app = $('app');
  app.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el && !el.disabled) { e.preventDefault(); onAct(el); } });
  app.addEventListener('input', e => {
    if (e.target.id === 'q') { ST.q = e.target.value; $('cards').innerHTML = cardsHtml(); }
    if (e.target.id === 'ssid') ST.ssid = e.target.value;
    if (e.target.id === 'wpass') ST.wpass = e.target.value;
    if (e.target.id === 'bgcolor') { ST.logo.color = e.target.value; paintPreview(); }
  });
  app.addEventListener('change', e => {
    const id = e.target.dataset && e.target.dataset.pin;
    if (id) { const v = Number(e.target.value); ST.pins[id] = Number.isFinite(v) ? Math.trunc(v) : ST.pins[id]; ST.result = null; refresh(); }
  });
}

async function boot() {
  const init = await window.rwc.init();
  ST.cat = init.catalog; ST.version = init.version; ST.defaultLogo = init.defaultLogo;
  ST.logo.url = init.defaultLogo; ST.logo.name = 'Radio Wilma';
  ST.outDir = store.get('rwc.out') || init.defaultOut;
  init.available.forEach(a => { ST.avail[a.id] = a.ok; });
  const l = store.get('rwc.lang') || ((navigator.language || 'pl').toLowerCase().startsWith('pl') ? 'pl' : 'en');
  ST.lang = l; setLang(l); document.documentElement.lang = l;
  wire();
  await refresh();
}
if (typeof window !== 'undefined' && window.rwc) boot();
