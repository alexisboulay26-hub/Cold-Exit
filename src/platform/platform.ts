import { PORTAL } from '../config/platform';
import type { Vault } from '../save/save';

export type PlatformId = 'local' | 'poki' | 'crazygames';

/** Où en est le joueur : palier sur le nombre de la route, et ce qui aide à comprendre un avis qu'il laisse. */
export interface Standing {
  level: number;
  last: number;
  facts: Readonly<Record<string, string | number>>;
}

/**
 * Portail qui héberge le jeu. Un adaptateur ne lève jamais d'erreur : un SDK absent, bloqué ou muet laisse
 * `ready` à faux et le jeu se joue sans lui. L'ordre des événements est l'affaire de `Session`.
 */
export interface Platform {
  readonly id: PlatformId;
  /** Le portail répond : on peut lui parler. */
  readonly ready: boolean;
  /** Une vidéo récompensée a de vraies chances d'être servie : sinon le bouton n'est pas montré. */
  readonly rewards: boolean;
  /** Le portail suit lui-même les changements d'onglet et de fenêtre. */
  readonly watchesFocus: boolean;
  /** Délai laissé au portail pour répondre avant d'ouvrir le jeu sans lui (s). */
  readonly patience: number;
  /** Le portail connaît la langue et l'appareil : un nouveau joueur conduit sans écran d'accueil. */
  readonly direct: boolean;
  /** Le portail demande le silence, quels que soient les réglages du joueur. */
  readonly muted: boolean;
  /** Langue et type d'appareil annoncés par le portail, ou `null` s'il ne dit rien. */
  readonly locale: string | null;
  readonly handheld: boolean | null;
  /** Appelé quand `muted` change. */
  onMute: () => void;
  /** Appelé quand le joueur se connecte à son compte en cours de jeu : sa partie peut être une autre. */
  onAccount: () => void;
  /** Ouvre le portail. La promesse aboutit toujours. */
  open(): Promise<void>;
  /** Stockage de la partie. Peut lever une erreur si le navigateur le bloque : la sauvegarde s'en occupe. */
  vault(): Vault;
  loaded(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  /** Exploit rare, à fêter sur la page du portail. */
  celebrate(): void;
  report(standing: Standing): void;
  /** Publicité entre deux fuites. `started` prévient qu'une vidéo s'affiche vraiment. Aboutit toujours. */
  intermission(started: () => void): Promise<void>;
  /** Vidéo demandée par le joueur. `true` seulement si elle est allée au bout. */
  reward(started: () => void): Promise<boolean>;
}

/** Appel à un SDK : une erreur de sa part ne touche jamais le jeu. */
export function attempt<T>(call: () => T, otherwise: T): T {
  try {
    return call();
  } catch {
    return otherwise;
  }
}

/** Charge le script officiel d'un portail. Seule requête externe du jeu. */
export const loadScript = (src: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('SDK bloqué'));
    document.head.append(s);
  });

/** Ce que tous les portails ont en commun, et le jeu autonome en entier. */
export abstract class BasePlatform implements Platform {
  abstract readonly id: PlatformId;
  ready = false;
  rewards = false;
  readonly watchesFocus: boolean = false;
  readonly patience: number = PORTAL.openWait;
  direct = false;
  muted = false;
  locale: string | null = null;
  handheld: boolean | null = null;
  onMute: () => void = () => undefined;
  onAccount: () => void = () => undefined;

  abstract open(): Promise<void>;

  vault(): Vault {
    return window.localStorage;
  }

  loaded(): void {}
  gameplayStart(): void {}
  gameplayStop(): void {}
  celebrate(): void {}
  report(_standing: Standing): void {}

  intermission(_started: () => void): Promise<void> {
    return Promise.resolve();
  }

  reward(_started: () => void): Promise<boolean> {
    return Promise.resolve(false);
  }
}
