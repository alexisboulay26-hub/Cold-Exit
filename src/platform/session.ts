import { ADS, PORTAL } from '../config/platform';
import type { Platform, Standing } from './platform';

/** `asked` : demande en cours, rien à l'écran. `showing` : une vidéo est affichée. */
export type AdStage = 'none' | 'asked' | 'showing';

const seconds = (s: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, s * 1000));

/**
 * Conversation avec le portail. Le jeu dit ce qui se passe ; cette machine à états en tire des événements jamais
 * envoyés deux fois de suite, jamais pendant une publicité, et rattrape son retard si le portail répond tard.
 */
export class Session {
  /** Le jeu doit se figer et se taire, ou reprendre. */
  onAd: (stage: AdStage) => void = () => undefined;
  private readonly platform: Platform;
  private stage: AdStage = 'none';
  /** Ce qui se passe dans le jeu, puis ce que le portail en sait. */
  private playing = false;
  private told = false;
  private standing: Standing | null = null;
  private finished = false;
  private finishedTold = false;
  private away = false;
  /** Une demande de vidéo n'a pas encore reçu sa réponse, même tardive. */
  private pending = false;
  /** Une vidéo a déjà été vue avant ce départ : pas de seconde publicité. */
  private watched = false;
  private rest = 0;

  constructor(platform: Platform) {
    this.platform = platform;
  }

  /** À appeler dès que le portail a répondu, même en retard. */
  opened(): void {
    this.sync();
  }

  finishLoading(): void {
    this.finished = true;
    this.sync();
  }

  /** Première action du joueur au volant. */
  play(): void {
    if (this.playing) return;
    this.playing = true;
    this.sync();
  }

  /** Pause, menu, dernière scène, résultat. */
  halt(): void {
    if (!this.playing) return;
    this.playing = false;
    this.sync();
  }

  get active(): boolean {
    return this.playing;
  }

  /** Le joueur a quitté la fenêtre, ou y revient. */
  leave(away: boolean): void {
    this.away = away;
    this.sync();
  }

  celebrate(): void {
    if (this.platform.ready && this.stage === 'none') this.platform.celebrate();
  }

  /** Où en est le joueur, pour le portail qui suit son avancement. */
  report(standing: Standing): void {
    this.standing = standing;
    this.sync();
  }

  /** Met le portail au courant de ce qu'il ne sait pas encore. */
  private sync(): void {
    const { platform } = this;
    if (!platform.ready || this.stage !== 'none') return;
    if (this.finished && !this.finishedTold) {
      this.finishedTold = true;
      platform.loaded();
    }
    if (this.standing) {
      platform.report(this.standing);
      this.standing = null;
    }
    if (this.away && platform.watchesFocus) return;
    if (this.playing === this.told) return;
    this.told = this.playing;
    if (this.playing) platform.gameplayStart();
    else platform.gameplayStop();
  }

  // --- publicité ----------------------------------------------------------------------

  /** Une publicité peut-elle passer avant ce départ ? Jamais avant les premières réussites, jamais après une vidéo choisie. */
  intermissionDue(won: number): boolean {
    return this.platform.ready && !this.pending && !this.watched && !this.playing && won >= ADS.firstWin;
  }

  /** Publicité entre deux fuites. Aboutit toujours : le jeu reprend, avec ou sans elle. */
  async intermission(): Promise<void> {
    await this.show((started) => this.platform.intermission(started).then(() => true));
  }

  /** Un départ efface la vidéo vue avant lui. */
  departed(): void {
    this.watched = false;
  }

  /** Nouveau résultat affiché : la vidéo facultative peut-elle être proposée ? */
  offer(won: number): boolean {
    if (this.rest > 0) {
      this.rest--;
      return false;
    }
    return won >= ADS.firstReward && this.platform.ready && this.platform.rewards && !this.pending;
  }

  /**
   * Vidéo demandée par le joueur. `granted` est appelé une fois, et seulement si elle est allée au bout,
   * même si le portail a tardé. La promesse dit si la récompense est acquise au moment où le jeu reprend.
   */
  reward(granted: () => void): Promise<boolean> {
    return this.show(
      (started) => this.platform.reward(started),
      () => {
        this.watched = true;
        this.rest = ADS.rewardRest;
        granted();
      },
    );
  }

  private async show(ask: (started: () => void) => Promise<boolean>, completed?: () => void): Promise<boolean> {
    if (!this.platform.ready || this.pending || this.stage !== 'none') return false;
    this.pending = true;
    this.enter('asked');
    let answered = false;
    let cap: Promise<void> | null = null;
    const video = ask(() => {
      if (answered) return;
      cap ??= seconds(PORTAL.adMax);
      this.enter('showing');
    })
      .catch(() => false)
      .then((done) => {
        answered = true;
        this.pending = false;
        if (done) completed?.();
        this.enter('none');
        return done;
      });
    const late = seconds(PORTAL.adWait).then(async () => {
      if (cap) await cap;
      if (!answered) this.enter('none');
      return false;
    });
    return Promise.race([video, late.then((r) => (answered ? video : r))]);
  }

  private enter(stage: AdStage): void {
    if (stage === this.stage) return;
    this.stage = stage;
    this.onAd(stage);
    this.sync();
  }
}
