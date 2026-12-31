import { POKI_SCRIPT, PORTAL } from '../config/platform';
import { attempt, BasePlatform, loadScript } from './platform';

/** Partie du SDK Poki utilisée ici : https://sdk.poki.com/html5.html */
interface PokiSdk {
  init(): Promise<void>;
  gameLoadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  commercialBreak(onStart?: () => void): Promise<void>;
  rewardedBreak(onStart?: () => void): Promise<boolean>;
  movePill?(topPercent: number, topPx: number): void;
  getLanguage?(): string;
  getDeviceInfo?(): { category?: string };
}

declare global {
  interface Window {
    PokiSDK?: PokiSdk;
  }
}

export class PokiPlatform extends BasePlatform {
  readonly id = 'poki';
  private sdk: PokiSdk | null = null;

  async open(): Promise<void> {
    try {
      await loadScript(POKI_SCRIPT);
      const sdk = window.PokiSDK;
      if (!sdk) return;
      this.sdk = sdk;
      try {
        await sdk.init();
        this.rewards = true;
      } catch {
        // Poki demande de lancer le jeu même si son initialisation échoue : les vidéos, elles, ne viendront pas.
      }
      this.locale = attempt(() => sdk.getLanguage?.(), undefined) ?? null;
      // Poki impose les commandes à l'écran sur tablette : elle se présente parfois comme un ordinateur.
      const device = attempt(() => sdk.getDeviceInfo?.().category, undefined);
      this.handheld = device ? device !== 'desktop' : null;
      this.ready = true;
      attempt(() => sdk.movePill?.(PORTAL.pokiPill.percent, PORTAL.pokiPill.px), undefined);
    } catch {
      // Script bloqué : le jeu continue seul.
    }
  }

  override loaded(): void {
    attempt(() => this.sdk?.gameLoadingFinished(), undefined);
  }

  override gameplayStart(): void {
    attempt(() => this.sdk?.gameplayStart(), undefined);
  }

  override gameplayStop(): void {
    attempt(() => this.sdk?.gameplayStop(), undefined);
  }

  override async intermission(started: () => void): Promise<void> {
    try {
      await this.sdk?.commercialBreak(started);
    } catch {
      // Pas de publicité cette fois.
    }
  }

  override async reward(started: () => void): Promise<boolean> {
    try {
      return (await this.sdk?.rewardedBreak(started)) === true;
    } catch {
      return false;
    }
  }
}
