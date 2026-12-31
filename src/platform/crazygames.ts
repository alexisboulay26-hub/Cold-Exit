import { CRAZYGAMES_SCRIPT } from '../config/platform';
import { SAVE, type Vault } from '../save/save';
import { attempt, BasePlatform, loadScript } from './platform';

interface AdCallbacks {
  adStarted(): void;
  adFinished(): void;
  adError(error?: { code?: string }): void;
}

interface GameSettings {
  muteAudio?: boolean;
}

/** Partie du SDK CrazyGames v3 utilisée ici : https://docs.crazygames.com/sdk/intro/ */
interface CrazySdk {
  init(): Promise<void>;
  /** `disabled` ailleurs que sur le site : lire un module lève alors une erreur. */
  environment: 'crazygames' | 'local' | 'disabled' | 'uninitialized';
  ad: { requestAd(type: 'midgame' | 'rewarded', callbacks: AdCallbacks): void };
  game: {
    settings?: GameSettings;
    addSettingsChangeListener?(listener: (s: GameSettings) => void): void;
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
    happytime(): void;
  };
  data: Vault;
  user: { systemInfo?: { locale?: string; device?: { type?: string } } };
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazySdk };
  }
}

/** Refus qui valent pour toute la session : lancement « Basic », bloqueur de publicité. */
const NO_ADS = new Set(['adsDisabled', 'adblock']);

export class CrazyGamesPlatform extends BasePlatform {
  readonly id = 'crazygames';
  override readonly watchesFocus = true;
  private sdk: CrazySdk | null = null;
  /** Le module de sauvegarde n'existe que s'il a été choisi à l'envoi du jeu. */
  private cloud = false;

  async open(): Promise<void> {
    try {
      await loadScript(CRAZYGAMES_SCRIPT);
      const sdk = window.CrazyGames?.SDK;
      if (!sdk) return;
      await sdk.init();
      if (sdk.environment === 'disabled') return;
      this.sdk = sdk;
      const info = attempt(() => sdk.user.systemInfo, undefined);
      this.locale = info?.locale ?? null;
      const type = info?.device?.type;
      this.handheld = type ? type !== 'desktop' : null;
      this.muted = attempt(() => sdk.game.settings?.muteAudio, false) === true;
      attempt(() => sdk.game.addSettingsChangeListener?.((s) => this.hush(s.muteAudio === true)), undefined);
      this.cloud = attempt(() => sdk.data.getItem(SAVE.key) !== undefined, false);
      attempt(() => sdk.game.loadingStart(), undefined);
      this.ready = true;
    } catch {
      // Script ou initialisation refusés : le jeu continue seul.
    }
  }

  private hush(on: boolean): void {
    if (on === this.muted) return;
    this.muted = on;
    this.onMute();
  }

  /** Le portail garde la partie et la suit d'un appareil à l'autre ; une copie locale sert les jours où il est bloqué. */
  override vault(): Vault {
    const { sdk } = this;
    if (!sdk || !this.cloud) return window.localStorage;
    return {
      getItem: (key) => sdk.data.getItem(key),
      setItem: (key, value) => {
        attempt(() => window.localStorage.setItem(key, value), undefined);
        sdk.data.setItem(key, value);
      },
    };
  }

  override loaded(): void {
    attempt(() => this.sdk?.game.loadingStop(), undefined);
  }

  override gameplayStart(): void {
    attempt(() => this.sdk?.game.gameplayStart(), undefined);
  }

  override gameplayStop(): void {
    attempt(() => this.sdk?.game.gameplayStop(), undefined);
  }

  override celebrate(): void {
    attempt(() => this.sdk?.game.happytime(), undefined);
  }

  /** `true` si la vidéo est allée au bout. Le premier refus dit aussi si les publicités existent dans cette session. */
  private request(type: 'midgame' | 'rewarded', started: () => void): Promise<boolean> {
    const { sdk } = this;
    if (!sdk) return Promise.resolve(false);
    return new Promise((resolve) => {
      try {
        sdk.ad.requestAd(type, {
          adStarted: started,
          adFinished: () => {
            this.rewards = true;
            resolve(true);
          },
          adError: (error) => {
            this.rewards = !NO_ADS.has(error?.code ?? 'adsDisabled');
            resolve(false);
          },
        });
      } catch {
        this.rewards = false;
        resolve(false);
      }
    });
  }

  override async intermission(started: () => void): Promise<void> {
    await this.request('midgame', started);
  }

  override reward(started: () => void): Promise<boolean> {
    return this.request('rewarded', started);
  }
}
