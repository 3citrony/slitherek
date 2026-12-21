# Slitherek

Gra w przeglądarce: rośnij, zjadaj słabszych, uciekaj przed silniejszymi i pokonaj Strażnika. Runda trwa 2:40. Przeciwnikami są boty, więc serwer nie jest potrzebny.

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

Gra włącza pełny ekran po dotknięciu „Graj”, a gdy ktoś z niego wyjdzie, staje na pauzie. Strona nie może jednak wyłączyć gestów systemu ani paneli innych aplikacji. Pełną blokadę daje przypinanie aplikacji w ustawieniach zabezpieczeń Androida. Grę można też dodać do ekranu głównego z menu Chrome; otwiera się wtedy bez paska adresu.

## Zasady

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
- `src/render`: rysowanie w PixiJS. Cała grafika powstaje w kodzie: klasyczne skórki w `textures.ts`, gatunki węży w `creatures.ts`.
- `src/ui`: ekrany i panele w HTML.
- `src/guard.ts`: pełny ekran i pauza po przypadkowym wyjściu.
- `src/audio.ts`: dźwięki syntezowane w przeglądarce.

Krój pisma: Baloo 2 (licencja SIL Open Font License).
