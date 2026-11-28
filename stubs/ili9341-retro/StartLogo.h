#pragma once
// Logo Sir Williams pokazywane przy starcie (320x240, RGB565).
// Dane są w StartLogo.cpp (wygenerowane z assets/sir_williams_logo.jpg).
#include <stdint.h>
#include <pgmspace.h>
static const uint16_t START_LOGO_W = 320, START_LOGO_H = 240;
static const uint32_t START_LOGO_MS = 3000;  // jak długo logo jest widoczne
extern const uint16_t START_LOGO[320 * 240];
