import { POSTS } from '../config/targets';
import type { RoadGraph } from '../world/graph';
import { sample } from '../world/graph';
import type { StreetSpot } from './planning';
import { boardingTime, type Pose } from './run';

/** Trajet de l'équipe jusqu'à la voiture : points du trottoir, puis une portière par personne. */
export interface CrewPath {
  points: { x: number; y: number; z: number }[];
  length: number;
}

export interface CrewPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Faux avant d'arriver en vue et une fois monté. */
  visible: boolean;
  /** Distance parcourue (m) : rythme de la course. */
  stride: number;
  /** 0 : court, 1 : à la portière. */
  atDoor: number;
}

/**
 * Devant la cible, l'équipe sort par la porte. Ailleurs, elle arrive en courant sur le trottoir,
 * depuis l'arrière de la voiture : elle surgit derrière la caméra, jamais sous les yeux du joueur.
 */
export function crewPath(g: RoadGraph, spot: StreetSpot, pose: Pose, door: { x: number; y: number; z: number } | null): CrewPath {
  const p = sample();
  const { edge, heading } = spot;
  const walk = edge.half + Math.max(0.6, edge.sidewalk * 0.5);
  const forward = { x: Math.sin(pose.yaw), z: Math.cos(pose.yaw) };
  const right = { x: -forward.z, z: forward.x };
  const points: CrewPath['points'] = [];
  if (door) {
    points.push(door);
    // Un pas droit devant, puis en biais vers la voiture.
    points.push({ x: door.x - right.x * 1.6, y: door.y, z: door.z - right.z * 1.6 });
  } else {
    for (const back of [POSTS.runLength, POSTS.runLength * 0.5, 4]) {
      g.at(edge, spot.s - back * heading, p);
      const tx = p.tx * heading;
      const tz = p.tz * heading;
      points.push({ x: p.x - tz * walk, y: p.y, z: p.z + tx * walk });
    }
  }
  points.push({ x: pose.x + right.x * 1.3, y: pose.y, z: pose.z + right.z * 1.3 });
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return { points, length };
}

/** Où se trouve une personne de l'équipe quand il reste `waitLeft` secondes d'attente. */
export function crewAt(path: CrewPath, who: number, waitLeft: number, out: CrewPose): CrewPose {
  const left = waitLeft - boardingTime(who);
  // Le temps d'ouvrir la portière, puis la course en remontant le temps.
  const run = path.length - Math.max(0, left - POSTS.doorTime) * POSTS.runSpeed;
  out.visible = left > 0 && run > 0;
  out.stride = Math.max(0, run);
  out.atDoor = left < POSTS.doorTime ? 1 : 0;
  let d = out.stride;
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1];
    const b = path.points[i];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (d <= l || i === path.points.length - 1) {
      const t = Math.min(1, d / l);
      out.x = a.x + (b.x - a.x) * t;
      out.y = a.y + (b.y - a.y) * t;
      out.z = a.z + (b.z - a.z) * t;
      out.yaw = Math.atan2(b.x - a.x, b.z - a.z);
      break;
    }
    d -= l;
  }
  return out;
}
