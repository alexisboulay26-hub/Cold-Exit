import type { Platform } from './platform';

/** Adaptateur de ce build. Les deux autres ne sont pas livrés. */
export async function choosePlatform(): Promise<Platform> {
  if (__PLATFORM__ === 'poki') return new (await import('./poki')).PokiPlatform();
  if (__PLATFORM__ === 'crazygames') return new (await import('./crazygames')).CrazyGamesPlatform();
  return new (await import('./local')).LocalPlatform();
}
