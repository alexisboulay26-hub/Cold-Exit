import { BasePlatform } from './platform';

/** Jeu autonome : ni portail, ni publicité, ni requête externe. */
export class LocalPlatform extends BasePlatform {
  readonly id = 'local';

  open(): Promise<void> {
    this.ready = true;
    return Promise.resolve();
  }
}
