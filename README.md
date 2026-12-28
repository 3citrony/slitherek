# Slitherek

Gra w przeglądarce w dwóch trybach. **Literki** uczą alfabetu: wąż zjada literę, o którą prosi głos. Ukończona wyprawa daje bilet na jedną rundę **Areny**: rośnij, zjadaj słabszych, uciekaj przed silniejszymi i pokonaj Strażnika. Serwer nie jest potrzebny.

Zagraj: https://3citrony.github.io/slitherek/

## Uruchomienie

Wymagany jest Node.js 20 lub nowszy.

```
npm install
npm run dev
```

Gra działa pod adresem http://localhost:5173. Polecenie `dev` wypisuje też adres w sieci lokalnej, który można otworzyć na telefonie podłączonym do tego samego Wi-Fi.

| Polecenie | Działanie |
| --- | --- |
| `npm run build` | Gotowa gra w folderze `dist`, do wgrania na dowolny hosting statyczny |
| `npm run preview` | Podgląd zbudowanej wersji |
| `npm test` | Testy zasad gry |
| `npm run balance` | Symulacja wielu rund i raport balansu |

## Sterowanie

- **Telefon:** przyłóż palec w dowolnym miejscu i przesuwaj.
- **Komputer:** kursor myszy albo WASD i strzałki. `E` odbiera ofertę z boku ekranu.

## Telefon dziecka z Androidem

Gra włącza pełny ekran po wybraniu trybu, a gdy ktoś z niego wyjdzie, staje na pauzie. Strona nie może jednak wyłączyć gestów systemu ani paneli innych aplikacji. Pełną blokadę daje przypinanie aplikacji w ustawieniach zabezpieczeń Androida. Grę można też dodać do ekranu głównego z menu Chrome; otwiera się wtedy bez paska adresu, a w menu i na pauzie ma przycisk „Wyjdź z gry”.

## Literki

- Każda wyprawa zaczyna się wyzwaniem: pięć liter dla Strażnika z rzędu bez pomyłki daje od razu bilet. Pomyłka zeruje licznik, a po trzeciej zaczyna się lekcja. Ona też kończy się biletem.
- Lekcja uczy trzech liter: poznaj każdą raz, wyłap wszystkie z planszy w kolejności, o którą prosi głos, podaj Strażnikowi każdą ćwiczoną. Strzałka prowadzi do litery poza ekranem, a wąż płynie wtedy 3,5 raza szybciej, gdy litera jest na ekranie, o połowę wolniej, a tuż przy niej zwykłym tempem. Nie ma zegara ani przegranej.
- Każda litera ma kilka kopii rozrzuconych daleko od siebie. Po trafieniu znikają wszystkie (przy czyszczeniu planszy tylko złapana), a nowe pojawiają się, gdy głos skończy mówić.
- 11 wypraw obejmuje cały alfabet, najpierw wielkimi literami, potem małymi. Mylone litery idą zawsze pierwsze, a gdy są co najmniej trzy, następna wyprawa jest powtórką bez nowych liter.
- Bilet przepada po 30 sekundach rundy albo gdy runda się skończy.
- **Panel rodzica:** przytrzymaj logo w menu przez 3 sekundy. Są tam postępy, wybór wyprawy, nagrywanie głosu i arena bez biletu.
- Nagrania zostają w pamięci przeglądarki. Bez nich mówi głos wbudowany w grę (`public/voice`), nagrany modelem OmniVoice: głos zaprojektowany opisem („female, young adult, moderate pitch”), jedna próbka jako wzorzec i kilka podejść do każdej kwestii, z których rozpoznawanie mowy wybiera najlepsze. Wagi modelu mają licencję CC-BY-NC, więc przed zarabianiem na grze trzeba sprawdzić, czy obejmuje ona też nagrania.

## Zasady areny

- Podpis zielony oznacza węża słabszego, czerwony silniejszego, a żółty równego.
- Głowa silniejszego zjada słabszego w całości. Ugryzienie w ciało odcina słabszemu ogon.
- Ciało silniejszego węża tylko odpycha, zabija jego głowa.
- Przy 1:20 losujesz moc: lód zamraża, ogień odbiera poziomy.
- Duża gwiazdka daje tyle poziomów co osiem zwykłych i często leży w skupisku mniejszych.
- Raz na rundę można się odrodzić z zachowanym poziomem.
- Na poziomie 4000 na arenę wchodzi Strażnik. Ugryź go 5 razy w tylną część ciała i omijaj głowę.

## Publikacja

Każda zmiana na `main` przechodzi testy, buduje się i trafia na GitHub Pages (`.github/workflows/pages.yml`). W ustawieniach repozytorium Pages musi mieć źródło „GitHub Actions”.

## Kod

- `src/sim`: zasady gry bez grafiki. Wszystkie liczby do strojenia są w `src/sim/config.ts`.
- `src/sim/alphabet.ts`: litery, przykłady i kolejność wypraw. `src/sim/letters.ts`: przebieg wyprawy.
- `src/voice.ts`: głos: nagrania rodzica, pliki z `public/voice`, w ostateczności syntezator urządzenia. Nowa litera lub kwestia wymaga nowego pliku, pilnuje tego test. Pliki `w-*.mp3` i `p-build.mp3` to nagrania z usuniętego układania słów, zachowane na później; gra ich nie pobiera.
- `src/render`: rysowanie w PixiJS. Cała grafika powstaje w kodzie: klasyczne skórki w `textures.ts`, gatunki węży w `creatures.ts`.
- `src/ui`: ekrany i panele w HTML, tryb literek w `letters.ts`.
- `src/guard.ts`: pełny ekran, pauza po przypadkowym wyjściu i zamykanie zainstalowanej gry. Nie dopisuj tu wpisów do historii: przeglądarka nie pozwoli wtedy grze się zamknąć.
- `src/audio.ts`: dźwięki syntezowane w przeglądarce.

Krój pisma: Baloo 2 (licencja SIL Open Font License).
