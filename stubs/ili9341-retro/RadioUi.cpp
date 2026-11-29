#include "RadioUi.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef ARDUINO
#include <Arduino_GFX_Library.h>
#include <esp_heap_caps.h>
#else
#include "host_gfx.h"  // desktop preview build only
#endif

#include "UiFonts.h"
#include "UiIcons.h"
#include "UiWeather.h"  // built-in weather icons (kept for the web panel)

// ---------------------------------------------------------------------------
// Colors and layout (320x240, ILI9341)
// ---------------------------------------------------------------------------
static constexpr uint16_t rgb(uint8_t r, uint8_t g, uint8_t b) {
  return (uint16_t)(((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3));
}
static const uint16_t COL_BG = 0x0000;               // overlays and screensaver
static const uint16_t COL_DIM = rgb(80, 86, 96);     // no Wi-Fi icon
static const uint16_t COL_RED = rgb(235, 80, 80);    // MUTE

// Palette of the main screen (retro dial radio).
static const uint16_t MAIN_BG = rgb(20, 18, 16);
static const uint16_t MC_FREQ = rgb(247, 231, 196);
static const uint16_t MC_FM = rgb(207, 169, 98);
static const uint16_t MC_NAME = rgb(243, 234, 216);
static const uint16_t MC_GENRE = rgb(159, 145, 122);
static const uint16_t MC_STATUS = rgb(184, 170, 146);
static const uint16_t MC_STATUS_OFF = rgb(124, 113, 96);
static const uint16_t MC_PLAY = rgb(230, 194, 122);
static const uint16_t MC_WIFI = rgb(214, 197, 165);
static const uint16_t MC_BAR_OFF = rgb(70, 64, 56);
static const uint16_t MC_DIAL_TONE = rgb(26, 22, 18);  // dial ticks fade to this colour at the edges


// User-adjustable colours (web panel: Ustawienia > Wygląd), 0xRRGGBB defaults. They are used by the
// encoder screens, the Wi-Fi setup screen and the screensaver; the main screen has its own palette.
const uint32_t UI_DEFAULT_COLORS[UI_C_COUNT] = {
    0xF5F7FA,  // UI_C_CLOCK
    0xF5F7FA,  // UI_C_COLON
    0xF5F7FA,  // UI_C_DATE
    0x16A8F0,  // UI_C_DATE_ACCENT
    0x16A8F0,  // UI_C_ACCENT
    0xF5F7FA,  // UI_C_VOLUME
    0x16A8F0,  // UI_C_STATION
    0x969CA6,  // UI_C_DESC
    0x969CA6,  // UI_C_LABEL
    0xF5F7FA,  // UI_C_ARTIST
    0x28BAEE,  // UI_C_TITLE
    0xF5F7FA,  // UI_C_TEMP
    0xDEE2E8,  // UI_C_CITY
    0xDEE2E8,  // UI_C_BOTTOM
    0x3A404C,  // UI_C_DIVIDER
    0x2ECC40,  // UI_C_EQ_LOW
    0xFACC15,  // UI_C_EQ_MID
    0xEF4444,  // UI_C_EQ_HIGH
    0x1678B4,  // UI_C_FRAME (frame of the encoder screens)
};
static uint16_t C[UI_C_COUNT];
static uint16_t rgb888(uint32_t c) { return rgb((c >> 16) & 0xFF, (c >> 8) & 0xFF, c & 0xFF); }

static const int16_t SCREEN_W = 320;
static const int16_t MARGIN = 12;
static const int16_t FRAME_RADIUS = 8;

// Screensaver clock.
static const int16_t SAVER_CLOCK_H = 52;
static const int16_t SAVER_CLOCK_BASELINE = 49;
static const int16_t CLOCK_COLON_GAP = 6;
static const int16_t CLOCK_DIGIT_GAP = 4;

static const uint32_t SCROLL_STEP_MS = 30;
static const uint32_t SCROLL_PAUSE_MS = 2500;
static const int16_t SCROLL_GAP = 32;

// ---------------------------------------------------------------------------
// Off-screen surface: one shared buffer, one region at a time
// ---------------------------------------------------------------------------
static Arduino_GFX *gfx = nullptr;
static uint16_t *surface = nullptr;
static const uint32_t SURFACE_PIXELS = 320UL * 60UL;
static int16_t surfX = 0, surfY = 0, surfW = 0, surfH = 0;

static void beginSurface(int16_t x, int16_t y, int16_t w, int16_t h) {
  surfX = x;
  surfY = y;
  surfW = w;
  surfH = h;
  memset(surface, 0, (size_t)w * h * sizeof(uint16_t));
}

// Copy of the whole screen (320x240 RGB565 in PSRAM) for the live preview in the web panel.
static const int16_t SCREEN_H = 240;
static uint16_t *shadow = nullptr;
static uint32_t shadowVersion = 0;
static uint32_t shadowRowVersion[SCREEN_H] = {0};  // version of the last change of each row

static void markShadowRows(int16_t y, int16_t h) {
  ++shadowVersion;
  for (int16_t yy = y < 0 ? 0 : y; yy < y + h && yy < SCREEN_H; ++yy) shadowRowVersion[yy] = shadowVersion;
}

static void shadowBlit(int16_t x, int16_t y, const uint16_t *pixels, int16_t w, int16_t h) {
  if (shadow == nullptr) return;
  for (int16_t row = 0; row < h; ++row) {
    const int16_t yy = y + row;
    if (yy < 0 || yy >= SCREEN_H) continue;
    for (int16_t col = 0; col < w; ++col) {
      const int16_t xx = x + col;
      if (xx >= 0 && xx < SCREEN_W) shadow[(uint32_t)yy * SCREEN_W + xx] = pixels[(uint32_t)row * w + col];
    }
  }
  markShadowRows(y, h);
}

static void shadowFill(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color) {
  if (shadow == nullptr) return;
  for (int16_t yy = y; yy < y + h; ++yy) {
    if (yy < 0 || yy >= SCREEN_H) continue;
    for (int16_t xx = x; xx < x + w; ++xx) {
      if (xx >= 0 && xx < SCREEN_W) shadow[(uint32_t)yy * SCREEN_W + xx] = color;
    }
  }
  markShadowRows(y, h);
}

// Temporary full-screen views (encoders): while one is shown the main screen keeps its
// state but nothing of it is sent to the display; it is redrawn completely afterwards.
enum UiOverlay : uint8_t { OVERLAY_NONE, OVERLAY_STATIONS, OVERLAY_VOLUME, OVERLAY_SETUP, OVERLAY_CAL, OVERLAY_SAVER };
static uint8_t overlayMode = OVERLAY_NONE;

static void pushSurface() {
  gfx->draw16bitRGBBitmap(surfX, surfY, surface, surfW, surfH);
  shadowBlit(surfX, surfY, surface, surfW, surfH);
}

static void flushSurface() {
  if (overlayMode != OVERLAY_NONE) return;  // main screen hidden
  pushSurface();
}

static inline uint16_t blend565(uint16_t bg, uint16_t fg, uint8_t alpha) {
  if (alpha >= 15) return fg;
  if (alpha == 0) return bg;
  const int rb = (bg >> 11) & 0x1F, gb = (bg >> 5) & 0x3F, bb = bg & 0x1F;
  const int rf = (fg >> 11) & 0x1F, gf = (fg >> 5) & 0x3F, bf = fg & 0x1F;
  const int r = rb + (rf - rb) * alpha / 15;
  const int g = gb + (gf - gb) * alpha / 15;
  const int b = bb + (bf - bb) * alpha / 15;
  return (uint16_t)((r << 11) | (g << 5) | b);
}

static void surfFillRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color) {
  x -= surfX;
  y -= surfY;
  for (int16_t yy = y; yy < y + h; ++yy) {
    if (yy < 0 || yy >= surfH) continue;
    for (int16_t xx = x; xx < x + w; ++xx) {
      if (xx >= 0 && xx < surfW) surface[(uint32_t)yy * surfW + xx] = color;
    }
  }
}

// Draws a 4-bit alpha mask (glyph or icon) at absolute screen coordinates.
static void surfDrawMask(const uint8_t *bits, int16_t w, int16_t h, int16_t x, int16_t y,
                         uint16_t color) {
  x -= surfX;
  y -= surfY;
  uint32_t pixel = 0;
  for (int16_t row = 0; row < h; ++row) {
    const int16_t yy = y + row;
    for (int16_t col = 0; col < w; ++col, ++pixel) {
      const uint8_t packed = bits[pixel >> 1];
      const uint8_t alpha = (pixel & 1) ? (packed & 0x0F) : (packed >> 4);
      const int16_t xx = x + col;
      if (alpha == 0 || yy < 0 || yy >= surfH || xx < 0 || xx >= surfW) continue;
      uint16_t &dst = surface[(uint32_t)yy * surfW + xx];
      dst = blend565(dst, color, alpha);
    }
  }
}

static void surfDrawIcon(const UiMask &icon, int16_t x, int16_t y, uint16_t color) {
  surfDrawMask(icon.bits, icon.width, icon.height, x, y, color);
}

// ---------------------------------------------------------------------------
// UTF-8 text
// ---------------------------------------------------------------------------
static uint16_t nextCodepoint(const char *&p) {
  const uint8_t c = (uint8_t)*p;
  if (c == 0) return 0;
  ++p;
  if (c < 0x80) return c;
  if ((c & 0xE0) == 0xC0 && ((uint8_t)p[0] & 0xC0) == 0x80) {
    const uint16_t cp = ((c & 0x1F) << 6) | ((uint8_t)p[0] & 0x3F);
    p += 1;
    return cp;
  }
  if ((c & 0xF0) == 0xE0 && ((uint8_t)p[0] & 0xC0) == 0x80 && ((uint8_t)p[1] & 0xC0) == 0x80) {
    const uint16_t cp = ((c & 0x0F) << 12) | (((uint8_t)p[0] & 0x3F) << 6) | ((uint8_t)p[1] & 0x3F);
    p += 2;
    return cp;
  }
  while (((uint8_t)*p & 0xC0) == 0x80) ++p;  // skip a broken or 4-byte sequence
  return '?';
}

static const UiGlyph *findGlyph(const UiFont &font, uint16_t cp) {
  int lo = 0, hi = (int)font.glyphCount - 1;
  while (lo <= hi) {
    const int mid = (lo + hi) / 2;
    const uint16_t v = font.glyphs[mid].codepoint;
    if (v == cp) return &font.glyphs[mid];
    if (v < cp) lo = mid + 1;
    else hi = mid - 1;
  }
  return nullptr;
}

static const UiGlyph *glyphOrFallback(const UiFont &font, uint16_t cp) {
  const UiGlyph *g = findGlyph(font, cp);
  return g ? g : findGlyph(font, '?');
}

static int16_t textWidth(const UiFont &font, const char *text, int8_t spacing = 0) {
  int16_t width = 0;
  bool first = true;
  for (const char *p = text; *p;) {
    const UiGlyph *g = glyphOrFallback(font, nextCodepoint(p));
    if (!g) continue;
    if (!first) width += spacing;
    width += g->xAdvance;
    first = false;
  }
  return width;
}

// Draws text with its pen starting at x; returns the pen position after the text.
static int16_t drawText(const UiFont &font, const char *text, int16_t x, int16_t baseline,
                        uint16_t color, int8_t spacing = 0) {
  for (const char *p = text; *p;) {
    const UiGlyph *g = glyphOrFallback(font, nextCodepoint(p));
    if (!g) continue;
    if (x >= surfX + surfW) break;
    if (g->width && x + g->xOffset + g->width > surfX) {
      surfDrawMask(font.bitmap + g->offset, g->width, g->height, x + g->xOffset,
                   baseline + g->yOffset, color);
    }
    x += g->xAdvance + spacing;
  }
  return x;
}

// Copies text into out, cut on a character boundary and ended with "…" if needed.
static void ellipsize(const UiFont &font, const char *text, int16_t maxWidth, char *out,
                      size_t outSize) {
  strncpy(out, text, outSize - 1);
  out[outSize - 1] = '\0';
  if (textWidth(font, out) <= maxWidth) return;
  const char *ellipsis = "\xE2\x80\xA6";
  const int16_t budget = maxWidth - textWidth(font, ellipsis);
  int16_t width = 0;
  const char *p = text;
  const char *cut = text;
  while (*p) {
    const char *before = p;
    const UiGlyph *g = glyphOrFallback(font, nextCodepoint(p));
    const int16_t adv = g ? g->xAdvance : 0;
    if (width + adv > budget) {
      cut = before;
      break;
    }
    width += adv;
    cut = p;
  }
  size_t len = (size_t)(cut - text);
  while (len > 0 && text[len - 1] == ' ') --len;
  if (len + 4 > outSize) len = outSize - 4;
  memcpy(out, text, len);
  memcpy(out + len, ellipsis, 4);  // 3 bytes + terminator
}


static void surfRoundRect(int16_t x0, int16_t y0, int16_t x1, int16_t y1, int16_t r, bool filled,
                          uint16_t fill, bool outlined, uint16_t line);

// ---------------------------------------------------------------------------
// Single text line with automatic marquee scrolling when it does not fit
// ---------------------------------------------------------------------------
struct TextLine {
  int16_t x, y, w, h;
  int16_t baseline;  // absolute screen y
  const UiFont *font;
  uint16_t color;
  int8_t spacing;    // extra pixels between glyphs
  char text[160];
  int16_t width;
  int16_t offset;
  bool scrolling;
  uint32_t nextStepAt;
};

// Station name and description: right-aligned next to the frequency (mainly capitals).
static TextLine stationLine = {120, 44, 188, 20, 59, &FONT_TITLE, MC_NAME, 0, "", 0, 0, false, 0};
static TextLine genreLine = {120, 65, 188, 11, 73, &FONT_LABEL, MC_GENRE, 1, "", 0, 0, false, 0};

static void renderLine(TextLine &line) {
  beginSurface(line.x, line.y, line.w, line.h);
  surfFillRect(line.x, line.y, line.w, line.h, MAIN_BG);
  if (!line.scrolling) {  // fits: aligned to the right edge of its field
    drawText(*line.font, line.text, line.x + line.w - line.width, line.baseline, line.color, line.spacing);
  } else {
    const int16_t start = line.x - line.offset;
    drawText(*line.font, line.text, start, line.baseline, line.color, line.spacing);
    drawText(*line.font, line.text, start + line.width + SCROLL_GAP, line.baseline, line.color, line.spacing);
  }
  flushSurface();
}

static void setLine(TextLine &line, const char *text) {
  if (strcmp(text, line.text) == 0) return;
  strncpy(line.text, text, sizeof(line.text) - 1);
  line.text[sizeof(line.text) - 1] = '\0';
  line.width = textWidth(*line.font, line.text, line.spacing);
  line.offset = 0;
  line.scrolling = line.width > line.w;
  line.nextStepAt = millis() + SCROLL_PAUSE_MS;
  renderLine(line);
}

static void tickLine(TextLine &line, uint32_t now) {
  if (!line.scrolling || (int32_t)(now - line.nextStepAt) < 0) return;
  ++line.offset;
  if (line.offset >= line.width + SCROLL_GAP) {
    line.offset = 0;
    line.nextStepAt = now + SCROLL_PAUSE_MS;
  } else {
    line.nextStepAt = now + SCROLL_STEP_MS;
  }
  renderLine(line);
}

// ---------------------------------------------------------------------------
// Main screen: retro radio with a rotating FM dial (320x240)
//
//   y   0.. 26  status: play/pause, IP address, Wi-Fi, signal
//   y  36..76   frequency (left), station name and description (right)
//   y  84..204  cylindrical FM scale with a fixed red needle
//   y 204..240  previous / current / next station and < > arrows
//
// Station number N on the list sits at a fixed, pseudo-random place of the scale
// (one of 103 slots, 87.5 .. 108.0 MHz in 0.2 MHz steps), not in list order.
// ---------------------------------------------------------------------------
static const int16_t STATUS_H = 26;
static const int16_t FREQ_X = 12, FREQ_Y = 36, FREQ_W = 104, FREQ_H = 40, FREQ_BASELINE = 66;
static const int16_t NAME_X = 120, NAME_W = 188;
static const int16_t DIAL_X = 12, DIAL_Y = 84, DIAL_W = 296, DIAL_H = 120;
static const int16_t DIAL_STRIP_H = 60;  // the dial is sent in two strips (surface = 320x60)
static const int16_t FOOT_Y = 204, FOOT_H = 36;

static const float FM_MIN = 87.5f, FM_MAX = 108.0f, FM_STATION_STEP = 0.2f;
static const float DIAL_RAD_PER_MHZ = 0.175f;  // angle of the drum per MHz
static const uint32_t DIAL_FRAME_MS = 50;      // ~20 frames per second while the drum turns

// ---------------------------------------------------------------------------
// Main screen state
// ---------------------------------------------------------------------------
static bool wifiConnected = false;
static uint8_t wifiBars = 0;
static bool trackPaused = false;
static bool tuned = false;                // false: station searched in the web panel, no place on the scale
static uint8_t tuneNumber = 0, tuneCount = 0;
static float dialFreq = FM_MIN, dialTarget = FM_MIN;
static bool dialMoving = false;
static uint32_t dialAt = 0;
static char genreText[48] = "";
static char descText[160] = "";
static char statusKey[64] = "";
static char addressText[24] = "";  // IP address of the radio (status row)
static char freqShown[16] = "";
static char footKey[128] = "";

// Weather icons of the web panel (not shown on the radio screen).
static const uint8_t WX_KINDS = sizeof(WEATHER_ICONS) / sizeof(WEATHER_ICONS[0]);
static const uint16_t *customWeatherIcons[WX_KINDS] = {nullptr};
static bool wxAnimOn = true;

// Time for the screensaver (not shown on the main screen).
static bool haveTime = false;
static struct tm shownTime;

static const char *const WEEKDAYS[] = {"Niedziela", "Poniedziałek", "Wtorek", "Środa",
                                       "Czwartek", "Piątek", "Sobota"};
static const char *const MONTHS[] = {"stycznia", "lutego", "marca", "kwietnia",
                                     "maja", "czerwca", "lipca", "sierpnia",
                                     "września", "października", "listopada", "grudnia"};

static uint16_t mix565(uint16_t bg, uint16_t fg, uint8_t alpha) {  // alpha 0..255
  const int rb = (bg >> 11) & 0x1F, gb = (bg >> 5) & 0x3F, bb = bg & 0x1F;
  const int rf = (fg >> 11) & 0x1F, gf = (fg >> 5) & 0x3F, bf = fg & 0x1F;
  const int r = rb + (rf - rb) * alpha / 255;
  const int g = gb + (gf - gb) * alpha / 255;
  const int b = bb + (bf - bb) * alpha / 255;
  return (uint16_t)((r << 11) | (g << 5) | b);
}

static void beginMainSurface(int16_t x, int16_t y, int16_t w, int16_t h) {
  beginSurface(x, y, w, h);
  surfFillRect(x, y, w, h, MAIN_BG);
}

// Mixes a colour into the surface; alpha 0..255.
static void surfBlendRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color, uint8_t alpha) {
  x -= surfX;
  y -= surfY;
  for (int16_t yy = y; yy < y + h; ++yy) {
    if (yy < 0 || yy >= surfH) continue;
    for (int16_t xx = x; xx < x + w; ++xx) {
      if (xx < 0 || xx >= surfW) continue;
      uint16_t &dst = surface[(uint32_t)yy * surfW + xx];
      dst = mix565(dst, color, alpha);
    }
  }
}

static void surfLine(int16_t x0, int16_t y0, int16_t x1, int16_t y1, int16_t thick, uint16_t color) {
  const int16_t dx = x1 - x0, dy = y1 - y0;
  const int16_t n = (dx < 0 ? -dx : dx) > (dy < 0 ? -dy : dy) ? (dx < 0 ? -dx : dx) : (dy < 0 ? -dy : dy);
  for (int16_t i = 0; i <= n; ++i) {
    const int16_t x = n ? x0 + (int32_t)dx * i / n : x0;
    const int16_t y = n ? y0 + (int32_t)dy * i / n : y0;
    surfFillRect(x - thick / 2, y - thick / 2, thick, thick, color);
  }
}

// A 4-bit alpha mask drawn narrower or wider (the dial numerals follow the curve of the drum).
static void surfDrawMaskScaled(const uint8_t *bits, int16_t w, int16_t h, int16_t x, int16_t y,
                               uint16_t color, float scaleX) {
  int16_t dw = (int16_t)(w * scaleX + 0.5f);
  if (dw < 1) dw = 1;
  x -= surfX;
  y -= surfY;
  for (int16_t row = 0; row < h; ++row) {
    const int16_t yy = y + row;
    if (yy < 0 || yy >= surfH) continue;
    for (int16_t dc = 0; dc < dw; ++dc) {
      const int16_t xx = x + dc;
      if (xx < 0 || xx >= surfW) continue;
      int16_t s0 = (int16_t)((int32_t)dc * w / dw), s1 = (int16_t)((int32_t)(dc + 1) * w / dw);
      if (s1 <= s0) s1 = s0 + 1;
      if (s1 > w) s1 = w;
      uint32_t sum = 0;
      for (int16_t sc = s0; sc < s1; ++sc) {
        const uint32_t pixel = (uint32_t)row * w + sc;
        const uint8_t packed = bits[pixel >> 1];
        sum += (pixel & 1) ? (packed & 0x0F) : (packed >> 4);
      }
      const uint8_t alpha = (uint8_t)(sum / (uint32_t)(s1 - s0));
      if (alpha == 0) continue;
      uint16_t &dst = surface[(uint32_t)yy * surfW + xx];
      dst = blend565(dst, color, alpha);
    }
  }
}

// Text centred on centerX with every glyph narrowed by scaleX.
static void drawTextScaled(const UiFont &font, const char *text, int16_t centerX, int16_t baseline,
                           uint16_t color, float scaleX) {
  float total = 0;
  for (const char *p = text; *p;) {
    const UiGlyph *g = glyphOrFallback(font, nextCodepoint(p));
    if (g) total += g->xAdvance * scaleX;
  }
  float pen = centerX - total / 2;
  for (const char *p = text; *p;) {
    const UiGlyph *g = glyphOrFallback(font, nextCodepoint(p));
    if (!g) continue;
    if (g->width) {
      surfDrawMaskScaled(font.bitmap + g->offset, g->width, g->height,
                         (int16_t)(pen + g->xOffset * scaleX + 0.5f), baseline + g->yOffset, color, scaleX);
    }
    pen += g->xAdvance * scaleX;
  }
}

// Station names are shown in capitals (Latin-1 and Polish letters).
static void upperUtf8(const char *in, char *out, size_t outSize) {
  size_t n = 0;
  for (const char *p = in; *p;) {
    uint16_t cp = nextCodepoint(p);
    if (cp >= 'a' && cp <= 'z') cp -= 32;
    else if (cp >= 0xE0 && cp <= 0xFE && cp != 0xF7) cp -= 0x20;
    else if (cp == 0x105 || cp == 0x107 || cp == 0x119 || cp == 0x142 || cp == 0x144 ||
             cp == 0x15B || cp == 0x17A || cp == 0x17C) cp -= 1;
    if (n + 4 > outSize) break;
    if (cp < 0x80) {
      out[n++] = (char)cp;
    } else if (cp < 0x800) {
      out[n++] = (char)(0xC0 | (cp >> 6));
      out[n++] = (char)(0x80 | (cp & 0x3F));
    } else {
      out[n++] = (char)(0xE0 | (cp >> 12));
      out[n++] = (char)(0x80 | ((cp >> 6) & 0x3F));
      out[n++] = (char)(0x80 | (cp & 0x3F));
    }
  }
  out[n] = '\0';
}

// Stations with a real frequency (set in the web panel) sit exactly there. The others get a
// fixed pseudo-random slot of the scale (103 slots, 0.2 MHz) that is not taken by a real one.
static UiStationFreq freqLookup = nullptr;

static float stationFreq(uint16_t number) {  // number counted from 1
  static uint8_t slotOf[103];
  static bool ready = false;
  if (!ready) {
    for (uint8_t i = 0; i < 103; ++i) slotOf[i] = i;
    uint32_t seed = 0x2F6E2B1u;
    for (int i = 102; i > 0; --i) {
      seed = seed * 1664525u + 1013904223u;
      const int j = (int)((seed >> 8) % (uint32_t)(i + 1));
      const uint8_t t = slotOf[i];
      slotOf[i] = slotOf[j];
      slotOf[j] = t;
    }
    ready = true;
  }
  const uint16_t idx = number ? (uint16_t)(number - 1) : 0;
  if (freqLookup) {
    const uint16_t real = freqLookup(idx);
    if (real >= 875 && real <= 1080) return (float)real / 10.0f;
  }
  uint8_t slot = slotOf[idx % 103];
  if (freqLookup) {
    for (int tries = 0; tries < 103; ++tries) {
      const float f = FM_MIN + FM_STATION_STEP * (float)slot;
      bool taken = false;
      for (uint16_t k = 0; k < tuneCount && !taken; ++k) {
        const uint16_t real = freqLookup(k);
        if (real >= 875 && real <= 1080 && fabsf((float)real / 10.0f - f) < 0.15f) taken = true;
      }
      if (!taken) break;
      slot = (uint8_t)((slot + 1) % 103);
    }
  }
  return FM_MIN + FM_STATION_STEP * (float)slot;
}

// ---------------------------------------------------------------------------
// Status row: play / pause, Wi-Fi and signal strength
// ---------------------------------------------------------------------------
static void renderStatus() {
  char key[sizeof(statusKey)];
  snprintf(key, sizeof(key), "%d%d%u|%s", trackPaused, wifiConnected, wifiBars, addressText);
  if (strcmp(key, statusKey) == 0) return;
  strcpy(statusKey, key);

  beginMainSurface(0, 0, SCREEN_W, STATUS_H);
  const int16_t gx = MARGIN + 4, gy = 8;
  if (trackPaused) {
    surfFillRect(gx, gy, 3, 9, MC_STATUS_OFF);
    surfFillRect(gx + 5, gy, 3, 9, MC_STATUS_OFF);
  } else {
    for (int16_t r = 0; r < 9; ++r) {  // triangle pointing right
      const float d = fabsf(r - 4.0f);
      int16_t w = (int16_t)(8.0f - 1.8f * d);
      if (w < 1) w = 1;
      surfFillRect(gx, gy + r, w, 1, MC_PLAY);
    }
  }
  drawText(FONT_LABEL, trackPaused ? "WSTRZYMANO" : "ODTWARZANIE", gx + 14, 17,
           trackPaused ? MC_STATUS_OFF : MC_STATUS, 1);

  const int16_t barsX = SCREEN_W - MARGIN - 15;
  for (uint8_t i = 0; i < 4; ++i) {
    const int16_t barH = 4 + i * 2;
    surfFillRect(barsX + i * 4, 20 - barH, 3, barH, (wifiConnected && i < wifiBars) ? MC_WIFI : MC_BAR_OFF);
  }
  const int16_t wifiX = barsX - 9 - ICON_WIFI.width;
  surfDrawIcon(ICON_WIFI, wifiX, 7, wifiConnected ? MC_WIFI : COL_DIM);
  // IP address between the play status and the Wi-Fi icon.
  if (addressText[0]) {
    const int16_t left = gx + 14 + 76, right = wifiX - 8;  // free space of the row
    char fitted[24];
    ellipsize(FONT_SMALL, addressText, right - left, fitted, sizeof(fitted));
    drawText(FONT_SMALL, fitted, right - textWidth(FONT_SMALL, fitted), 17, wifiConnected ? MC_STATUS : MC_STATUS_OFF);
  }
  flushSurface();
}

// ---------------------------------------------------------------------------
// Frequency readout
// ---------------------------------------------------------------------------
static void renderFreq(bool force) {
  char text[16];
  if (tuned) {
    const int tenths = (int)(dialFreq * 10.0f + 0.5f);
    snprintf(text, sizeof(text), "%d.%d", tenths / 10, tenths % 10);
  } else {
    strcpy(text, "--.-");
  }
  if (!force && strcmp(text, freqShown) == 0) return;
  strcpy(freqShown, text);

  beginMainSurface(FREQ_X, FREQ_Y, FREQ_W, FREQ_H);
  const int16_t end = drawText(FONT_STATION, text, FREQ_X, FREQ_BASELINE, MC_FREQ);
  drawText(FONT_TOP, "FM", end + 4, FREQ_BASELINE, MC_FM);
  flushSurface();
}

// ---------------------------------------------------------------------------
// Rotating FM scale
// ---------------------------------------------------------------------------
static uint16_t *dialBg = nullptr;  // DIAL_W x DIAL_H: drum shading, glass glare, frame

struct Stop { float p, r, g, b, a; };

static void sampleStops(const Stop *s, int n, float p, float &r, float &g, float &b, float &a) {
  if (p <= s[0].p) { r = s[0].r; g = s[0].g; b = s[0].b; a = s[0].a; return; }
  for (int i = 1; i < n; ++i) {
    if (p <= s[i].p) {
      const float t = (p - s[i - 1].p) / (s[i].p - s[i - 1].p);
      r = s[i - 1].r + (s[i].r - s[i - 1].r) * t;
      g = s[i - 1].g + (s[i].g - s[i - 1].g) * t;
      b = s[i - 1].b + (s[i].b - s[i - 1].b) * t;
      a = s[i - 1].a + (s[i].a - s[i - 1].a) * t;
      return;
    }
  }
  r = s[n - 1].r; g = s[n - 1].g; b = s[n - 1].b; a = s[n - 1].a;
}

static inline void overColor(float &r, float &g, float &b, float sr, float sg, float sb, float a) {
  r += (sr - r) * a;
  g += (sg - g) * a;
  b += (sb - b) * a;
}

static void buildDialBg() {
  const size_t n = (size_t)DIAL_W * DIAL_H;
#ifdef ARDUINO
  if (dialBg == nullptr) dialBg = (uint16_t *)heap_caps_malloc(n * 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
#endif
  if (dialBg == nullptr) dialBg = (uint16_t *)malloc(n * 2);
  if (dialBg == nullptr) return;

  static const Stop DRUM[] = {{0.00f, 12, 10, 8, 1}, {0.25f, 28, 24, 20, 1}, {0.50f, 37, 31, 25, 1},
                              {0.75f, 28, 24, 20, 1}, {1.00f, 12, 10, 8, 1}};
  // Edge shading of the drum and the warm glow of the lamp in the middle.
  static const Stop LAMP[] = {{0.00f, 5, 4, 3, 0.94f},      {0.14f, 10, 9, 8, 0.55f},
                              {0.38f, 255, 195, 110, 0.07f}, {0.50f, 255, 210, 140, 0.12f},
                              {0.62f, 255, 195, 110, 0.07f}, {0.86f, 10, 9, 8, 0.55f},
                              {1.00f, 5, 4, 3, 0.94f}};
  const float bgR = (MAIN_BG >> 11 & 0x1F) * 255.0f / 31, bgG = (MAIN_BG >> 5 & 0x3F) * 255.0f / 63,
              bgB = (MAIN_BG & 0x1F) * 255.0f / 31;
  const float radius = 8.0f, halfW = DIAL_W * 0.5f, halfH = DIAL_H * 0.5f;

  for (int16_t y = 0; y < DIAL_H; ++y) {
    const float fy = y / (float)(DIAL_H - 1);
    float vAlpha = 0;
    if (fy < 0.2f) vAlpha = 0.65f * (1.0f - fy / 0.2f);
    else if (fy > 0.8f) vAlpha = 0.70f * ((fy - 0.8f) / 0.2f);
    float glare = 0;  // glass reflection in the upper 44 %
    const float gy = y / (DIAL_H * 0.44f);
    if (gy < 0.65f) glare = 0.06f + (0.015f - 0.06f) * (gy / 0.65f);
    else if (gy < 1.0f) glare = 0.015f * (1.0f - (gy - 0.65f) / 0.35f);
    const bool guide = (y == 20 || y == DIAL_H - 20);

    for (int16_t x = 0; x < DIAL_W; ++x) {
      const float fx = x / (float)(DIAL_W - 1);
      float r, g, b, a, lr, lg, lb;
      sampleStops(DRUM, 5, fx, r, g, b, a);
      sampleStops(LAMP, 7, fx, lr, lg, lb, a);
      overColor(r, g, b, lr, lg, lb, a);
      overColor(r, g, b, 0, 0, 0, vAlpha);
      if (glare > 0) overColor(r, g, b, 255, 250, 240, glare);
      if (guide) overColor(r, g, b, 225, 190, 125, 0.14f);

      // Rounded window: thin gold edge inside, background colour outside.
      const float qx = fabsf(x + 0.5f - halfW) - (halfW - radius), qy = fabsf(y + 0.5f - halfH) - (halfH - radius);
      const float ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
      const float d = sqrtf(ox * ox + oy * oy) + fminf(fmaxf(qx, qy), 0.0f) - radius;
      float ring = d + 1.0f;
      ring = ring < 0 ? 0 : (ring > 1 ? 1 : ring);
      if (ring > 0) overColor(r, g, b, 212, 175, 55, ring * 0.30f);
      float cover = 0.5f - d;
      cover = cover < 0 ? 0 : (cover > 1 ? 1 : cover);
      overColor(r, g, b, bgR, bgG, bgB, 1.0f - cover);

      dialBg[(size_t)y * DIAL_W + x] = rgb((uint8_t)(r + 0.5f), (uint8_t)(g + 0.5f), (uint8_t)(b + 0.5f));
    }
  }
}

static uint16_t dialFade(uint16_t color, float alpha) {
  if (alpha >= 1.0f) return color;
  if (alpha <= 0.0f) return MC_DIAL_TONE;
  return mix565(MC_DIAL_TONE, color, (uint8_t)(alpha * 255.0f));
}

struct DialTick {
  int16_t x;
  uint8_t kind;  // 0 = 0.2 MHz, 1 = odd MHz, 2 = even MHz with a number
  float scale;   // cos of the angle on the drum: 1 in the middle, 0 at the edges
  int16_t mhz;
};
struct DialStation {
  int16_t x;
  float scale;
  bool tuned;
};
static DialTick dialTicks[128];
static DialStation dialStations[128];
static uint8_t dialTickCount = 0, dialStationCount = 0;

// Position of a frequency on the front half of the drum.
static bool dialProject(float freq, float center, int16_t &x, float &scale) {
  const float theta = (freq - center) * DIAL_RAD_PER_MHZ;
  if (theta <= -1.5707963f || theta >= 1.5707963f) return false;
  x = (int16_t)(DIAL_W * 0.5f + DIAL_W * 0.51f * sinf(theta) + 0.5f);
  scale = cosf(theta);
  return true;
}

static void dialCollect() {
  dialTickCount = 0;
  dialStationCount = 0;
  const float center = dialFreq;
  int kFirst = (int)floorf((center - 9.0f) * 5.0f), kLast = (int)ceilf((center + 9.0f) * 5.0f);
  if (kFirst < 438) kFirst = 438;  // 87.6 MHz
  if (kLast > 540) kLast = 540;    // 108.0 MHz
  for (int k = kFirst; k <= kLast && dialTickCount < 128; ++k) {
    int16_t x;
    float scale;
    if (!dialProject(k * 0.2f, center, x, scale)) continue;
    DialTick &t = dialTicks[dialTickCount++];
    t.x = x;
    t.scale = scale;
    t.mhz = (int16_t)(k / 5);
    t.kind = (k % 5 != 0) ? 0 : ((t.mhz % 2 == 0) ? 2 : 1);
  }
  if (tuneCount == 0) return;
  for (int i = 0; i < (int)tuneCount && dialStationCount < 128; ++i) {
    const float f = stationFreq((uint16_t)(i + 1));
    int16_t x;
    float scale;
    if (!dialProject(f, center, x, scale)) continue;
    DialStation &s = dialStations[dialStationCount++];
    s.x = x;
    s.scale = scale;
    s.tuned = fabsf(f - center) < 0.15f;
  }
}

static void drawDialStrip() {
  const int16_t centerY = DIAL_H / 2;
  const int16_t labelBaseline = centerY + 1 + FONT_ARTIST.capHeight / 2;

  for (uint8_t i = 0; i < dialTickCount; ++i) {
    const DialTick &t = dialTicks[i];
    const float alpha = powf(t.scale, 0.85f);
    if (alpha < 0.06f) continue;
    const int16_t w = t.scale > 0.55f ? 2 : 1;
    const int16_t x0 = DIAL_X + t.x - (w == 2 ? 1 : 0);
    if (t.kind == 2) {
      const uint16_t color = dialFade(rgb(248, 232, 198), 0.95f * alpha);
      surfFillRect(x0, DIAL_Y + 20, w, 16, color);
      surfFillRect(x0, DIAL_Y + DIAL_H - 20 - 16, w, 16, color);
      char number[12];
      snprintf(number, sizeof(number), "%d", t.mhz);
      drawTextScaled(FONT_ARTIST, number, DIAL_X + t.x, DIAL_Y + labelBaseline,
                     dialFade(rgb(247, 231, 196), alpha), t.scale < 0.35f ? 0.35f : t.scale);
    } else if (t.kind == 1) {
      const uint16_t color = dialFade(rgb(224, 196, 142), 0.72f * alpha);
      surfFillRect(x0, DIAL_Y + 20, w, 13, color);
      surfFillRect(x0, DIAL_Y + DIAL_H - 20 - 13, w, 13, color);
      const int16_t dot = t.scale > 0.5f ? 2 : 1;
      surfFillRect(DIAL_X + t.x - dot / 2, DIAL_Y + centerY - dot / 2, dot, dot,
                   dialFade(rgb(212, 175, 106), 0.45f * alpha));
    } else {
      const uint16_t color = dialFade(rgb(196, 172, 128), 0.42f * alpha);
      surfFillRect(x0, DIAL_Y + 20, 1 + (w - 1), 8, color);
      surfFillRect(x0, DIAL_Y + DIAL_H - 20 - 8, 1 + (w - 1), 8, color);
    }
  }

  // Small diamonds above the scale mark the places of the stations from the list.
  for (uint8_t i = 0; i < dialStationCount; ++i) {
    const DialStation &s = dialStations[i];
    const float alpha = powf(s.scale, 1.1f);
    if (alpha < 0.1f) continue;
    const uint16_t color = s.tuned ? dialFade(rgb(255, 75, 62), alpha) : dialFade(rgb(229, 184, 105), 0.75f * alpha);
    for (int16_t r = 0; r < 7; ++r) {
      int16_t w = (int16_t)(5.0f * s.scale * (1.0f - fabsf(r - 3.0f) / 3.4f) + 0.5f);
      if (w < 1) w = 1;
      surfFillRect(DIAL_X + s.x - w / 2, DIAL_Y + 9 + r, w, 1, color);
    }
  }

  drawText(FONT_LABEL, "FM \xE2\x80\xA2 MHz",
           DIAL_X + (DIAL_W - textWidth(FONT_LABEL, "FM \xE2\x80\xA2 MHz", 1)) / 2, DIAL_Y + DIAL_H - 7,
           rgb(100, 90, 68), 1);

  // Fixed red needle with a glow.
  const int16_t cx = DIAL_X + DIAL_W / 2;
  static const uint8_t GLOW[5] = {90, 55, 32, 18, 8};
  const uint16_t red = rgb(255, 40, 30);
  for (int16_t d = 1; d <= 5; ++d) {
    surfBlendRect(cx - 1 - d, DIAL_Y + 3, 1, DIAL_H - 6, red, GLOW[d - 1]);
    surfBlendRect(cx + d, DIAL_Y + 3, 1, DIAL_H - 6, red, GLOW[d - 1]);
  }
  for (int16_t ly = 3; ly < DIAL_H - 3; ++ly) {
    const float t = (ly - 3) / (float)(DIAL_H - 7);
    const uint16_t col = t < 0.5f ? mix565(rgb(255, 59, 48), rgb(230, 25, 25), (uint8_t)(t * 2 * 255))
                                   : mix565(rgb(230, 25, 25), rgb(184, 16, 16), (uint8_t)((t - 0.5f) * 2 * 255));
    surfFillRect(cx - 1, DIAL_Y + ly, 2, 1, col);
  }
  for (int16_t r = 0; r < 3; ++r) {  // small triangles at both ends of the needle
    const int16_t w = 6 - 2 * r;
    surfFillRect(cx - w / 2, DIAL_Y + 3 + r, w, 1, rgb(255, 59, 48));
    surfFillRect(cx - w / 2, DIAL_Y + DIAL_H - 4 - r, w, 1, rgb(184, 16, 16));
  }
}

static void renderDial() {
  dialCollect();
  for (int16_t top = 0; top < DIAL_H; top += DIAL_STRIP_H) {
    const int16_t rows = DIAL_H - top < DIAL_STRIP_H ? DIAL_H - top : DIAL_STRIP_H;
    beginSurface(DIAL_X, DIAL_Y + top, DIAL_W, rows);
    if (dialBg != nullptr) {
      memcpy(surface, dialBg + (size_t)top * DIAL_W, (size_t)rows * DIAL_W * sizeof(uint16_t));
    } else {
      surfFillRect(DIAL_X, DIAL_Y + top, DIAL_W, rows, rgb(30, 26, 22));
    }
    drawDialStrip();
    flushSurface();
  }
}

static void tickDial(uint32_t now) {
  if (!dialMoving || overlayMode != OVERLAY_NONE || (int32_t)(now - dialAt) < (int32_t)DIAL_FRAME_MS) return;
  dialAt = now;
  const float diff = dialTarget - dialFreq;
  if (fabsf(diff) < 0.004f) {
    dialFreq = dialTarget;
    dialMoving = false;
  } else {
    dialFreq += diff * 0.25f;
  }
  renderDial();
  renderFreq(false);
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
static void renderButton(int16_t x0, int16_t x1, bool active) {
  const int16_t y0 = FOOT_Y + 6, y1 = y0 + 23;
  surfRoundRect(x0, y0, x1, y1, 5, true, active ? rgb(45, 36, 24) : rgb(34, 30, 27), true,
                active ? rgb(177, 142, 83) : rgb(65, 57, 42));
}

static UiStationName footNameAt = nullptr;

// Bottom row: the station that plays now in the middle, its neighbours on the list on both sides
// (the list is circular, like the encoder). Arrows at the edges step to the previous / next station.
static void renderFooter() {
  const bool have = tuned && tuneCount > 0 && footNameAt != nullptr;
  const int cur = (int)tuneNumber - 1;
  const char *names[3] = {"", "", ""};
  if (have) {
    names[1] = footNameAt((uint16_t)cur);
    if (tuneCount >= 3) names[0] = footNameAt((uint16_t)((cur + tuneCount - 1) % tuneCount));
    if (tuneCount >= 2) names[2] = footNameAt((uint16_t)((cur + 1) % tuneCount));
  }
  char key[sizeof(footKey)];
  snprintf(key, sizeof(key), "%d|%.30s|%.30s|%.30s", have ? 1 : 0, names[0] ? names[0] : "", names[1] ? names[1] : "",
           names[2] ? names[2] : "");
  if (strcmp(key, footKey) == 0) return;
  strcpy(footKey, key);

  beginMainSurface(0, FOOT_Y, SCREEN_W, FOOT_H);
  const int16_t midY = FOOT_Y + 6 + 12;
  const uint16_t arrow = rgb(223, 211, 190);
  // previous
  renderButton(12, 35, false);
  surfLine(26, midY - 5, 21, midY, 2, arrow);
  surfLine(21, midY, 26, midY + 5, 2, arrow);
  // next
  renderButton(284, 307, false);
  surfLine(293, midY - 5, 298, midY, 2, arrow);
  surfLine(298, midY, 293, midY + 5, 2, arrow);
  // previous station, current station, next station
  const int16_t buttonW = 78, gap = 4;
  for (uint8_t i = 0; i < 3; ++i) {
    const int16_t x0 = 40 + i * (buttonW + gap);
    const bool active = have && i == 1;
    const char *name = (names[i] && names[i][0]) ? names[i] : "";
    renderButton(x0, x0 + buttonW - 1, active);
    if (!name[0]) {
      if (!have || i == 1) {
        const char *dash = "\xE2\x80\x94";
        drawText(FONT_SMALL, dash, x0 + (buttonW - textWidth(FONT_SMALL, dash)) / 2, midY + FONT_SMALL.capHeight / 2, MC_STATUS_OFF);
      }
      continue;
    }
    char fitted[48];
    ellipsize(FONT_SMALL, name, buttonW - 10, fitted, sizeof(fitted));
    drawText(FONT_SMALL, fitted, x0 + (buttonW - textWidth(FONT_SMALL, fitted)) / 2, midY + FONT_SMALL.capHeight / 2,
             active ? rgb(246, 213, 142) : arrow);
  }
  flushSurface();
}

static void refreshGenreLine() {
  char upper[sizeof(genreLine.text)];
  upperUtf8(descText[0] ? descText : genreText, upper, sizeof(upper));
  setLine(genreLine, upper);
}
// ---------------------------------------------------------------------------
// Temporary screens: station list and volume (opened by the encoders)
// ---------------------------------------------------------------------------
static const uint32_t OVERLAY_TIMEOUT_MS = 4000;  // back to the main screen after 4 s without touch
static bool overlayDirty = false;
static uint32_t overlayActivityAt = 0;
static uint16_t listCount = 0, listSelected = 0;
static UiStationName listNameAt = nullptr;

// Station logos in the list: the 88x66 logo of the station shrunk to 44x33. The five visible rows are
// cached (slot = index % 5) so the strips of one frame do not read the flash again.
static const int16_t LISTLOGO_W = 32, LISTLOGO_H = 24;
static const int16_t LISTLOGO_X = 42, LIST_NAME_X = 80;
static UiStationLogo listLogoAt = nullptr;
struct ListLogoSlot {
  uint16_t index1;  // station index + 1, 0 = empty
  bool has;
  uint16_t pixels[LISTLOGO_W * LISTLOGO_H];
};
static ListLogoSlot listLogos[5];

static inline uint16_t avg4(uint16_t a, uint16_t b, uint16_t c, uint16_t d) {
  const uint16_t r = (((a >> 11) & 31) + ((b >> 11) & 31) + ((c >> 11) & 31) + ((d >> 11) & 31) + 2) >> 2;
  const uint16_t g = (((a >> 5) & 63) + ((b >> 5) & 63) + ((c >> 5) & 63) + ((d >> 5) & 63) + 2) >> 2;
  const uint16_t bl = ((a & 31) + (b & 31) + (c & 31) + (d & 31) + 2) >> 2;
  return (uint16_t)((r << 11) | (g << 5) | bl);
}

static const ListLogoSlot *listLogoSlot(uint16_t index) {
  if (listLogoAt == nullptr) return nullptr;
  ListLogoSlot &slot = listLogos[index % 5];
  if (slot.index1 == index + 1) return slot.has ? &slot : nullptr;
  slot.index1 = index + 1;
  slot.has = false;
  uint16_t *full = nullptr;
#ifdef ARDUINO
  full = (uint16_t *)heap_caps_malloc((size_t)LOGO_W * LOGO_H * 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
#endif
  if (full == nullptr) full = (uint16_t *)malloc((size_t)LOGO_W * LOGO_H * 2);
  if (full == nullptr) return nullptr;
  if (listLogoAt(index, full)) {
    // Box filter: every target pixel averages the source pixels it covers (88x66 -> 32x24).
    for (int16_t y = 0; y < LISTLOGO_H; ++y) {
      const int16_t sy0 = y * LOGO_H / LISTLOGO_H, sy1 = (y + 1) * LOGO_H / LISTLOGO_H;
      for (int16_t x = 0; x < LISTLOGO_W; ++x) {
        const int16_t sx0 = x * LOGO_W / LISTLOGO_W, sx1 = (x + 1) * LOGO_W / LISTLOGO_W;
        uint32_t r = 0, g = 0, b = 0, n = 0;
        for (int16_t yy = sy0; yy < sy1; ++yy)
          for (int16_t xx = sx0; xx < sx1; ++xx) {
            const uint16_t c = full[yy * LOGO_W + xx];
            r += (c >> 11) & 31; g += (c >> 5) & 63; b += c & 31; ++n;
          }
        if (n == 0) n = 1;
        slot.pixels[y * LISTLOGO_W + x] = (uint16_t)((((r + n / 2) / n) << 11) | (((g + n / 2) / n) << 5) | ((b + n / 2) / n));
      }
    }
    slot.has = true;
  }
  free(full);
  return slot.has ? &slot : nullptr;
}
static uint8_t overlayVolume = 0, overlayVolumeMax = 21;
static bool overlayMuted = false;
static int8_t overlayTone[3] = {0, 0, 0};  // dB: low, mid, high
static uint8_t overlayRow = 0;             // highlighted row of the volume screen

static const int16_t LIST_ROWS = 5;  // rows that fit between the header and the hint
static const int16_t LIST_TOP = 38, LIST_ROW_H = 33;
static const int16_t PANEL_X0 = 6, PANEL_Y0 = 32, PANEL_X1 = 313, PANEL_Y1 = 210;  // like the frames

// Antialiased rounded rectangle on the surface; the outline runs through the centres of the
// x0..x1 / y0..y1 pixels (same geometry as the frames of the main screen).
static void surfRoundRect(int16_t x0, int16_t y0, int16_t x1, int16_t y1, int16_t r, bool filled,
                          uint16_t fill, bool outlined, uint16_t line) {
  const float cx = (x0 + x1) * 0.5f + 0.5f, cy = (y0 + y1) * 0.5f + 0.5f;
  const float hx = (x1 - x0) * 0.5f - r, hy = (y1 - y0) * 0.5f - r;
  const int16_t sx0 = x0 - 1 > surfX ? x0 - 1 : surfX;
  const int16_t sx1 = x1 + 1 < surfX + surfW - 1 ? x1 + 1 : surfX + surfW - 1;
  const int16_t sy0 = y0 - 1 > surfY ? y0 - 1 : surfY;
  const int16_t sy1 = y1 + 1 < surfY + surfH - 1 ? y1 + 1 : surfY + surfH - 1;
  for (int16_t y = sy0; y <= sy1; ++y) {
    const float qy = fabsf(y + 0.5f - cy) - hy;
    for (int16_t x = sx0; x <= sx1; ++x) {
      const float qx = fabsf(x + 0.5f - cx) - hx;
      float d;
      if (qx <= 0 && qy <= 0) {
        d = (qx > qy ? qx : qy) - r;
        if (!filled && d < -1) continue;  // well inside an outline-only box
      } else {
        const float ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
        d = sqrtf(ox * ox + oy * oy) + fminf(fmaxf(qx, qy), 0) - r;
      }
      uint16_t &dst = surface[(uint32_t)(y - surfY) * surfW + (x - surfX)];
      if (filled) {
        const float c = 0.5f - d;
        if (c > 0) dst = mix565(dst, fill, c >= 1 ? 255 : (uint8_t)(c * 255));
      }
      if (outlined) {
        const float c = 1.0f - fabsf(d);
        if (c > 0) dst = mix565(dst, line, (uint8_t)(c * 255));
      }
    }
  }
}

static void drawCentered(const UiFont &font, const char *text, int16_t baseline, uint16_t color) {
  drawText(font, text, (SCREEN_W - textWidth(font, text)) / 2, baseline, color);
}

// Touch: round "close" button in the top-right corner of the temporary screens.
static void drawCloseButton(uint16_t color) {
  surfRoundRect(283, 3, 311, 25, 6, false, 0, true, color);
  for (int16_t i = -4; i <= 4; ++i) {
    surfFillRect(297 + i, 14 + i, 2, 2, color);
    surfFillRect(297 + i, 14 - i, 2, 2, color);
  }
}

static void drawStationList() {
  drawText(FONT_TOP, "Wybór stacji", 14, 20, C[UI_C_ACCENT]);
  drawCloseButton(C[UI_C_ACCENT]);
  char position[16];
  snprintf(position, sizeof(position), "%u / %u", (unsigned)(listCount ? listSelected + 1 : 0),
           (unsigned)listCount);
  drawText(FONT_TOP, position, 273 - textWidth(FONT_TOP, position), 20, C[UI_C_BOTTOM]);
  surfRoundRect(PANEL_X0, PANEL_Y0, PANEL_X1, PANEL_Y1, FRAME_RADIUS, false, 0, true, C[UI_C_FRAME]);
  drawCentered(FONT_SMALL, "Obracaj pokrętłem, aby wybrać stację", 229, C[UI_C_DESC]);
  if (listCount == 0 || listNameAt == nullptr) {
    drawCentered(FONT_ARTIST, "Brak stacji", 126, C[UI_C_ARTIST]);
    return;
  }
  // The selected station stays in the middle row when possible.
  const bool scrollbar = listCount > LIST_ROWS;
  int16_t top = (int16_t)listSelected - LIST_ROWS / 2;
  if (top > (int16_t)listCount - LIST_ROWS) top = (int16_t)listCount - LIST_ROWS;
  if (top < 0) top = 0;
  const int16_t rowRight = scrollbar ? 300 : 308;
  for (int16_t row = 0; row < LIST_ROWS && top + row < (int16_t)listCount; ++row) {
    const uint16_t index = (uint16_t)(top + row);
    const bool selected = index == listSelected;
    const int16_t y = LIST_TOP + row * LIST_ROW_H;
    if (y > surfY + surfH || y + LIST_ROW_H < surfY) continue;  // not in this strip
    if (selected) {
      surfRoundRect(11, y, rowRight, y + LIST_ROW_H - 3, 6, true, mix565(COL_BG, C[UI_C_ACCENT], 70),
                    true, C[UI_C_ACCENT]);
    }
    const int16_t middle = y + (LIST_ROW_H - 3) / 2;
    char number[8];
    snprintf(number, sizeof(number), "%u", (unsigned)index + 1);
    drawText(FONT_TOP, number, 37 - textWidth(FONT_TOP, number), middle + FONT_TOP.capHeight / 2,
             selected ? C[UI_C_ARTIST] : C[UI_C_DESC]);
    if (const ListLogoSlot *logo = listLogoSlot(index)) {
      const int16_t ly = y + 3;
      for (int16_t yy = 0; yy < LISTLOGO_H; ++yy) {
        const int16_t py = ly + yy;
        if (py < surfY || py >= surfY + surfH) continue;
        for (int16_t xx = 0; xx < LISTLOGO_W; ++xx)
          surface[(uint32_t)(py - surfY) * surfW + (LISTLOGO_X + xx - surfX)] = logo->pixels[yy * LISTLOGO_W + xx];
      }
    }
    char fitted[96];
    const char *name = listNameAt(index);
    ellipsize(FONT_ARTIST, name ? name : "", rowRight - 8 - LIST_NAME_X, fitted, sizeof(fitted));
    drawText(FONT_ARTIST, fitted, LIST_NAME_X, middle + FONT_ARTIST.capHeight / 2,
             selected ? C[UI_C_ARTIST] : C[UI_C_CITY]);
  }
  if (scrollbar) {
    const int16_t trackY = LIST_TOP + 2, trackH = LIST_ROWS * LIST_ROW_H - 6;
    int16_t thumbH = (int16_t)((int32_t)trackH * LIST_ROWS / listCount);
    if (thumbH < 12) thumbH = 12;
    const int16_t thumbY = trackY + (int16_t)((int32_t)(trackH - thumbH) * top / (listCount - LIST_ROWS));
    surfRoundRect(304, trackY, 306, trackY + trackH - 1, 1, true, C[UI_C_DIVIDER], false, 0);
    surfRoundRect(304, thumbY, 306, thumbY + thumbH - 1, 1, true, C[UI_C_ACCENT], false, 0);
  }
}

// Geometry of the volume bars (shared by drawing and touch).
static const int8_t TONE_MIN = -12, TONE_MAX = 6;  // same range as the web panel
static const int16_t VOL_ROW_TOP = 35, VOL_ROW_STEP = 43, VOL_ROW_H = 38;
static const int16_t VOL_BAR_X0 = 96, VOL_BAR_X1 = 262;

// One row of the volume screen: label, bar and value. Tones are drawn from the zero mark.
static void drawVolumeRow(uint8_t row, int16_t y) {
  static const char *const NAMES[4] = {"Głośność", "Dół", "Środek", "Góra"};
  const bool selected = overlayRow == row;
  const int16_t H = VOL_ROW_H, middle = y + H / 2;
  if (y > surfY + surfH || y + H < surfY) return;  // not in this strip
  if (selected) {
    surfRoundRect(10, y, 309, y + H - 1, 6, true, mix565(COL_BG, C[UI_C_ACCENT], 70), true, C[UI_C_ACCENT]);
  }
  drawText(FONT_TOP, NAMES[row], 18, middle + FONT_TOP.capHeight / 2, selected ? C[UI_C_ARTIST] : C[UI_C_CITY]);
  const int16_t x0 = VOL_BAR_X0, x1 = VOL_BAR_X1, barH = 8, top = middle - barH / 2;
  const uint16_t on = (row == 0 && overlayMuted) ? C[UI_C_DESC] : C[UI_C_ACCENT];
  surfRoundRect(x0, top, x1, top + barH - 1, 3, true, C[UI_C_DIVIDER], false, 0);
  char value[8];
  if (row == 0) {
    const int16_t steps = overlayVolumeMax ? overlayVolumeMax : 1;
    const int16_t w = (int16_t)((int32_t)(x1 - x0 + 1) * overlayVolume / steps);
    if (w > 0) surfRoundRect(x0, top, x0 + w - 1, top + barH - 1, 3, true, on, false, 0);
    snprintf(value, sizeof(value), "%u", (unsigned)overlayVolume);
  } else {
    const int8_t t = overlayTone[row - 1];
    const int16_t span = TONE_MAX - TONE_MIN, width = x1 - x0 + 1;
    const int16_t zeroX = x0 + (int16_t)((int32_t)width * (0 - TONE_MIN) / span);
    const int16_t valX = x0 + (int16_t)((int32_t)width * (t - TONE_MIN) / span);
    if (valX > zeroX) surfRoundRect(zeroX, top, valX - 1, top + barH - 1, 2, true, on, false, 0);
    else if (valX < zeroX) surfRoundRect(valX, top, zeroX - 1, top + barH - 1, 2, true, on, false, 0);
    surfRoundRect(zeroX - 1, top - 3, zeroX, top + barH + 3 - 1, 0, true, C[UI_C_DESC], false, 0);  // zero mark
    snprintf(value, sizeof(value), t > 0 ? "+%d" : "%d", (int)t);
  }
  drawText(FONT_TOP, value, 300 - textWidth(FONT_TOP, value), middle + FONT_TOP.capHeight / 2,
           selected ? C[UI_C_ARTIST] : C[UI_C_DESC]);
}

static void drawVolumeScreen() {
  drawCentered(FONT_TOP, "Głośność i barwa", 20, C[UI_C_ACCENT]);
  if (overlayMuted) drawText(FONT_TOP, "WYCISZONE", 12, 20, COL_RED);
  surfRoundRect(PANEL_X0, PANEL_Y0, PANEL_X1, PANEL_Y1, FRAME_RADIUS, false, 0, true, C[UI_C_FRAME]);
  for (uint8_t row = 0; row < 4; ++row) drawVolumeRow(row, VOL_ROW_TOP + row * VOL_ROW_STEP);
  drawCloseButton(C[UI_C_ACCENT]);
  drawCentered(FONT_SMALL, "Klik: następna pozycja   Przytrzymaj: płasko", 229, C[UI_C_DESC]);
}

// Wi-Fi setup screen: shown while the setup access point is the only way to reach the radio.
static bool setupActive = false;
static char setupSsid[40] = "", setupPassword[72] = "", setupAddress[40] = "", setupNote[96] = "";

// Largest font in which the text fits maxWidth (the smallest one is cut with "…").
static void drawFitted(const UiFont *const *fonts, uint8_t count, const char *text, int16_t baseline,
                       int16_t maxWidth, uint16_t color) {
  for (uint8_t i = 0; i < count; ++i) {
    if (textWidth(*fonts[i], text) <= maxWidth || i + 1 == count) {
      char fitted[96];
      ellipsize(*fonts[i], text, maxWidth, fitted, sizeof(fitted));
      drawCentered(*fonts[i], fitted, baseline, color);
      return;
    }
  }
}

static void drawSetupScreen() {
  drawCentered(FONT_TOP, "Konfiguracja Wi-Fi", 20, C[UI_C_ACCENT]);
  surfRoundRect(PANEL_X0, PANEL_Y0, PANEL_X1, PANEL_Y1, FRAME_RADIUS, false, 0, true, C[UI_C_FRAME]);
  const int16_t maxW = PANEL_X1 - PANEL_X0 - 20;
  static const UiFont *const BIG[] = {&FONT_STATION, &FONT_STATION_SMALL, &FONT_ARTIST};
  static const UiFont *const MID[] = {&FONT_ARTIST, &FONT_TITLE, &FONT_SMALL};

  drawCentered(FONT_SMALL, "1. Połącz telefon lub komputer z siecią Wi-Fi:", 52, C[UI_C_DESC]);
  drawFitted(BIG, 3, setupSsid, 84, maxW, C[UI_C_STATION]);
  char line[96];
  if (setupPassword[0]) snprintf(line, sizeof(line), "Hasło:  %s", setupPassword);
  else strcpy(line, "Sieć bez hasła");
  drawFitted(MID, 3, line, 111, maxW, C[UI_C_ARTIST]);

  drawCentered(FONT_SMALL, "2. Otwórz w przeglądarce (zwykle otworzy się sama):", 142, C[UI_C_DESC]);
  drawFitted(MID, 3, setupAddress, 170, maxW, C[UI_C_TITLE]);
  drawCentered(FONT_SMALL, "3. W Ustawieniach > Wi-Fi wybierz swoją sieć i zapisz", 196, C[UI_C_DESC]);

  if (setupNote[0]) {
    char fitted[96];
    ellipsize(FONT_SMALL, setupNote, SCREEN_W - 16, fitted, sizeof(fitted));
    drawCentered(FONT_SMALL, fitted, 229, C[UI_C_BOTTOM]);
  }
}

// Touch calibration screens (blocking, driven by TouchInput.h).
static uint8_t calScreen = 0, calStep = 0;
static bool calHit = false;
static const int16_t CAL_PT[4][2] = {{20, 20}, {300, 20}, {300, 220}, {20, 220}};
static const int16_t CAL_BTN_REPEAT[4] = {13, 184, 100, 38};  // x, y, w, h
static const int16_t CAL_BTN_SAVE[4] = {207, 184, 100, 38};

static void drawCalButton(const int16_t *r, const char *text, bool primary) {
  surfRoundRect(r[0], r[1], r[0] + r[2] - 1, r[1] + r[3] - 1, 9, true,
                primary ? C[UI_C_ACCENT] : mix565(COL_BG, C[UI_C_ACCENT], 70), true, C[UI_C_ACCENT]);
  drawText(FONT_ARTIST, text, r[0] + (r[2] - textWidth(FONT_ARTIST, text)) / 2,
           r[1] + r[3] / 2 + FONT_ARTIST.capHeight / 2, primary ? COL_BG : C[UI_C_ARTIST]);
}

static void drawCalibration() {
  if (calScreen == 0) {  // UI_CAL_POINT
    drawCentered(FONT_ARTIST, "Kalibracja dotyku", 90, C[UI_C_ARTIST]);
    drawCentered(FONT_SMALL, "Dotknij środka krzyżyka", 114, C[UI_C_DESC]);
    char counter[8];
    snprintf(counter, sizeof(counter), "%u / 4", (unsigned)calStep + 1);
    drawCentered(FONT_TOP, counter, 138, C[UI_C_ACCENT]);
    const int16_t cx = CAL_PT[calStep][0], cy = CAL_PT[calStep][1];
    const uint16_t k = calHit ? rgb(60, 232, 150) : C[UI_C_ACCENT];
    surfRoundRect(cx - 10, cy - 10, cx + 10, cy + 10, 10, false, 0, true, k);
    surfFillRect(cx - 16, cy, 33, 1, k);
    surfFillRect(cx, cy - 16, 1, 33, k);
    surfFillRect(cx - 1, cy - 1, 3, 3, C[UI_C_CLOCK]);
  } else if (calScreen == 1) {  // UI_CAL_TEST
    drawCentered(FONT_ARTIST, "Sprawdź kalibrację", 33, C[UI_C_ARTIST]);
    drawCentered(FONT_SMALL, "Dotykaj ekranu: kropka ma pojawiać się pod palcem", 54, C[UI_C_DESC]);
    drawCalButton(CAL_BTN_REPEAT, "Powtórz", false);
    drawCalButton(CAL_BTN_SAVE, "Zapisz", true);
  } else {  // UI_CAL_FAILED
    drawCentered(FONT_ARTIST, "Nie udało się", 112, C[UI_C_ARTIST]);
    drawCentered(FONT_SMALL, "Dotykaj dokładnie środka krzyżyków. Spróbujmy jeszcze raz.", 135, C[UI_C_DESC]);
  }
}

// ---------------------------------------------------------------------------
// Screensaver: clock with date on black, fixed or slowly floating (anti burn-in)
// ---------------------------------------------------------------------------
static uint8_t saverMode = UI_SAVER_OFF;
static int16_t saverX = 0, saverY = 0;  // top-left corner of the block
static uint32_t saverMoveAt = 0, saverKey = 0;
static float saverPhase = 0;
static const int16_t SAVER_W = 270, SAVER_H = SAVER_CLOCK_H + 30;
static const uint32_t SAVER_MOVE_MS = 2000;  // the floating clock moves a few pixels every 2 s

static void saverPlace() {
  const float maxX = (float)(SCREEN_W - SAVER_W), maxY = (float)(SCREEN_H - SAVER_H);
  if (saverMode == UI_SAVER_FLOAT) {
    saverX = (int16_t)(maxX / 2 + maxX / 2 * sinf(saverPhase * 0.071f));
    saverY = (int16_t)(maxY / 2 + maxY / 2 * sinf(saverPhase * 0.043f + 1.0f));
  } else {
    saverX = (int16_t)(maxX / 2);
    saverY = (int16_t)(maxY / 2);
  }
}

static uint32_t saverTimeKey() {
  if (!haveTime) return 1;
  return 2 + (uint32_t)shownTime.tm_yday * 1440u + (uint32_t)shownTime.tm_hour * 60u + (uint32_t)shownTime.tm_min;
}

static void drawSaverBlock() {
  char text[8] = "--:--";
  if (haveTime) {
    snprintf(text, sizeof(text), "%02u:%02u", (unsigned)(shownTime.tm_hour % 24), (unsigned)(shownTime.tm_min % 60));
  }
  int16_t digitSlot = 0;
  for (char c = '0'; c <= '9'; ++c) {
    const UiGlyph *g = findGlyph(FONT_CLOCK, c);
    if (g && g->width > digitSlot) digitSlot = g->width;
  }
  digitSlot += CLOCK_DIGIT_GAP;
  const UiGlyph *zero = findGlyph(FONT_CLOCK, '0');
  const UiGlyph *colon = findGlyph(FONT_CLOCK, ':');
  const int16_t baseline = saverY + SAVER_CLOCK_BASELINE;
  const int16_t digitMiddle = baseline + zero->yOffset + zero->height / 2;
  const int16_t colonSlot = colon->width + 2 * CLOCK_COLON_GAP;
  int16_t x = saverX + (SAVER_W - 4 * digitSlot - colonSlot) / 2;
  for (uint8_t i = 0; i < 5 && text[i]; ++i) {
    if (i == 2) {
      surfDrawMask(FONT_CLOCK.bitmap + colon->offset, colon->width, colon->height,
                   x + CLOCK_COLON_GAP, digitMiddle - colon->height / 2, C[UI_C_COLON]);
      x += colonSlot;
      continue;
    }
    const UiGlyph *g = findGlyph(FONT_CLOCK, text[i]);
    if (g) {
      const bool digit = text[i] >= '0' && text[i] <= '9';
      const int16_t top = digit ? baseline + g->yOffset : digitMiddle - g->height / 2;
      surfDrawMask(FONT_CLOCK.bitmap + g->offset, g->width, g->height,
                   x + (digitSlot - g->width) / 2, top, C[UI_C_CLOCK]);
    }
    x += digitSlot;
  }
  if (!haveTime) return;
  char weekday[24], day[32], year[16];
  snprintf(weekday, sizeof(weekday), "%s, ", WEEKDAYS[shownTime.tm_wday % 7]);
  snprintf(day, sizeof(day), "%d %s", shownTime.tm_mday, MONTHS[shownTime.tm_mon % 12]);
  snprintf(year, sizeof(year), " %d", shownTime.tm_year + 1900);
  const int16_t total = textWidth(FONT_TOP, weekday) + textWidth(FONT_TOP, day) + textWidth(FONT_TOP, year);
  const int16_t dateBaseline = saverY + SAVER_CLOCK_H + 20;
  int16_t dx = saverX + (SAVER_W - total) / 2;
  dx = drawText(FONT_TOP, weekday, dx, dateBaseline, C[UI_C_DATE]);
  dx = drawText(FONT_TOP, day, dx, dateBaseline, C[UI_C_DATE_ACCENT]);
  drawText(FONT_TOP, year, dx, dateBaseline, C[UI_C_DATE]);
}

// Redraws the screen strips that touch rows y0..y1 (the rest stays black).
static void renderSaver(int16_t y0, int16_t y1) {
  for (int16_t y = 0; y < SCREEN_H; y += 60) {
    if (y + 60 <= y0 || y >= y1) continue;
    beginSurface(0, y, SCREEN_W, 60);
    drawSaverBlock();
    pushSurface();
  }
}

static void tickEyes(uint32_t now);

static void tickSaver(uint32_t now) {
  if (saverMode == UI_SAVER_EYES) {
    tickEyes(now);
    return;
  }
  const uint32_t key = saverTimeKey();
  const bool timeChanged = key != saverKey;
  const int16_t oldX = saverX, oldY = saverY;
  bool moved = false;
  if (saverMode == UI_SAVER_FLOAT && now - saverMoveAt >= SAVER_MOVE_MS) {
    saverMoveAt = now;
    saverPhase += 1.0f;
    saverPlace();
    moved = oldX != saverX || oldY != saverY;
  }
  if (!timeChanged && !moved) return;
  saverKey = key;
  const int16_t top = moved ? (oldY < saverY ? oldY : saverY) : saverY;
  const int16_t bottom = (moved ? (oldY > saverY ? oldY : saverY) : saverY) + SAVER_H;
  renderSaver(top, bottom);
}

// ---------------------------------------------------------------------------
// Screensaver animation: a pair of colourful eyes that look around and blink.
// Each frame redraws only the two eye boxes; nothing is drawn while the eyes rest.
// ---------------------------------------------------------------------------
static const int16_t EYE_A = 56, EYE_B = 45;  // half width / half height of the eye opening
static const int16_t EYE_CX0 = 99, EYE_CX1 = 221, EYE_CY = 120;
static const int16_t EYE_BOX_W = 120, EYE_BOX_H = 96;  // box around one eye (fits the surface)
static const float EYE_IRIS_R = 28.0f, EYE_PUPIL_R = 11.0f;
static const uint32_t EYE_FRAME_MS = 40, EYE_BLINK_MS = 260;
static float eyeLookX = 0, eyeLookY = 0, eyeTargetX = 0, eyeTargetY = 0, eyeOpen = 1.0f;
static float eyeHue = 200.0f;
static uint8_t eyeColorPreset = 0;  // 0 = changes by itself, 1.. = fixed colour from EYE_PRESETS
struct EyePreset { float hue, sat, val; };
static const EyePreset EYE_PRESETS[] = {
    {215, 0.95f, 0.95f},  // 1 blue
    {115, 0.95f, 0.90f},  // 2 green
    {175, 0.95f, 0.95f},  // 3 turquoise
    {275, 0.90f, 0.95f},  // 4 violet
    {325, 0.80f, 1.00f},  // 5 pink
    {2, 0.95f, 0.90f},    // 6 red
    {40, 0.95f, 0.95f},   // 7 amber
    {28, 0.85f, 0.60f},   // 8 brown
    {210, 0.20f, 0.80f},  // 9 steel grey
};
static const uint8_t EYE_PRESET_COUNT = sizeof(EYE_PRESETS) / sizeof(EYE_PRESETS[0]);
static uint16_t eyePalette[32];
static uint32_t eyeNextLookAt = 0, eyeNextBlinkAt = 0, eyeBlinkStart = 0, eyeFrameAt = 0, eyeRng = 1;
static bool eyeBlinking = false, eyeHueSwapped = false, eyeDirty = true, eyeDoubleBlink = false;

static uint32_t eyeRandom() {
  eyeRng ^= eyeRng << 13;
  eyeRng ^= eyeRng >> 17;
  eyeRng ^= eyeRng << 5;
  return eyeRng;
}

static float eyeRandomRange(float lo, float hi) { return lo + (hi - lo) * (float)(eyeRandom() & 0xFFFF) / 65535.0f; }

static uint16_t hsv565(float h, float s, float v) {
  while (h < 0) h += 360.0f;
  while (h >= 360.0f) h -= 360.0f;
  const float c = v * s, hh = h / 60.0f;
  const float x = c * (1.0f - fabsf(fmodf(hh, 2.0f) - 1.0f));
  float r = 0, g = 0, b = 0;
  if (hh < 1) { r = c; g = x; }
  else if (hh < 2) { r = x; g = c; }
  else if (hh < 3) { g = c; b = x; }
  else if (hh < 4) { g = x; b = c; }
  else if (hh < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const float m = v - c;
  const int R = (int)((r + m) * 31.0f + 0.5f), G = (int)((g + m) * 63.0f + 0.5f), B = (int)((b + m) * 31.0f + 0.5f);
  return (uint16_t)((R << 11) | (G << 5) | B);
}

// Colours of the iris from the pupil edge (0) to the rim (31).
static void eyeBuildPalette() {
  float hue = eyeHue, sat = 0.95f, val = 0.95f;
  float lightShift = 40.0f;
  if (eyeColorPreset >= 1 && eyeColorPreset <= EYE_PRESET_COUNT) {
    const EyePreset &p = EYE_PRESETS[eyeColorPreset - 1];
    hue = p.hue;
    sat = p.sat;
    val = p.val;
    lightShift = 15.0f;
  }
  const uint16_t light = hsv565(hue + lightShift, sat * 0.47f, val + 0.05f > 1.0f ? 1.0f : val + 0.05f);
  const uint16_t base = hsv565(hue, sat, val);
  const uint16_t dark = hsv565(hue - 20.0f, sat > 0.5f ? 1.0f : sat, val * 0.3f);
  for (uint8_t i = 0; i < 32; ++i) {
    const float t = i / 31.0f;
    if (t < 0.55f) eyePalette[i] = mix565(light, base, (uint8_t)(t / 0.55f * 255.0f));
    else if (t < 0.82f) eyePalette[i] = mix565(base, dark, (uint8_t)((t - 0.55f) / 0.27f * 150.0f));
    else eyePalette[i] = mix565(mix565(base, dark, 150), dark, (uint8_t)((t - 0.82f) / 0.18f * 255.0f));
  }
}

static void eyeScheduleBlink(uint32_t now) { eyeNextBlinkAt = now + 2500 + (eyeRandom() % 3500); }

static void eyeStart(uint32_t now) {
  eyeRng = now ? now * 2654435761u : 12345u;
  eyeLookX = eyeLookY = eyeTargetX = eyeTargetY = 0;
  eyeOpen = 1.0f;
  eyeHue = eyeRandomRange(0, 360);
  eyeBuildPalette();
  eyeBlinking = false;
  eyeDoubleBlink = false;
  eyeNextLookAt = now + 1200;
  eyeScheduleBlink(now);
  eyeFrameAt = now;
  eyeDirty = true;
}

// One eye; the surface covers its box. Everything is squashed vertically by eyeOpen.
static void drawEyeBox(int16_t cx) {
  const int16_t halfW = EYE_BOX_W / 2, halfH = EYE_BOX_H / 2;
  const float o = eyeOpen;
  if (o < 0.09f) {  // closed: a thin curved lid line
    const uint16_t lid = eyePalette[22];
    for (int16_t col = 6; col < EYE_BOX_W - 6; ++col) {
      const float ex = (float)(col - halfW) / EYE_A;
      const int16_t row = halfH + (int16_t)(5.0f * ex * ex);
      surface[(uint32_t)row * surfW + col] = lid;
      surface[(uint32_t)(row + 1) * surfW + col] = lid;
    }
    return;
  }
  const float lx = eyeLookX, ly = eyeLookY;
  const float hx = lx * 0.5f - 12.0f, hy = ly * 0.5f - 13.0f;  // highlights stay near the eye centre
  const float irisOuter = (EYE_IRIS_R + 1.0f) * (EYE_IRIS_R + 1.0f);
  for (int16_t row = 0; row < EYE_BOX_H; ++row) {
    const float y = (float)(row - halfH) + 0.5f;
    const float ye = y / o;
    const float ey = ye / EYE_B;
    if (ey > 1.05f || ey < -1.05f) continue;
    uint16_t *line = surface + (uint32_t)row * surfW;
    for (int16_t col = 0; col < EYE_BOX_W; ++col) {
      const float x = (float)(col - halfW) + 0.5f;
      const float ex = x / EYE_A;
      const float ell = ex * ex + ey * ey;
      if (ell > 1.06f) continue;
      float coverage = (1.0f - ell) * 35.0f + 0.5f;
      if (coverage <= 0.0f) continue;
      if (coverage > 1.0f) coverage = 1.0f;
      uint16_t color = mix565(0xF7BE, 0x7BCF, (uint8_t)(ell * ell * 170.0f));  // shaded white of the eye
      const float dx = x - lx, dy = ye - ly;
      const float d2 = dx * dx + dy * dy;
      if (d2 < irisOuter) {
        const float d = sqrtf(d2);
        uint16_t iris;
        if (d < EYE_PUPIL_R - 1.0f) {
          iris = 0x0000;
        } else {
          int idx = (int)((d - EYE_PUPIL_R) / (EYE_IRIS_R - EYE_PUPIL_R) * 31.0f);
          if (idx < 0) idx = 0;
          if (idx > 31) idx = 31;
          iris = eyePalette[idx];
          if (d < EYE_PUPIL_R + 1.0f) {  // soft pupil edge
            iris = mix565(0x0000, iris, (uint8_t)((d - EYE_PUPIL_R + 1.0f) * 127.0f));
          }
        }
        float rim = EYE_IRIS_R - d + 0.5f;  // soft outer edge of the iris
        if (rim > 1.0f) rim = 1.0f;
        if (rim > 0.0f) color = mix565(color, iris, (uint8_t)(rim * 255.0f));
      }
      // Two glossy highlights.
      const float h1x = x - hx, h1y = ye - hy;
      const float h1 = 6.0f - sqrtf(h1x * h1x + h1y * h1y) + 0.5f;
      if (h1 > 0.0f) color = mix565(color, 0xFFFF, (uint8_t)((h1 > 1.0f ? 1.0f : h1) * 255.0f));
      const float h2x = x - (hx + 19.0f), h2y = ye - (hy + 22.0f);
      const float h2 = 3.0f - sqrtf(h2x * h2x + h2y * h2y) + 0.5f;
      if (h2 > 0.0f) color = mix565(color, 0xFFFF, (uint8_t)((h2 > 1.0f ? 1.0f : h2) * 190.0f));
      line[col] = coverage >= 1.0f ? color : mix565(0x0000, color, (uint8_t)(coverage * 255.0f));
    }
  }
}

static void renderEyes() {
  const int16_t centers[2] = {EYE_CX0, EYE_CX1};
  for (uint8_t i = 0; i < 2; ++i) {
    beginSurface(centers[i] - EYE_BOX_W / 2, EYE_CY - EYE_BOX_H / 2, EYE_BOX_W, EYE_BOX_H);
    drawEyeBox(centers[i]);
    pushSurface();
  }
}

static void tickEyes(uint32_t now) {
  if (now - eyeFrameAt < EYE_FRAME_MS) return;
  eyeFrameAt = now;
  // Looking around: a new target every 1.2-4 s, often back to the centre; eased movement.
  if ((int32_t)(now - eyeNextLookAt) >= 0) {
    if (eyeRandom() % 100 < 30) {
      eyeTargetX = eyeTargetY = 0;
    } else {
      eyeTargetX = eyeRandomRange(-19.0f, 19.0f);
      eyeTargetY = eyeRandomRange(-8.0f, 8.0f);
    }
    eyeNextLookAt = now + 1200 + (eyeRandom() % 2800);
  }
  float dx = eyeTargetX - eyeLookX, dy = eyeTargetY - eyeLookY;
  if (dx > 0.15f || dx < -0.15f || dy > 0.15f || dy < -0.15f) {
    eyeLookX += dx * 0.25f;
    eyeLookY += dy * 0.25f;
    eyeDirty = true;
  } else if (dx != 0.0f || dy != 0.0f) {
    eyeLookX = eyeTargetX;
    eyeLookY = eyeTargetY;
    eyeDirty = true;
  }
  // Blinking (sometimes twice in a row); the colour changes while the eyes are shut.
  if (!eyeBlinking && (int32_t)(now - eyeNextBlinkAt) >= 0) {
    eyeBlinking = true;
    eyeHueSwapped = false;
    eyeBlinkStart = now;
  }
  if (eyeBlinking) {
    const float p = (float)(now - eyeBlinkStart) / (float)EYE_BLINK_MS;
    if (p >= 1.0f) {
      eyeBlinking = false;
      eyeOpen = 1.0f;
      if (!eyeDoubleBlink && eyeRandom() % 100 < 20) {
        eyeDoubleBlink = true;
        eyeNextBlinkAt = now + 120;
      } else {
        eyeDoubleBlink = false;
        eyeScheduleBlink(now);
      }
    } else {
      eyeOpen = fabsf(cosf(3.14159265f * p));
      if (p >= 0.5f && !eyeHueSwapped) {
        eyeHueSwapped = true;
        if (!eyeDoubleBlink && eyeColorPreset == 0) {
          eyeHue += eyeRandomRange(50.0f, 130.0f);
          if (eyeHue >= 360.0f) eyeHue -= 360.0f;
          eyeBuildPalette();
        }
      }
    }
    eyeDirty = true;
  }
  if (!eyeDirty) return;
  eyeDirty = false;
  renderEyes();
}

static void renderOverlay() {
  if (overlayMode == OVERLAY_SAVER) {
    if (saverMode == UI_SAVER_EYES) {
      gfx->fillScreen(COL_BG);
      shadowFill(0, 0, SCREEN_W, SCREEN_H, COL_BG);
      renderEyes();
    } else {
      renderSaver(0, SCREEN_H);
    }
    return;
  }
  for (int16_t y = 0; y < SCREEN_H; y += 60) {  // the surface holds 320x60 pixels
    beginSurface(0, y, SCREEN_W, 60);
    if (overlayMode == OVERLAY_STATIONS) drawStationList();
    else if (overlayMode == OVERLAY_SETUP) drawSetupScreen();
    else if (overlayMode == OVERLAY_CAL) drawCalibration();
    else drawVolumeScreen();
    pushSurface();
  }
}

static void openOverlay(uint8_t mode) {
  overlayMode = mode;
  overlayDirty = true;
  overlayActivityAt = millis();
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
static void applyColors(const uint32_t *rgb) {
  for (uint8_t i = 0; i < UI_C_COUNT; ++i) C[i] = rgb888(rgb[i]);
}

// Draws the whole main screen again from the remembered state.
static void redrawMain(bool clear) {
  if (clear) {
    gfx->fillScreen(MAIN_BG);
    shadowFill(0, 0, SCREEN_W, SCREEN_H, MAIN_BG);
  }
  statusKey[0] = '\0';
  footKey[0] = '\0';
  renderStatus();
  renderFreq(true);
  renderLine(stationLine);
  renderLine(genreLine);
  renderDial();
  renderFooter();
}

bool uiBegin(Arduino_GFX *display) {
  gfx = display;
  applyColors(UI_DEFAULT_COLORS);
#ifdef ARDUINO
  surface = (uint16_t *)heap_caps_malloc(SURFACE_PIXELS * 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
#endif
  if (surface == nullptr) surface = (uint16_t *)malloc(SURFACE_PIXELS * 2);
  if (surface == nullptr) return false;

#ifdef ARDUINO
  shadow = (uint16_t *)heap_caps_malloc((size_t)SCREEN_W * SCREEN_H * 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
#endif  // no PSRAM: the radio works, only the web preview is unavailable
  buildDialBg();
  redrawMain(true);
  return true;
}

void uiSetWifi(bool connected, uint8_t signalBars) {
  wifiConnected = connected;
  wifiBars = signalBars > 4 ? 4 : signalBars;
  renderStatus();
}

void uiSetVolume(uint8_t volume, bool muted) {
  // Only the volume screen shows it: follow changes made elsewhere (e.g. in the web panel).
  if (overlayMode == OVERLAY_VOLUME && (volume != overlayVolume || muted != overlayMuted)) {
    overlayVolume = volume;
    overlayMuted = muted;
    overlayDirty = true;
  }
}

void uiSetTime(const struct tm *localTime) {  // used by the screensaver
  if (localTime == nullptr) {
    haveTime = false;
    memset(&shownTime, 0, sizeof(shownTime));
    return;
  }
  haveTime = true;
  shownTime = *localTime;
}

void uiSetStationName(const char *name) {
  char upper[sizeof(stationLine.text)];
  upperUtf8(name ? name : "", upper, sizeof(upper));
  setLine(stationLine, upper);
}

void uiSetDescription(const char *text) {
  snprintf(descText, sizeof(descText), "%s", text ? text : "");
  refreshGenreLine();
}

void uiSetAddress(const char *address) {
  snprintf(addressText, sizeof(addressText), "%s", address ? address : "");
  renderStatus();
}

void uiSetListLogoLookup(UiStationLogo logoAt) {
  listLogoAt = logoAt;
}

void uiSetFreqLookup(UiStationFreq freqAt) {
  freqLookup = freqAt;
}

void uiSetStationLookup(UiStationName nameAt) {
  footNameAt = nameAt;
  renderFooter();
}

void uiSetPaused(bool paused) {
  trackPaused = paused;
  renderStatus();
}

void uiSetTuning(uint8_t stationNumber, uint8_t stationCount, const char *genre) {
  snprintf(genreText, sizeof(genreText), "%s", genre ? genre : "");
  const bool changed = stationNumber != tuneNumber || stationCount != tuneCount;
  tuneNumber = stationNumber;
  tuneCount = stationCount;
  tuned = stationNumber >= 1;
  if (tuned) {
    const float target = stationFreq(stationNumber);
    if (target != dialTarget) {
      dialTarget = target;
      dialMoving = true;
    }
  }
  refreshGenreLine();
  renderFooter();  // the names around the current station may have changed too
  if (changed) {
    renderFreq(false);
    if (!dialMoving) renderDial();  // station markers on the scale (the list changed)
  }
}

const uint16_t *uiWeatherIcon(uint8_t kind) {
  if (kind >= WX_KINDS) kind = UI_WX_CLOUDY;
  return customWeatherIcons[kind] ? customWeatherIcons[kind] : WEATHER_ICONS[kind];
}

bool uiWeatherIconIsOwn(uint8_t kind) { return kind < WX_KINDS && customWeatherIcons[kind] != nullptr; }

void uiSetWeatherIcon(uint8_t kind, const uint16_t *pixels) {
  if (kind < WX_KINDS) customWeatherIcons[kind] = pixels;
}

void uiSetWeatherAnim(bool on) { wxAnimOn = on; }

bool uiWeatherAnim() { return wxAnimOn; }

void uiSetColors(const uint32_t *rgb) {
  applyColors(rgb ? rgb : UI_DEFAULT_COLORS);
  if (overlayMode != OVERLAY_NONE) overlayDirty = true;  // the main screen has its own palette
}

void uiShowStationList(uint16_t count, uint16_t selected, UiStationName nameAt) {
  listCount = count;
  listSelected = count ? (uint16_t)(selected % count) : 0;
  listNameAt = nameAt;
  for (ListLogoSlot &slot : listLogos) slot.index1 = 0;  // the list or the logos may have changed
  openOverlay(OVERLAY_STATIONS);
}

void uiSetTone(int8_t low, int8_t mid, int8_t high) {
  if (low != overlayTone[0] || mid != overlayTone[1] || high != overlayTone[2]) {
    overlayTone[0] = low;
    overlayTone[1] = mid;
    overlayTone[2] = high;
    if (overlayMode == OVERLAY_VOLUME) overlayDirty = true;
  }
}

void uiSetVolumeRow(uint8_t row) {
  overlayRow = row > 3 ? 0 : row;
  if (overlayMode == OVERLAY_VOLUME) overlayDirty = true;
}

bool uiVolumeScreenActive() { return overlayMode == OVERLAY_VOLUME; }

void uiShowVolume(uint8_t volume, uint8_t maxVolume, bool muted) {
  overlayVolume = volume > maxVolume ? maxVolume : volume;
  overlayVolumeMax = maxVolume;
  overlayMuted = muted;
  openOverlay(OVERLAY_VOLUME);
}

bool uiOverlayActive() { return overlayMode != OVERLAY_NONE; }

void uiScreensaverStart(uint8_t mode) {
  if (mode == UI_SAVER_OFF || mode > UI_SAVER_EYES) return;
  if (overlayMode != OVERLAY_NONE && overlayMode != OVERLAY_SAVER) return;
  saverMode = mode;
  saverPhase = (float)((millis() / SAVER_MOVE_MS) % 4000);
  saverMoveAt = millis();
  saverKey = saverTimeKey();
  saverPlace();
  if (mode == UI_SAVER_EYES) eyeStart(millis());
  overlayMode = OVERLAY_SAVER;
  overlayDirty = true;
}

void uiSetEyeColor(uint8_t preset) {
  if (preset > EYE_PRESET_COUNT) preset = 0;
  if (preset == eyeColorPreset) return;
  eyeColorPreset = preset;
  eyeBuildPalette();
  eyeDirty = true;  // redrawn on the next frame when the eyes are shown
}

bool uiScreensaverActive() { return overlayMode == OVERLAY_SAVER; }

void uiScreensaverStop() {
  if (overlayMode != OVERLAY_SAVER) return;
  if (setupActive) {
    overlayMode = OVERLAY_SETUP;
    overlayDirty = true;
  } else {
    overlayMode = OVERLAY_NONE;
    redrawMain(true);
  }
}

void uiShowSetup(const char *apSsid, const char *apPassword, const char *address, const char *note) {
  snprintf(setupSsid, sizeof(setupSsid), "%s", apSsid ? apSsid : "");
  snprintf(setupPassword, sizeof(setupPassword), "%s", apPassword ? apPassword : "");
  snprintf(setupAddress, sizeof(setupAddress), "%s", address ? address : "");
  snprintf(setupNote, sizeof(setupNote), "%s", note ? note : "");
  setupActive = true;
  if (overlayMode == OVERLAY_NONE || overlayMode == OVERLAY_SETUP || overlayMode == OVERLAY_SAVER) {
    overlayMode = OVERLAY_SETUP;
    overlayDirty = true;
  }  // an encoder screen open now returns to the setup screen when it closes
}

void uiHideSetup() {
  if (!setupActive) return;
  setupActive = false;
  if (overlayMode == OVERLAY_SETUP) {
    overlayMode = OVERLAY_NONE;
    redrawMain(true);
  }
}

// ---------------------------------------------------------------------------
// Touch support
// ---------------------------------------------------------------------------
uint8_t uiOverlayKind() {
  switch (overlayMode) {
    case OVERLAY_STATIONS: return UI_OV_STATIONS;
    case OVERLAY_VOLUME: return UI_OV_VOLUME;
    case OVERLAY_SETUP: return UI_OV_SETUP;
    case OVERLAY_CAL: return UI_OV_CALIBRATION;
    default: return UI_OV_NONE;
  }
}

void uiTouchActivity() { overlayActivityAt = millis(); }

void uiCloseOverlay() {
  if (overlayMode != OVERLAY_STATIONS && overlayMode != OVERLAY_VOLUME) return;
  if (setupActive) {
    overlayMode = OVERLAY_SETUP;
    overlayDirty = false;
    renderOverlay();
  } else {
    overlayMode = OVERLAY_NONE;
    redrawMain(true);
  }
}

uint8_t uiMainZone(int16_t x, int16_t y) {
  if (y <= 30) return UI_Z_TOP;                       // status row
  if (y < DIAL_Y) return UI_Z_STATION;                // frequency and station name
  if (y < FOOT_Y) return UI_Z_DIAL;                   // scale
  if (x < 38) return UI_Z_PREV;                       // bottom row: < presets >
  if (x >= 283) return UI_Z_NEXT;
  return UI_Z_PRESET;
}

// Station button (0 = previous, 1 = current, 2 = next) under x, -1 between the buttons.
int8_t uiPresetIndex(int16_t x) {
  const int16_t slot = (x - 40) / 82;
  if (x < 40 || slot > 2 || (x - 40) % 82 >= 78) return -1;
  return (int8_t)slot;
}

static bool inCloseButton(int16_t x, int16_t y) { return x >= 273 && y <= 30; }

int16_t uiListRowHeight() { return LIST_ROW_H; }

int16_t uiListHit(int16_t x, int16_t y) {
  if (inCloseButton(x, y)) return UI_HIT_CLOSE;
  if (listCount == 0 || y < LIST_TOP || y >= LIST_TOP + LIST_ROWS * LIST_ROW_H) return UI_HIT_NONE;
  int16_t top = (int16_t)listSelected - LIST_ROWS / 2;
  if (top > (int16_t)listCount - LIST_ROWS) top = (int16_t)listCount - LIST_ROWS;
  if (top < 0) top = 0;
  const int16_t index = top + (y - LIST_TOP) / LIST_ROW_H;
  return index < (int16_t)listCount ? index : UI_HIT_NONE;
}

int16_t uiVolumeHit(int16_t x, int16_t y, uint8_t *row) {
  if (row) *row = 255;
  if (inCloseButton(x, y)) return UI_HIT_CLOSE;
  for (uint8_t r = 0; r < 4; ++r) {
    const int16_t top = VOL_ROW_TOP + r * VOL_ROW_STEP;
    if (y < top - 2 || y >= top + VOL_ROW_H + 2) continue;
    if (row) *row = r;
    if (x < VOL_BAR_X0 - 12 || x > VOL_BAR_X1 + 12) return UI_HIT_NONE;
    const int32_t width = VOL_BAR_X1 - VOL_BAR_X0 + 1;
    const int32_t span = r == 0 ? (overlayVolumeMax ? overlayVolumeMax : 1) : (TONE_MAX - TONE_MIN);
    int32_t dx = x - VOL_BAR_X0;
    if (dx < 0) dx = 0;
    if (dx > width) dx = width;
    int32_t value = (dx * span + width / 2) / width;
    if (value > span) value = span;
    return (int16_t)value;
  }
  return UI_HIT_NONE;
}

void uiShowCalibration(uint8_t screen, uint8_t step, bool hit) {
  calScreen = screen;
  calStep = step > 3 ? 3 : step;
  calHit = hit;
  overlayMode = OVERLAY_CAL;
  overlayDirty = false;
  renderOverlay();
}

void uiEndCalibration() {
  if (overlayMode != OVERLAY_CAL) return;
  if (setupActive) {
    overlayMode = OVERLAY_SETUP;
    renderOverlay();
  } else {
    overlayMode = OVERLAY_NONE;
    redrawMain(true);
  }
}

void uiCalibrationPoint(uint8_t step, int16_t &x, int16_t &y) {
  x = CAL_PT[step & 3][0];
  y = CAL_PT[step & 3][1];
}

uint8_t uiCalibrationHit(int16_t x, int16_t y) {
  if (x >= CAL_BTN_SAVE[0] && x < CAL_BTN_SAVE[0] + CAL_BTN_SAVE[2] && y >= CAL_BTN_SAVE[1] &&
      y < CAL_BTN_SAVE[1] + CAL_BTN_SAVE[3]) return 1;
  if (x >= CAL_BTN_REPEAT[0] && x < CAL_BTN_REPEAT[0] + CAL_BTN_REPEAT[2] && y >= CAL_BTN_REPEAT[1] &&
      y < CAL_BTN_REPEAT[1] + CAL_BTN_REPEAT[3]) return 2;
  return 0;
}

void uiCalibrationDot(int16_t x, int16_t y) {
  if (overlayMode == OVERLAY_CAL) gfx->fillCircle(x, y, 5, C[UI_C_TITLE]);
}

const uint32_t *uiScreenRowVersions() { return shadowRowVersion; }

const uint16_t *uiScreenCopy(uint32_t &version) {
  version = shadowVersion;
  return shadow;
}


void uiRefresh() {
  if (overlayMode == OVERLAY_NONE) redrawMain(true);
  else overlayDirty = true;
}

void uiLoop() {
  const uint32_t now = millis();
  if (overlayMode != OVERLAY_NONE) {
    if (overlayMode != OVERLAY_SETUP && overlayMode != OVERLAY_CAL && overlayMode != OVERLAY_SAVER &&
        now - overlayActivityAt >= OVERLAY_TIMEOUT_MS) {
      if (setupActive) {
        overlayMode = OVERLAY_SETUP;  // back to the setup screen, not to the main screen
        overlayDirty = false;
        renderOverlay();
      } else {
        overlayMode = OVERLAY_NONE;
        redrawMain(true);
      }
    } else if (overlayDirty) {
      overlayDirty = false;
      renderOverlay();
    }
  }
  if (overlayMode == OVERLAY_SAVER && !overlayDirty) tickSaver(now);
  tickLine(stationLine, now);
  tickLine(genreLine, now);
  tickDial(now);
}
