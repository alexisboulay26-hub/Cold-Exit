import { AUTO, PROBE, TRIMS, trimsOf, type QualityLevel, type QualitySetting } from '../config/quality';

const LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high'];

/** Ce que l'on sait de l'appareil avant d'avoir dessiné quoi que ce soit. */
export interface Device {
  /** Le doigt est le moyen principal : téléphone ou tablette. */
  touch: boolean;
  cores: number;
  /** Mémoire en Go, si le navigateur la donne. */
  memory: number;
  /** Nom de la carte graphique, s'il est connu. */
  gpu: string;
}

/** Pas de carte graphique : le processeur dessine tout. */
export const isSoftware = (d: Device): boolean => /swiftshader|llvmpipe|basic render|software/i.test(d.gpu);

/** Niveau de départ. La mesure au chargement, puis celle des images, corrigent ensuite. */
export function guessLevel(d: Device): QualityLevel {
  if (d.touch || d.cores <= 2 || d.memory <= 2 || isSoftware(d)) return 'low';
  if (d.cores <= 4 || /intel|uhd|iris|mali|adreno|radeon\(tm\) graphics/i.test(d.gpu)) return 'medium';
  return 'high';
}

export function readDevice(): Device {
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    // Nom masqué par le navigateur : on s'en passe.
  }
  const { hardwareConcurrency, deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  return { touch: window.matchMedia('(pointer: coarse)').matches, cores: hardwareConcurrency || 4, memory: deviceMemory ?? 8, gpu };
}

/** Premier cran qui ferait tenir une image dans `budget`, si elle dure `now` au cran `from`. */
function stepFor(level: QualityLevel, from: number, now: number, budget: number): number {
  const trims = trimsOf(level);
  const wanted = (trims[from].cost * budget) / now;
  const i = trims.findIndex((t, k) => k >= from && t.cost <= wanted);
  return i < 0 ? trims.length - 1 : i;
}

/**
 * Réglage de départ, d'après la durée mesurée d'une vue d'essai à un niveau (ms). `null` : même réduit, ce
 * niveau serait trop lent, il faut essayer celui d'en dessous.
 */
export function stepFromProbe(level: QualityLevel, ms: number): number | null {
  const step = stepFor(level, 0, ms, PROBE.budget);
  return level !== 'low' && step > PROBE.drop ? null : step;
}

/** Niveau inférieur, ou le même s'il n'y en a plus. */
export const levelBelow = (level: QualityLevel): QualityLevel => LEVELS[Math.max(0, LEVELS.indexOf(level) - 1)];

/**
 * Qualité automatique. Elle mesure la durée des images par périodes, baisse quand c'est lent, en visant tout de
 * suite le bon cran, et ne remonte qu'après un long moment fluide, de plus en plus long à chaque échec.
 */
export class AutoQuality {
  level: QualityLevel;
  /** Rang dans les crans du niveau. */
  step = 0;
  /** Tous les crans sont pris et c'est encore lent : le prochain décor prendra le niveau inférieur. */
  drop = false;
  /** Baisser ne sert à rien ici : écran limité à 30 images, ou processeur trop lent. */
  settled = false;

  readonly setting: QualitySetting;
  private readonly auto: boolean;
  /** On cherche à suivre un écran rapide. Pas sur un écran tactile (la batterie compte), ni si baisser n'y change rien. */
  private chase: boolean;
  private time = 0;
  private frames = 0;
  private quiet: number = AUTO.settle;
  private slow = 0;
  private good = 0;
  private wanted: number = AUTO.goodWindows;
  private rose = false;
  /** Cadence de l'écran : la meilleure tenue jusqu'ici. */
  private screen = 60;
  /** Durée moyenne d'une image avant chaque baisse sans effet, la plus ancienne d'abord. */
  private before = 0;
  private futile = 0;
  private origin = 0;
  /** Part de la durée que la dernière baisse devait faire gagner. */
  private promise = 0;

  constructor(setting: QualitySetting, guess: QualityLevel, step = 0, handheld = false) {
    this.setting = setting;
    this.auto = setting === 'auto';
    this.chase = !handheld;
    this.level = setting === 'auto' ? guess : setting;
    if (this.auto) this.step = step;
  }

  /**
   * Entre deux décors : les premières images ne comptent pas, et c'est le seul moment où le niveau change,
   * car il faut recompiler les matériaux. Renvoie `true` si le réglage vient de changer.
   */
  between(): boolean {
    this.quiet = AUTO.settle;
    this.time = this.frames = 0;
    if (!this.drop) return false;
    this.drop = false;
    this.level = levelBelow(this.level);
    this.step = AUTO.restart;
    this.before = this.futile = 0;
    return true;
  }

  /** Écran rapide : quelques crans de résolution contre des images en plus, jamais davantage. */
  private fast(steps: number): boolean {
    return this.chase && this.screen > AUTO.fast.from && this.step < steps;
  }

  /** À chaque image dessinée. Renvoie `true` si le réglage vient de changer. */
  frame(elapsed: number): boolean {
    if (!this.auto || this.settled || this.drop || elapsed <= 0 || elapsed > AUTO.ignore) return false;
    if (this.quiet > 0) {
      this.quiet -= elapsed;
      return false;
    }
    this.time += elapsed;
    this.frames++;
    if (this.time < AUTO.window) return false;
    const mean = this.time / this.frames;
    this.time = this.frames = 0;
    const fps = 1 / mean;
    this.screen = Math.min(AUTO.fast.most, Math.max(this.screen, fps));
    const F = AUTO.fast;
    const fast = this.fast(F.steps);
    if (fps < (fast ? this.screen * F.share : AUTO.low)) {
      this.good = 0;
      this.slow++;
      return (this.slow >= AUTO.slowWindows || fps < AUTO.awful) && this.lower(mean, fast && fps >= AUTO.low);
    }
    this.slow = this.futile = 0;
    this.before = 0;
    // Remonter n'a de sens que si le cran supérieur ne sera pas aussitôt jugé trop lent.
    if (fps < (this.fast(F.steps + 1) ? this.screen * F.share : AUTO.high)) this.good = 0;
    else if (++this.good >= this.wanted) return this.raise();
    return false;
  }

  private changed(): true {
    this.slow = this.good = 0;
    this.quiet = AUTO.settle;
    return true;
  }

  /** `fast` : le jeu est déjà fluide, on cherche seulement à suivre un écran rapide. */
  private lower(mean: number, fast: boolean): boolean {
    // La remontée était de trop : on revient d'où l'on vient, et la prochaine attendra plus longtemps.
    const back = this.rose;
    if (back) this.wanted = Math.round(this.wanted * AUTO.patience);
    this.rose = false;
    if (this.before > 0 && mean > this.before * (1 - AUTO.gain)) this.futile += this.promise >= AUTO.promise ? 2 : 1;
    else {
      this.futile = 0;
      this.origin = this.step;
    }
    this.before = mean;
    if (this.futile >= (fast ? 1 : AUTO.futile)) {
      // Rien gagné : on rend au joueur ce qu'on lui a pris pour rien.
      this.step = this.origin;
      if (fast) this.chase = false;
      else this.settled = true;
      this.before = this.futile = 0;
      return this.changed();
    }
    const trims = trimsOf(this.level);
    const end = trims.length - 1;
    if (this.step === end) {
      this.drop = this.level !== 'low';
      this.settled = !this.drop;
      return false;
    }
    const from = this.step;
    const jump = back ? 1 : 1 / mean < AUTO.awful ? AUTO.bigJump : AUTO.jump;
    const fit = stepFor(this.level, from, mean, 1 / (fast ? this.screen : AUTO.aim));
    this.step = Math.max(from + 1, Math.min(fit, from + jump, fast ? AUTO.fast.steps : end));
    this.promise = 1 - trims[this.step].cost / trims[from].cost;
    return this.changed();
  }

  /** La carte graphique a lâché : niveau inférieur, au cran le plus léger. Il remontera s'il y a de la marge. */
  relieve(): boolean {
    if (!this.auto) return false;
    this.level = levelBelow(this.level);
    this.step = Math.max(this.level === 'low' ? this.step : 0, TRIMS.length - 1);
    this.drop = this.settled = this.rose = false;
    this.before = this.futile = 0;
    return this.changed();
  }

  private raise(): boolean {
    this.good = 0;
    if (this.step === 0) return false;
    this.step--;
    this.rose = true;
    return this.changed();
  }
}
