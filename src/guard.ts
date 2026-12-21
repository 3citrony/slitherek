/**
 * Ochrona przed przypadkowym wyjściem z gry na urządzeniach dotykowych.
 * Strona nie może wyłączyć gestów Androida, ale w pełnym ekranie paski są ukryte,
 * a „wstecz” najpierw zamyka pełny ekran. Każde takie wyjście zgłaszamy, żeby gra stanęła na pauzie.
 */
export class Guard {
  private readonly touch = matchMedia('(pointer: coarse)').matches;

  constructor(left: () => void) {
    if (this.touch) {
      document.addEventListener('fullscreenchange', () => {
        if (!document.fullscreenElement) left();
      });
      window.addEventListener('popstate', left);
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) left();
    });
  }

  /** Wywoływać z obsługi dotknięcia, inaczej przeglądarka odmówi pełnego ekranu. */
  enter() {
    if (!this.touch) return;
    // Dodatkowy wpis w historii: pierwsze „wstecz” zostaje na stronie.
    if (history.state !== 'gra') history.pushState('gra', '');
    // Nie każda przeglądarka to potrafi (np. na iPhonie), wtedy gramy w zwykłym oknie.
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  }
}
