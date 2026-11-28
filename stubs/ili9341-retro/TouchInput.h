#pragma once
// Wersja BEZ DOTYKU (wygenerowana przez Radio Wilma Creator).
// Zastępuje oryginalny TouchInput.h: wszystkie funkcje dotyku nic nie robią, więc reszta programu
// kompiluje się bez zmian, a biblioteka dotykowa nie jest potrzebna.
// Sterowanie: tylko enkodery i panel WWW.
#include <Arduino.h>

#include "EventLog.h"
#include "RadioUi.h"

static void (*touchIdleHook)() = nullptr;
static void touchSetFlipped(bool) {}
static void touchBegin() {}
static bool touchPoll(int16_t &, int16_t &) { return false; }
static bool touchHeldAtBoot() { return false; }
static bool touchRunCalibration() { return false; }
