import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADS, PORTAL } from '../../src/config/platform';
import { newProgress, doublePay, type Settlement } from '../../src/gameplay/progress';
import { CrazyGamesPlatform } from '../../src/platform/crazygames';
import { BasePlatform } from '../../src/platform/platform';
import { PokiPlatform } from '../../src/platform/poki';
import { Session, type AdStage } from '../../src/platform/session';

/** Portail d'essai : note les événements, et laisse le test décider de la fin des vidéos. */
class Recorder extends BasePlatform {
  readonly id = 'local';
  override readonly watchesFocus: boolean;
  readonly events: string[] = [];
  begin: () => void = () => undefined;
  end: (done: boolean) => void = () => undefined;

  constructor(watchesFocus = false) {
    super();
    this.watchesFocus = watchesFocus;
    this.ready = this.rewards = true;
  }

  open(): Promise<void> {
    return Promise.resolve();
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
  override reward(started: () => void): Promise<boolean> {
    this.events.push('video');
    this.begin = started;
    return new Promise((resolve) => (this.end = resolve));
  }
  override async intermission(started: () => void): Promise<void> {
    await this.reward(started);
  }
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

describe('événements envoyés au portail', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('n’envoie jamais deux fois de suite le même événement', () => {
    const p = new Recorder();
    const s = new Session(p);
    s.halt();
    s.finishLoading();
    s.finishLoading();
    for (const step of ['play', 'play', 'halt', 'halt', 'play', 'halt'] as const) s[step]();
    expect(p.events).toEqual(['loaded', 'start', 'stop', 'start', 'stop']);
  });

  it('résiste à n’importe quelle suite d’appels', () => {
    const p = new Recorder();
    const s = new Session(p);
    let seed = 7;
    const steps = [() => s.play(), () => s.halt(), () => s.leave(true), () => s.leave(false), () => s.finishLoading(), () => s.opened()];
    for (let i = 0; i < 2000; i++) steps[(seed = (seed * 48271) % 2147483647) % steps.length]();
    const play = p.events.filter((e) => e !== 'loaded');
    expect(play.length).toBeGreaterThan(200);
    expect(play[0]).toBe('start');
    for (let i = 1; i < play.length; i++) expect(play[i]).not.toBe(play[i - 1]);
    expect(p.events.filter((e) => e === 'loaded')).toHaveLength(1);
  });

  it('rattrape son retard quand le portail répond tard', () => {
    const p = new Recorder();
    p.ready = false;
    const s = new Session(p);
    s.finishLoading();
    s.play();
    expect(p.events).toEqual([]);
    p.ready = true;
    s.opened();
    expect(p.events).toEqual(['loaded', 'start']);
  });

  it('laisse le portail suivre lui-même la perte de fenêtre quand il le demande', () => {
    const p = new Recorder(true);
    const s = new Session(p);
    s.play();
    s.leave(true);
    s.halt();
    expect(p.events).toEqual(['start']);
    s.leave(false);
    expect(p.events).toEqual(['start', 'stop']);
    const q = new Recorder(false);
    const r = new Session(q);
    r.play();
    r.leave(true);
    r.halt();
    expect(q.events).toEqual(['start', 'stop']);
  });
});

describe('publicités', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const open = (): { p: Recorder; s: Session; stages: AdStage[] } => {
    const p = new Recorder();
    const s = new Session(p);
    const stages: AdStage[] = [];
    s.onAd = (stage) => stages.push(stage);
    return { p, s, stages };
  };

  it('n’envoie aucun événement pendant une vidéo, puis reprend', async () => {
    const { p, s, stages } = open();
    const done = s.intermission();
    p.begin();
    s.play();
    s.halt();
    s.play();
    expect(p.events).toEqual(['video']);
    p.end(true);
    await done;
    expect(p.events).toEqual(['video', 'start']);
    expect(stages).toEqual(['asked', 'showing', 'none']);
  });

  it('attend les premières réussites, et ne coupe jamais une fuite', () => {
    const { s } = open();
    expect(s.intermissionDue(ADS.firstWin - 1)).toBe(false);
    expect(s.intermissionDue(ADS.firstWin)).toBe(true);
    s.play();
    expect(s.intermissionDue(ADS.firstWin)).toBe(false);
  });

  it('récompense une seule fois, et seulement une vidéo finie', async () => {
    const { p, s } = open();
    const granted = vi.fn();
    const refused = s.reward(granted);
    p.begin();
    p.end(false);
    expect(await refused).toBe(false);
    expect(granted).not.toHaveBeenCalled();
    const accepted = s.reward(granted);
    // Second appui pendant la vidéo : refusé sans toucher au portail.
    expect(await s.reward(granted)).toBe(false);
    p.begin();
    p.end(true);
    expect(await accepted).toBe(true);
    expect(granted).toHaveBeenCalledTimes(1);
    expect(p.events).toEqual(['video', 'video']);
  });

  it('après une vidéo choisie : pas de publicité au départ suivant, et la vidéo se repose', async () => {
    const { p, s } = open();
    const won = ADS.firstReward;
    expect(s.offer(won - 1)).toBe(false);
    expect(s.offer(won)).toBe(true);
    const r = s.reward(() => undefined);
    p.end(true);
    await r;
    expect(s.intermissionDue(9)).toBe(false);
    s.departed();
    expect(s.intermissionDue(9)).toBe(true);
    for (let i = 0; i < ADS.rewardRest; i++) expect(s.offer(won)).toBe(false);
    expect(s.offer(won)).toBe(true);
  });

  it('rend la main si le portail ne répond pas, et fige à nouveau le jeu si la vidéo arrive en retard', async () => {
    const { p, s, stages } = open();
    const granted = vi.fn();
    const r = s.reward(granted);
    await vi.advanceTimersByTimeAsync(PORTAL.adWait * 1000 + 10);
    expect(await r).toBe(false);
    expect(stages).toEqual(['asked', 'none']);
    // Tant que la première demande court encore, rien d'autre n'est demandé.
    expect(s.intermissionDue(9)).toBe(false);
    p.begin();
    expect(stages.at(-1)).toBe('showing');
    p.end(true);
    await flush();
    expect(stages.at(-1)).toBe('none');
    expect(granted).toHaveBeenCalledTimes(1);
    expect(s.intermissionDue(9)).toBe(false);
    s.departed();
    expect(s.intermissionDue(9)).toBe(true);
  });

  it('une vidéo longue n’est pas coupée, une vidéo sans fin l’est', async () => {
    const { p, s, stages } = open();
    let over = false;
    void s.intermission().then(() => (over = true));
    p.begin();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(over).toBe(false);
    expect(stages.at(-1)).toBe('showing');
    await vi.advanceTimersByTimeAsync(PORTAL.adMax * 1000);
    expect(over).toBe(true);
    expect(stages.at(-1)).toBe('none');
  });

  it('un portail absent ne change rien au jeu', async () => {
    const { p, s, stages } = open();
    p.ready = false;
    expect(s.intermissionDue(9)).toBe(false);
    expect(s.offer(9)).toBe(false);
    await s.intermission();
    expect(await s.reward(() => undefined)).toBe(false);
    expect(stages).toEqual([]);
  });
});

/** Page minimale : le script du portail se charge, ou est bloqué. */
function page(load: 'ok' | 'blocked', globals: Record<string, unknown>): Map<string, string> {
  const store = new Map<string, string>();
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  vi.stubGlobal('window', { ...globals, localStorage });
  vi.stubGlobal('document', {
    createElement: () => ({}),
    head: { append: (s: { onload(): void; onerror(): void }) => queueMicrotask(() => (load === 'ok' ? s.onload() : s.onerror())) },
  });
  return store;
}

const thrower = new Proxy({}, {
  get: () => () => {
    throw new Error('module interdit');
  },
});

describe('adaptateurs', () => {
  afterEach(() => vi.unstubAllGlobals());

  for (const [name, make] of [['Poki', () => new PokiPlatform()], ['CrazyGames', () => new CrazyGamesPlatform()]] as const)
    it(`${name} : script bloqué, le jeu continue sans portail`, async () => {
      page('blocked', {});
      const p = make();
      await p.open();
      expect(p.ready).toBe(false);
      expect(p.rewards).toBe(false);
      for (const call of [p.loaded, p.gameplayStart, p.gameplayStop, p.celebrate]) expect(() => call.call(p)).not.toThrow();
      await p.intermission(() => undefined);
      expect(await p.reward(() => undefined)).toBe(false);
      p.vault().setItem('a', '1');
      expect(p.vault().getItem('a')).toBe('1');
    });

  const pokiSdk = (over: object = {}) => ({
    init: () => Promise.resolve(),
    movePill: vi.fn(),
    gameLoadingFinished: vi.fn(),
    gameplayStart: vi.fn(),
    gameplayStop: vi.fn(),
    commercialBreak: (f: () => void) => (f(), Promise.resolve()),
    rewardedBreak: (f: () => void) => (f(), Promise.resolve(true)),
    ...over,
  });

  it('Poki : initialisation refusée, le jeu parle au portail mais ne propose pas de vidéo', async () => {
    page('ok', { PokiSDK: pokiSdk({ init: () => Promise.reject(new Error('bloqueur')) }) });
    const p = new PokiPlatform();
    await p.open();
    expect(p.ready).toBe(true);
    expect(p.rewards).toBe(false);
  });

  it('Poki : seule une vidéo finie est récompensée', async () => {
    const sdk = pokiSdk({ getLanguage: () => 'fr', getDeviceInfo: () => ({ category: 'tablet' }) });
    page('ok', { PokiSDK: sdk });
    const p = new PokiPlatform();
    await p.open();
    expect(p).toMatchObject({ locale: 'fr', handheld: true });
    expect(sdk.movePill).toHaveBeenCalledWith(PORTAL.pokiPill.percent, PORTAL.pokiPill.px);
    const started = vi.fn();
    expect(await p.reward(started)).toBe(true);
    expect(started).toHaveBeenCalledTimes(1);
    sdk.rewardedBreak = () => Promise.resolve(false);
    expect(await p.reward(started)).toBe(false);
    sdk.rewardedBreak = () => Promise.reject(new Error('panne'));
    expect(await p.reward(started)).toBe(false);
    sdk.gameplayStart = thrower as never;
    expect(() => p.gameplayStart()).not.toThrow();
  });

  interface Callbacks {
    adStarted(): void;
    adFinished(): void;
    adError(e: { code: string }): void;
  }
  const crazySdk = (answer: (type: string, c: Callbacks) => void, over: object = {}) => {
    const cloud = new Map<string, string>();
    const listeners: ((s: object) => void)[] = [];
    return {
      cloud,
      listeners,
      init: () => Promise.resolve(),
      environment: 'crazygames',
      ad: { requestAd: answer },
      game: {
        settings: { muteAudio: false },
        addSettingsChangeListener: (f: (s: object) => void) => listeners.push(f),
        loadingStart: vi.fn(), loadingStop: vi.fn(), gameplayStart: vi.fn(), gameplayStop: vi.fn(), happytime: vi.fn(),
        reportGameCompletedPercentage: vi.fn(), setGameContext: vi.fn(),
      },
      data: { getItem: (k: string) => cloud.get(k) ?? null, setItem: (k: string, v: string) => void cloud.set(k, v) },
      user: { systemInfo: { locale: 'fr-CA', device: { type: 'tablet' } } },
      ...over,
    };
  };

  it('CrazyGames : lit la langue, l’appareil et le réglage du son', async () => {
    const sdk = crazySdk(() => undefined);
    const store = page('ok', { CrazyGames: { SDK: sdk } });
    const p = new CrazyGamesPlatform();
    p.onMute = vi.fn();
    await p.open();
    expect(p).toMatchObject({ ready: true, locale: 'fr-CA', handheld: true, muted: false });
    sdk.listeners[0]({ muteAudio: true });
    expect(p.muted).toBe(true);
    expect(p.onMute).toHaveBeenCalledTimes(1);
    // La partie va sur le compte du joueur, et nulle part ailleurs : le portail le demande.
    p.vault().setItem('partie', 'x');
    expect(sdk.cloud.get('partie')).toBe('x');
    expect(store.size).toBe(0);
  });

  it('CrazyGames : un nouveau joueur conduit sans écran d’accueil, sauf si le portail ne répond pas', async () => {
    page('ok', { CrazyGames: { SDK: crazySdk(() => undefined) } });
    const p = new CrazyGamesPlatform();
    expect(p.patience).toBeGreaterThan(PORTAL.openWait);
    await p.open();
    expect(p.direct).toBe(true);
    page('ok', { CrazyGames: { SDK: crazySdk(() => undefined, { environment: 'disabled' }) } });
    const q = new CrazyGamesPlatform();
    await q.open();
    expect(q.direct).toBe(false);
  });

  it('CrazyGames : espace les événements répétés d’une seconde, et le dernier état arrive toujours', async () => {
    vi.useFakeTimers();
    try {
      const events: string[] = [];
      const last: Record<string, number> = {};
      // Comme le vrai script : un événement répété en moins d'une seconde est ignoré.
      const log = (name: string) => () => {
        if (performance.now() - (last[name] ?? -Infinity) <= 1000) throw new Error(`${name} trop tôt`);
        last[name] = performance.now();
        events.push(name);
      };
      const sdk = crazySdk(() => undefined);
      Object.assign(sdk.game, { gameplayStart: log('start'), gameplayStop: log('stop') });
      page('ok', { CrazyGames: { SDK: sdk } });
      const p = new CrazyGamesPlatform();
      await p.open();
      p.gameplayStart();
      p.gameplayStop();
      p.gameplayStart();
      expect(events).toEqual(['start', 'stop']);
      vi.advanceTimersByTime(1200);
      expect(events).toEqual(['start', 'stop', 'start']);
      // Une hésitation qui revient au même état ne dit rien.
      p.gameplayStop();
      p.gameplayStart();
      p.gameplayStop();
      vi.advanceTimersByTime(5000);
      expect(events).toEqual(['start', 'stop', 'start', 'stop']);
      vi.advanceTimersByTime(5000);
      p.gameplayStart();
      expect(events.at(-1)).toBe('start');
    } finally {
      vi.useRealTimers();
    }
  });

  it('CrazyGames : annonce l’avancement quand il change, et prévient quand le joueur se connecte', async () => {
    const accounts: ((user: object | null) => void)[] = [];
    const sdk = crazySdk(() => undefined, { user: { systemInfo: { locale: 'en-US' }, addAuthListener: (f: (user: object | null) => void) => accounts.push(f) } });
    page('ok', { CrazyGames: { SDK: sdk } });
    const p = new CrazyGamesPlatform();
    p.onAccount = vi.fn();
    await p.open();
    for (const level of [1, 1, 26, 50, 63]) p.report({ level, last: 50, facts: { won: level } });
    expect(sdk.game.reportGameCompletedPercentage.mock.calls.flat()).toEqual([0, 51, 100]);
    expect(sdk.game.setGameContext).toHaveBeenLastCalledWith({ level: 63, won: 63 });
    accounts[0](null);
    expect(p.onAccount).not.toHaveBeenCalled();
    accounts[0]({ username: 'x' });
    expect(p.onAccount).toHaveBeenCalledTimes(1);
  });

  it('CrazyGames : la partie d’un invité n’écrase jamais celle du compte qu’il ouvre en cours de jeu', async () => {
    const sdk = crazySdk(() => undefined);
    page('ok', { CrazyGames: { SDK: sdk } });
    const p = new CrazyGamesPlatform();
    p.onAccount = vi.fn();
    await p.open();
    const vault = p.vault();
    expect(vault.getItem('partie')).toBeNull();
    vault.setItem('partie', 'invité 1');
    // Compte neuf : le portail y copie la partie de l'invité, qui continue.
    vault.setItem('partie', 'invité 2');
    expect(sdk.cloud.get('partie')).toBe('invité 2');
    expect(p.onAccount).not.toHaveBeenCalled();
    // Compte qui a déjà sa partie : le portail la met à la place, et le jeu doit la relire.
    sdk.cloud.set('partie', 'compte');
    vault.setItem('partie', 'invité 3');
    expect(sdk.cloud.get('partie')).toBe('compte');
    expect(p.onAccount).toHaveBeenCalledTimes(1);
    expect(p.vault().getItem('partie')).toBe('compte');
  });

  it('CrazyGames : lancement « Basic » sans publicité, aucun bouton récompensé', async () => {
    const sdk = crazySdk((_, c) => c.adError({ code: 'adsDisabled' }));
    page('ok', { CrazyGames: { SDK: sdk } });
    const p = new CrazyGamesPlatform();
    await p.open();
    expect(p.rewards).toBe(false);
    const started = vi.fn();
    await p.intermission(started);
    expect(started).not.toHaveBeenCalled();
    expect(p.rewards).toBe(false);
  });

  it('CrazyGames : la vidéo n’est proposée qu’une fois les publicités prouvées, et une erreur ne rapporte rien', async () => {
    let code = '';
    const sdk = crazySdk((_, c) => {
      if (code) return c.adError({ code });
      c.adStarted();
      c.adFinished();
    });
    page('ok', { CrazyGames: { SDK: sdk } });
    const p = new CrazyGamesPlatform();
    await p.open();
    expect(p.rewards).toBe(false);
    await p.intermission(() => undefined);
    expect(p.rewards).toBe(true);
    expect(await p.reward(() => undefined)).toBe(true);
    code = 'unfilled';
    expect(await p.reward(() => undefined)).toBe(false);
    expect(p.rewards).toBe(true);
    code = 'adblock';
    expect(await p.reward(() => undefined)).toBe(false);
    expect(p.rewards).toBe(false);
  });

  it('CrazyGames : hors du site, ou sans module de sauvegarde, le jeu garde le stockage du navigateur', async () => {
    const off = crazySdk(() => undefined, { environment: 'disabled', game: thrower, data: thrower, user: thrower });
    page('ok', { CrazyGames: { SDK: off } });
    const p = new CrazyGamesPlatform();
    await p.open();
    expect(p.ready).toBe(false);
    const partial = crazySdk(() => undefined, { data: { getItem: () => { throw new Error('non activé'); }, setItem: () => undefined } });
    const store = page('ok', { CrazyGames: { SDK: partial } });
    const q = new CrazyGamesPlatform();
    await q.open();
    expect(q.ready).toBe(true);
    q.vault().setItem('partie', 'y');
    expect(store.get('partie')).toBe('y');
  });
});

describe('gain doublé', () => {
  it('ne se double qu’une fois', () => {
    const p = newProgress();
    p.money = 1000;
    const s = { total: 700, doubled: false } as Settlement;
    expect(doublePay(p, s)).toBe(true);
    expect(doublePay(p, s)).toBe(false);
    expect(p.money).toBe(1700);
    expect(doublePay(p, { total: 0, doubled: false } as Settlement)).toBe(false);
  });
});
