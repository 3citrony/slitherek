interface Watcher { destroy(): void; onclose: (() => void) | null }
declare const CloseWatcher: { new (): Watcher } | undefined;

/** Gra uruchomiona z ikony. Sprawdzane na starcie, bo pełny ekran w karcie wygląda później tak samo. */
export const installed =
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;

/** Zamyka zainstalowaną grę. Zwraca się tylko wtedy, gdy przeglądarka odmówiła. */
export async function closeApp() {
  window.close();
  await new Promise((r) => setTimeout(r, 700));
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
}

/**
 * Ochrona przed przypadkowym wyjściem z gry na urządzeniach dotykowych.
 * Strona nie może wyłączyć gestów Androida, ale w pełnym ekranie paski są ukryte,
 * a „wstecz” najpierw zamyka pełny ekran. Każde takie wyjście zgłaszamy, żeby gra stanęła na pauzie.
 */
export class Guard {
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  private watcher: Watcher | null = null;

  constructor(private left: () => void) {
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
    this.catchBack();
    // Nie każda przeglądarka to potrafi (np. na iPhonie), wtedy gramy w zwykłym oknie.
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  }

  /** W menu „wstecz” działa zwyczajnie. */
  leave() {
    this.watcher?.destroy();
    this.watcher = null;
  }

  /**
   * Pierwsze „wstecz” zostaje w grze. Wpis w historii robi to samo, ale przeglądarka
   * nie pozwala potem stronie zamknąć się samej, więc jest tylko dla starszych przeglądarek.
   */
  private catchBack() {
    if (this.watcher) return;
    if (typeof CloseWatcher === 'undefined') {
      if (history.state !== 'gra') history.pushState('gra', '');
      return;
    }
    const w = (this.watcher = new CloseWatcher());
    w.onclose = () => {
      this.watcher = null;
      this.left();
    };
  }
}
