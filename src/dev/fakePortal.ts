import { BasePlatform } from '../platform/platform';
import type { Vault } from '../save/save';
import { el } from '../ui/dom';

/** `ok` : la vidéo passe. `refuse` : pas de vidéo. `silent` : le portail ne répond jamais. */
type Behaviour = 'ok' | 'refuse' | 'silent';

/**
 * Faux portail pour essayer les publicités en développement et dans les tests : `?portail`. Il note chaque
 * événement et remplace la vidéo par un carton d'une seconde.
 */
export class FakePortal extends BasePlatform {
  readonly id = 'local';
  readonly events: string[] = [];
  behaviour: Behaviour = 'ok';

  open(): Promise<void> {
    this.ready = true;
    this.rewards = true;
    Object.assign(window, { __portal: this });
    return Promise.resolve();
  }

  override vault(): Vault {
    return window.localStorage;
  }

  override loaded(): void {
    this.events.push('loaded');
  }

  override gameplayStart(): void {
    this.events.push('start');
  }

  override gameplayStop(): void {
    this.events.push('stop');
  }

  override celebrate(): void {
    this.events.push('happy');
  }

  setMuted(on: boolean): void {
    this.muted = on;
    this.onMute();
  }

  private async play(name: string, started: () => void): Promise<boolean> {
    this.events.push(name);
    if (this.behaviour === 'silent') return new Promise(() => undefined);
    if (this.behaviour === 'refuse') return false;
    started();
    const card = el('div', '', document.body, 'Publicité (essai)');
    card.id = 'fake-ad';
    card.style.cssText = 'position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:#111;color:#fff;font:24px sans-serif';
    await new Promise((resolve) => setTimeout(resolve, 1000));
    card.remove();
    this.events.push(`${name}-end`);
    return true;
  }

  override async intermission(started: () => void): Promise<void> {
    await this.play('ad', started);
  }

  override reward(started: () => void): Promise<boolean> {
    return this.play('video', started);
  }
}
