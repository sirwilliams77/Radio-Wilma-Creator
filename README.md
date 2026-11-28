# Radio Wilma Creator

<<<<<<< HEAD
Program dla Windows, który z **posiadanych części** robi gotowy szkic Arduino dla projektów Radio Wilma (ESP32-S3).
Wybierasz projekt, płytkę, ekran, dotyk i enkodery, a kreator dobiera właściwy wariant, ustawia piny, skaluje logo startowe do rozmiaru ekranu i zapisuje szkic z plikiem `README.md` i licencją. Rysuje też płytkę ESP32-S3 i wyświetlacz z numerami GPIO.

Radio Wilma Creator is a Windows app that builds a ready-to-compile Arduino sketch for the Radio Wilma projects (ESP32-S3) from the parts you own: display (ILI9488, ST7796, ILI9341), touch, encoders. It scales your start-up logo to the screen and writes the pin map and a README into the sketch. The UI is available in Polish and English.

## Pobierz / Download

Instalator dla Windows 10/11 (64-bit) jest w sekcji **Releases**. Strona projektu: <https://tkiedrowicz.pl/projects/radio-wilma-creator.html>

Instalator nie jest podpisany cyfrowo, więc Windows SmartScreen może pokazać ostrzeżenie: **Więcej informacji → Uruchom mimo to**.

## Obsługiwane projekty

- Radio Wilma 4.0: ILI9488 (dotyk, enkodery, oba), ST7796 (enkodery), ILI9341 (dotyk, dotyk + enkodery)
- Radio Wilma Retro: ILI9488, ST7796, ILI9341 (beta, wymaga PSRAM), wariant bez dotyku
- Radio FM (Si4703 + ILI9341, GPL v3)
- Radio Wilma Kids
- Radio Wilma na Androida (karta z linkiem)

Kompilacja i wgrywanie z poziomu kreatora jeszcze nie są zaimplementowane: otwórz wygenerowany szkic w Arduino IDE.

## Uruchomienie ze źródeł

Zalecany Node.js LTS (22/24).

1. `npm install`
2. `npm run prepare-templates` (kopiuje szablony szkiców z lokalnych folderów projektów, domyślnie `D:\WILMA4.0`, do `templates/`; ten folder nie jest w repozytorium)
3. `npm start`

Testy generatora: `npm test`. Instalator Windows: `npm run dist` (na Windowsie uruchom terminal jako administrator albo włącz tryb dewelopera).

## Licencja

Autor: Sir Williams, © 2026. Program powstał z pomocą asystenta AI (Claude, Anthropic). Licencja: **GNU GPL v3** (plik `LICENSE`). Wygenerowane szkice zachowują licencję projektów, z których pochodzą (GPL v3).
=======
Kreator szkiców Arduino dla Radio Wilma (ESP32-S3), program dla Windows. Instalator jest w sekcji Releases. Strona projektu: https://tkiedrowicz.pl/projects/radio-wilma-creator.html

Licencja: GNU GPL v3. Pełny opis i kod źródłowy zostaną dodane w kolejnym commicie.
>>>>>>> 0ea307172265d7c063660ad98f53eced15a2abca
