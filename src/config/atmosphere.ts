/** Ambiances : lumière principale, ciel, brume, exposition. Couleurs en sRGB (0xRRGGBB). */

export type TimeOfDay = 'day' | 'dusk' | 'night';

export interface Atmosphere {
  /** Lumière principale : soleil, ou lune la nuit. Azimut 0 = sud (+z), 90 = est (+x). */
  sun: { azimuth: number; elevation: number; color: number; intensity: number };
  sky: {
    zenith: number;
    horizon: number;
    /** Halo autour du soleil, ou lueur de la ville la nuit. */
    glow: number;
    glowStrength: number;
    ground: number;
    cloud: number;
    cloudAmount: number;
    stars: number;
    /** Luminosité générale du dôme. */
    level: number;
  };
  fog: { color: number; density: number };
  /** Intensité des reflets et de la lumière ambiante venus du ciel. */
  ambient: number;
  exposure: number;
  /** 0 en plein jour, 1 la nuit : lampadaires, fenêtres, enseignes. */
  night: number;
  /** Force de l'ombre portée. */
  shadow: number;
}

const DAY: Atmosphere = {
  sun: { azimuth: 142, elevation: 41, color: 0xfff0d8, intensity: 3.6 },
  sky: { zenith: 0x5f8bb0, horizon: 0xbfd0d6, glow: 0xfff1d6, glowStrength: 0.5, ground: 0x6d6a62, cloud: 0xf2efe8, cloudAmount: 0.42, stars: 0, level: 1 },
  fog: { color: 0xb6c6cc, density: 0.0011 },
  ambient: 0.85,
  exposure: 0.92,
  night: 0,
  shadow: 1,
};

const DUSK: Atmosphere = {
  sun: { azimuth: 236, elevation: 9, color: 0xff9a55, intensity: 2.6 },
  sky: { zenith: 0x2a3a5e, horizon: 0xd98a5c, glow: 0xffb066, glowStrength: 1.1, ground: 0x3a3230, cloud: 0xb97463, cloudAmount: 0.5, stars: 0.12, level: 0.72 },
  fog: { color: 0x9b6f5c, density: 0.0016 },
  ambient: 0.8,
  exposure: 1.06,
  night: 0.62,
  shadow: 0.95,
};

const NIGHT: Atmosphere = {
  sun: { azimuth: 205, elevation: 48, color: 0x9db8dd, intensity: 0.34 },
  sky: { zenith: 0x070c16, horizon: 0x1c2734, glow: 0x4a2f1c, glowStrength: 0.45, ground: 0x0b0d10, cloud: 0x1f2733, cloudAmount: 0.35, stars: 0.8, level: 1 },
  fog: { color: 0x151d27, density: 0.0023 },
  ambient: 1.25,
  exposure: 1.22,
  night: 1,
  shadow: 0.8,
};

/** Effet de la pluie sur chaque ambiance. */
const withRain = (a: Atmosphere): Atmosphere => {
  const night = a.night > 0.9;
  return {
    ...a,
    sun: { ...a.sun, intensity: a.sun.intensity * (night ? 0.55 : 0.22), color: night ? a.sun.color : 0xcfd8de },
    sky: {
      ...a.sky,
      zenith: night ? 0x0a0f16 : a.night > 0.3 ? 0x38404c : 0x6e7c86,
      horizon: night ? 0x1f2a35 : a.night > 0.3 ? 0x7d6f69 : 0xa3afb4,
      cloud: night ? 0x1a222c : 0x8c969c,
      cloudAmount: 0.95,
      glowStrength: a.sky.glowStrength * 0.35,
      stars: 0,
    },
    fog: { color: night ? 0x1a232d : a.night > 0.3 ? 0x6d655f : 0x98a4a9, density: a.fog.density * 1.9 },
    ambient: a.ambient * (night ? 1.05 : 1.15),
    exposure: a.exposure * (night ? 1.02 : 1.08),
    night: Math.max(a.night, 0.35),
    shadow: a.shadow * 0.45,
  };
};

const BASE: Record<TimeOfDay, Atmosphere> = { day: DAY, dusk: DUSK, night: NIGHT };

export const atmosphereFor = (time: TimeOfDay, rain: boolean): Atmosphere => (rain ? withRain(BASE[time]) : BASE[time]);
