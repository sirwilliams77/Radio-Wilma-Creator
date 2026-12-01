# Radio Wilma Creator

Program dla Windows, który z **posiadanych części** robi gotowy szkic Arduino dla Radio Wilma 4.0 (ESP32-S3 N16R8).
Wybierasz ekran i sterowanie (dotyk, jeden albo dwa enkodery), a kreator dobiera właściwy wariant, ustawia piny, skaluje logo startowe do rozmiaru ekranu i zapisuje szkic z plikiem `README.md` i licencją. Rysuje też płytkę ESP32-S3 i wyświetlacz z numerami GPIO.

Radio Wilma Creator is a Windows app that builds a ready-to-compile Arduino sketch for Radio Wilma 4.0 (ESP32-S3 N16R8) from the parts you own: display (ILI9488, ST7796, ILI9341) and controls (touch, one or two encoders). It scales your start-up logo to the screen and writes the pin map and a README into the sketch. The UI is available in Polish and English.

## Pobierz / Download

Instalator dla Windows 10/11 (64-bit) jest w sekcji **Releases**. Strona projektu: <https://tkiedrowicz.pl/projects/radio-wilma-creator.html>

Instalator nie jest podpisany cyfrowo, więc Windows SmartScreen może pokazać ostrzeżenie: **Więcej informacji → Uruchom mimo to**.

## Obsługiwane warianty

Radio Wilma 4.0 w ośmiu wariantach (płytka ESP32-S3 N16R8, dźwięk I2S):

| Ekran | Dotyk | 1 enkoder | 2 enkodery |
|---|---|---|---|
| ILI9488 4" 480×320 | tak | tak | tak |
| ST7796 3,5" 480×320 | nie ma | tak | tak |
| ILI9341 2,4" / 2,8" 320×240 | tak | tak | tak |

Wersje Retro, Wilma Kids, Radio FM, GC9A01 i mikrofon nie są już częścią kreatora; strony tych projektów na tkiedrowicz.pl zostają jako osobne pobrania.

Przy jednym enkoderze kreator ustawia w szkicu `#define ENC_COUNT 1` i pomija piny enkodera 2. Sterowanie: klik przełącza Stacje → Głośność → Dół → Środek → Góra, obrót zmienia podświetloną pozycję, przytrzymanie 0,8 s wycisza.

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
