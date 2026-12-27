# Radio Wilma Creator

Program dla Windows, który z **posiadanych części** robi gotowy szkic Arduino dla Radio Wilma (ESP32-S3 N16R8).
Wybierasz ekran i sterowanie (dotyk, jeden albo dwa enkodery), a kreator dobiera właściwy wariant, ustawia piny, skaluje logo startowe do rozmiaru ekranu i zapisuje szkic z plikiem `README.md` i licencją. Rysuje też płytkę ESP32-S3 i wyświetlacz z numerami GPIO.

Radio Wilma Creator is a Windows app that builds a ready-to-compile Arduino sketch for Radio Wilma (ESP32-S3 N16R8) from the parts you own: display (ILI9488, ST7796, ILI9341) and controls (touch, one or two encoders). It scales your start-up logo to the screen and writes the pin map and a README into the sketch. The UI is available in Polish and English.

## Pobierz / Download

Instalator dla Windows 10/11 (64-bit) jest w sekcji **Releases**. Strona projektu: <https://tkiedrowicz.pl/projects/radio-wilma-creator.html>

Instalator nie jest podpisany cyfrowo, więc Windows SmartScreen może pokazać ostrzeżenie: **Więcej informacji → Uruchom mimo to**.

## Obsługiwane warianty

Radio Wilma w trzech wyglądach ekranu (płytka ESP32-S3 N16R8, dźwięk I2S). Wygląd wybierasz na pierwszym ekranie kreatora, potem ekran i sterowanie:

| Wygląd | Ekran | Sterowanie |
|---|---|---|
| Radio Wilma (nowoczesny, panel WWW) | ILI9488 4" 480×320 | dotyk, 1 albo 2 enkodery |
| | ST7796 3,5" 480×320 | 1 albo 2 enkodery |
| | ILI9341 2,4" / 2,8" 320×240 | dotyk, 1 albo 2 enkodery |
| Retro (skala FM, igła, bęben stacji) | ILI9488 4" 480×320 | dotyk i 2 enkodery naraz |
| | ILI9488 4" 480×320 | 2 enkodery, bez dotyku |
| | ST7796 3,5" 480×320 | 2 enkodery |
| Kaseta (magnetofon z rolkami) | ILI9341, ST7796 albo ILI9488 | 1 albo 2 enkodery |

Radio FM, GC9A01 i mikrofon nie są częścią kreatora; strony tych projektów na tkiedrowicz.pl zostają jako osobne pobrania.

Przy jednym enkoderze kreator ustawia w szkicu `#define ENC_COUNT 1` i pomija piny enkodera 2. Sterowanie: klik przełącza Stacje → Głośność → Dół → Środek → Góra, obrót zmienia podświetloną pozycję, przytrzymanie 0,8 s wycisza.

Szkice mają panel WWW w nowym wyglądzie: trzy motywy do wyboru (Hi-fi w granacie, Miękki, Szkło), korektor tonów i odsłuch na komputerze. Szablony pochodzą z aktualnych folderów projektów, więc przed budową instalatora uruchom `npm run prepare-templates` (robi to `zbuduj-creatora.bat`).

Od wersji 0.6.0 kreator obsługuje szkice w wersji 1.5.0: pilot na podczerwień (pin `IR_PIN`, domyślnie GPIO1, `-1` wyłącza) oraz opcjonalne sterowanie zasilaniem wzmacniacza lub przekaźnika głośników z funkcją czuwania. Wzmacniacz ma osobną, wyraźnie oznaczoną kartę w kroku „Połączenia”: jest **domyślnie wyłączony**, po zaznaczeniu używa GPIO2 (pin można zmienić, opcjonalnie z aktywnym stanem niskim), a konflikty pinów widać w samej karcie.

Od wersji 0.6.1 szablony pochodzą ze szkiców w wersji 1.6.0: po 6 sekundach bez tytułu od stacji ekran pokazuje „NA ANTENIE / Transmisja na żywo” (w panelu można zamiast tego wybrać puste pole), a pogodę można ustawić ze współrzędnych geograficznych (np. skopiowanych z Map Google) zamiast z nazwy miejscowości. Wariant Kaseta miał wtedy tylko ujednolicony numer 1.6.0, bez tych funkcji.

Od wersji 0.6.2 szablony pochodzą ze szkiców w wersji 1.6.1: odczyt strumienia działa w osobnym zadaniu (dźwięk nie zacina się przy rysowaniu ekranu, także przy 192 i 256 kb/s), wyszukiwarka stacji ma filtr (minimalny bitrate, tylko Polska), panel pokazuje diagnostykę płynności (Ustawienia → System), a czuwanie działa także bez sterowania wzmacniaczem. Wariant Kaseta ma te same zmiany poza pogodą.

Od wersji 0.6.3 na kroku „Połączenia” błąd w pinach (np. pin zajęty przez USB albo użyty dwa razy) jest widoczny od razu: komunikat pojawia się pod polem, a na dole ekranu jest stały pasek z przyciskami „Wstecz” i „Dalej”, krótkim opisem błędu i przyciskiem „Pokaż błąd”. Wcześniej komunikat był na górze strony i przy dłuższym ekranie łatwo go było nie zauważyć, a przycisk „Dalej” był po prostu nieaktywny. Na kroku „Generuj” przy błędzie widać teraz jego przyczynę i przycisk powrotu do pinów.

Od wersji 0.6.4 kreator sam sprawdza, czy na GitHubie jest nowsze wydanie (najwyżej raz na dobę, jednym zapytaniem o najnowsze wydanie projektu; nic o Tobie nie jest wysyłane). Gdy jest, u góry okna pojawia się pasek z przyciskami „Pobierz” (otwiera stronę wydania w przeglądarce) i „Później” (ukrywa pasek na dobę). Kreator niczego nie instaluje sam. Brak internetu nie przeszkadza: sprawdzanie po cichu się pomija, a generowanie szkiców działa tak samo. Sprawdzanie można wyłączyć polem „Sprawdzaj aktualizacje” w lewym dolnym rogu.

Od wersji 0.6.5 (szkice w wersji 1.7.0) szkice Wilma z enkoderami, Wilma z dotykiem i Retro na ekranach 480×320 (ILI9488 i ST7796) mają nowy tryb wygaszacza: zegar analogowy z datą, imieninami i nazwą stacji, suwak jasności wygaszacza oraz w panelu WWW przełącznik „Kolory wyświetlacza” (Normalne / Odwrócone) dla modułów z panelem IPS, które po wgraniu mają białe tło i odwrócone barwy. Tylko szkic Wilma z enkoderami ma dodatkowo w panelu WWW (Wygląd) wybór jednego z 7 stylów equalizera (segmenty, gładkie słupki, cienkie igły, lustro, kropki, fala, segmenty w kolorze akcentu). W szkicu Wilma na ST7796 kreator zostawia jawną prędkość SPI 20 MHz (`TFT_SPI_HZ`) zamiast domyślnej prędkości biblioteki, która na niektórych modułach dawała biały ekran. Warianty na ekranach 320×240 (ILI9341) oraz Kaseta nie mają nowego wygaszacza (Kaseta nie ma go wcale); ILI9341 ma własny przełącznik odwrócenia kolorów.

Kompilacja i wgrywanie z poziomu kreatora jeszcze nie są zaimplementowane: otwórz wygenerowany szkic w Arduino IDE.

## Uruchomienie ze źródeł

Zalecany Node.js LTS (22/24).

1. `npm install`
2. `npm run prepare-templates` (kopiuje szablony szkiców z folderów projektów, domyślnie `E:\Radio Wilma`, do `templates/`; ten folder nie jest w repozytorium)
3. `npm start`

Testy generatora: `npm test`. Instalator Windows: `npm run dist` (na Windowsie uruchom terminal jako administrator albo włącz tryb dewelopera).

## Licencja

Autor: Sir Williams, © 2026. Program powstał z pomocą asystenta AI (Claude, Anthropic). Licencja: **GNU GPL v3** (plik `LICENSE`). Wygenerowane szkice zachowują licencję projektów, z których pochodzą (GPL v3).
