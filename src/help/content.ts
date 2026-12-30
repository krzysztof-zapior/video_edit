// In-app help: tutorials, how-tos and the keyboard reference, in each UI language.

import type { HelpBlock, HelpTopic } from "edit-shared/HelpDialog";

export type Block = HelpBlock;
export type Topic = HelpTopic;

const pl: Topic[] = [
  {
    id: "news",
    title: "Co nowego",
    blocks: [
      { p: "Ostatnie zmiany w skrócie – szczegóły w tematach obok." },
      {
        list: [
          "Nagrywanie głosu z mikrofonu prosto na ścieżkę: przycisk „Nagraj” nad osią czasu albo klawisz R, z odliczaniem i tłumieniem szumów jak w OBS → Dźwięk.",
          "Foldery w bibliotece mediów i zaznaczanie kilku plików (Ctrl / Shift+klik) → Biblioteka mediów.",
          "Pomoc: spis wszystkich funkcji oraz tematy o bibliotece, zakresie I / O i podglądzie; wyszukiwarka podświetla znaleziony fragment.",
          "Usuwanie plików z biblioteki: prawy przycisk, Delete albo kosz obok wyszukiwarki, także plików użytych na osi czasu → Biblioteka mediów.",
          "Zakreślacz odręczny i okienko ostrości z rozmytym otoczeniem → Napisy, kształty i przejścia.",
          "Podgląd w osobnym oknie: przycisk „⧉ Odłącz” nad podglądem (Montaż, Kolor, Eksport) → okno do powiększenia albo na drugi monitor; „Zadokuj” albo zamknięcie okna wkłada go z powrotem → Pierwszy film.",
          "Linie i strzałki od punktu do punktu (Kształty → „Strzałka: od punktu do punktu” / „Linia: od punktu do punktu”), łamana przez klikane punkty, uchwyty na obu końcach i wybór zakończeń (grot, grot otwarty, kropka, kwadrat, romb, poprzeczka) → Napisy, kształty i przejścia.",
          "Gładki obszar rysowany odręcznie zamyka się teraz bez załamania między ostatnim a pierwszym punktem.",
          "Usuń ciszę (prawy przycisk na klipie albo Inspektor klipu audio): wycina pauzy w mowie razem z obrazem → Dźwięk.",
          "Odszumianie klipu (Inspektor → Odszumianie: lekkie / średnie / mocne) i ściszanie muzyki pod głosem (ducking) przy ścieżce → Dźwięk.",
          "Kształty: „Rysowanie przez cały klip” (odznacz, by narysować w zadanym czasie i potem animować) oraz nowy Obszar (wielokąt) → Napisy, kształty i przejścia.",
          "Efekty (biblioteka → Efekty): punch-in, drganie kamery, błysk, winieta, ziarno, rozmycie – przeciągnij na klip → Animacja.",
          "Pełny ekran podglądu: klawisz P albo „Pełny ekran” nad podglądem; P, Esc albo dwuklik – wyjście.",
          "Stop-klatka (Shift+R), odtwarzanie wstecz i rampa prędkości (Inspektor) → Montaż.",
          "Kadrowanie obrazu oraz rozmycie / pikselizacja fragmentu (Kształty → Rozmycie fragmentu) → Napisy, kształty i przejścia.",
          "Zapis klatki jako PNG/JPG (ikona aparatu pod podglądem, Ctrl+Alt+G), np. na miniaturkę → Eksport.",
          "Zmiana prędkości nie zmienia już wysokości dźwięku także w podglądzie.",
          "Wysokość dźwięku klipu (Inspektor audio, ±12 półtonów) bez zmiany długości, z opcją „Zachowaj barwę głosu” → Dźwięk.",
          "Rysunek odręczny: „✎ Rysuj” nad podglądem (albo Kształty → Rysunek odręczny) – rysujesz po klatce pisakiem, ołówkiem lub zakreślaczem, a rysunek odtwarza się tak, jak go rysowałeś → Napisy, kształty i przejścia.",
          "Kształty z animacją rysowania: ramki, kółka, podkreślenia, zakreślacz, strzałki i wyróżnienie (przyciemnienie poza oknem) → Napisy, kształty i przejścia.",
          "Potwierdzenie przy usuwaniu ścieżki, na której są klipy.",
          "Montaż dopasowany do Shorts: przełącznik „Rozsuwaj” (domyślnie włączony), F9 Insert, F10 Overwrite, F11 Replace, F12 Place on top, Shift+F12 Append, ogniwo „rozsuwaj razem” przy ścieżkach → Montaż, Ścieżki.",
          "Nowa ścieżka w locie: przeciągnij klip nad najwyższą ścieżkę wideo albo pod najniższą audio → Ścieżki.",
          "Prędkość klipu 10–1000 % (Inspektor) → Montaż.",
          "Edytor Text+: piszesz od razu z wyglądem, pasek z krojem, rozmiarem, B / I / U i kolorem, Ctrl+B / I / U; pełna lista czcionek → Napisy.",
          "Zawijanie tekstu i napisy przewijane w równym tempie → Napisy.",
          "Obracanie myszą w podglądzie (kółko nad ramką) i Ken Burns z obrotem → Animacje.",
          "Strefy bezpieczne Shorts / TikTok / Reels w podglądzie → Eksport.",
          "Normalizacja głośności przy eksporcie (-14 LUFS) i miernik LUFS na stronie Audio → Dźwięk.",
          "Wklejanie obrazka lub tekstu ze schowka systemowego (Ctrl+V) na aktywną ścieżkę → Montaż.",
          "Historia autozapisów: ostatnie 20 kopii → Pierwszy film.",
        ],
      },
    ],
  },
  {
    id: "start",
    title: "Pierwszy film w 5 minut",
    blocks: [
      { p: "Krótki samouczek od pustego projektu do gotowego pliku MP4." },
      {
        steps: [
          "Wybierz format filmu w nagłówku podglądu (Format): 16:9 na YouTube albo 9:16 na Shorts. Oś czasu, podgląd i render przyjmą ten kształt.",
          "Zaimportuj pliki: przycisk Importuj (Ctrl+I) albo przeciągnij je z menedżera plików do biblioteki po lewej.",
          "Przeciągnij klip z biblioteki na ścieżkę V1 (wideo) albo A1/A2 (dźwięk). Dwuklik dodaje klip na koniec osi czasu.",
          "Odtwarzaj Spacją, przewijaj klikając na linijce nad ścieżkami. J/K/L to odtwarzanie wstecz / stop / do przodu.",
          "Przytnij klip, chwytając jego krawędź. Podziel go w miejscu głowicy klawiszami Ctrl+B. Usuń zbędny kawałek klawiszem Delete (Shift+Delete usuwa i dosuwa resztę).",
          "Wycięcie fragmentu z całej osi (np. pauzy): ustaw głowicę na początku i naciśnij I, na końcu – O, potem Shift+Delete (I i O odznaczają klipy, więc usuwa się zakres, nie zaznaczony klip). Fragment znika ze wszystkich odblokowanych ścieżek, a wszystko dalej się dosuwa (Delete zostawia lukę). Esc (bez zaznaczonych klipów) albo Alt+X kasuje zakres.",
          "Przesunięcie wszystkiego od danego miejsca: ustaw tam głowicę, naciśnij Y (zaznacza wszystko w prawo, Shift+Y – w lewo) i przeciągnij dowolny z zaznaczonych klipów albo przesuwaj klawiszami , i . (klatka, z Shift – 5). Można też zaznaczyć ramką: przeciągnij po pustym miejscu ścieżek.",
          "Dodaj napis: biblioteka → zakładka Napisy → przeciągnij szablon na ścieżkę V2. Tekst zmienisz w Inspektorze po prawej.",
          "Dodaj przejście: biblioteka → Przejścia → przeciągnij na miejsce styku dwóch klipów (albo Ctrl+T przy głowicy).",
          "Zapisz projekt (Ctrl+S) i przejdź na stronę Eksport (Deliver) na dole. Wybierz preset, folder i kliknij Renderuj.",
        ],
      },
      { tip: "Wszystko można cofnąć (Ctrl+Z) i ponowić (Ctrl+Shift+Z). Co minutę robi się kopia awaryjna, więc po awarii program zaproponuje przywrócenie pracy. Starsze kopie (ostatnie 20) zostają w ~/.local/share/dev.videoedit.app/autosave/history (Linux) albo %APPDATA%\\dev.videoedit.app\\autosave\\history (Windows) jako pliki .vproj – otwórz je przez Otwórz projekt." },
      { tip: "Duży podgląd: przycisk „⧉ Odłącz” nad podglądem przenosi go do osobnego okna. Okno możesz zmaksymalizować albo przeciągnąć na drugi monitor; Spacja, J/K/L i strzałki działają w nim jak zwykle, a ramkę klipu przesuwasz tam tak samo. „Zadokuj” albo zamknięcie okna wkłada podgląd z powrotem. Działa na stronach Montaż, Kolor i Eksport." },
      { tip: "Ostatnie projekty: strzałka obok przycisku Otwórz (albo Ctrl+Shift+O) pokazuje ostatnio otwierane i zapisane projekty .vproj. Projekt zaimportowany z VideoPad trafia na listę dopiero po zapisaniu (Ctrl+S)." },
      { tip: "Masz projekty z VideoPad? Otwórz plik .vpj przez Otwórz projekt (Ctrl+O): ścieżki, klipy, napisy, przejścia, wygaszenia i głośności zostaną przeniesione do nowego projektu. Napisy z kilkoma kolorami lub rozmiarami stają się napisami Text+. Przenoszone są też wzmocnienie dźwięku, Pan & Zoom (jako Ken Burns), skala i obrót; przycięcie, odbicie, przesunięcie, efekty koloru i zmiany prędkości – nie." },
    ],
  },
  {
    id: "all",
    title: "Wszystkie funkcje: gdzie co jest",
    blocks: [
      { p: "Spis wszystkiego, co program potrafi, z miejscem i skrótem. Szczegóły są w tematach obok. Szukasz czegoś konkretnego? Wpisz słowo w pole wyszukiwania – znaleziony fragment zostanie podświetlony. Nazwa każdej ikony pokazuje się po najechaniu na nią myszą." },
      { h: "Projekt" },
      {
        list: [
          "Nowy, otwórz, zapisz, zapisz jako: ikony na górnym pasku (Ctrl+N, Ctrl+O, Ctrl+S, Ctrl+Shift+S). Ostatnie projekty: strzałka obok „Otwórz” (Ctrl+Shift+O). Dwuklik na pliku .vproj w menedżerze plików otwiera projekt; jeśli program już działa, w osobnym oknie z własnym autozapisem.",
          "Cofnij / ponów: górny pasek (Ctrl+Z / Ctrl+Shift+Z).",
          "Import projektu z VideoPad: Otwórz projekt → plik .vpj.",
          "Format filmu (16:9, 9:16, 1:1, 4:5): lista „Format” nad podglądem. Własna rozdzielczość, klatki/s i skalowanie nowych klipów: Ustawienia (zębatka) → Projekt.",
          "Autozapis, język i pamięć podglądu: Ustawienia.",
        ],
      },
      { h: "Media" },
      {
        list: [
          "Import plików: Ctrl+I, ikona obok wyszukiwarki w bibliotece albo przeciągnięcie plików do okna.",
          "Foldery: ikona folderu z plusem obok wyszukiwarki; pliki przeciągasz na folder → Biblioteka mediów.",
          "Usuwanie pliku z biblioteki: prawy przycisk → „Usuń z biblioteki”, klawisz Delete albo kosz obok wyszukiwarki → Biblioteka mediów.",
          "Usuwanie wszystkich nieużywanych plików: prawy przycisk na dowolnym pliku → „Usuń wszystkie nieużywane…”.",
          "Odsłuch pliku: najedź na niego i naciśnij Spację. Duży podgląd i dane pliku: strona Media.",
          "Opis, tagi, kolor i notatki pliku: strona Media → kliknij plik.",
          "Wklejanie obrazka lub tekstu ze schowka: Ctrl+V.",
        ],
      },
      { h: "Montaż" },
      {
        list: [
          "Zaznaczanie zakresu I / O: I ustawia początek, O koniec → Zakres I / O.",
          "Wycięcie fragmentu ze wszystkich ścieżek: I, O, potem Shift+Delete.",
          "Podział klipu: Ctrl+B w miejscu głowicy albo narzędzie ostrze (B) i klik.",
          "Przycinanie: przeciągnij krawędź klipu. Narzędzie T: ripple, roll i slip.",
          "Usuwanie: Delete (zostaje luka) albo Shift+Delete (reszta się dosuwa). Usunięcie samej luki: prawy przycisk na pustym miejscu ścieżki.",
          "Zaznaczanie klipów: klik, Ctrl+klik, ramka na pustym miejscu, Ctrl+A – wszystko, Y / Shift+Y – wszystko w prawo / w lewo od głowicy.",
          "Kopiuj, wytnij, wklej, duplikuj: Ctrl+C / X / V / D. Przesuwanie o klatkę: , i .",
          "Wstawianie pliku w głowicy: F9 wstaw, F10 nadpisz, F11 zastąp, F12 połóż na wierzchu, Shift+F12 doklej na koniec.",
          "„Rozsuwaj” (pasek osi czasu): czy nowy klip rozsuwa inne, czy je nadpisuje. Przyciąganie: magnes albo N.",
          "Łączenie i rozłączanie obrazu z dźwiękiem: Ctrl+Alt+L albo prawy przycisk; jednorazowo – przytrzymaj Alt.",
          "Wyłączenie klipu bez usuwania: D.",
          "Prędkość, rampa prędkości, odtwarzanie wstecz: Inspektor. Stop-klatka: Shift+R.",
          "Usuwanie ciszy: prawy przycisk na klipie → „Usuń ciszę…”.",
        ],
      },
      { h: "Ścieżki i widok osi czasu" },
      {
        list: [
          "Dodawanie: „+ Wideo” / „+ Audio” na pasku osi czasu. Usuwanie: × po najechaniu na nagłówek ścieżki.",
          "Ukryj, wycisz, solo, zablokuj, rozsuwaj razem: ikony w nagłówku ścieżki. Wysokość: przeciągnij dolną krawędź nagłówka.",
          "Zbliżenie: Ctrl+kółko, + / −, suwak; głowica zostaje na swoim miejscu, a schowana poza widokiem wraca na środek. Największe zbliżenie pokazuje pojedyncze klatki. Cały film w oknie: Shift+Z. Wysokość całej osi czasu: przeciągnij pasek między nią a podglądem.",
        ],
      },
      { h: "Obraz, napisy i kształty" },
      {
        list: [
          "Napisy i Text+: biblioteka → Napisy. Treść i wygląd: Inspektor.",
          "Ramki, strzałki, linie, łamana, obszar, wyróżnienie: biblioteka → Kształty.",
          "Rysowanie odręczne, zakreślacz i okienko ostrości: „✎ Rysuj” nad podglądem albo biblioteka → Kształty.",
          "Rozmycie albo pikselizacja fragmentu (twarz, dane): biblioteka → Kształty.",
          "Pozycja, powiększenie, obrót, krycie, kadrowanie: Inspektor → Transformacja albo ramka w podglądzie.",
          "Przejścia: biblioteka → Przejścia albo Ctrl+T. Efekty (punch-in, drganie, błysk, winieta, ziarno, rozmycie): biblioteka → Efekty.",
          "Pojawianie i zanikanie: białe uchwyty w rogach klipu. Ken Burns, ruch klipu, keyframe’y (◆): Inspektor.",
          "Korekcja koloru, looki, LUT-y, krzywe i wykresy: strona Kolor.",
        ],
      },
      { h: "Dźwięk" },
      {
        list: [
          "Głośność, panorama, normalizacja, wysokość dźwięku, odszumianie: Inspektor klipu audio.",
          "Mikser: strona Audio albo zakładka Mikser obok Inspektora. Korektor i kompresor: strona Audio → kliknij kanał.",
          "Ściszanie muzyki pod głosem (ducking): Inspektor klipu z muzyką albo strona Audio.",
          "Miernik głośności LUFS: strona Audio.",
        ],
      },
      { h: "Podgląd, notatki i eksport" },
      {
        list: [
          "Pełny ekran: P. Podgląd w osobnym oknie: „⧉ Odłącz”. Strefy bezpieczne: „Strefy” nad podglądem.",
          "Zapis klatki jako obrazu: aparat pod podglądem albo Ctrl+Alt+G.",
          "Notatka na klipie albo znacznik na osi czasu: M. Nazwa i kolor klipu: F2 albo dwuklik.",
          "Render: strona Eksport → Renderuj. Render samego fragmentu: Eksport → Zakres. Kilka wersji naraz: kolejka renderów. Własne presety: Eksport.",
        ],
      },
    ],
  },
  {
    id: "media",
    title: "Biblioteka mediów: import, porządek, usuwanie",
    blocks: [
      { p: "Biblioteka po lewej (zakładka Media) to lista plików użytych w projekcie. Program ich nie kopiuje ani nie zmienia, tylko pamięta, gdzie leżą. Nie przenoś ich więc w trakcie pracy: plik, którego nie da się odczytać, ma napis „Offline”." },
      { h: "Dodawanie" },
      {
        list: [
          "Import: Ctrl+I, ikona obok wyszukiwarki albo przeciągnięcie plików z menedżera plików. Upuszczone od razu na ścieżkę lądują też na osi czasu.",
          "Ten sam plik jest w bibliotece tylko raz, nawet gdy zaimportujesz go ponownie.",
        ],
      },
      { h: "Usuwanie" },
      {
        steps: [
          "Kliknij plik w bibliotece.",
          "Naciśnij Delete, kliknij kosz obok wyszukiwarki albo wybierz prawym przyciskiem „Usuń z biblioteki”.",
          "Jeśli plik jest użyty na osi czasu, program zapyta, czy usunąć go razem z jego klipami. Ctrl+Z przywraca klipy i plik.",
        ],
      },
      {
        list: [
          "Usuwanie dotyczy tylko projektu – plik na dysku zostaje. Usunięty przez pomyłkę możesz zaimportować ponownie, ale jego opis, tagi i notatki przepadają.",
          "Porządki na koniec: prawy przycisk na dowolnym pliku → „Usuń wszystkie nieużywane…”.",
          "Delete działa na to, co kliknięte ostatnio: po kliknięciu pliku usuwa plik, po kliknięciu osi czasu – zaznaczone klipy.",
        ],
      },
      { h: "Foldery" },
      {
        list: [
          "Nowy folder: ikona folderu z plusem obok wyszukiwarki albo prawy przycisk na pustym miejscu. Wpisz nazwę i naciśnij Enter. Foldery mogą być w folderach.",
          "Przenoszenie: przeciągnij plik na folder albo prawy przycisk → „Przenieś do…”. Kilka plików naraz: zaznacz je Ctrl+klikiem lub Shift+klikiem i przeciągnij jeden z nich. „Nowy folder z zaznaczonymi” robi jedno i drugie od razu.",
          "Otwieranie: dwuklik. Powrót: ścieżka nad plikami („Wszystkie media › …”) – na nią też można upuszczać pliki.",
          "Importowane pliki trafiają do otwartego folderu, a upuszczone na folder – do niego.",
          "Zmiana nazwy: F2. Usunięcie: Delete. Pusty folder znika od razu; przy niepustym program pyta: „Tylko folder” (zawartość przechodzi poziom wyżej) czy „Folder z zawartością” (razem z podfolderami, plikami i ich klipami).",
          "Foldery porządkują tylko bibliotekę w projekcie. Na dysku nic się nie zmienia, a zmian w folderach nie cofa Ctrl+Z.",
        ],
      },
      { h: "Porządek i szukanie" },
      {
        list: [
          "Pomarańczowa kropka na miniaturze: plik jest użyty na osi czasu.",
          "Strona Media → kliknij plik: opis, tagi (po przecinku), kolor i notatki. Wyszukiwarka nad listą przeszukuje wszystkie foldery: nazwy, opisy, tagi i notatki.",
          "Odsłuch: najedź na plik i naciśnij Spację (jeszcze raz – stop).",
        ],
      },
      { h: "Na oś czasu" },
      {
        list: [
          "Przeciągnij na ścieżkę albo kliknij dwukrotnie (dokleja na koniec). W miejscu głowicy: F9, F10, F11, F12 → Montaż.",
        ],
      },
    ],
  },
  {
    id: "range",
    title: "Zakres I / O: zaznaczanie fragmentu",
    blocks: [
      { p: "Zakres to zaznaczenie kawałka czasu od punktu wejścia (I, „In”) do punktu wyjścia (O, „Out”). Nie zaznacza klipów, tylko fragment całej osi czasu. Służy do wycinania, renderowania samego fragmentu i notatek obejmujących dłuższy moment." },
      { h: "Jak zaznaczyć" },
      {
        steps: [
          "Ustaw głowicę na początku fragmentu (klik na linijce nad ścieżkami, strzałki albo Spacja).",
          "Naciśnij I – albo przycisk „Ustaw wejście”, pierwszy po lewej pod podglądem.",
          "Przejdź na koniec fragmentu i naciśnij O – albo przycisk „Ustaw wyjście”, po prawej stronie tych samych przycisków.",
          "Na linijce pojawi się kolorowy pasek między punktami, a pod podglądem ich czasy: WE (wejście) i WY (wyjście).",
        ],
      },
      { h: "Co można z nim zrobić" },
      {
        list: [
          "Wytnij fragment i dosuń resztę: Shift+Delete. Działa na wszystkie odblokowane ścieżki naraz.",
          "Wytnij fragment i zostaw lukę: Delete albo kosz na pasku osi czasu.",
          "Wyrenderuj tylko ten fragment: strona Eksport → Zakres → „Zakres wejście/wyjście”.",
          "Opisz fragment: M dodaje notatkę obejmującą cały zakres.",
        ],
      },
      { h: "Poprawianie i kasowanie" },
      {
        list: [
          "Zmiana punktu: ustaw głowicę w nowym miejscu i naciśnij I albo O jeszcze raz.",
          "Skok do punktu: Shift+I / Shift+O.",
          "Kasowanie: Alt+I – wejście, Alt+O – wyjście, Alt+X – oba. Esc też kasuje zakres, jeśli żaden klip nie jest zaznaczony.",
          "Zakres dokładnie na jednym klipie: X (klip pod głowicą) albo prawy przycisk na klipie → „Zaznacz klip (wejście/wyjście)”.",
          "Sam punkt I oznacza „stąd do końca”, sam punkt O – „od początku dotąd”.",
        ],
      },
      { tip: "I / O nie działa? Kursor jest pewnie w polu tekstowym i litery trafiają do niego. Kliknij oś czasu i spróbuj ponownie. Gdy zaznaczony jest jakiś klip, Delete usuwa klip, a nie zakres – dlatego I i O same odznaczają klipy." },
    ],
  },
  {
    id: "playback",
    title: "Podgląd i odtwarzanie",
    blocks: [
      {
        list: [
          "Odtwórz / pauza: Spacja. J / K / L: wstecz / stop / do przodu; kolejne naciśnięcia J albo L przyspieszają (2×, 4×, 8×).",
          "O klatkę: ← / → (z Shift: o sekundę) albo K przytrzymane razem z J / L. Do poprzedniego / następnego cięcia: ↑ / ↓. Początek i koniec: Home / End.",
          "Przewijanie: kliknij albo przeciągnij po linijce nad ścieżkami.",
          "Przyciski pod podglądem, od lewej: ustaw wejście (I), do początku, poprzednie cięcie, klatka wstecz, odtwórz, klatka do przodu, następne cięcie, do końca, ustaw wyjście (O). Obok jest aparat – zapis klatki jako obrazu (Ctrl+Alt+G).",
          "Pełny ekran: P albo „Pełny ekran”; wyjście: P, Esc albo dwuklik. Osobne okno: „⧉ Odłącz”, powrót: „Zadokuj”.",
          "Oś czasu / Wyjście nad podglądem: cały kadr albo dokładnie to, co wyjdzie z eksportu. Przełącznik jest widoczny, gdy format eksportu różni się od osi czasu.",
          "Strefy: pokazuje, co zasłoni interfejs Shorts / TikTok / Reels.",
          "Format: kształt filmu, wspólny dla osi czasu, podglądu i renderu.",
        ],
      },
      { h: "Jak czytać czas (timecode)" },
      {
        list: [
          "Zapis to godziny:minuty:sekundy:klatki. 00:00:11:29 oznacza 11 sekund i klatkę numer 29.",
          "Ostatnia liczba to klatki, nie setne sekundy. Liczy się je od 0: przy 30 kl/s są od 00 do 29, więc po 00:00:00:29 jest od razu 00:00:01:00. Przy 25 kl/s są od 00 do 24.",
          "Po oddaleniu linijka pokazuje same minuty i sekundy (0:12), a w największym zbliżeniu każdą klatkę.",
          "Tak samo zapisują czas inne programy do montażu (to standard SMPTE). Niektóre zaczynają jednak oś czasu od 01:00:00:00, a VideoEdit od zera.",
          "Klatki są wygodne, bo obraz można ciąć tylko między nimi. Programy do dźwięku i odtwarzacze pokazują zwykle ułamki sekundy.",
          "Liczbę klatek na sekundę ustawiasz w Ustawienia (zębatka) → Projekt.",
        ],
      },
      { tip: "Skróty literowe działają, gdy kursor nie stoi w polu tekstowym. Kliknij oś czasu albo podgląd, a znów zadziałają." },
    ],
  },
  {
    id: "edit",
    title: "Montaż: przycinanie, dzielenie, kopiowanie",
    blocks: [
      {
        list: [
          "Narzędzia: A – zaznaczanie (przesuwanie, przycinanie krawędzi), T – przycinanie zaawansowane, B – ostrze (klik tnie klip).",
          "Podział na dwa: Ctrl+B (albo Ctrl+K) dzieli zaznaczone klipy w miejscu głowicy; bez zaznaczenia – wszystkie na odblokowanych ścieżkach. Obie części są potem zupełnie niezależne.",
          "Kopiuj / wytnij / wklej: Ctrl+C / Ctrl+X / Ctrl+V (wkleja w miejscu głowicy, na te same ścieżki). Prawy przycisk na pustym miejscu ścieżki → „Wklej tutaj”.",
          "Wklejanie ze schowka systemowego: Ctrl+V z obrazkiem (np. zrzut ekranu) albo tekstem w schowku wkleja go w miejscu głowicy na aktywną ścieżkę – ostatnio klikniętą (jej nagłówek jest podświetlony). Tekst staje się prostym napisem, długie linie są zawijane i dopasowane do kadru. Obrazek zapisuje się w folderze „pasted” obok projektu (dla niezapisanego projektu – w folderze aplikacji).",
          "Duplikuj: Ctrl+D wstawia kopię zaznaczenia zaraz za nim.",
          "Przesuwanie o klatkę: , i . (z Shiftem o 5 klatek).",
          "Zaznaczanie prostokątem: przeciągnij po pustym miejscu osi czasu. Ctrl/Shift+klik dodaje do zaznaczenia.",
          "Przełącznik „Rozsuwaj” na pasku osi czasu (domyślnie włączony): wstawiony, wklejony lub przesunięty klip rozsuwa inne na swojej ścieżce. Klip, w który trafi jego początek, dzieli się – pierwsza część zostaje, nowy klip ląduje zaraz za nią, a druga część i wszystko, co do niej przylega, przesuwa się dalej (przerwa między klipami „zjada” przesunięcie). Połączone audio/wideo dzieli się i przesuwa razem. Inne ścieżki (np. muzyka) zostają na miejscu. Działa też przy przeciąganiu plików z menedżera plików. Gdy „Rozsuwaj” jest wyłączone, nowy klip nadpisuje i przycina to, co nakrył.",
          "Edycje trzypunktowe (klip zaznaczony w bibliotece, w miejscu głowicy): F9 Insert – dzieli klip i przesuwa wszystko dalej o pełną długość wstawki; F10 Overwrite – nadpisuje; F11 Replace – podmienia klip pod głowicą (zaznaczony, z aktywnej ścieżki albo najwyższy) na nowy materiał, zachowując miejsce, długość i wygląd; F12 Place on top – kładzie klip na pierwszej wolnej ścieżce nad tym, co jest pod głowicą (np. obrazek lub B-roll nad filmem), w razie potrzeby tworzy ścieżkę; Shift+F12 Append – dokleja na koniec. Ctrl+upuszczenie z biblioteki = Insert.",
          "Prędkość klipu: Inspektor → „Prędkość” (10–1000 %) albo szybkie przyciski 50 / 75 / 100 / 150 / 200 %. Klip pokazuje ten sam fragment materiału, więc robi się krótszy lub dłuższy, a to, co za nim na ścieżce, przesuwa się razem z nim. Połączony dźwięk zmienia się tak samo i zachowuje wysokość tonu – w podglądzie i w eksporcie. Na klipie widać znaczek z procentem.",
          "Stop-klatka (Shift+R albo Inspektor → „❄ Stop-klatka”): zatrzymuje klatkę w miejscu głowicy na 2 s i rozsuwa resztę klipu razem z połączonym dźwiękiem (pod stop-klatką jest cisza). Muzyka na innych ścieżkach zostaje. Długość zmienisz, przeciągając krawędź stop-klatki.",
          "Wstecz (Inspektor → „⏪ Wstecz”): klip odtwarza się od końca, obraz i dźwięk. Program tworzy odwróconą kopię fragmentu (zapisaną w pamięci podręcznej programu, pojawia się w bibliotece jako „… (wstecz)”) – chwilę to trwa. Ctrl+Z wraca do oryginału.",
          "Rampa prędkości (Inspektor → „Rampa prędkości”): prędkość zmienia się płynnie w trakcie klipu – Przyspieszenie, Zwolnienie, Slow-motion w środku, Przyspieszenie w środku albo „Szybko – slow-mo – szybko”. Ustawiasz prędkość „Szybko” (100–1000 %) i „Wolno” (10–100 %). Klip pokazuje ten sam materiał, więc zmienia długość, a to, co za nim, przesuwa się. Połączony dźwięk wyłącza się (nie da się go zgrać z rampą) i wraca po usunięciu rampy. Na klipie znaczek ∿⏩.",
          "Narzędzie T: krawędź klipu = ripple (kolejne klipy podążają), dokładnie na styku dwóch klipów = roll (przesuwa cięcie), środek klipu = slip (inny fragment źródła w tym samym miejscu).",
          "Usuń lukę: prawy przycisk na pustym miejscu ścieżki → „Usuń lukę”.",
          "D wyłącza klip (zostaje na osi, ale go nie widać ani nie słychać).",
        ],
      },
      { tip: "Zbliżanie osi czasu: Ctrl+kółko myszy, + i −, Shift+Z dopasowuje cały film do okna." },
    ],
  },
  {
    id: "link",
    title: "Audio i wideo: połączone czy osobno",
    blocks: [
      { p: "Klip wideo z dźwiękiem trafia na oś jako para: obraz na ścieżce V, dźwięk na odpowiadającej ścieżce A. Para porusza się, przycina, dzieli i usuwa razem, żeby dźwięk nie rozjechał się z obrazem. Połączone klipy mają małe kółko przy nazwie." },
      {
        list: [
          "Rozłączenie na stałe: zaznacz klip → prawy przycisk → „Rozłącz klipy” (albo Ctrl+Alt+L). Od teraz obraz i dźwięk przesuwasz niezależnie.",
          "Jednorazowo bez rozłączania: przytrzymaj Alt podczas klikania, przesuwania lub przycinania – działa tylko na tę jedną część.",
          "Połączenie z powrotem (albo połączenie dowolnych klipów): zaznacz je (Ctrl+klik) → Ctrl+Alt+L / „Połącz klipy”.",
          "Przejście na połączonym wideo automatycznie dostaje przenikanie dźwięku.",
          "Chcesz sam dźwięk z filmu? Rozłącz, a potem usuń klip wideo – dźwięk zostanie.",
        ],
      },
    ],
  },
  {
    id: "tracks",
    title: "Ścieżki: dodawanie, kolejność, wysokość",
    blocks: [
      {
        list: [
          "Nowa ścieżka: przyciski „+ Wideo” i „+ Audio” na pasku osi czasu. Liczba ścieżek nie jest ograniczona.",
          "Nowa ścieżka w locie: przeciągnij klip nad najwyższą ścieżkę wideo (na linijkę czasu) albo pod najniższą ścieżkę audio – pojawi się nowa ścieżka i klip na nią wskoczy. Gdy wrócisz niżej, pusta nowa ścieżka znika. Działa też przy przeciąganiu z biblioteki.",
          "Ikona ogniwa przy nagłówku ścieżki („rozsuwaj razem”): gdy jest włączona, ścieżka przesuwa się razem z rozsuwaniem i Insertem na innej ścieżce – dzieli się w miejscu wstawienia i przesuwa o tyle samo. Domyślnie wyłączona, więc np. muzyka zostaje na miejscu; włącz ją np. na ścieżce z napisami, które mają jechać z ujęciami.",
          "Warstwy: wyższa ścieżka wideo przykrywa niższą (V2 nad V1) – tak robi się obraz w obrazie, logo czy napisy.",
          "Wysokość ścieżki: przeciągnij dolną krawędź nagłówka ścieżki (od 32 do 220 px) – wyższa ścieżka to większe miniatury i wykres fali.",
          "Oko (wideo) wyłącza obraz ścieżki, głośnik (audio) wycisza, S – solo (słychać tylko ścieżki z solo), kłódka blokuje przed zmianami.",
          "Usunięcie ścieżki: najedź na nagłówek → ×.",
        ],
      },
    ],
  },
  {
    id: "titles",
    title: "Napisy, kształty i przejścia",
    blocks: [
      {
        list: [
          "Napisy: biblioteka → Napisy (tytuł, belka z nazwiskiem, napis dolny, napis do Shorts, maszyna do pisania, napisy końcowe). Przeciągnij na ścieżkę wideo albo dwuklik.",
          "Wygląd w Inspektorze: tekst, czcionka, rozmiar, podkreślenie, grubość, kursywa, kolor z przezroczystością, obrys, cień, tło (lub brak), wyrównanie, wyśrodkowanie w kadrze, odstępy.",
          "Animacja tekstu: wejście i wyjście (przenikanie, maszyna do pisania, litera po literze, słowo po słowie, linie z dołu, z rozmycia, pop).",
          "Text+ (biblioteka → Napisy → Text+, albo przycisk „Zamień na Text+” przy zwykłym napisie): pole tekstu w Inspektorze od razu pokazuje wygląd liter. Pasek nad nim: krój (lista zainstalowanych czcionek), rozmiar w px, B / I / U, kolor i Tx (usuń formatowanie). Działa na zaznaczony fragment, a bez zaznaczenia ustawia styl kolejnych wpisywanych liter. Skróty: Ctrl+B pogrubienie, Ctrl+I kursywa, Ctrl+U podkreślenie, Ctrl+Z cofnij. W zwykłym napisie te skróty zmieniają cały napis.",
          "Poświata (glow) w Text+: kolor, promień i siła; „Start po” i „Narasta przez” sprawiają, że najpierw pojawia się tekst, a potem stopniowo poświata. Pulsowanie daje powolne „oddychanie”.",
          "Położenie: przeciągnij ramkę napisu w podglądzie, narożniki skalują z zachowaniem proporcji, boki lewy/prawy zmieniają szerokość (tekst się zawija), górny/dolny wysokość ramki (tekst zostaje na środku), kółko nad ramką obraca (Shift: co 15°).",
          "Czcionka: strzałka ▾ w polu kroju otwiera listę wszystkich czcionek zainstalowanych w systemie, każda pokazana swoim krojem; pisanie zawęża listę.",
          "Kształty (biblioteka → Kształty): ramka, kółko, podkreślenie, zakreślacz, strzałka, strzałka z łukiem, wyróżnienie prostokątne i okrągłe. Przeciągnij na ścieżkę wideo nad filmem albo dwuklik. W podglądzie ramkę przesuwasz, narożniki zmieniają rozmiar z zachowaniem proporcji (Shift: dowolnie), boki zmieniają szerokość albo wysokość, kółko obraca – tak celujesz strzałką. „Odbij poziomo” odwraca strzałkę (wskazuje w lewo i rysuje się od prawej), „Odbij pionowo” wygina łuk w drugą stronę.",
          "Rysowanie przez cały klip (Inspektor kształtu → Animacja, domyślnie włączone): kształt rysuje się przez cały czas trwania klipu, aż do wyjścia. Odznacz, a pojawi się pole z czasem rysowania – kształt narysuje się w tym czasie i potem zostanie, więc możesz go dalej animować Transformacją (klatki kluczowe położenia, skali, obrotu).",
          "Obszar (wielokąt) – Kształty → Obszar: kliknij kafelek, potem klikaj wierzchołki w podglądzie (Shift – co 45°) albo rysuj, przeciągając. Enter, dwuklik albo klik w pierwszy punkt zamyka obszar, Backspace cofa punkt, Esc anuluje; „Gładki” prowadzi zaokrągloną linię przez wierzchołki. Ma kontur, wypełnienie (pojawia się, gdy kontur się domyka) i odbicia.",
          "Od punktu do punktu – Kształty → „Strzałka: od punktu do punktu” albo „Linia: od punktu do punktu”: kliknij kafelek, potem w podglądzie naciśnij w miejscu początku i przeciągnij do końca (albo kliknij początek, potem koniec). Shift – co 15°, Esc anuluje. Zaznaczona linia albo strzałka ma w podglądzie dwa okrągłe uchwyty: przeciągasz jeden koniec, drugi zostaje na miejscu (koniec z grotem jest wyróżniony kolorem).",
          "Łamana – Kształty → Łamana: klikaj kolejne punkty (Shift – co 45°), Enter albo dwuklik kończy, Backspace cofa punkt. „Gładki” prowadzi przez punkty krzywą. To otwarty obszar: bez wypełnienia, z zakończeniami jak linia.",
          "Zakończenia linii (Inspektor kształtu → Początek / Koniec): nic, grot, grot otwarty, kropka, kwadrat, romb, poprzeczka; „Grot” ustawia ich wielkość. Działają dla linii, strzałek i łamanych, a przy animacji rysowania pojawiają się, gdy kreska dochodzi do danego końca.",
          "Zasłona – Rozmycie fragmentu / Pikselizacja fragmentu (Kształty): zamazuje to, co jest pod nią na niższych ścieżkach (twarz, tablicę rejestracyjną, dane na ekranie). Okno prostokątne albo eliptyczne, miękka krawędź, siła rozmycia albo wielkość kratki. Ramkę przesuwasz i zmieniasz w podglądzie; gdy obiekt się rusza, dodaj klatki kluczowe pozycji (Inspektor → Transformacja).",
          "Kadrowanie (Inspektor → Transformacja → „Kadruj z lewej / prawej / góry / dołu”, w %): odcina brzegi obrazu, które stają się przezroczyste, a reszta zostaje na miejscu. Działa też dla filmów z telefonu. „Reset” w Transformacji zdejmuje kadrowanie.",
          "Rysunek odręczny: „✎ Rysuj” nad podglądem albo Kształty → Rysunek odręczny. Odtwarzanie staje, a nad podglądem pojawia się pasek: pędzel (Pisak – równa linia; Ołówek – cieńszy przy szybkim ruchu, przy piórze tabletu zależny od nacisku; Zakreślacz – szeroki i półprzezroczysty), kolor z przezroczystością, grubość i „Grot na końcu”. Rysuj myszą po kadrze – kilka kresek to jeden rysunek. Ctrl+Z cofa ostatnią kreskę, Enter (Gotowe) wstawia rysunek w miejscu głowicy na wolną ścieżkę nad V1, Esc anuluje.",
          "Zakreślacz i okienko ostrości: Kształty → Zakreślacz odręczny – przeciągnij po tekście, kładzie półprzezroczysty kolor (kolor i krycie na pasku). Kształty → Okienko ostrości (albo „✎ Rysuj” → Okienko) – zamaluj ważny fragment, a zostanie ostry, gdy wszystko dookoła się rozmyje. W Inspektorze: szerokość okienka, siła rozmycia, miękka krawędź, przyciemnienie otoczenia; wejście „Rysowanie” odsłania okienko tak, jak je malowałeś. Okienko działa na niższe ścieżki, więc napis na ścieżce nad nim zostaje ostry.",
          "Rysunek odtwarza się tak, jak go rysowałeś – z Twoim tempem i pauzami (długie przerwy między kreskami są skracane). W Inspektorze: „Tempo” (Jak rysowałeś / Równo), „Czas rysowania” rozciąga albo skraca całe odtwarzanie, „Czas wyjścia”, „Wygładzanie” (wyrównuje drżenie ręki), pędzel, kolor, grubość, grot, odbicia. Wielkość zmieniasz narożnikami ramki w podglądzie, proporcje bokami, obracasz kółkiem nad nią. Z grotem ostatnia kreska kończy się wewnątrz grotu, więc czubek zostaje ostry – grot pojawia się, gdy kreska dojdzie do końca.",
          "Animacja kształtu (Inspektor): wejście „Rysowanie” – kreska rysuje się sama, kierunek od lewej / od prawej / od środka (ramka i kółko: zgodnie lub przeciwnie do zegara); wyjście „Zmazywanie” albo przenikanie. Wyróżnienie przyciemnia wszystko poza oknem (kolor i krycie przyciemnienia, miękka krawędź); „Otwieranie okna” zwęża je na miejsce jak przysłonę.",
          "Przejścia: biblioteka → Przejścia → przeciągnij na styk dwóch klipów albo Ctrl+T. Długość i rodzaj zmienisz w Inspektorze, prawy przycisk na bloku przejścia usuwa je.",
          "Przejście należy do cięcia: gdy rozsuniesz klipy (przesunięcie, przycięcie, usunięcie), przejście znika – Ctrl+Z je przywraca. Przecięcie klipu (Ctrl+B) nie tworzy nowego przejścia.",
          "Zawijanie tekstu (zwykły napis i Text+): Inspektor → „Zawijaj tekst”, a „Szerokość pola tekstu” (w % kadru) mówi, gdzie łamać linie. Długie linie łamią się na spacjach.",
          "Napisy przewijane (np. szablon „Napisy końcowe”): Inspektor → „Napisy przewijane (w górę)”. Tekst wjeżdża w całości spod kadru i wyjeżdża w całości górą, równym tempem przez cały klip – dłuższy klip = wolniejsze przewijanie. Długi tekst najlepiej z włączonym zawijaniem.",
        ],
      },
      { tip: "Przejście potrzebuje odrobiny materiału za cięciem. Jeśli klip kończy się dokładnie na końcu pliku, skrajna klatka zostanie zatrzymana na czas przejścia." },
    ],
  },
  {
    id: "animation",
    title: "Animacje: zoom, wjazdy, fade, keyframe'y",
    blocks: [
      {
        list: [
          "Fade in/out: białe uchwyty w górnych rogach klipu albo pola w Inspektorze. Na wideo zmienia przezroczystość, na audio głośność.",
          "Ken Burns (zoom/panorama rozciągnięta na cały klip): Inspektor → Ken Burns → wybierz ruch. Przy zdjęciach ustaw Skalowanie → Wypełnij. Ken Burns ma też obrót (kąt na początku i na końcu) i preset „Przybliżenie z obrotem”. Łączy się z animacją kluczami (np. obrót albo krycie z keyframe’ami) – efekty się sumują.",
          "Obracanie w podglądzie: zaznacz klip, przeciągnij kółko nad ramką (Shift: co 15°, dwuklik: 0°). Ramka obraca się razem z klipem. Narożniki skalują, środek przesuwa. Z włączonymi keyframe’ami obrotu zmiana trafia w klucz w miejscu głowicy.",
          "Efekty (biblioteka → Efekty, przeciągnij na klip; dwuklik dodaje do zaznaczonego klipu w głowicy). Chwilowe zaczynają się tam, gdzie je upuścisz: Punch-in (szybkie przybliżenie, które zostaje – albo z „odbiciem” wraca), Drganie kamery (wygasa), Błysk (biały kadr). Na cały klip: Winieta, Ziarno, Rozmycie. W Inspektorze → Efekty ustawiasz siłę i czas trwania, przenosisz efekt do głowicy albo go usuwasz; klip ma znaczek „fx”. Klasyczny punch-in na słowo: podziel klip (Ctrl+B) i upuść Punch-in na drugą część.",
          "Wjazd/wyjazd: Inspektor → Ruch klipu (z lewej, prawej, góry, dołu, powiększenie). Dla napisów i kształtów to osobne ustawienie niż ich własna animacja (np. Pop) – działają razem.",
          "Keyframe'y: ◆ przy właściwości dodaje punkt w miejscu głowicy. Gdy właściwość ma keyframe'y, każda zmiana w innym miejscu tworzy nowy. ‹ › skaczą między nimi, Interpolacja zmienia charakter ruchu.",
          "Przesuwanie i skalowanie myszą: ramka zaznaczonego klipu w podglądzie (Shift – tylko jedna oś).",
        ],
      },
    ],
  },
  {
    id: "notes",
    title: "Notatki i opisy",
    blocks: [
      {
        list: [
          "M dodaje notatkę w miejscu głowicy na klipie pod nią – nad klipem pojawia się kreska z opisem. Z ustawionymi znacznikami I/O notatka obejmuje zakres.",
          "Usuwanie notatki: kliknij jej etykietę nad klipem i naciśnij Delete albo wybierz prawym przyciskiem „Usuń notatkę”. Tak samo usuwa się znacznik na linijce i notatkę na liście w Bibliotece. Ctrl+Z ją przywraca.",
          "Edycja notatki: dwuklik na etykiecie, Enter albo F2. Kosz w okienku też ją usuwa.",
          "Notatka „w pliku” należy do nagrania: usunięta znika ze wszystkich klipów z tego pliku.",
          "Dwuklik na klipie (F2): własna nazwa (np. „o cyrklu” zamiast sound123.mp3), kolor i lista notatek.",
          "Przytrzymaj Alt, aby chwilowo zobaczyć notatki; przycisk Notatki na pasku osi czasu pokazuje je na stałe.",
          "Strona Media: opis pliku, tagi, kolor i notatki w surowym materiale – pojawią się na każdym klipie z tym fragmentem.",
          "Biblioteka → Notatki: wszystkie notatki z wyszukiwarką; klik przenosi w to miejsce.",
          "Najedź na plik w bibliotece i naciśnij Spację, by go odsłuchać bez puszczania osi czasu.",
        ],
      },
    ],
  },
  {
    id: "color",
    title: "Kolor i looki",
    blocks: [
      {
        list: [
          "Strona Kolor: wybierz klip na pasku, potem koła Lift/Gamma/Gain/Offset, korekty (ekspozycja, kontrast, nasycenie, temperatura) i krzywe.",
          "Looki: czarno-biały, sepia, filmowy i inne – klik w galerii. Siłę looka można animować ◆ (np. od czarno-białego do koloru).",
          "Przejście do innego looka w miejscu głowicy: dzieli klip i płynnie przenika do części z nowym lookiem.",
          "Własne LUT-y: Wczytaj .cube.",
          "Porównanie: Po korekcji / Przed | po / Oryginał. Wykresy kontrolne pokazują jasność i kolory.",
          "Kopiuj korekcję → Wklej do zaznaczonych; „Zastosuj do innych klipów tego pliku” przenosi korekcję na wszystkie ujęcia z tego samego nagrania.",
        ],
      },
    ],
  },
  {
    id: "audio",
    title: "Dźwięk: mikser, korektor, mono",
    blocks: [
      {
        list: [
          "Nagrywanie głosu: ustaw głowicę, kliknij ścieżkę audio i naciśnij R albo „Nagraj” nad osią czasu. Po odliczaniu projekt gra, a głos nagrywa się na tę ścieżkę; R, Spacja, K lub Esc kończy (w trakcie odliczania: anuluje). Nagranie nigdy nie nadpisuje klipów: gdy na ścieżce nie ma miejsca, trafia na inną wolną albo nową, a program o tym mówi. Kolejne nagrania od miejsca, gdzie skończyło się poprzednie, stykają się na tej samej ścieżce. Może też wyjść poza koniec projektu. Pliki WAV są w folderze „recordings” obok projektu (dla niezapisanego projektu – w folderze danych programu).",
          "Ustawienia nagrywania (kółko zębate obok „Nagraj”): mikrofon, jego czułość z miernikiem na żywo, odliczanie, tłumienie szumów RNNoise (to samo, co domyślne w OBS; do pliku trafia już oczyszczony głos) i dźwięk projektu podczas nagrywania. Bez słuchawek wyłącz dźwięk projektu, bo mikrofon nagra też głośniki – tłumienie szumów tego nie usunie. „Przesuń głos wcześniej” wyrównuje opóźnienie np. słuchawek Bluetooth.",
          "Przesterowany głos? Czułość mikrofonu jest za duża. W ustawieniach nagrywania mów normalnie i zmniejszaj ją, aż najgłośniejsze miejsca będą sięgać ok. −12…−6 dB. Ściszenie gotowego klipu nie pomoże, bo dźwięk jest obcięty już w pliku. To głośność wejścia w systemie, więc zmienia się też dla OBS.",
          "Strona Audio: kanał na każdą ścieżkę – mierniki, suwak głośności (dwuklik = 0 dB), panorama, wycisz (M), solo (S) oraz Master.",
          "Kliknij kanał, aby edytować jego korektor (filtr niskich, niskie, średnie, wysokie) i kompresor.",
          "Bez wychodzenia z montażu: na stronie Montaż prawy panel ma zakładki Inspektor | Mikser – mikser wszystkich ścieżek obok osi czasu.",
          "Klip audio w Inspektorze: Głośność (z keyframe'ami), Panorama (lewo/prawo, dwuklik = środek), fade, Normalizuj, a pod spodem jego ścieżka: głośność, panorama, M i S. Panorama klipu i ścieżki sumują się.",
          "Odsłuch w trakcie ustawiania: Spacja odtwarza na każdej stronie (także Audio), a strona Audio ma przyciski odtwarzania nad osią czasu – zmiany słychać od razu.",
          "Normalizuj (prawy przycisk lub Inspektor) ustawia szczyt klipu na -1 dBFS.",
          "Usuń ciszę… (prawy przycisk na klipie albo przycisk w Inspektorze klipu audio): program mierzy głośność, sam proponuje próg ciszy (między tłem a głosem) i pokazuje, ile pauz i sekund wytnie. Ustawiasz: próg, najkrótszą pauzę i ile ciszy zostawić przy słowach (żeby nie ucinać oddechu). „Wytnij i zsuń” usuwa pauzy z dźwięku i połączonego obrazu i zsuwa resztę; „Tylko potnij” tylko tnie, a pauzy usuwasz sam. Muzyka na innych ścieżkach zostaje (chyba że ścieżka ma ogniwo „rozsuwaj razem”). Przy kilku zaznaczonych osobach pauza jest wycinana tylko wtedy, gdy wszyscy milczą. Całość cofasz jednym Ctrl+Z.",
          "Odszumianie (Inspektor klipu audio → Odszumianie: lekkie / średnie / mocne) usuwa stały szum: wentylator, szum mikrofonu, buczenie. Słychać je od razu w podglądzie, eksport jest identyczny, a oryginalny plik zostaje nietknięty – można je w każdej chwili wyłączyć. Program sam mierzy poziom tła w pliku. Na zmienny hałas (rozmowy w tle, ulica) pomaga mniej.",
          "Wysokość dźwięku (Inspektor klipu audio): przesuwa ton o półtony (-12…+12, 12 = oktawa), a klip zachowuje długość, więc obraz zostaje zsynchronizowany. Szybkie przyciski -12 / -5 / 0 / +5 / +12; na klipie widać znaczek ♪. Bez „Zachowaj barwę głosu” wychodzi efekt „chipmunka” (w górę) albo grubego głosu (w dół); z nią głos brzmi naturalnie, tylko wyżej lub niżej. Działa razem ze zmianą prędkości; podgląd i eksport brzmią tak samo.",
          "Ściszanie pod głosem (ducking): przy ścieżce z muzyką (Inspektor klipu na tej ścieżce albo Audio → przetwarzanie ścieżki) włącz „Ściszaj pod głosem”, ustaw o ile ciszej (domyślnie -12 dB) i pod czym: wszystkimi innymi ścieżkami albo wybraną ścieżką z głosem. Mowa jest wykrywana z góry, więc muzyka cichnie 0,2 s przed pierwszym słowem, zostaje cicha w krótkich przerwach i wraca w ciągu 0,6 s po wypowiedzi. Tak samo w podglądzie i eksporcie.",
          "Mono: Eksport → Audio → Kanały → „Mono na oba kanały (L = P)” – ten sam dźwięk w lewym i prawym. „Mono (jeden kanał)” zapisuje plik jednokanałowy.",
          "Miernik głośności (strona Audio, nad korektorem): M – chwilowa, S – krótkoterminowa (pasek), I – zintegrowana z całego odsłuchanego fragmentu (EBU R128). Pomarańczowa kreska to cel -14 LUFS. Kliknij Zeruj, odtwórz cały film i odczytaj I oraz podpowiedź „za głośno / za cicho”.",
          "Głośność: Eksport → Audio → „Głośność (normalizacja)”, domyślnie -14 LUFS (YouTube / TikTok / Reels). Przed eksportem program mierzy cały miks i ustawia go dokładnie na ten poziom, bez zmiany dynamiki, ze szczytami do -1,5 dBTP. Platformy i tak ściszają głośniejsze filmy, a cichszych nie podgłaśniają – dlatego warto trafić w -14.",
        ],
      },
      { tip: "Mono przydaje się, gdy nagranie z jednego mikrofonu jest tylko w jednym kanale – słuchacz w słuchawkach słyszałby je z jednej strony." },
      { tip: "Cięcia w środku dźwięku nie trzeszczą: każdy klip ma na brzegach kilkumilisekundowe wyciszenie, w podglądzie i w eksporcie. Klipy stykają się bez przerwy co do próbki." },
    ],
  },
  {
    id: "export",
    title: "Eksport, kolejka i Shorts",
    blocks: [
      {
        list: [
          "Strona Eksport (Deliver): presety YouTube 4K/1080p, Shorts/Reels/TikTok (1080×1920), Instagram 4:5, kwadrat; dowolna rozdzielczość, jakość (Maksymalna, Wysoka… lub bitrate), H.264/HEVC na karcie graficznej.",
          "Zapisz klatkę: ikona aparatu pod podglądem (albo Ctrl+Alt+G) zapisuje klatkę w miejscu głowicy jako PNG lub JPG w pełnej rozdzielczości, tak jak wyjdzie w eksporcie (z napisami, kształtami i kolorami). Gdy podgląd pokazuje kadr wyjściowy (przełącznik „Wyjście”), zapisuje ten kadr. Przydaje się na miniaturkę YouTube.",
          "Zakres: cały film albo tylko fragment między znacznikami I i O.",
          "Strefy bezpieczne: przycisk „Strefy” nad podglądem. W pionowym kadrze pokazuje, co zasłania interfejs Shorts / TikTok / Reels (górny pasek, przyciski po prawej, tytuł i opis na dole) – napisy trzymaj poza czerwonymi polami, w niebieskiej ramce.",
          "Inny kształt niż oś czasu: dopasuj z rozmytym tłem, wypełnij z wyborem kadru lub czarne pasy. Przełącznik Oś czasu / Wyjście w podglądzie pokazuje dokładnie wynik.",
          "Kolejka: „+” na presecie albo „Dodaj do kolejki”, potem „Renderuj kolejkę” – np. YouTube i Shorts jednym kliknięciem. Pliki dostają przyrostki presetu.",
          "Własne presety: „Zapisz bieżące ustawienia jako preset”.",
        ],
      },
      { tip: "Do Shorts z dużymi napisami najlepiej od razu ustawić Format 9:16 w podglądzie i montować w pionie." },
    ],
  },
  {
    id: "performance",
    title: "Duże projekty i wydajność",
    blocks: [
      { p: "Podgląd jest dokładny co do klatki: wideo jest dekodowane z wyprzedzeniem, a w każdym momencie pokazywana jest dokładnie ta klatka, która pasuje do dźwięku – bez rozjazdu obrazu i dźwięku, także na cięciach. Eksport używa tych samych klatek, więc to, co widać w podglądzie, trafia do pliku." },
      {
        list: [
          "Duże pliki (4K, długie nagrania): H.264/H.265 z telefonów, aparatów i OBS (MP4, MOV, MKV) są czytane prosto z oryginału – bez kopii na dysku; przy pierwszym użyciu powstaje tylko mały indeks klatek (ułamek sekundy). Filmy z telefonu z zapisanym obrotem są obracane automatycznie. Formaty, których podgląd nie dekoduje (np. ProRes), przy imporcie dostają „kopię zoptymalizowaną” w ~/.cache/dev.videoedit.app/optimized (Linux) albo %LOCALAPPDATA%\\dev.videoedit.app\\optimized (Windows). Eksport zawsze czyta oryginały.",
          "Wiele małych plików: import idzie po 3 naraz (analiza, miniatura, wykres fali – zwykle ułamek sekundy na plik). Setki plików działają płynnie; przy tysiącach biblioteka zwalnia – podziel materiał na projekty.",
          "Projekt 10-minutowy: oś czasu z setkami klipów działa płynnie. Podgląd 1080p z kilkoma warstwami idzie w czasie rzeczywistym; wiele nałożonych warstw 4K naraz może gubić klatki w podglądzie (nie w eksporcie).",
          "Czas renderu zależy od komputera i liczby warstw; pozostały czas widać w trakcie renderowania. Przy 25–35 klatkach/s 10 minut filmu 30 kl/s renderuje się mniej więcej 9–12 minut, a 4K ok. 3–4 razy dłużej.",
          "Przewijanie i krokowanie: skok w dowolne miejsce trwa zwykle 0,05–0,4 s (od najbliższej klatki kluczowej – w nagraniach OBS są co ok. 4 s). Strzałka ← cofa o klatkę natychmiast przez ostatnie 12 klatek, J odtwarza wstecz płynnie. Dźwięk jest dekodowany z wyprzedzeniem i odtwarzany co do próbki.",
          "Pamięć: każdy odtworzony klip trzyma dekoder (szybkie ponowne odtwarzanie). Ustawienia → Wydajność: kiedy zwalniać nieużywane dekodery i przycisk „Wyczyść cache podglądu”.",
          "Dysk: render 1080p w wysokiej jakości to zwykle 10–20 MB na minutę. Zostaw kilka GB wolnego miejsca – przy pełnym dysku zapis się przerwie.",
        ],
      },
    ],
  },
];

const en: Topic[] = [
  {
    id: "news",
    title: "What's new",
    blocks: [
      { p: "Recent changes in short – details in the topics alongside." },
      {
        list: [
          "Voiceover: record the microphone straight onto a track with “Record” above the timeline or the R key, with a count-in and noise suppression as in OBS → Sound.",
          "Folders in the media library, and selecting several files (Ctrl / Shift+click) → Media library.",
          "Help: a list of every feature, and topics on the library, the I / O range and the viewer; the search highlights the passage it finds.",
          "Removing files from the library: right-click, Delete or the bin icon next to the search, including files used on the timeline → Media library.",
          "Freehand marker and a focus window with blurred surroundings → Titles, shapes and transitions.",
          "Lines and arrows from point to point (Shapes → “Arrow: point to point” / “Line: point to point”), a polyline through clicked points, a handle on each end and a choice of ends (arrow head, open arrow, dot, square, diamond, bar) → Titles, shapes and transitions.",
          "A smooth area drawn by hand now closes without a kink between its last and first point.",
          "Viewer in its own window: the “⧉ Undock” button above the viewer (Edit, Colour, Deliver) → a window to enlarge or move to a second screen; “Dock” or closing the window puts it back → First video.",
          "Remove silence (right-click a clip or the audio clip's Inspector): cuts the pauses in speech out, picture included → Sound.",
          "Noise reduction per clip (Inspector → Noise reduction: light / medium / strong) and ducking music under voice per track → Sound.",
          "Shapes: “Draw over the whole clip” (untick to draw in a set time, then animate) and the new Area (polygon) → Titles, shapes and transitions.",
          "Effects (Library → Effects): punch-in, camera shake, flash, vignette, grain, blur – drag onto a clip → Animation.",
          "Full-screen viewer: P or “Full screen” above the viewer; P, Esc or double-click leaves.",
          "Freeze frame (Shift+R), reverse and speed ramps (Inspector) → Editing.",
          "Cropping and blurring / pixelating a region (Shapes → Blur region) → Titles, shapes and transitions.",
          "Save a frame as PNG/JPG (camera icon under the viewer, Ctrl+Alt+G), e.g. for a thumbnail → Export.",
          "Changing speed no longer changes the pitch in the preview either.",
          "Clip pitch (audio Inspector, ±12 semitones) without changing the length, with “Keep voice character” → Sound.",
          "Freehand drawing: “✎ Draw” above the viewer (or Shapes → Freehand drawing) – draw over the frame with a pen, pencil or marker, and it plays back the way you drew it → Titles, shapes and transitions.",
          "Shapes that draw themselves on: frames, circles, underlines, highlighter, arrows and spotlight (dimming outside a window) → Titles, shapes and transitions.",
          "Deleting a track with clips on it asks first.",
          "Editing tuned for Shorts: “Push aside” switch (on by default), F9 Insert, F10 Overwrite, F11 Replace, F12 Place on top, Shift+F12 Append, “move together” chain on tracks → Editing, Tracks.",
          "New track on the fly: drag a clip above the top video track or below the last audio track → Tracks.",
          "Clip speed 10–1000 % (Inspector) → Editing.",
          "Text+ editor: type with the look shown, a bar with typeface, size, B / I / U and colour, Ctrl+B / I / U; full font list → Titles.",
          "Text wrapping and evenly paced rolling credits → Titles.",
          "Rotating with the mouse in the viewer (knob above the box) and Ken Burns with a turn → Animation.",
          "Shorts / TikTok / Reels safe zones in the viewer → Export.",
          "Loudness normalisation on export (-14 LUFS) and a LUFS meter on the Audio page → Sound.",
          "Pasting an image or text from the system clipboard (Ctrl+V) onto the active track → Editing.",
          "Autosave history: the last 20 copies → First video.",
        ],
      },
    ],
  },
  {
    id: "start",
    title: "Your first video in 5 minutes",
    blocks: [
      { p: "A short walkthrough from an empty project to a finished MP4." },
      {
        steps: [
          "Pick the video format in the viewer header (Format): 16:9 for YouTube or 9:16 for Shorts. Timeline, preview and render follow it.",
          "Import files: the Import button (Ctrl+I) or drag them from your file manager into the library on the left.",
          "Drag a clip from the library onto track V1 (video) or A1/A2 (sound). Double-click appends it to the end of the timeline.",
          "Play with Space, scrub by clicking the ruler above the tracks. J/K/L play backwards / stop / forwards.",
          "Trim by dragging a clip edge. Split at the playhead with Ctrl+B. Delete a piece with Delete (Shift+Delete also closes the gap).",
          "Cutting a stretch out of the whole timeline (e.g. a pause): press I at its start and O at its end, then Shift+Delete (I and O deselect clips, so the range goes, not a selected clip). It goes from every unlocked track and everything after it closes up (Delete leaves a gap). Esc (with no clips selected) or Alt+X clears the range.",
          "Moving everything from a point on: put the playhead there, press Y (selects everything to the right; Shift+Y – to the left) and drag any selected clip, or nudge with , and . (a frame; with Shift, 5). A rubber band works too: drag over empty track space.",
          "Add a title: library → Titles → drag a template onto V2. Change the text in the Inspector on the right.",
          "Add a transition: library → Transitions → drag onto the cut between two clips (or Ctrl+T near the playhead).",
          "Save (Ctrl+S), open the Deliver page at the bottom, pick a preset and folder, and click Render.",
        ],
      },
      { tip: "Everything can be undone (Ctrl+Z) and redone (Ctrl+Shift+Z). A recovery copy is saved every minute and offered after a crash. Older copies (the last 20) stay in ~/.local/share/dev.videoedit.app/autosave/history (Linux) or %APPDATA%\\dev.videoedit.app\\autosave\\history (Windows) as .vproj files – open them with Open project." },
      { tip: "Big viewer: the “⧉ Undock” button above the viewer moves it into its own window. Maximise it or drag it to a second screen; Space, J/K/L and the arrows work there as usual, and you move clips’ boxes there the same way. “Dock” or closing the window puts it back. Works on the Edit, Colour and Deliver pages." },
      { tip: "Recent projects: the arrow next to Open (or Ctrl+Shift+O) lists projects recently opened or saved as .vproj. An imported VideoPad project joins the list once you save it (Ctrl+S)." },
      { tip: "Have VideoPad projects? Open the .vpj file with Open project (Ctrl+O): tracks, clips, captions, transitions, fades and volumes come across into a new project. Captions with several colours or sizes become Text+ titles. Amplify, pan & zoom (as Ken Burns), scale and rotation come across too; crop, flip, shift, colour effects and speed changes do not." },
    ],
  },
  {
    id: "all",
    title: "Every feature and where it is",
    blocks: [
      { p: "Everything the program can do, with its place and shortcut. Details are in the topics alongside. Looking for something specific? Type a word into the search field – the passage found is highlighted. Hover over any icon to see its name." },
      { h: "Project" },
      {
        list: [
          "New, open, save, save as: icons on the top bar (Ctrl+N, Ctrl+O, Ctrl+S, Ctrl+Shift+S). Recent projects: the arrow next to Open (Ctrl+Shift+O). Double-clicking a .vproj file in the file manager opens the project; if the program is already running, in a separate window with its own autosave.",
          "Undo / redo: top bar (Ctrl+Z / Ctrl+Shift+Z).",
          "Importing a VideoPad project: Open project → the .vpj file.",
          "Video format (16:9, 9:16, 1:1, 4:5): the “Format” list above the viewer. Custom resolution, frame rate and scaling of new clips: Settings (the cog) → Project.",
          "Autosave, language and preview memory: Settings.",
        ],
      },
      { h: "Media" },
      {
        list: [
          "Importing files: Ctrl+I, the icon next to the library search, or dragging files into the window.",
          "Folders: the folder icon with a plus next to the search; drag files onto a folder → Media library.",
          "Removing a file from the library: right-click → “Remove from library”, the Delete key, or the bin icon next to the search → Media library.",
          "Removing all unused files: right-click any file → “Remove all unused…”.",
          "Auditioning a file: hover over it and press Space. Large preview and file details: the Media page.",
          "Description, tags, colour and notes of a file: Media page → click the file.",
          "Pasting an image or text from the clipboard: Ctrl+V.",
        ],
      },
      { h: "Editing" },
      {
        list: [
          "Marking an I / O range: I sets its start, O its end → I / O range.",
          "Cutting a stretch out of every track: I, O, then Shift+Delete.",
          "Splitting a clip: Ctrl+B at the playhead, or the blade tool (B) and a click.",
          "Trimming: drag a clip edge. Tool T: ripple, roll and slip.",
          "Deleting: Delete (leaves a gap) or Shift+Delete (the rest closes up). Deleting just a gap: right-click empty track space.",
          "Selecting clips: click, Ctrl+click, a rubber band on empty space, Ctrl+A – everything, Y / Shift+Y – everything after / before the playhead.",
          "Copy, cut, paste, duplicate: Ctrl+C / X / V / D. Nudging one frame: , and .",
          "Placing a file at the playhead: F9 insert, F10 overwrite, F11 replace, F12 place on top, Shift+F12 append at the end.",
          "“Push aside” (timeline bar): whether a new clip pushes others along or overwrites them. Snapping: the magnet or N.",
          "Linking and unlinking picture and sound: Ctrl+Alt+L or right-click; just once – hold Alt.",
          "Switching a clip off without deleting it: D.",
          "Speed, speed ramp, reverse: Inspector. Freeze frame: Shift+R.",
          "Removing silence: right-click a clip → “Remove silence…”.",
        ],
      },
      { h: "Tracks and timeline view" },
      {
        list: [
          "Adding: “+ Video” / “+ Audio” on the timeline bar. Deleting: × when hovering over a track header.",
          "Hide, mute, solo, lock, move together: icons in the track header. Height: drag the bottom edge of the header.",
          "Zoom: Ctrl+wheel, + / −, the slider; the playhead keeps its place, and one out of sight comes back to the middle. The closest zoom shows single frames. The whole video in view: Shift+Z. Height of the whole timeline: drag the bar between it and the viewer.",
        ],
      },
      { h: "Picture, titles and shapes" },
      {
        list: [
          "Titles and Text+: library → Titles. Text and look: Inspector.",
          "Frames, arrows, lines, polyline, area, spotlight: library → Shapes.",
          "Freehand drawing, marker and focus window: “✎ Draw” above the viewer or library → Shapes.",
          "Blurring or pixelating a region (a face, data): library → Shapes.",
          "Position, zoom, rotation, opacity, crop: Inspector → Transform, or the box in the viewer.",
          "Transitions: library → Transitions or Ctrl+T. Effects (punch-in, shake, flash, vignette, grain, blur): library → Effects.",
          "Fade in and out: the white handles in a clip’s corners. Ken Burns, clip motion, keyframes (◆): Inspector.",
          "Colour correction, looks, LUTs, curves and scopes: the Color page.",
        ],
      },
      { h: "Sound" },
      {
        list: [
          "Volume, pan, normalising, pitch, noise reduction: the audio clip’s Inspector.",
          "Mixer: the Audio page, or the Mixer tab next to the Inspector. EQ and compressor: Audio page → click a channel.",
          "Lowering music under voice (ducking): the Inspector of a music clip, or the Audio page.",
          "LUFS loudness meter: the Audio page.",
        ],
      },
      { h: "Viewer, notes and export" },
      {
        list: [
          "Full screen: P. Viewer in its own window: “⧉ Undock”. Safe zones: the button above the viewer.",
          "Saving a frame as an image: the camera under the viewer or Ctrl+Alt+G.",
          "A note on a clip or a marker on the timeline: M. Clip name and colour: F2 or double-click.",
          "Rendering: Deliver page → Render. Rendering only a part: Deliver → Range. Several versions at once: the render queue. Your own presets: Deliver.",
        ],
      },
    ],
  },
  {
    id: "media",
    title: "Media library: importing, organising, removing",
    blocks: [
      { p: "The library on the left (Media tab) lists the files used in the project. The program neither copies nor changes them, it only remembers where they are. So don’t move them while you work: a file that cannot be read is marked “Offline”." },
      { h: "Adding" },
      {
        list: [
          "Import: Ctrl+I, the icon next to the search, or dragging files from your file manager. Dropped straight onto a track they also land on the timeline.",
          "The same file is in the library only once, even if you import it again.",
        ],
      },
      { h: "Removing" },
      {
        steps: [
          "Click the file in the library.",
          "Press Delete, click the bin icon next to the search, or right-click and choose “Remove from library”.",
          "If the file is used on the timeline, you are asked whether to remove it along with its clips. Ctrl+Z brings back the clips and the file.",
        ],
      },
      {
        list: [
          "Removing affects only the project – the file on disk stays. One removed by mistake can be imported again, but its description, tags and notes are lost.",
          "Tidying up at the end: right-click any file → “Remove all unused…”.",
          "Delete acts on what you clicked last: after clicking a file it removes the file, after clicking the timeline – the selected clips.",
        ],
      },
      { h: "Folders" },
      {
        list: [
          "New folder: the folder icon with a plus next to the search, or right-click empty space. Type a name and press Enter. Folders can hold folders.",
          "Moving: drag a file onto a folder, or right-click → “Move to…”. Several files at once: select them with Ctrl+click or Shift+click and drag one of them. “New folder with selected” does both in one go.",
          "Opening: double-click. Going back: the path above the files (“All media › …”) – files can be dropped on it too.",
          "Imported files go into the open folder, and those dropped onto a folder go into that one.",
          "Renaming: F2. Deleting: Delete. An empty folder goes at once; otherwise you are asked: “Folder only” (its contents move one level up) or “Folder and contents” (with subfolders, files and their clips).",
          "Folders only sort the library within the project. Nothing changes on disk, and Ctrl+Z does not undo folder changes.",
        ],
      },
      { h: "Organising and finding" },
      {
        list: [
          "An orange dot on a thumbnail: the file is used on the timeline.",
          "Media page → click a file: description, tags (comma-separated), colour and notes. The search above the list looks through every folder: names, descriptions, tags and notes.",
          "Auditioning: hover over a file and press Space (again to stop).",
        ],
      },
      { h: "Onto the timeline" },
      {
        list: [
          "Drag onto a track or double-click (appends at the end). At the playhead: F9, F10, F11, F12 → Editing.",
        ],
      },
    ],
  },
  {
    id: "range",
    title: "I / O range: marking a part",
    blocks: [
      { p: "A range marks a stretch of time from an in point (I) to an out point (O). It does not select clips but a part of the whole timeline. Use it to cut a part out, to render only a part, and for notes that cover a longer moment." },
      { h: "How to mark it" },
      {
        steps: [
          "Put the playhead at the start of the part (click the ruler above the tracks, use the arrows or Space).",
          "Press I – or the “Mark in” button, the first on the left under the viewer.",
          "Go to the end of the part and press O – or the “Mark out” button, on the right of the same row.",
          "A coloured strip appears on the ruler between the points, and their times show under the viewer.",
        ],
      },
      { h: "What you can do with it" },
      {
        list: [
          "Cut the part out and close the gap: Shift+Delete. Works on all unlocked tracks at once.",
          "Cut the part out and leave a gap: Delete or the bin icon on the timeline bar.",
          "Render only this part: Deliver page → Range → the in/out range.",
          "Describe the part: M adds a note covering the whole range.",
        ],
      },
      { h: "Changing and clearing" },
      {
        list: [
          "Moving a point: put the playhead in the new place and press I or O again.",
          "Jumping to a point: Shift+I / Shift+O.",
          "Clearing: Alt+I – in, Alt+O – out, Alt+X – both. Esc clears the range too when no clip is selected.",
          "A range exactly over one clip: X (the clip at the playhead), or right-click the clip → mark clip.",
          "Only an I point means “from here to the end”, only an O point – “from the start to here”.",
        ],
      },
      { tip: "I / O does nothing? The cursor is probably in a text field and the letters go there. Click the timeline and try again. With a clip selected, Delete removes the clip, not the range – that is why I and O deselect clips." },
    ],
  },
  {
    id: "playback",
    title: "Viewer and playback",
    blocks: [
      {
        list: [
          "Play / pause: Space. J / K / L: backwards / stop / forwards; pressing J or L again speeds up (2×, 4×, 8×).",
          "By a frame: ← / → (with Shift: a second), or K held together with J / L. To the previous / next cut: ↑ / ↓. Start and end: Home / End.",
          "Scrubbing: click or drag along the ruler above the tracks.",
          "Buttons under the viewer, from the left: mark in (I), to start, previous cut, frame back, play, frame forward, next cut, to end, mark out (O). Next to them is the camera – saves the frame as an image (Ctrl+Alt+G).",
          "Full screen: P or “Full screen”; to leave: P, Esc or double-click. Own window: “⧉ Undock”, back: “Dock”.",
          "Timeline / Output above the viewer: the whole frame, or exactly what the export will give. The switch shows when the export format differs from the timeline.",
          "Safe zones: shows what the Shorts / TikTok / Reels interface will cover.",
          "Format: the shape of the video, shared by the timeline, viewer and render.",
        ],
      },
      { h: "Reading the time (timecode)" },
      {
        list: [
          "It is written hours:minutes:seconds:frames. 00:00:11:29 means 11 seconds and frame number 29.",
          "The last number counts frames, not hundredths of a second. Counting starts at 0: at 30 fps they run from 00 to 29, so 00:00:00:29 is followed straight away by 00:00:01:00. At 25 fps they run from 00 to 24.",
          "Zoomed out, the ruler shows only minutes and seconds (0:12); at the closest zoom, every frame.",
          "Other editing programs write time the same way (it is the SMPTE standard). Some start their timeline at 01:00:00:00, though, and VideoEdit at zero.",
          "Frames are handy because a picture can only be cut between them. Sound programs and players usually show fractions of a second.",
          "The number of frames per second is set in Settings (the cog) → Project.",
        ],
      },
      { tip: "Letter shortcuts work when the cursor is not in a text field. Click the timeline or the viewer and they work again." },
    ],
  },
  {
    id: "edit",
    title: "Editing: trim, split, copy",
    blocks: [
      {
        list: [
          "Tools: A – selection (move, trim edges), T – trim edit, B – blade (click to cut).",
          "Split in two: Ctrl+B (or Ctrl+K) splits selected clips at the playhead; with nothing selected, every unlocked track. The two parts are fully independent.",
          "Copy / cut / paste: Ctrl+C / Ctrl+X / Ctrl+V (pastes at the playhead on the same tracks). Right-click empty track space → Paste here.",
          "Paste from the system clipboard: Ctrl+V with an image (e.g. a screenshot) or text in the clipboard puts it at the playhead on the active track – the one you clicked last (its header is highlighted). Text becomes a simple title, wrapped and sized to fit the frame. The image is saved in a \"pasted\" folder next to the project (the app's own folder for an unsaved project).",
          "Duplicate: Ctrl+D puts a copy right after the selection.",
          "Nudge one frame: , and . (Shift: 5 frames).",
          "Marquee selection: drag on empty timeline space. Ctrl/Shift+click adds to the selection.",
          "“Push aside” switch on the timeline bar (on by default): a placed, pasted or moved clip pushes others aside on its track. The clip its start lands in is split – the first part stays, the new clip goes right after it, and the second part with everything joined to it moves later (a gap absorbs the push). Linked audio/video is split and moved together; other tracks (e.g. music) stay put. Works for files dragged from your file manager too. With it off, the new clip overwrites and trims what it covers.",
          "Three-point edits (pool clip selected, at the playhead): F9 Insert – splits and moves everything later by the full length; F10 Overwrite; F11 Replace – the clip under the playhead (selected, on the active track or the topmost) takes the new media, keeping place, length and look; F12 Place on top – on the first free track above what is under the playhead (e.g. an image or B-roll over the footage), adding a track if needed; Shift+F12 Append – at the end. Ctrl+drop from the library = Insert.",
          "Clip speed: Inspector → “Speed” (10–1000 %) or the quick 50 / 75 / 100 / 150 / 200 % buttons. The clip shows the same part of the footage, so it gets shorter or longer and what follows on its track moves along. Linked sound changes too and keeps its pitch – in the preview and the render. The clip shows a percentage badge.",
          "Freeze frame (Shift+R or Inspector → “❄ Freeze frame”): holds the frame at the playhead for 2 s and pushes the rest of the clip and its linked sound along (silence under the freeze). Music on other tracks stays. Drag the freeze's edge to change its length.",
          "Reverse (Inspector → “⏪ Reverse”): the clip plays backwards, picture and sound. A reversed copy of its stretch is rendered (kept in the app's cache, shown in the library as “… (reversed)”) – it takes a moment. Ctrl+Z goes back to the original.",
          "Speed ramp (Inspector → “Speed ramp”): the speed changes smoothly within the clip – Speed up, Slow down, Slow motion in the middle, Fast in the middle or “Fast – slow-mo – fast”. Set the “Fast” (100–1000 %) and “Slow” (10–100 %) speeds. The clip shows the same footage, so its length changes and what follows moves. Linked sound is switched off (it can't follow a ramp) and comes back when the ramp goes. The clip shows a ∿⏩ badge.",
          "Trim tool T: clip edge = ripple (later clips follow), exactly on a cut = roll (moves the edit), middle = slip (different part of the source, same place).",
          "Delete a gap: right-click empty track space → Delete gap.",
          "D disables a clip (kept on the timeline, not seen or heard).",
        ],
      },
      { tip: "Zoom the timeline with Ctrl+wheel or + and −; Shift+Z fits the whole video." },
    ],
  },
  {
    id: "link",
    title: "Audio and video: linked or separate",
    blocks: [
      { p: "A video clip with sound lands as a pair: picture on a V track, sound on the matching A track. The pair moves, trims, splits and deletes together so sound never drifts from picture. Linked clips show a small ring before their name." },
      {
        list: [
          "Unlink for good: select the clip → right-click → Unlink clips (or Ctrl+Alt+L). Picture and sound then move independently.",
          "Just once, without unlinking: hold Alt while clicking, moving or trimming – only that part is affected.",
          "Link again (or link any clips): select them (Ctrl+click) → Ctrl+Alt+L / Link clips.",
          "A transition on linked video automatically crossfades the sound too.",
          "Want only the sound of a video? Unlink, then delete the video clip – the sound stays.",
        ],
      },
    ],
  },
  {
    id: "tracks",
    title: "Tracks: adding, layering, height",
    blocks: [
      {
        list: [
          "New track: “+ Video” and “+ Audio” on the timeline toolbar. There is no track limit.",
          "New track on the fly: drag a clip above the top video track (onto the ruler) or below the last audio track – a new track appears and the clip goes onto it. Go back down and the empty new track disappears. Works when dragging from the library too.",
          "Chain icon on a track header (“move together”): when on, the track moves with pushes and inserts on other tracks – split at the insertion point and shifted by the same amount. Off by default, so music stays put; turn it on e.g. for a titles track that should travel with the shots.",
          "Layers: a higher video track covers a lower one (V2 over V1) – that is how picture-in-picture, logos and titles work.",
          "Track height: drag the bottom edge of the track header (32–220 px) for bigger thumbnails and waveforms.",
          "Eye (video) hides a track, speaker (audio) mutes it, S solos it (only soloed tracks are heard), the lock protects it.",
          "Delete a track: hover its header → ×.",
        ],
      },
    ],
  },
  {
    id: "titles",
    title: "Titles, shapes and transitions",
    blocks: [
      {
        list: [
          "Titles: library → Titles (title, lower third, subtitle, Shorts caption, typewriter, credits). Drag onto a video track or double-click.",
          "Look in the Inspector: text, font, size, weight, italic, underline, colour with opacity, outline, shadow, background (or none), alignment, centring in frame, spacing.",
          "Text animation: in and out (fade, typewriter, letter by letter, word by word, lines, blur, pop).",
          "Text+ (library → Titles → Text+, or “Convert to Text+” on a plain title): the text field in the Inspector shows each letter's look as you type. The bar above it: typeface (list of installed fonts), size in px, B / I / U, colour and Tx (clear formatting). It styles the selected part, or with nothing selected, the letters you type next. Shortcuts: Ctrl+B bold, Ctrl+I italic, Ctrl+U underline, Ctrl+Z undo. On a plain title the shortcuts change the whole title.",
          "Glow in Text+: colour, radius and strength; “Starts after” and “Builds up over” make the text appear first and the glow build up later. Pulse makes it breathe slowly.",
          "Position: drag the title's box in the viewer; corners scale keeping the proportions, the left/right sides change the width (the text wraps), the top/bottom ones the box height (the text stays centred), the knob above it rotates (Shift: 15° steps).",
          "Font: the ▾ arrow in the typeface field opens every font installed on the system, each shown in its own face; typing narrows the list.",
          "Shapes (library → Shapes): frame, circle, underline, highlighter, arrow, curved arrow, rectangular and round spotlight. Drag onto a video track above the footage or double-click. In the viewer drag the box to move it, corners resize keeping the proportions (Shift: freely), the sides change the width or height, the knob rotates – that is how you aim an arrow. “Flip horizontally” reverses an arrow (points left, drawn from the right), “Flip vertically” bends the bow the other way.",
          "Draw over the whole clip (shape Inspector → Animation, on by default): the shape draws on over the whole clip, up to its exit. Untick it and a drawing-time field appears – the shape is drawn in that time and then stays, so you can animate it further with Transform (position, scale, rotation keyframes).",
          "Area (polygon) – Shapes → Area: click the tile, then click corners in the viewer (Shift – 45° steps) or drag to draw. Enter, double-click or a click on the first corner closes it, Backspace removes a corner, Esc cancels; “Smooth” rounds the line through the corners. It has an outline, a fill (coming in as the outline closes) and flips.",
          "Point to point – Shapes → “Arrow: point to point” or “Line: point to point”: click the card, then in the viewer press where it starts and drag to where it ends (or click the start, then the end). Shift – steps of 15°, Esc cancels. A selected line or arrow has two round handles in the viewer: drag one end and the other stays put (the end with the head is coloured).",
          "Polyline – Shapes → Polyline: click the points one after another (Shift – steps of 45°), Enter or a double-click finishes, Backspace takes a point back. “Smooth” runs a curve through the points. It is an open area: no fill, and ends like a line.",
          "Line ends (shape Inspector → Start / End): nothing, arrow head, open arrow, dot, square, diamond, bar; “Head” sets their size. They work for lines, arrows and polylines, and with the draw-on animation they appear as the stroke reaches that end.",
          "Censor – Blur region / Pixelate region (Shapes): hides what lies under it on the lower tracks (a face, a number plate, data on screen). Rectangular or elliptical window, soft edge, blur strength or block size. Move and resize its box in the viewer; when the subject moves, keyframe the position (Inspector → Transform).",
          "Crop (Inspector → Transform → “Crop left / right / top / bottom”, in %): cuts the picture's edges away – they become transparent – while the rest stays in place. Works for phone footage too. “Reset” in Transform removes the crop.",
          "Freehand drawing: “✎ Draw” above the viewer or Shapes → Freehand drawing. Playback stops and a bar appears above the viewer: brush (Pen – even line; Pencil – thinner when fast, follows tablet pen pressure; Marker – wide and translucent), colour with opacity, width and “Arrow head at the end”. Draw over the frame – several strokes make one drawing. Ctrl+Z undoes the last stroke, Enter (Done) places the drawing at the playhead on a free track above V1, Esc cancels.",
          "Marker and focus window: Shapes → Freehand marker – drag over text to lay a translucent colour on it (colour and opacity in the bar). Shapes → Focus window (or “✎ Draw” → Focus) – paint over the important part and it stays sharp while everything around it is blurred. In the Inspector: window width, blur strength, soft edge, dimming of the surroundings; the “Draw” entrance uncovers the window the way you painted it. The window works on lower tracks, so a title on a track above it stays sharp.",
          "The drawing plays back the way you drew it – your pace and pauses (long breaks between strokes are shortened). In the Inspector: “Pace” (As drawn / Even), “Drawing time” stretches or shortens the whole playback, “Exit time”, “Smoothing” (evens out hand jitter), brush, colour, width, arrow head, flips. Resize with the corners of the box in the viewer, reshape with its sides, rotate with the knob. With an arrow head the last stroke ends inside the head, so the tip stays sharp – the head appears as the stroke reaches its end.",
          "Shape animation (Inspector): “Draw on” – the line draws itself, from the left / right / middle (frames and circles: clockwise or anticlockwise); out “Erase” or a fade. A spotlight dims everything outside its window (dimming colour and opacity, soft edge); “Open the window” closes it onto its place like an iris.",
          "Transitions: library → Transitions → drag onto a cut, or Ctrl+T. Change type and length in the Inspector; right-click the transition block to remove it.",
          "A transition belongs to its cut: pull the clips apart (move, trim, delete) and it is removed – Ctrl+Z brings it back. Splitting a clip (Ctrl+B) never adds a transition.",
          "Text wrapping (plain titles and Text+): Inspector → “Wrap text”; “Text box width” (% of the frame) sets where lines break. Long lines break at spaces.",
          "Rolling credits (e.g. the “End credits” template): Inspector → “Rolling credits (scroll up)”. The text enters fully from below the frame and leaves fully at the top, at one even speed over the whole clip – a longer clip scrolls slower. Turn on wrapping for long text.",
        ],
      },
      { tip: "A transition needs a little footage beyond the cut. If a clip ends exactly where its file ends, the edge frame is held during the transition." },
    ],
  },
  {
    id: "animation",
    title: "Animation: zoom, slides, fades, keyframes",
    blocks: [
      {
        list: [
          "Fade in/out: the white handles in a clip's top corners or the Inspector fields. Opacity on video, volume on audio.",
          "Ken Burns (zoom/pan over the whole clip): Inspector → Ken Burns. For photos set Scaling → Fill. Ken Burns can turn too (angle at the start and end), and there is a “Zoom in with a twist” preset. It combines with keyframe animation (e.g. rotation or opacity keyframes) – the effects add up.",
          "Rotating in the viewer: select a clip and drag the knob above its box (Shift: 15° steps, double-click: 0°). The box turns with the clip. Corners scale, the middle moves. With rotation keyframes on, the change goes into a key at the playhead.",
          "Effects (Library → Effects, drag onto a clip; double-click adds to the selected clip at the playhead). Moments start where you drop them: Punch-in (a quick zoom that stays – or, with “bounce”, comes back out), Camera shake (dies away), Flash (a white frame). For the whole clip: Vignette, Film grain, Blur. In Inspector → Effects set strength and duration, move an effect to the playhead or remove it; the clip shows an “fx” badge. The classic punch-in on a word: split the clip (Ctrl+B) and drop Punch-in on the second part.",
          "Slide in/out: Inspector → Clip motion (from left, right, top, bottom, zoom). For titles and shapes it is separate from their own animation (e.g. Pop) – both play together.",
          "Keyframes: ◆ next to a property adds one at the playhead. Once animated, changing the value elsewhere adds another. ‹ › jump between them; Interpolation sets the easing.",
          "Move and scale with the mouse: the selected clip's box in the viewer (Shift: one axis).",
        ],
      },
    ],
  },
  {
    id: "notes",
    title: "Notes and descriptions",
    blocks: [
      {
        list: [
          "M adds a note at the playhead on the clip there – a line with a label appears above it. With in/out marks set, the note covers that span.",
          "Deleting a note: click its label above the clip and press Delete, or right-click and choose “Delete note”. A marker on the ruler and a note in the library list go the same way. Ctrl+Z brings it back.",
          "Editing a note: double-click its label, Enter or F2. The bin in the popover deletes it too.",
          "A note “in file” belongs to the recording: deleted, it goes from every clip of that file.",
          "Double-click a clip (F2): its own name (e.g. “about the compass” instead of sound123.mp3), colour and notes.",
          "Hold Alt to peek at notes; the Notes button on the timeline toolbar shows them permanently.",
          "Media page: file description, tags, colour and notes in the raw footage – they show on every clip that uses that moment.",
          "Library → Notes: every note with search; click to jump there.",
          "Hover a file in the library and press Space to audition it without playing the timeline.",
        ],
      },
    ],
  },
  {
    id: "color",
    title: "Colour and looks",
    blocks: [
      {
        list: [
          "Color page: pick a clip in the strip, then the Lift/Gamma/Gain/Offset wheels, adjustments (exposure, contrast, saturation, temperature) and curves.",
          "Looks: black & white, sepia, film and more – click in the gallery. Look strength can be keyframed ◆ (e.g. from B&W to colour).",
          "Look transition at the playhead: splits the clip and dissolves into the part with the new look.",
          "Your own LUTs: Load .cube.",
          "Compare: Graded / Before | after / Original. Scopes show brightness and colour.",
          "Copy grade → Paste to selected; “Apply to other clips of this file” grades every shot from the same recording.",
        ],
      },
    ],
  },
  {
    id: "audio",
    title: "Sound: mixer, EQ, mono",
    blocks: [
      {
        list: [
          "Voiceover: place the playhead, click an audio track and press R or “Record” above the timeline. After the count-in the project plays and your voice is recorded onto that track; R, Space, K or Esc ends it (during the count-in: cancels). A take never overwrites clips: when there is no room on the track, it goes to another free one or a new one, and you are told. Takes that start where the last one ended join on the same track. It may also run past the end of the project. The WAV files are in a “recordings” folder next to the project (for an unsaved project, in the program's data folder).",
          "Recording settings (the gear next to “Record”): microphone, its sensitivity with a live meter, count-in, RNNoise noise suppression (the same as OBS's default; the file holds the cleaned voice) and the project's sound while recording. Without headphones turn the project's sound off, or the microphone records the speakers too – noise suppression does not remove that. “Move the voice earlier” makes up for a delay, e.g. of Bluetooth headphones.",
          "Distorted voice? The microphone is too sensitive. In the recording settings speak normally and turn it down until the loudest parts reach about −12…−6 dB. Turning the finished clip down does not help: the sound is already cut off in the file. This is the system's input volume, so it changes for OBS too.",
          "Audio page: a channel per track – meters, fader (double-click = 0 dB), pan, mute (M), solo (S) – and the Master.",
          "Click a channel to edit its EQ (high-pass, low, mid, high) and compressor.",
          "Without leaving the edit: on the Edit page the right panel has Inspector | Mixer tabs – the mixer for all tracks next to the timeline.",
          "An audio clip in the Inspector: Volume (keyframable), Pan (left/right, double-click = centre), fades, Normalize, and below it its track: volume, pan, M and S. Clip and track pan add up.",
          "Listen while you adjust: Space plays on every page (Audio too), and the Audio page has transport buttons above the timeline – changes are heard immediately.",
          "Normalize (right-click or Inspector) sets the clip's peak to -1 dBFS.",
          "Remove silence… (right-click a clip or the button in an audio clip's Inspector): the loudness is measured, a silence threshold (between background and voice) is suggested, and you see how many pauses and seconds will go. Set the threshold, the shortest pause and how much silence to keep next to words (so breaths aren't clipped). “Cut and close up” removes the pauses from the sound and the linked picture and closes up; “Only split” just cuts, and you remove the pauses yourself. Music on other tracks stays (unless that track has the “move together” chain). With several people selected, a pause goes only when all of them are quiet. One Ctrl+Z undoes it all.",
          "Noise reduction (audio clip Inspector → Noise reduction: light / medium / strong) removes steady noise: fans, mic hiss, hum. It is heard right away in the preview, the render matches, and the original file is untouched – switch it off any time. The file's background level is measured automatically. It helps less with changing noise (chatter, traffic).",
          "Pitch (audio clip Inspector): shifts the sound by semitones (-12…+12, 12 = an octave) while the clip keeps its length, so the picture stays in sync. Quick buttons -12 / -5 / 0 / +5 / +12; the clip shows a ♪ badge. Without “Keep voice character” you get a chipmunk (up) or deep voice (down); with it the voice sounds natural, just higher or lower. Works together with speed; the preview and the render sound the same.",
          "Ducking: on the music track (Inspector of a clip on it, or Audio → track processing) turn on “Duck under voice”, set how much quieter (-12 dB by default) and under what: every other track or a chosen voice track. Speech is found ahead, so the music dips 0.2 s before the first word, stays down through short breaks and comes back within 0.6 s after speaking. The same in the preview and the render.",
          "Mono: Deliver → Audio → Channels → “Mono on both channels (L = R)” puts the same sound left and right. “Mono (single channel)” writes a one-channel file.",
          "Loudness meter (Audio page, above the EQ): M – momentary, S – short-term (the bar), I – integrated over everything played (EBU R128). The orange line is the -14 LUFS target. Click Reset, play the whole video and read I and the “too loud / too quiet” hint.",
          "Loudness: Deliver → Audio → “Loudness (normalise)”, -14 LUFS by default (YouTube / TikTok / Reels). Before exporting, the whole mix is measured and set exactly to that level, dynamics kept, peaks up to -1.5 dBTP. Platforms turn louder videos down and do not turn quieter ones up – so hitting -14 pays off.",
        ],
      },
      { tip: "Mono helps when a single microphone was recorded on one channel only – headphone listeners would hear it on one side." },
      { tip: "Cuts in the middle of a sound do not click: every clip gets a fade of a few milliseconds at its edges, in the preview and in the export. Clips join gaplessly, to the sample." },
    ],
  },
  {
    id: "export",
    title: "Export, queue and Shorts",
    blocks: [
      {
        list: [
          "Deliver page: presets for YouTube 4K/1080p, Shorts/Reels/TikTok (1080×1920), Instagram 4:5 and square; any resolution; quality (Maximum, High… or a bitrate); H.264/HEVC on the GPU.",
          "Save frame: the camera icon under the viewer (or Ctrl+Alt+G) saves the frame at the playhead as PNG or JPG at full resolution, exactly as rendered (titles, shapes, grades). When the viewer shows the output framing (“Output” switch), that framing is saved. Handy for a YouTube thumbnail.",
          "Range: the whole video or only between the I and O marks.",
          "Safe zones: the “Safe zones” button above the viewer. On a vertical frame it shows what the Shorts / TikTok / Reels interface covers (top bar, buttons on the right, title and description at the bottom) – keep captions out of the red areas, inside the blue frame.",
          "A shape different from the timeline: fit over a blurred background, fill with a crop position, or black bars. The viewer's Timeline / Output switch shows the exact result.",
          "Queue: “+” on a preset or “Add to queue”, then “Render queue” – e.g. YouTube and Shorts in one go. Files get the preset as a suffix.",
          "Your presets: “Save current settings as preset”.",
        ],
      },
      { tip: "For Shorts with big captions, set Format 9:16 in the viewer and edit vertically from the start." },
    ],
  },
  {
    id: "performance",
    title: "Large projects and performance",
    blocks: [
      { p: "The preview is frame-accurate: video is decoded ahead, and at every moment exactly the frame that matches the sound is shown – no drift between picture and sound, cuts included. The export uses the same frames, so what you see is what ends up in the file." },
      {
        list: [
          "Large files (4K, long recordings): H.264/H.265 from phones, cameras and OBS (MP4, MOV, MKV) are read straight from the original – no copies on disk; first use only builds a small frame index (a fraction of a second). Phone videos with a stored rotation are turned upright automatically. Formats the preview cannot decode (e.g. ProRes) get an “optimized copy” on import in ~/.cache/dev.videoedit.app/optimized (Linux) or %LOCALAPPDATA%\\dev.videoedit.app\\optimized (Windows). The export always reads the originals.",
          "Many small files: import runs three at a time (analysis, thumbnail, waveform – usually a fraction of a second each). Hundreds are fine; with thousands the library slows down – split the material into projects.",
          "A 10-minute project: a timeline with hundreds of clips stays smooth. 1080p preview with a few layers plays in real time; many stacked 4K layers may drop preview frames (never in the export).",
          "Render time depends on the computer and the number of layers; the time left is shown while rendering. At 25–35 frames/s, 10 minutes at 30 fps take roughly 9–12 minutes, and 4K about 3–4× longer.",
          "Scrubbing and stepping: a jump anywhere usually takes 0.05–0.4 s (from the nearest keyframe – OBS recordings have one about every 4 s). ← steps back a frame instantly through the last 12 frames, and J plays backwards smoothly. Sound is decoded ahead and played to the sample.",
          "Memory: every played clip keeps a decoder for instant replay. Settings → Performance sets when unused decoders are released and has “Clear preview cache”.",
          "Disk: a high-quality 1080p render is typically 10–20 MB per minute. Keep a few GB free – writes stop when the disk is full.",
        ],
      },
    ],
  },
];

/** Keyboard reference, grouped; the same keys in every language, labels translated. */
const shortcuts = {
  pl: [
    ["Odtwarzanie", [["Spacja", "Odtwórz / pauza"], ["J / K / L", "Wstecz / stop / do przodu (ponownie: 2×, 4×, 8×)"], ["K + J / L", "Klatka wstecz / do przodu"], ["← / →", "Klatka (Shift: 1 s)"], ["↑ / ↓", "Poprzednie / następne cięcie"], ["Home / End", "Początek / koniec"]]],
    ["Montaż", [["Ctrl+B / Ctrl+K", "Podziel w miejscu głowicy"], ["Delete", "Usuń"], ["Shift+Delete", "Usuń i dosuń (ripple)"], ["I, O, Shift+Delete", "Wytnij zakres In–Out ze wszystkich ścieżek i dosuń (bez zaznaczenia; Delete zostawia lukę)"], ["Y / Shift+Y", "Zaznacz wszystko od głowicy w prawo / w lewo"], ["Ctrl+C / X / V", "Kopiuj / wytnij / wklej"], ["Ctrl+D", "Duplikuj"], [", / .", "Przesuń o klatkę (Shift: 5)"], ["D", "Włącz / wyłącz klip"], ["Ctrl+Alt+L", "Połącz / rozłącz audio z wideo"], ["Alt+klik / przeciąganie", "Tylko jedna część połączonej pary"], ["Ctrl+upuszczenie", "Wstaw (insert, jak F9)"], ["F9 / F10", "Wstaw (insert) / nadpisz klip z biblioteki"], ["F11", "Zastąp klip pod głowicą"], ["F12 / Shift+F12", "Połóż na wierzchu / doklej na koniec"], ["Ctrl+T", "Dodaj przejście"], ["Ctrl+Alt+G", "Zapisz klatkę jako obraz"], ["R", "Nagraj głos / zakończ nagrywanie"], ["Shift+R", "Stop-klatka"], ["P", "Pełny ekran podglądu (Esc – wyjście)"], ["Ctrl+A / Esc", "Zaznacz wszystko / odznacz"]]],
    ["Narzędzia i widok", [["A / T / B", "Zaznaczanie / przycinanie / ostrze"], ["N", "Przyciąganie"], ["Ctrl+kółko, + / −", "Zbliżenie osi czasu"], ["Shift+Z", "Dopasuj do okna"], ["Przytrzymany Alt", "Pokaż notatki"]]],
    ["Znaczniki i notatki", [["I / O", "Ustaw wejście / wyjście"], ["Shift+I / Shift+O", "Idź do wejścia / wyjścia"], ["Alt+I / Alt+O / Alt+X", "Usuń wejście / wyjście / oba"], ["X", "Zaznacz klip (wejście–wyjście)"], ["M", "Notatka / znacznik w miejscu głowicy"], ["F2", "Nazwa, kolor i notatki klipu"], ["Spacja nad plikiem", "Odsłuch pliku w bibliotece"], ["Delete po kliknięciu pliku", "Usuń plik z biblioteki"]]],
    ["Projekt", [["Ctrl+N / O / S", "Nowy / otwórz / zapisz"], ["Ctrl+Shift+S", "Zapisz jako"], ["Ctrl+Shift+O", "Ostatnie projekty"], ["Ctrl+I", "Importuj media"], ["Ctrl+Z / Ctrl+Shift+Z", "Cofnij / ponów"], ["F1", "Pomoc"]]],
  ],
  en: [
    ["Playback", [["Space", "Play / pause"], ["J / K / L", "Reverse / stop / forward (again: 2×, 4×, 8×)"], ["K + J / L", "Step back / forward a frame"], ["← / →", "One frame (Shift: 1 s)"], ["↑ / ↓", "Previous / next edit"], ["Home / End", "Start / end"]]],
    ["Editing", [["Ctrl+B / Ctrl+K", "Split at playhead"], ["Delete", "Delete"], ["Shift+Delete", "Ripple delete"], ["I, O, Shift+Delete", "Cut the In–Out range from all tracks and close the gap (nothing selected; Delete leaves a gap)"], ["Y / Shift+Y", "Select everything after / before the playhead"], ["Ctrl+C / X / V", "Copy / cut / paste"], ["Ctrl+D", "Duplicate"], [", / .", "Nudge one frame (Shift: 5)"], ["D", "Enable / disable clip"], ["Ctrl+Alt+L", "Link / unlink audio and video"], ["Alt+click / drag", "Only one part of a linked pair"], ["Ctrl+drop", "Insert (as F9)"], ["F9 / F10", "Insert / overwrite pool clip"], ["F11", "Replace clip under playhead"], ["F12 / Shift+F12", "Place on top / append at end"], ["Ctrl+T", "Add transition"], ["Ctrl+Alt+G", "Save frame as image"], ["R", "Record a voiceover / end it"], ["Shift+R", "Freeze frame"], ["P", "Full-screen viewer (Esc leaves)"], ["Ctrl+A / Esc", "Select all / deselect"]]],
    ["Tools and view", [["A / T / B", "Selection / trim / blade"], ["N", "Snapping"], ["Ctrl+wheel, + / −", "Zoom timeline"], ["Shift+Z", "Zoom to fit"], ["Hold Alt", "Show notes"]]],
    ["Marks and notes", [["I / O", "Mark in / out"], ["Shift+I / Shift+O", "Go to in / out"], ["Alt+I / Alt+O / Alt+X", "Clear in / out / both"], ["X", "Mark clip"], ["M", "Note / marker at playhead"], ["F2", "Clip name, colour and notes"], ["Space over a file", "Audition a pool file"], ["Delete after clicking a file", "Remove the file from the library"]]],
    ["Project", [["Ctrl+N / O / S", "New / open / save"], ["Ctrl+Shift+S", "Save as"], ["Ctrl+Shift+O", "Recent projects"], ["Ctrl+I", "Import media"], ["Ctrl+Z / Ctrl+Shift+Z", "Undo / redo"], ["F1", "Help"]]],
  ],
} as const;

function withShortcuts(topics: Topic[], lang: "pl" | "en"): Topic[] {
  const blocks: Block[] = [];
  for (const [group, keys] of shortcuts[lang]) {
    blocks.push({ p: group });
    blocks.push({ keys: keys.map(([k, v]) => [k, v] as [string, string]) });
  }
  return [...topics, { id: "shortcuts", title: lang === "pl" ? "Skróty klawiszowe" : "Keyboard shortcuts", blocks }];
}

export const HELP: Record<"pl" | "en", Topic[]> = { pl: withShortcuts(pl, "pl"), en: withShortcuts(en, "en") };

export function helpTopics(language: string): Topic[] {
  return language.startsWith("pl") ? HELP.pl : HELP.en;
}
