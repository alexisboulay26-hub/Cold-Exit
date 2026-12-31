import { HUD } from '../config/hud';
import type { QualityLevel } from '../config/quality';
import { el } from './dom';
import { t } from './i18n';

/**
 * Compteur de fluidité, montré si le joueur le demande : images par seconde, image la plus lente,
 * taille calculée, niveau de qualité et crans retirés par le réglage automatique.
 */
export class FrameMeter {
  private readonly root: HTMLElement;
  private readonly fps: HTMLElement;
  private readonly more: HTMLElement;
  private time = 0;
  private frames = 0;
  private worst = 0;

  constructor(parent: Element) {
    this.root = el('div', 'meter', parent);
    this.root.hidden = true;
    this.fps = el('b', '', this.root);
    this.more = el('small', '', this.root);
  }

  show(on: boolean): void {
    if (on === !this.root.hidden) return;
    this.root.hidden = !on;
    this.time = this.frames = this.worst = 0;
  }

  frame(elapsed: number, size: { width: number; height: number }, level: QualityLevel, step: number): void {
    if (this.root.hidden) return;
    this.time += elapsed;
    this.frames++;
    this.worst = Math.max(this.worst, elapsed);
    if (this.time < HUD.meterEvery) return;
    this.fps.textContent = t('meter.fps', { n: Math.round(this.frames / this.time) });
    this.more.textContent = t('meter.more', { ms: Math.round(this.worst * 1000), w: size.width, h: size.height, level: t(`options.${level}`) + (step ? ` −${step}` : '') });
    this.time = this.frames = this.worst = 0;
  }
}
