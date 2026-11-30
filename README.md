# Radio Wilma Creator

Program dla Windows, który z **posiadanych części** robi gotowy szkic Arduino dla projektów Radio Wilma (ESP32-S3).
Wybierasz projekt, płytkę, ekran, dotyk i enkodery, a kreator dobiera właściwy wariant, ustawia piny, skaluje logo startowe do rozmiaru ekranu i zapisuje szkic z plikiem `README.md` i licencją. Rysuje też płytkę ESP32-S3 i wyświetlacz z numerami GPIO.

Radio Wilma Creator is a Windows app that builds a ready-to-compile Arduino sketch for the Radio Wilma projects (ESP32-S3) from the parts you own: display (ILI9488, ST7796, ILI9341, round GC9A01), touch, encoders. It scales your start-up logo to the screen and writes the pin map and a README into the sketch. The UI is available in Polish and English.

## Pobierz / Download

Instalator dla Windows 10/11 (64-bit) jest w sekcji **Releases**. Strona projektu: <https://tkiedrowicz.pl/projects/radio-wilma-creator.html>

Instalator nie jest podpisany cyfrowo, więc Windows SmartScreen może pokazać ostrzeżenie: **Więcej informacji → Uruchom mimo to**.

## Obsługiwane projekty

- Radio Wilma 4.0: ILI9488 (dotyk, enkodery, oba), ST7796 (enkodery), ILI9341 (dotyk, dotyk + enkodery)
- Radio Wilma Retro: ILI9488, ST7796, ILI9341 (beta, wymaga PSRAM), wariant bez dotyku
- Radio Wilma GC9A01: okrągły ekran 1,28" 240×240, klasyczny ESP32 (4 MB, bez PSRAM), jeden enkoder, bez pogody i wyszukiwarki stacji; partycja Huge APP, aktualizacja tylko kablem USB
- Radio FM (Si4703 + ILI9341, GPL v3)
- Radio Wilma Kids
- Radio Wilma na Androida (karta z linkiem)

Szablon GC9A01 ma własne domyślne piny klasycznego ESP32 (ekran 18/23/16/5/17, podświetlenie 4, PCM5102A 26/25/22, enkoder 32/33/27) i inne nazwy `#define` w szkicu (`TFT_BL`, `ENC_CLK`, `ENC_DT`, `ENC_SW`); kreator mapuje je sam.

Szkice mają panel WWW w nowym wyglądzie: trzy motywy do wyboru (Hi-fi w granacie, Miękki, Szkło), korektor tonów i odsłuch na komputerze. Szablony pochodzą z aktualnych folderów projektów, więc przed budową instalatora uruchom `npm run prepare-templates` (robi to `zbuduj-creatora.bat`).

Kompilacja i wgrywanie z poziomu kreatora jeszcze nie są zaimplementowane: otwórz wygenerowany szkic w Arduino IDE.

## Uruchomienie ze źródeł

Zalecany Node.js LTS (22/24).

1. `npm install`
2. `npm run prepare-templates` (kopiuje szablony szkiców z lokalnych folderów projektów, domyślnie `D:\WILMA4.0`, do `templates/`; ten folder nie jest w repozytorium)
3. `npm start`

Testy generatora: `npm test`. Instalator Windows: `npm run dist` (na Windowsie uruchom terminal jako administrator albo włącz tryb dewelopera).

## Licencja

Autor: Sir Williams, © 2026. Program powstał z pomocą asystenta AI (Claude, Anthropic). Licencja: **GNU GPL v3** (plik `LICENSE`). Wygenerowane szkice zachowują licencję projektów, z których pochodzą (GPL v3).
