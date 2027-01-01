import type { Game } from '../app/game';
import { LOOP } from '../config/loop';
import { Rng } from '../core/rng';
import { repair, type Progress } from '../gameplay/progress';
import { driverIntent } from '../input/intent';
import { Bot } from './bot';

/**
 * Crochets des tests navigateur (mode `e2e` et serveur de développement, jamais livrés). Ils avancent la
 * vraie simulation sans attendre l'affichage, trop lent sans carte graphique.
 */
export function installHooks(game: Game): void {
  const { engine } = game;
  const rolling = (seconds: number, drive: () => ReturnType<typeof driverIntent>): object => {
    const { run } = engine;
    if (!run) return { phase: 'none' };
    for (let i = 0; i < seconds / LOOP.step && !run.ended; i++) {
      engine.simulate(LOOP.step, drive());
      // L’affichage suit de loin en loin : c’est lui qui coûte cher sans carte graphique.
      if (i % 12 === 0) engine.follow(LOOP.step * 12, i * LOOP.step);
    }
    return { phase: run.phase, reason: run.reason, time: run.time };
  };
  Object.assign(window, {
    __ready: true,
    __game: {
      game,
      engine,
      get state() {
        return game.state;
      },
      /** Passe l'écran de langue d'une nouvelle partie, comme « Jouer ». */
      begin() {
        if (game.state === 'welcome') game.begin();
      },
      get run() {
        return engine.run;
      },
      /** Copie de la progression du joueur. */
      get progress() {
        return structuredClone(game.progress);
      },
      /** Change la progression et l'enregistre : pour essayer un écran sans rejouer tout le jeu. */
      patch(changes: Partial<Progress>) {
        Object.assign(game.progress, changes);
        game.save();
      },
      /** Le pilote automatique joue la fuite. */
      autopilot(seconds: number, skill = 0.95) {
        const { run } = engine;
        if (!run) return { phase: 'none' };
        const bot = new Bot(run, skill, new Rng('test'));
        return rolling(seconds, () => {
          bot.update(LOOP.step);
          return bot.intent;
        });
      },
      /** Rejoue la fuite au pilote automatique jusqu'à une réussite, en réparant la voiture et contre la police la plus calme. */
      win(attempts = 10, skill = 0.97) {
        for (let k = 0; k < attempts; k++) {
          if (engine.run?.ended) {
            game.conclude();
            repair(game.progress, true);
            game.progress.pressure = 0;
            game.drive();
          }
          const r = this.autopilot(300, skill) as { phase: string };
          if (r.phase === 'won') return { ...r, attempts: k + 1 };
        }
        return { phase: 'none' };
      },
      /** Le joueur roule quelques secondes, freine et attend la police. */
      surrender(seconds: number) {
        const intent = driverIntent();
        return rolling(seconds, () => {
          const go = (engine.run?.time ?? 0) < 2;
          intent.throttle = go ? 1 : 0;
          intent.handbrake = go ? 0 : 1;
          return intent;
        });
      },
    },
  });
}
