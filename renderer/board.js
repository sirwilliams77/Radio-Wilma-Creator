/* Rysunek ESP32-S3-DevKitC-1 (N16R8): wektorowy SVG, piny podświetlane kolorem funkcji.
   Układ pinów wg dokumentacji Espressif: lewy rząd J1, prawy rząd J3, USB na dole. Same atrybuty SVG (bez style=). */
const S3_LEFT = ['3V3', '3V3', 'RST', 4, 5, 6, 7, 15, 16, 17, 18, 8, 3, 46, 9, 10, 11, 12, 13, 14, '5V', 'G'];
const S3_RIGHT = ['G', 'TX', 'RX', 1, 2, 42, 41, 40, 39, 38, 37, 36, 35, 0, 45, 48, 47, 21, 20, 19, 'G', 'G'];
const S3_NOUSE = { 19: 'USB', 20: 'USB', 35: 'PSRAM', 36: 'PSRAM', 37: 'PSRAM' };  // zajęte przez USB i pamięć PSRAM (octal)
const S3_STRAP = [0, 3, 45, 46];
const S3_UART = { TX: 43, RX: 44 };

/* uses: mapa gpio -> [{color, text}], bad: Set gpio, T: tłumaczenia {psram, usb, strap, usbPort, uartPort, boot, reset} */
function boardSvg(uses, bad, T, small, rstUse) {  // rstUse: {color, text}, gdy RESET wyświetlacza jest podłączony do pinu RST/EN płytki
  const PITCH = 26, TOP = 66, BX = 208, BW = 214, W = 632, H = TOP + 22 * PITCH + 100;
  const pad = (side, i, v) => {
    const y = TOP + i * PITCH, x = side === 'L' ? BX + 12 : BX + BW - 12;
    const num = typeof v === 'number' ? v : (S3_UART[v] !== undefined ? S3_UART[v] : null);
    const power = v === '3V3' || v === '5V', gnd = v === 'G', rst = v === 'RST';
    const use = num !== null ? (uses[num] || null) : (rst && rstUse ? [rstUse] : null);
    const nouse = num !== null && S3_NOUSE[num] !== undefined && !use;
    const strap = num !== null && S3_STRAP.includes(num);
    const isBad = num !== null && bad.has(num);
    let fill = '#2A2447', stroke = '#554C86', txt = '#CFC8F5';
    if (power) { fill = '#5A2230'; stroke = '#FF6B6B'; txt = '#FFB3B3'; }
    if (gnd) { fill = '#1A1A24'; stroke = '#6B6B80'; txt = '#9A9AB0'; }
    if (rst) { fill = '#3B3410'; stroke = '#FFD34D'; txt = '#FFE69A'; }
    if (nouse) { fill = '#1A1626'; stroke = '#3C3560'; txt = '#6F6890'; }
    if (use) { fill = use[0].color; stroke = use[0].color; txt = '#0E0B1A'; }
    const label = use ? use.map(u => u.text).join(' + ') : (nouse ? S3_NOUSE[num] : (strap ? T.strap : ''));
    const lx = side === 'L' ? BX - 22 : BX + BW + 22, anchor = side === 'L' ? 'end' : 'start';
    const name = typeof v === 'number' ? 'GPIO' + v : (S3_UART[v] !== undefined ? v + ' (GPIO' + S3_UART[v] + ')' : v);
    let g = `<g><title>${name}${label ? ': ' + label : ''}</title>`;
    if (strap) g += `<circle cx="${x}" cy="${y}" r="12.5" fill="none" stroke="#FFB020" stroke-width="1.5" stroke-dasharray="3 2"/>`;
    if (isBad) g += `<circle cx="${x}" cy="${y}" r="14.5" fill="none" stroke="#FF4D6D" stroke-width="2.5"/>`;
    g += `<circle cx="${x}" cy="${y}" r="9" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`;
    // numer lub nazwa na pinie (wewnątrz płytki)
    const inner = side === 'L' ? x + 16 : x - 16;
    g += `<text x="${inner}" y="${y + 5}" text-anchor="${side === 'L' ? 'start' : 'end'}" font-size="14" font-weight="700" fill="#E9E5FF" font-family="Consolas,monospace">${typeof v === 'number' ? v : (v === 'TX' || v === 'RX' ? v : v)}</text>`;
    if (!small && label) {
      const est = 20 + label.length * 7.7, w = Math.min(176, est), fit = est > 176 ? ` textLength="${w - 18}" lengthAdjust="spacingAndGlyphs"` : '', rx = side === 'L' ? lx - w : lx;
      const col = use ? use[0].color : (nouse ? '#3C3560' : '#FFB020');
      g += `<rect x="${rx}" y="${y - 11}" width="${w}" height="22" rx="11" fill="${use ? col : 'none'}" ${use ? '' : `stroke="${col}" stroke-width="1"`} fill-opacity="${use ? 1 : 0}"/>` +
           `<text x="${rx + w / 2}" y="${y + 5}" text-anchor="middle"${fit} font-size="14" font-weight="700" fill="${use ? '#0E0B1A' : (nouse ? '#8A83B0' : '#FFD08A')}" font-family="Segoe UI,Arial,sans-serif">${label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
    }
    return g + '</g>';
  };
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="ESP32-S3-DevKitC-1">`;
  // płytka
  s += `<rect x="${BX}" y="${TOP - 34}" width="${BW}" height="${22 * PITCH + 72}" rx="14" fill="#14301F" stroke="#2F7A4B" stroke-width="2"/>`;
  // antena (obszar bez miedzi) i moduł
  s += `<rect x="${BX + 58}" y="${TOP - 26}" width="${BW - 116}" height="62" rx="4" fill="#0D1F15" stroke="#2F7A4B" stroke-width="1" stroke-dasharray="4 3"/>`;
  s += `<path d="M${BX + 70} ${TOP + 22} h10 v-26 h10 v26 h10 v-26 h10 v26 h10 v-26 h10 v26" fill="none" stroke="#9DB8A6" stroke-width="2.2" stroke-linejoin="round"/>`;
  s += `<rect x="${BX + 58}" y="${TOP + 44}" width="${BW - 116}" height="176" rx="5" fill="#B9BFC9" stroke="#E6EAF0" stroke-width="1.5"/>`;
  s += `<text x="${BX + BW / 2}" y="${TOP + 112}" text-anchor="middle" font-size="15" font-weight="800" fill="#2B3140" font-family="Segoe UI,Arial,sans-serif">ESP32-S3</text>`;
  s += `<text x="${BX + BW / 2}" y="${TOP + 131}" text-anchor="middle" font-size="13" fill="#3A4152" font-family="Segoe UI,Arial,sans-serif">WROOM-1</text>`;
  s += `<text x="${BX + BW / 2}" y="${TOP + 148}" text-anchor="middle" font-size="13" font-weight="700" fill="#3A4152" font-family="Segoe UI,Arial,sans-serif">N16R8</text>`;
  // przyciski BOOT / RST i USB na dole
  const by = TOP + 22 * PITCH - 42, uy = TOP + 22 * PITCH + 6;
  s += `<text x="${BX + 78}" y="${by - 6}" text-anchor="middle" font-size="12" fill="#BFE5CC" font-family="Segoe UI,Arial,sans-serif">${T.reset}</text><rect x="${BX + 66}" y="${by}" width="24" height="16" rx="3" fill="#2B3140" stroke="#9AA3B5"/>`;
  s += `<text x="${BX + BW - 78}" y="${by - 6}" text-anchor="middle" font-size="12" fill="#BFE5CC" font-family="Segoe UI,Arial,sans-serif">${T.boot}</text><rect x="${BX + BW - 90}" y="${by}" width="24" height="16" rx="3" fill="#2B3140" stroke="#9AA3B5"/>`;
  s += `<rect x="${BX + 34}" y="${uy}" width="46" height="26" rx="5" fill="#C9CED8" stroke="#EEF1F6" stroke-width="1.5"/><text x="${BX + 57}" y="${uy + 44}" text-anchor="middle" font-size="13" font-weight="700" fill="#BFE5CC" font-family="Segoe UI,Arial,sans-serif">${T.uartPort}</text>`;
  s += `<rect x="${BX + BW - 80}" y="${uy}" width="46" height="26" rx="5" fill="#C9CED8" stroke="#EEF1F6" stroke-width="1.5"/><text x="${BX + BW - 57}" y="${uy + 44}" text-anchor="middle" font-size="13" font-weight="700" fill="#BFE5CC" font-family="Segoe UI,Arial,sans-serif">${T.usbPort}</text>`;
  for (let i = 0; i < 22; i++) { s += pad('L', i, S3_LEFT[i]); s += pad('R', i, S3_RIGHT[i]); }
  return s + '</svg>';
}

/* mała miniatura do kafelka płytki (bez podpisów) */
function boardMini() {
  const W = 56, H = 96;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" height="46" role="img" aria-hidden="true"><rect x="8" y="2" width="40" height="92" rx="5" fill="#14301F" stroke="#2F7A4B" stroke-width="1.5"/>`;
  s += `<rect x="13" y="30" width="30" height="40" rx="2" fill="#B9BFC9"/><path d="M14 22 h5 v-10 h5 v10 h5 v-10 h5 v10 h5" fill="none" stroke="#9DB8A6" stroke-width="1.4"/>`;
  for (let i = 0; i < 11; i++) { s += `<circle cx="11.5" cy="${10 + i * 7.6}" r="1.6" fill="#FFB020"/><circle cx="44.5" cy="${10 + i * 7.6}" r="1.6" fill="#FFB020"/>`; }
  s += `<rect x="14" y="86" width="12" height="7" rx="1.5" fill="#C9CED8"/><rect x="30" y="86" width="12" height="7" rx="1.5" fill="#C9CED8"/></svg>`;
  return s;
}


/* Wyświetlacz: typowy moduł SPI z listwą pinów po lewej. pins: sygnał listwy -> {gpio, color} */
const DISP_HDR14 = ['VCC', 'GND', 'CS', 'RESET', 'DC', 'SDI', 'SCK', 'LED', 'SDO', 'T_CLK', 'T_CS', 'T_DIN', 'T_DO', 'T_IRQ'];
const DISP_HDR9 = DISP_HDR14.slice(0, 9);
const DISP_HDR_GC9A01 = ['VCC', 'GND', 'SCK', 'SDI', 'DC', 'CS', 'RESET', 'LED'];  // okrągły moduł GC9A01: SCL, SDA, DC, CS, RST, BLK
const DISP_SIGNAL = {  // id pinu w szablonie -> sygnał listwy wyświetlacza
  TFT_SCK: 'SCK', TFT_MOSI: 'SDI', TFT_DC: 'DC', TFT_CS: 'CS', TFT_RST: 'RESET', BRIGHTNESS_PIN: 'LED',
  TP_SCK: 'T_CLK', TP_MOSI: 'T_DIN', TP_MISO: 'T_DO', TP_CS: 'T_CS',
  PIN_SPI_SCK: 'SCK', PIN_SPI_MOSI: 'SDI', PIN_SPI_MISO: 'SDO', PIN_TFT_CS: 'CS', PIN_TFT_DC: 'DC', PIN_TFT_RST: 'RESET', PIN_TFT_BL: 'LED', PIN_TOUCH_CS: 'T_CS'
};
const DISP_ALIAS = { SDI: 'SDI (MOSI)', SDO: 'SDO (MISO)', RESET: 'RESET', LED: 'LED (BL)' };

function displaySvg(info, wired, T) {  // info: {name, w, h, hdr, round}
  const hdr = info.hdr, PITCH = 26, TOP = 40, BX = 190, BW = 270, W = 470;
  const H = TOP + hdr.length * PITCH + 50;
  const sw = BW - 118, sh = Math.round(sw * info.h / info.w);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${info.name}">`;
  s += `<rect x="${BX}" y="${TOP - 24}" width="${BW}" height="${hdr.length * PITCH + 38}" rx="12" fill="#14213A" stroke="#3568B5" stroke-width="2"/>`;
  s += info.round ? `<circle cx="${BX + 100 + sw / 2}" cy="${TOP - 8 + sh / 2}" r="${Math.min(sw, sh) / 2}" fill="#05070D" stroke="#7FA7E8" stroke-width="1.5"/>` : `<rect x="${BX + 100}" y="${TOP - 8}" width="${sw}" height="${sh}" rx="5" fill="#05070D" stroke="#7FA7E8" stroke-width="1.5"/>`;
  s += `<text x="${BX + 100 + sw / 2}" y="${TOP - 8 + sh / 2 - 2}" text-anchor="middle" font-size="15" font-weight="800" fill="#CFE0FF" font-family="Segoe UI,Arial,sans-serif">${info.name}</text>`;
  s += `<text x="${BX + 100 + sw / 2}" y="${TOP - 8 + sh / 2 + 16}" text-anchor="middle" font-size="13" fill="#8FB0E8" font-family="Segoe UI,Arial,sans-serif">${info.w}×${info.h}</text>`;
  hdr.forEach((sig, i) => {
    const y = TOP + i * PITCH, x = BX + 14, w = wired[sig];
    const power = sig === 'VCC', gnd = sig === 'GND';
    const col = power ? '#FF6B6B' : gnd ? '#9A9AB0' : (w ? w.color : null);
    const label = power ? '3V3' : gnd ? 'GND' : (w ? 'GPIO ' + w.gpio : (sig === 'RESET' && T.rstFree ? T.rstFree : T.unused));
    s += `<g><title>${sig}: ${label}</title><circle cx="${x}" cy="${y}" r="9" fill="${col || '#1A1626'}" stroke="${col || '#3C3560'}" stroke-width="1.4"/>`;
    s += `<text x="${x + 16}" y="${y + 5}" font-size="13" font-weight="700" fill="${col ? '#E9E5FF' : '#6F6890'}" font-family="Consolas,monospace">${DISP_ALIAS[sig] ? DISP_ALIAS[sig].split(' ')[0] : sig}</text>`;
    const cw = Math.min(150, 20 + label.length * 8.1), cx = BX - 22 - cw;
    s += col ? `<rect x="${cx}" y="${y - 11}" width="${cw}" height="22" rx="11" fill="${col}"/><text x="${cx + cw / 2}" y="${y + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="${power || gnd ? '#0E0B1A' : '#0E0B1A'}" font-family="Segoe UI,Arial,sans-serif">${label}</text>`
              : `<rect x="${cx}" y="${y - 11}" width="${cw}" height="22" rx="11" fill="none" stroke="#3C3560"/><text x="${cx + cw / 2}" y="${y + 5}" text-anchor="middle" font-size="13" fill="#8A83B0" font-family="Segoe UI,Arial,sans-serif">${label}</text>`;
    s += '</g>';
  });
  return s + '</svg>';
}
