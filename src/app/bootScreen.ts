import { t, type TextKey } from '../ui/i18n';

/** Écran de chargement, déjà présent dans la page avant l'arrivée du code. */
export class BootScreen {
  private readonly root = document.getElementById('boot');

  /** Avance la barre, puis laisse le navigateur l'afficher. */
  async progress(p: number): Promise<void> {
    const bar = this.root?.querySelector<HTMLElement>('.bar i');
    if (bar) bar.style.transform = `scaleX(${Math.max(0.04, Math.min(1, p)).toFixed(3)})`;
    // Onglet masqué : aucune image n'est dessinée, la minuterie prend le relais.
    await new Promise<void>((resolve) => {
      const id = setTimeout(resolve, 60);
      requestAnimationFrame(() => {
        clearTimeout(id);
        setTimeout(resolve);
      });
    });
  }

  /** Message sous la barre, pendant une attente inhabituelle. */
  say(key: TextKey): void {
    const p = this.root?.querySelector('p');
    if (p) p.textContent = t(key);
  }

  /** Arrêt du chargement. `retry` ajoute un bouton pour réessayer. */
  fail(key: TextKey, retry: (() => void) | null = null): void {
    if (!this.root) return;
    this.root.dataset.state = 'error';
    this.say(key);
    if (!retry) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t('display.reload');
    b.addEventListener('click', retry);
    this.root.append(b);
    b.focus();
  }

  done(): void {
    const { root } = this;
    if (!root) return;
    root.dataset.state = 'done';
    setTimeout(() => root.remove(), 500);
  }
}
