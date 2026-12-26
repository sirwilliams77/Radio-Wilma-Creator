'use strict';
// Radio Wilma Creator: interfejs kreatora (4 kroki: zestaw, wygląd, połączenia, generowanie). Bez frameworków, HTML składany z szablonów.
const GROUP_COLOR = { tft: '#FF3D8B', audio: '#19D3F3', touch: '#FFB020', enc1: '#7C5CFF', enc2: '#C084FC', ir: '#2EE59D', amp: '#FF5A1F' };
const GROUP_ORDER = ['tft', 'audio', 'touch', 'enc1', 'enc2', 'ir', 'amp'];
const SIG = {
  TFT_SCK: 'SCK', TFT_MOSI: 'MOSI', TFT_DC: 'DC', TFT_CS: 'CS', TFT_RST: 'RST', BRIGHTNESS_PIN: 'PWM',
  I2S_BCLK: 'BCLK', I2S_LRC: 'LRC', I2S_DOUT: 'DIN',
  ENC_BTNL: 'S1', ENC_BTNR: 'S2', ENC_BTNB: 'KEY', ENC2_BTNL: 'S1', ENC2_BTNR: 'S2', ENC2_BTNB: 'KEY',
  TP_SCK: 'T_CLK', TP_MOSI: 'T_DIN', TP_MISO: 'T_DO', TP_CS: 'T_CS',
  IR_PIN: 'OUT',
  AMP_PIN: 'AMP'
};
const sigOf = id => { const tp = (typeof ST !== 'undefined' && ST.V && ST.V.template) ? ST.V.template : null; return (tp && tp.sigOverride && tp.sigOverride[id]) || SIG[id]; };
const CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0E0B1A" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';

const ST = {
  lang: 'pl', step: 0, cat: null, avail: {}, version: '', outDir: '', defaultLogo: '',
  parts: { style: 'wilma', display: 'ili9488', board: 'esp32s3_n16r8', audio: 'pcm5102a', touch: true, encoderCount: 0 },
  templateId: null, pinsFor: null, pins: {}, V: null,
  logo: { url: '', name: '', fit: 'contain', bg: 'black', color: '#101030' },
  ssid: '', wpass: '', busy: false, result: null,
  upd: null, updOn: true
};
const IMGS = new Map();
// podglądy ekranu, których nie ma (np. Kaseta), znikają zamiast pokazywać zepsuty obrazek
document.addEventListener('error', e => { const el = e.target; if (el && el.tagName === 'IMG' && el.closest && el.closest('.screen')) el.style.display = 'none'; }, true);

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tplById = id => ST.cat.templates.find(x => x.id === id);
const curTpl = () => (ST.V && ST.V.template) ? ST.V.template : null;
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };

function pinLabel(id) {
  if (!id || !ST.cat.pinDefs[id]) return String(id || '');
  const g = ST.cat.pinDefs[id].group;
  return `${t((g === 'amp' ? 'pgs.' : 'pg.') + g)}: ${t('sig.' + sigOf(id))}`;
}
function msg(m) {
  return t('m.' + m.id, { ...m, pin: pinLabel(m.pin), a: pinLabel(m.a), b: pinLabel(m.b), message: m.message || '' });
}

/* ---------- logika ---------- */
function cfg() {
  return { ...ST.parts, templateId: ST.templateId, pins: ST.pins, ampLow: !!ST.ampLow, wifiSsid: ST.ssid.trim(), wifiPass: ST.wpass, lang: ST.lang };
}
function defaultPins(tpl) { const p = {}; for (const id of tpl.pins) p[id] = (tpl.pinDefaults && tpl.pinDefaults[id] !== undefined) ? tpl.pinDefaults[id] : ST.cat.pinDefs[id].def; return p; }

async function refresh() {
  let V = await window.rwc.validate({ ...cfg(), pins: {} });
  if (V.template) {
    const tpl = V.template;
    const next = defaultPins(tpl);
    for (const id of tpl.pins) if (ST.pins[id] !== undefined && ST.pinsFor === tpl.id) next[id] = ST.pins[id];  // zachowaj własne piny przy tym samym wariancie
    ST.pins = next; ST.templateId = tpl.id; ST.pinsFor = tpl.id;
    V = await window.rwc.validate(cfg());
  }
  ST.V = V;
  render();
}

function selectTemplate(id, goStep) {
  const tpl = tplById(id); if (!tpl) return;
  const r = tpl.requires;
  ST.parts.style = tpl.style || 'wilma'; ST.parts.display = r.display; ST.parts.board = r.board; ST.parts.touch = !!r.touch; ST.parts.encoderCount = Number(r.encoderCount) || 0;
  if (!(ST.cat.audio.find(x => x.id === ST.parts.audio) || {}).supported) ST.parts.audio = 'pcm5102a';
  ST.templateId = id; ST.pins = defaultPins(tpl); ST.pinsFor = id; ST.result = null;
  if (goStep !== undefined) ST.step = goStep;
  return refresh();
}

// Sterowanie to jeden wybór: dotyk, 1 enkoder albo 2 enkodery (ST7796 nie ma dotyku).
const hasTouch = display => display !== 'st7796';
function setPart(kind, id) {
  const P = ST.parts;
  if (kind === 'display') { P.display = id; if (!hasTouch(id) && P.touch) { P.touch = false; P.encoderCount = 1; } }
  if (kind === 'audio') P.audio = id;
  if (kind === 'style') {
    P.style = id;  // jeśli dotychczasowy ekran i sterowanie nie istnieją w tym wyglądzie, przejdź do pierwszego dostępnego wariantu
    const fits = x => (x.style || 'wilma') === id && !x.soon && x.requires.display === P.display && !!x.requires.touch === !!P.touch && (Number(x.requires.encoderCount) || 0) === P.encoderCount;
    if (!ST.cat.templates.some(fits)) {
      const f = ST.cat.templates.find(x => (x.style || 'wilma') === id && !x.soon);
      if (f) { P.display = f.requires.display; P.touch = !!f.requires.touch; P.encoderCount = Number(f.requires.encoderCount) || 0; }
    }
  }
  if (kind === 'ctl') {
    if (id === 'touch') { if (!hasTouch(P.display)) return; P.touch = true; P.encoderCount = 0; }
    else { P.touch = false; P.encoderCount = id === 'enc2' ? 2 : 1; }
  }
  ST.templateId = null; ST.result = null;
  return refresh();
}

function go(n) {
  if (n > 0 && !(ST.V && ST.V.template && !ST.V.template.soon)) n = 0;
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
  paintFlashEstimate(tpl);
}
const LOGO_MAX_MB = 15, LOGO_MAX_SIDE = 8000, LOGO_MAX_MPX = 40e6;
async function logoBytes(w, h) {
  const img = await loadImg(ST.logo.url);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d'); drawLogo(ctx, img, w, h);
  const d = ctx.getImageData(0, 0, w, h).data, bytes = new Uint8Array(w * h * 2);
  for (let i = 0; i < w * h; i++) {
    const v = ((d[i * 4] & 0xF8) << 8) | ((d[i * 4 + 1] & 0xFC) << 3) | (d[i * 4 + 2] >> 3);
    bytes[i * 2] = v & 255; bytes[i * 2 + 1] = v >> 8;
  }
  return bytes;
}
async function makeLogo(w, h) {
  const bytes = await logoBytes(w, h);
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { w, h, b64: btoa(bin) };
}
// Szacuje, ile logo zajmie we flashu (dla szablonów z kompresją: po deflate), i wpisuje to pod podglądem.
async function paintFlashEstimate(tpl) {
  const el = $('lkb'); if (!el) return;
  const my = ST.estId = (ST.estId || 0) + 1;
  let kb = tpl.logo.w * tpl.logo.h * 2 / 1024;
  if (tpl.logoZ && typeof CompressionStream === 'function') {
    try {
      const bytes = await logoBytes(tpl.logo.w, tpl.logo.h);
      const z = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
      kb = z.byteLength / 1024;
    } catch (e) { /* zostaje górne oszacowanie (bez kompresji) */ }
  }
  if (my !== ST.estId) return;
  const e2 = $('lkb'); if (e2) e2.textContent = t(tpl.logoZ ? 'res.result.z' : 'res.result', { kb: kb.toFixed(0) });
}
// Przyjmuje logo tylko wtedy, gdy plik nie jest za duży i da się go otworzyć; inaczej zostaje poprzednie i pokazuje się komunikat.
async function acceptLogo(url, name, size) {
  if (size > LOGO_MAX_MB * 1048576) { ST.logoMsg = t('logo.err.big', { mb: (size / 1048576).toFixed(0), max: LOGO_MAX_MB }); return render(); }
  const img = await loadImg(url);
  if (!img) { ST.logoMsg = t('logo.err.bad'); return render(); }
  const w = img.naturalWidth, h = img.naturalHeight;
  if (w > LOGO_MAX_SIDE || h > LOGO_MAX_SIDE || w * h > LOGO_MAX_MPX) { IMGS.delete(url); ST.logoMsg = t('logo.err.px', { w, h, max: LOGO_MAX_SIDE }); return render(); }
  ST.logo.url = url; ST.logo.name = name; ST.logoMsg = '';
  render();
}
function setLogoFromFile(file) {
  if (!file) return;
  if (!/^image\//.test(file.type)) { ST.logoMsg = t('logo.err.type'); return render(); }
  if (file.size > LOGO_MAX_MB * 1048576) { ST.logoMsg = t('logo.err.big', { mb: (file.size / 1048576).toFixed(0), max: LOGO_MAX_MB }); return render(); }
  const fr = new FileReader();
  fr.onload = () => acceptLogo(String(fr.result), file.name, file.size);
  fr.readAsDataURL(file);
}

/* ---------- widoki ---------- */
function sidebar() {
  const steps = [0, 1, 2, 3].map(i => {
    const cls = i === ST.step ? 'active' : (i < ST.step ? 'done' : '');
    const n = i < ST.step ? CHECK : String(i + 1);
    return `<button class="step ${cls}" data-act="go" data-arg="${i}"><span class="n">${n}</span><span><b>${t('step.' + i)}</b><small>${t('step.' + i + 's')}</small></span></button>`;
  }).join('');
  return `<aside class="side"><div class="brand"><img src="../assets/appicon.png" alt=""><b>RADIO WILMA<br><span>CREATOR</span></b></div>
<nav class="steps">${steps}</nav>
<div class="help">${t('app.help')}<div class="row"><span>${t('app.version', { v: esc(ST.version) })}</span><span class="langs" role="group" aria-label="${t('lang')}"><button class="${ST.lang === 'pl' ? 'on' : ''}" data-act="lang" data-arg="pl">PL</button><button class="${ST.lang === 'en' ? 'on' : ''}" data-act="lang" data-arg="en">EN</button></span></div><label class="updchk"><input type="checkbox" data-upd="on" ${ST.updOn ? 'checked' : ''}> ${t('upd.chk')}</label></div></aside>`;
}

const PREV_FILE = { 'retro-ili9488-enc': 'retro-ili9488', 'retro-ili9488-enc1': 'retro-ili9488', 'retro-st7796-1': 'retro-st7796', 'wilma40-enkoder-1': 'wilma40-enkoder', 'wilma40-st7796-1': 'wilma40-st7796', 'wilma40-ili9341-enc1': 'wilma40-ili9341', 'wilma40-ili9341-enc2': 'wilma40-ili9341' };
const prev = id => `../assets/previews/${id.startsWith('kaseta-') ? 'kaseta' : (PREV_FILE[id] || id)}.jpg`;
function mini(c, txt) {
  return `<div class="mini" style="border-color:${c}"><i style="background:${c}"></i><b style="color:${c}">${txt || '93.3'}</b><u style="background:${c}"></u></div>`;
}

function tile(act, arg, sel, off, name, note, color, lock, artHtml) {
  return `<button class="tile ${sel ? 'sel' : ''} ${off ? 'off' : ''} ${lock ? 'lock' : ''}" ${off || lock ? 'disabled' : `data-act="${act}" data-arg="${arg}"`} aria-pressed="${sel ? 'true' : 'false'}">${sel ? `<span class="ck">${CHECK}</span>` : ''}<span class="art" style="background:${artHtml ? '#1B1633' : color}">${artHtml || ''}</span><b>${name}</b><small>${note}</small></button>`;
}
function ctlSummary() {
  const P = ST.parts;
  const ct = curTpl();
  if (P.touch && ct && ct.extraEncoders) return t('sum.touchenc');
  return P.touch ? t('sum.touch') : P.encoderCount === 2 ? t('sum.encoders') : P.encoderCount === 1 ? t('sum.encoder1') : t('sum.none');
}

function viewParts() {
  const P = ST.parts, V = ST.V, C = ST.cat;
  const sty = (C.styles || []).map(s => tile('part', 'style:' + s.id, (P.style || 'wilma') === s.id, false, t('style.' + s.id), t('style.' + s.id + '.n'), s.color, false)).join('');
  const disp = C.displays.map(d => tile('part', 'display:' + d.id, P.display === d.id, false, t('disp.' + d.id), t('disp.' + d.id + '.n'), '#FF3D8B', false)).join('');
  const aud = C.audio.filter(x => x.supported).map(x => tile('part', 'audio:' + x.id, P.audio === x.id, false, t('audio.' + x.id), t('audio.' + x.id + '.n'), '#19D3F3', false)).join('');
  const noTouch = !hasTouch(P.display);
  const ctlTile = (id, sel, off, key, color) => tile('part', 'ctl:' + id, sel, off, t(key), off ? t('ctl.notouch') : t(key + '.n'), color, false);
  const ctl = ctlTile('touch', P.touch, noTouch, 'ctl.touch', '#FFB020') +
    ctlTile('enc1', !P.touch && P.encoderCount === 1, false, 'ctl.encoder1', '#7C5CFF') +
    ctlTile('enc2', !P.touch && P.encoderCount === 2, false, 'ctl.encoders', '#C084FC');
  const tpl = curTpl();
  const li = (ok, txt) => `<div class="li"><span class="dot ${ok ? '' : 'x'}">${ok ? CHECK : '!'}</span><span>${txt}</span></div>`;
  const ok = !!tpl && !tpl.soon;
  let right = `<h2>${t('sum.title')}</h2><div style="display:flex;flex-direction:column;gap:10px">${li(!!tpl, t('disp.' + P.display))}${li(true, t('sum.fixed'))}${li(true, t('audio.' + P.audio))}${li(!!tpl, ctlSummary())}</div><div class="hr"></div>`;
  if (tpl) {
    right += `<div class="screen" style="border-color:${tpl.accent}"><img src="${prev(tpl.id)}" alt=""><small>${t('prev.screen')}</small></div><div class="matchbox"><small>${t('sum.match')}</small><b style="color:${tpl.accent}">${esc(projName(tpl.id))}</b><span style="color:var(--mut);font-size:13px">${esc(projDesc(tpl.id))}</span></div>`;
    if (tpl.soon) right += `<div class="note warn">${t('soon.note')}</div>`;
  } else {
    right += `<div class="note err">${t('sum.nomatch')}</div>`;
  }
  if (V) right += V.errors.filter(e => e.id !== 'no_template' && e.id !== 'template_soon').map(e => `<div class="note err">${esc(msg(e))}</div>`).join('') + V.warnings.map(w => `<div class="note warn">${esc(msg(w))}</div>`).join('');
  right += `<div class="nav"><button class="btn primary" data-act="go" data-arg="1" ${ok ? '' : 'disabled'}>${t('btn.next')}</button></div>`;
  return `<h1 class="title">${t('s1.title')}</h1><p class="sub">${t('s1.sub')}</p>
<div class="cols"><div class="grow">
<div class="gtitle">${t('g.style')}</div><div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))">${sty}</div>
<div class="gtitle">${t('g.display')}</div><div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))">${disp}</div>
<div class="gtitle">${t('g.controls')}</div><div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))">${ctl}</div>
<div class="gtitle">${t('g.audio')}</div><div class="tiles" style="grid-template-columns:repeat(2,minmax(0,1fr))">${aud}</div>
</div><div class="panelbox">${right}</div></div>`;
}

function viewLook() {
  const tpl = curTpl();
  const nav = `<div class="nav"><button class="btn" data-act="go" data-arg="0">${t('btn.back')}</button><button class="btn primary" data-act="go" data-arg="2">${t('btn.next')}</button></div>`;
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
${ST.logoMsg ? `<div class="note warn" role="alert">${esc(ST.logoMsg)}</div>` : ''}
<div class="box"><h3>${t('fit.title')}</h3>${seg('fit', [['cover', 'fit.cover'], ['contain', 'fit.contain'], ['stretch', 'fit.stretch']], L.fit)}
${L.fit === 'contain' ? `<h3>${t('bg.title')}</h3>${seg('bg', [['blur', 'bg.blur'], ['black', 'bg.black'], ['color', 'bg.color']], L.bg)}${L.bg === 'color' ? `<input type="color" id="bgcolor" value="${L.color}" aria-label="${t('bg.color')}">` : ''}` : ''}</div></div>
<div class="c"><div class="device" style="width:100%;max-width:${Math.min(660, tpl.logo.w * 1.4)}px"><canvas id="pv" width="${tpl.logo.w}" height="${tpl.logo.h}"></canvas></div><div style="color:var(--mut);text-align:center"><b style="color:var(--txt)">${t('prev.title', { w: tpl.logo.w, h: tpl.logo.h })}</b><br>${t('prev.note')}</div></div>
<div class="r"><h3 style="font-size:18px">${t('res.title')}</h3><div style="color:var(--mut);font-size:13px">${t('res.text')}</div>${sizes.map(resCard).join('')}<div class="note info" id="lkb">${t(tpl.logoZ ? 'res.result.z' : 'res.result', { kb: tpl.logoZ ? '…' : (tpl.logo.w * tpl.logo.h * 2 / 1024).toFixed(0) })}</div>${nav}</div></div>`;
}


/* rysunki: płytka ESP32-S3 (tylko ona, inne mają inny układ pinów) i wyświetlacz z listwą pinów, oba z numerami GPIO */
function boardBox(tpl, bad) {
  const uses = {}, badG = new Set(), wired = {};
  tpl.pins.forEach(id => {
    const n = Number(ST.pins[id]); if (!(n >= 0)) return;
    const def = ST.cat.pinDefs[id], sig = (t('sig.' + sigOf(id))).split(' (')[0];
    const first = !uses[n];
    (uses[n] = uses[n] || []).push({ color: GROUP_COLOR[def.group], text: first ? t('pgs.' + def.group) + ' · ' + sig : t('pgs.' + def.group) });
    if (DISP_SIGNAL[id]) wired[DISP_SIGNAL[id]] = { gpio: n, color: GROUP_COLOR[def.group] };
    if (bad.has(id)) badG.add(n);
  });
  ST.V.errors.forEach(e => { if (e.gpio !== undefined) badG.add(Number(e.gpio)); });
  const rstEn = tpl.pins.includes('TFT_RST') && Number(ST.pins.TFT_RST) === -1;  // RESET ekranu do pinu RST/EN płytki
  const rstUse = rstEn ? { color: GROUP_COLOR.tft, text: t('pgs.tft') + ' · RESET' } : null;
  const T = { strap: t('brd.strap'), reset: t('brd.reset'), boot: t('brd.boot'), uartPort: t('brd.uart'), usbPort: t('brd.usb'), unused: t('brd.unused'), rstFree: t('brd.rstfree') };
  const d = ST.cat.displays.find(x => x.id === ST.parts.display);
  const dinfo = { name: d.id.toUpperCase(), w: d.w, h: d.h, round: false, hdr: d.id === 'st7796' ? DISP_HDR9 : DISP_HDR14 };
  const hasBoard = ST.parts.board === 'esp32s3_n16r8';
  const left = hasBoard ? `<div class="drw brd"><h3>${t('brd.title')}</h3>${boardSvg(uses, badG, T, false, rstUse)}</div>` : '';
  return `<div class="box" style="margin-top:22px"><div style="color:var(--mut);font-size:13px;margin-bottom:12px">${t('brd.note')}</div><div class="drawings">${left}<div class="drw disp"><h3>${t('brd.disp', { n: dinfo.name })}</h3>${displaySvg(dinfo, wired, T)}<div style="color:var(--mut);font-size:12px;margin-top:6px">${t('brd.dispnote')}</div></div></div></div>`;
}

function viewPins() {
  const tpl = curTpl(), V = ST.V;
  const bad = new Set(); V.errors.forEach(e => ['pin', 'a', 'b'].forEach(k => e[k] && bad.add(e[k])));
  const groups = GROUP_ORDER.filter(g => tpl.pins.some(id => ST.cat.pinDefs[id].group === g));
  const ampCard = () => {
    const on = Number(ST.pins.AMP_PIN) >= 0, c = GROUP_COLOR.amp;
    const mine = e => [e.pin, e.a, e.b].includes('AMP_PIN');
    const ampNotes = V.errors.filter(mine).map(e => `<div class="note err" role="alert" style="margin-top:10px">${esc(msg(e))}</div>`).join('') + V.warnings.filter(mine).map(w => `<div class="note warn" style="margin-top:10px">${esc(msg(w))}</div>`).join('');
    return `<div class="pcard" style="grid-column:1/-1;border:2px solid ${c};background:${c}14"><h3><i style="background:${c}"></i>${t('pg.amp')}</h3>
<label style="display:flex;gap:10px;align-items:center;font-weight:600;cursor:pointer"><input type="checkbox" data-amp="on" ${on ? 'checked' : ''}> ${t('amp.enable')}</label>
<div style="color:var(--mut);font-size:12.5px;margin:6px 0 10px">${t('amp.desc')}</div>
${on ? `<div class="prow"><div>${t('sig.AMP')}<small>AMP_PIN</small></div><input class="pin ${bad.has('AMP_PIN') ? 'bad' : ''}" type="number" min="0" max="48" value="${ST.pins.AMP_PIN}" data-pin="AMP_PIN" aria-label="${esc(pinLabel('AMP_PIN'))}"></div>
<label style="display:flex;gap:10px;align-items:center;margin-top:8px;cursor:pointer"><input type="checkbox" data-amp="low" ${ST.ampLow ? 'checked' : ''}> ${t('amp.low')}</label>
${ampNotes}<div class="note warn" style="margin-top:10px">${t('amp.warn')}</div>` : ''}</div>`;
  };
  const fieldErrs = id => V.errors.filter(e => [e.pin, e.a, e.b].includes(id)).map(e => `<div class="pmsg" role="alert">${esc(msg(e))}</div>`).join('');
  const cards = groups.map(g => g === 'amp' ? ampCard() : `<div class="pcard"><h3><i style="background:${GROUP_COLOR[g]}"></i>${t('pg.' + g)}</h3>${tpl.pins.filter(id => ST.cat.pinDefs[id].group === g).map(id => {
    const def = ST.cat.pinDefs[id], sig = t('sig.' + sigOf(id));
    return `<div class="prow"><div>${sig}<small>${id}${def.share && tpl.pins.some(o => o !== id && ST.cat.pinDefs[o].share === def.share) ? ' · ' + t('shared') : ''}${id === 'TFT_RST' ? ' · ' + t('rst.hint') : ''}</small></div><input class="pin ${bad.has(id) ? 'bad' : ''}" type="number" min="${def.optional ? -1 : 0}" max="48" value="${ST.pins[id]}" data-pin="${id}" aria-label="${esc(pinLabel(id))}"></div>${fieldErrs(id)}`;
  }).join('')}</div>`).join('');
  const rows = tpl.pins.filter(id => ST.pins[id] >= 0).map(id => ({ id, n: Number(ST.pins[id]) })).sort((a, b) => a.n - b.n)
    .map(r => `<tr><td>GPIO ${r.n}</td><td><i style="background:${GROUP_COLOR[ST.cat.pinDefs[r.id].group]}"></i>${esc(pinLabel(r.id))}</td></tr>`).join('');
  const rstRow = (tpl.pins.includes('TFT_RST') && Number(ST.pins.TFT_RST) === -1) ? `<tr><td>RST (EN)</td><td><i style="background:${GROUP_COLOR.tft}"></i>${esc(pinLabel('TFT_RST'))}</td></tr>` : '';
  const notes = V.errors.map(e => `<div class="note err">${esc(msg(e))}</div>`).join('') + V.warnings.map(w => `<div class="note warn">${esc(msg(w))}</div>`).join('');
  const nErr = V.errors.length, nWarn = V.warnings.length;
  const status = nErr ? `<div class="st err" role="alert">${esc(t('pbar.err', { n: nErr, first: msg(V.errors[0]) }))}</div>`
    : `<div class="st ok">${nWarn ? t('pbar.okw', { n: nWarn }) : t('pbar.ok')}</div>`;
  const bar = `<div class="pbar"><button class="btn" data-act="go" data-arg="1">${t('btn.back')}</button>${status}${nErr ? `<button class="btn" data-act="showerr">${t('pbar.show')}</button>` : ''}<button class="btn primary ${nErr ? 'blocked' : ''}" data-act="${nErr ? 'showerr' : 'go'}" ${nErr ? 'aria-disabled="true"' : 'data-arg="3"'}>${t('btn.next')}</button></div>`;
  return `<h1 class="title">${t('s3.title')}</h1><p class="sub">${t('s3.sub')}</p>
<div class="cols"><div class="grow"><div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px">${notes}</div><div class="pgrid">${cards}</div>
<div style="margin-top:18px"><button class="btn small" data-act="resetpins">${t('s3.reset')}</button></div></div>
<div class="map"><div class="box"><h3>${t('s3.map')}</h3><div style="color:var(--mut);font-size:12.5px">${t('s3.mapn')}</div><table>${rstRow}${rows}</table></div>
</div></div>${boardBox(tpl, bad)}${bar}`;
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
${V.errors.length ? `<div class="note err" role="alert">${esc(t('gen.blocked', { first: msg(V.errors[0]) }))}<div style="margin-top:8px"><button class="btn small" data-act="go" data-arg="2">${t('gen.fix')}</button></div></div>` : ''}
<button class="btn primary" style="height:56px;font-size:17px" data-act="generate" ${busy || V.errors.length ? 'disabled' : ''}>${busy ? t('go.busy') : t('go')}</button>
<button class="btn" disabled>${t('go.upload')} · ${t('go.soon')}</button>
<div class="result" style="display:flex;flex-direction:column;gap:10px">${res}</div>
<div class="nav"><button class="btn" data-act="go" data-arg="2">${t('btn.back')}</button></div></div>`;
  const shot = `<div class="screen big" style="border-color:${tpl.accent}"><img src="${prev(tpl.id)}" alt=""><small>${t('prev.screen')}</small></div>`;
  return `<h1 class="title">${t('s4.title')}</h1><p class="sub">${t('s4.sub')}</p><div class="cols"><div class="grow" style="display:flex;flex-direction:column;gap:18px">${shot}${sums}${pipe}</div>${panel}</div>`;
}

function render() {
  const views = [viewParts, viewLook, viewPins, viewGenerate];
  let body = '';
  try { body = ST.cat ? views[ST.step]() : ''; } catch (e) { body = `<div class="note err">UI error: ${esc(e.message)}</div>`; if (typeof console !== 'undefined') console.error(e); }
  const prevScroll = (document.querySelector && document.querySelector('.main')) ? document.querySelector('.main').scrollTop : 0;
  $('app').innerHTML = sidebar() + `<main class="main">${updBar()}${body}</main>`;
  const m = document.querySelector('.main'); if (m && ST.step === prevStep) m.scrollTop = prevScroll;
  prevStep = ST.step;
  afterRender();
}
let prevStep = -1;

function afterRender() {
  if (ST.step === 1) paintPreview();
  const dz = $('drop');
  if (dz && dz.addEventListener) {
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('hot'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('hot'));
    dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('hot'); setLogoFromFile(e.dataTransfer.files[0]); });
  }
}

/* ---------- sprawdzanie nowszej wersji (GitHub) ---------- */
const DAY_MS = 864e5;
function verParts(v) { const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || '')); return m ? [+m[1], +m[2], +m[3]] : null; }
function verNewer(a, b) { const x = verParts(a), y = verParts(b); if (!x || !y) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }
function updBar() {
  if (!ST.updOn || !ST.upd) return '';
  return `<div class="updbar" role="status"><span>${t('upd.msg', { v: esc(ST.upd.latest) })}</span><button class="btn small" data-act="updopen">${t('upd.get')}</button><button class="btn small" data-act="updlater">${t('upd.later')}</button></div>`;
}
// Pytamy GitHub najwyżej raz na dobę; wynik pamiętamy, żeby pasek był widoczny także przy kolejnych startach.
async function checkUpdates() {
  ST.upd = null;
  if (!ST.updOn) return;
  const now = Date.now(), last = Number(store.get('rwc.updAt')) || 0;
  let latest = store.get('rwc.updLatest'), url = store.get('rwc.updUrl');
  if (now - last > DAY_MS || now < last) {
    let r = null; try { r = await window.rwc.checkUpdate(); } catch (e) { r = null; }
    if (r && r.ok) { latest = r.latest; url = r.url; store.set('rwc.updAt', String(now)); store.set('rwc.updLatest', latest); store.set('rwc.updUrl', url); }
  }
  const hidden = store.get('rwc.updSnoozeV') === latest && now < (Number(store.get('rwc.updSnooze')) || 0);
  if (latest && verNewer(latest, ST.version) && !hidden) ST.upd = { latest, url: url || '' };
}
function checkUpdatesLater() {
  checkUpdates().then(() => { const a = document.activeElement; if (!a || a === document.body) render(); }).catch(() => {});  // nie przerysowuj, gdy ktoś właśnie pisze
}

/* ---------- zdarzenia ---------- */
async function onAct(el) {
  const act = el.dataset.act, arg = el.dataset.arg;
  switch (act) {
    case 'go': return go(Number(arg));
    case 'lang': ST.lang = arg; setLang(arg); store.set('rwc.lang', arg); document.documentElement.lang = arg; return render();
    case 'part': { const [k, id] = arg.split(':'); return setPart(k, id); }
        case 'fit': ST.logo.fit = arg; return render();
    case 'bg': ST.logo.bg = arg; return render();
    case 'pick': { const r = await window.rwc.pickImage(t('logo.drop')); if (!r) return; if (r.error) { ST.logoMsg = t('logo.err.big', { mb: ((r.size || 0) / 1048576).toFixed(0), max: LOGO_MAX_MB }); return render(); } if (r.url) await acceptLogo(r.url, r.name, r.size || 0); return; }
    case 'defaultLogo': ST.logo.url = ST.defaultLogo; ST.logo.name = 'Radio Wilma'; ST.logoMsg = ''; return render();
    case 'updopen': if (ST.upd && ST.upd.url) window.rwc.openExternal(ST.upd.url); return;
    case 'updlater': if (ST.upd) { store.set('rwc.updSnoozeV', ST.upd.latest); store.set('rwc.updSnooze', String(Date.now() + DAY_MS)); ST.upd = null; render(); } return;
    case 'showerr': {
      const el = document.querySelector('.pin.bad') || document.querySelector('.note.err');
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (el.focus && el.tagName === 'INPUT') { el.focus({ preventScroll: true }); if (el.select) el.select(); } }
      return;
    }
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
  app.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);  // brak podglądu: bez ikony błędu
  app.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el && !el.disabled) { e.preventDefault(); onAct(el); } });
  app.addEventListener('input', e => {
    if (e.target.id === 'ssid') ST.ssid = e.target.value;
    if (e.target.id === 'wpass') ST.wpass = e.target.value;
    if (e.target.id === 'bgcolor') { ST.logo.color = e.target.value; paintPreview(); }
  });
  app.addEventListener('change', e => {
    if (e.target.dataset && e.target.dataset.upd) {
      ST.updOn = !!e.target.checked; store.set('rwc.upd', ST.updOn ? '1' : '0');
      if (ST.updOn) { store.set('rwc.updAt', '0'); checkUpdatesLater(); } else { ST.upd = null; render(); }
      return;
    }
    const id = e.target.dataset && e.target.dataset.pin;
    if (e.target.dataset && e.target.dataset.amp) { if (e.target.dataset.amp === 'on') ST.pins.AMP_PIN = e.target.checked ? 2 : -1; else ST.ampLow = e.target.checked; ST.result = null; return refresh(); }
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
  ST.updOn = store.get('rwc.upd') !== '0';
  wire();
  await refresh();
  checkUpdatesLater();
}
if (typeof window !== 'undefined' && window.rwc) boot();
