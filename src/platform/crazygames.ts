import { CRAZYGAMES_SCRIPT, PORTAL } from '../config/platform';
import { SAVE, type Vault } from '../save/save';
import { attempt, BasePlatform, loadScript, type Standing } from './platform';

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
    reportGameCompletedPercentage(percentage: number): void;
    setGameContext(context: Record<string, unknown>): void;
  };
  data: Vault;
  user: {
    systemInfo?: { locale?: string; device?: { type?: string } };
    addAuthListener?(listener: (user?: object | null) => void): void;
  };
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
  override readonly patience = PORTAL.cloudWait;
  private sdk: CrazySdk | null = null;
  /** Le module de sauvegarde n'existe que s'il a été choisi à l'envoi du jeu. */
  private cloud = false;
  /** Ce qui se passe dans le jeu, ce que le portail en sait, et l'heure du dernier envoi de chaque événement (ms). */
  private playing = false;
  private told = false;
  private readonly sent = { start: -Infinity, stop: -Infinity };
  private waiting = false;
  private done = -1;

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
      attempt(() => sdk.user.addAuthListener?.((user) => user && this.onAccount()), undefined);
      attempt(() => sdk.game.loadingStart(), undefined);
      this.direct = true;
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

  /**
   * Le portail garde la partie et la suit d'un appareil à l'autre. Il demande qu'elle ne soit enregistrée que chez lui.
   * Quand un invité se connecte, il met celle du compte à la place, sans prévenir : si elle n'est plus celle que le jeu
   * connaît, rien n'est écrit par-dessus et le jeu doit la relire.
   */
  override vault(): Vault {
    const { sdk } = this;
    if (!sdk || !this.cloud) return window.localStorage;
    const known = new Map<string, string | null>();
    return {
      getItem: (key) => {
        const value = sdk.data.getItem(key);
        known.set(key, value);
        return value;
      },
      setItem: (key, value) => {
        if (known.has(key) && sdk.data.getItem(key) !== known.get(key)) return this.onAccount();
        sdk.data.setItem(key, value);
        known.set(key, value);
      },
    };
  }

  override loaded(): void {
    attempt(() => this.sdk?.game.loadingStop(), undefined);
  }

  override gameplayStart(): void {
    this.playing = true;
    this.tell();
  }

  override gameplayStop(): void {
    this.playing = false;
    this.tell();
  }

  /** Dit au portail si le joueur conduit. Trop tôt après le même événement, seul le dernier état part, un peu plus tard. */
  private tell(): void {
    if (this.waiting || this.playing === this.told) return;
    const event = this.playing ? 'start' : 'stop';
    const left = this.sent[event] + PORTAL.eventGap * 1000 - performance.now();
    if (left > 0) {
      this.waiting = true;
      setTimeout(() => {
        this.waiting = false;
        this.tell();
      }, left);
      return;
    }
    this.told = this.playing;
    this.sent[event] = performance.now();
    attempt(() => (event === 'start' ? this.sdk?.game.gameplayStart() : this.sdk?.game.gameplayStop()), undefined);
  }

  override celebrate(): void {
    attempt(() => this.sdk?.game.happytime(), undefined);
  }

  /** Avancement sur la route, de 0 à 100, et l'état de la partie, joint aux avis que les joueurs envoient. */
  override report({ level, last, facts }: Standing): void {
    const done = Math.min(100, Math.floor(((level - 1) / (last - 1)) * 100));
    attempt(() => this.sdk?.game.setGameContext({ level, ...facts }), undefined);
    if (done === this.done) return;
    this.done = done;
    attempt(() => this.sdk?.game.reportGameCompletedPercentage(done), undefined);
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
