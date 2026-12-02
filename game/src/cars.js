// Cars: arcade physics with a real drift model, and seven AI rivals who
// follow their own racing lines, brake for corners and stay in the fight.

import {
  ROAD_HALF_WIDTH, START_INDEX, TRACK, nearestOnTrack, sampleAt,
  worstCurvatureAhead,
} from "./track.js";

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

// Eight distinct silhouettes and liveries so the field reads at a glance.
export const FIELD = [
  { name: "YOU", color: "#ffd23f", accent: "#1b1f3b", shape: "wedge", skill: 1.0 },
  { name: "VESK", color: "#ff4d6d", accent: "#ffffff", shape: "muscle", skill: 0.995 },
  { name: "MIRA", color: "#2ee6a8", accent: "#06392a", shape: "formula", skill: 0.990 },
  { name: "ORLO", color: "#4da3ff", accent: "#eaf4ff", shape: "buggy", skill: 0.985 },
  { name: "TAMSIN", color: "#b388ff", accent: "#2a1454", shape: "wedge", skill: 0.980 },
  { name: "KOBO", color: "#ff8a3d", accent: "#3d1c00", shape: "muscle", skill: 0.975 },
  { name: "IVY", color: "#f4f6ff", accent: "#ff4d6d", shape: "formula", skill: 0.970 },
  { name: "REN", color: "#37d0d6", accent: "#083a3d", shape: "buggy", skill: 0.965 },
];

export function makeCar(fieldIndex, gridSlot) {
  const spec = FIELD[fieldIndex];
  // Two-by-two staggered grid behind the start line.
  const row = Math.floor(gridSlot / 2);
  const col = gridSlot % 2;
  const back = 70 + row * 64;
  const lateral = col === 0 ? -42 : 42;
  const start = sampleAt(START_INDEX);
  const nx = -Math.sin(start.angle);
  const ny = Math.cos(start.angle);
  const x = start.x - Math.cos(start.angle) * back + nx * lateral;
  const y = start.y - Math.sin(start.angle) * back + ny * lateral;
  return {
    fieldIndex,
    name: spec.name,
    color: spec.color,
    accent: spec.accent,
    shape: spec.shape,
    skill: spec.skill,
    isPlayer: fieldIndex === 0,
    x, y,
    angle: start.angle,
    vx: 0, vy: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    boosting: false,
    nitro: fieldIndex === 0 ? 0.45 : 0,
    drifting: false,
    driftScore: 0,
    offTrack: false,
    trackIndex: START_INDEX - Math.round(back / (TRACK.length / 864)),
    lateral,
    progress: -back,
    lap: 1,
    lapStart: 0,
    lastLap: null,
    bestLap: null,
    finished: false,
    finishTime: null,
    // Each rival prefers a slightly different line through the corners.
    lineBias: (fieldIndex % 3 - 1) * 26 + (fieldIndex - 3.5) * 4,
    aggression: 0.85 + ((fieldIndex * 37) % 30) / 100,
  };
}

export function carSpeed(car) {
  return Math.hypot(car.vx, car.vy);
}

export function speedKmh(car) {
  return Math.round(carSpeed(car) * 0.62);
}

// One physics step. Grip splits velocity into forward and lateral parts;
// the handbrake kills lateral grip, which is what makes the drift readable.
export function stepCarPhysics(car, dt) {
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const sideX = -forwardY;
  const sideY = forwardX;
  let forwardSpeed = car.vx * forwardX + car.vy * forwardY;
  let sideSpeed = car.vx * sideX + car.vy * sideY;

  const topSpeed = car.boosting ? 560 : 430;
  const engine = car.boosting ? 430 : 300;
  if (car.throttle > 0 && forwardSpeed < topSpeed) {
    forwardSpeed += engine * car.throttle * dt * (1 - Math.max(0, forwardSpeed) / (topSpeed * 1.25));
  }
  if (car.brake > 0) {
    if (forwardSpeed > 12) forwardSpeed -= 520 * car.brake * dt;
    else forwardSpeed = Math.max(-130, forwardSpeed - 220 * car.brake * dt);
  }

  const speedRatio = Math.min(1, Math.abs(forwardSpeed) / 300);
  const turnRate = 2.55 * (0.35 + 0.65 * speedRatio) * Math.sign(forwardSpeed || 1);
  car.angle += car.steer * turnRate * dt * (car.handbrake ? 1.35 : 1);

  const grip = car.handbrake ? 1.6 : car.offTrack ? 4.2 : 9.5;
  sideSpeed *= Math.exp(-grip * dt);
  car.drifting = Math.abs(sideSpeed) > 85 && Math.abs(forwardSpeed) > 120;

  const drag = car.offTrack ? 0.85 : 0.16;
  forwardSpeed *= Math.exp(-drag * dt);
  if (car.throttle === 0 && car.brake === 0) forwardSpeed *= Math.exp(-0.35 * dt);

  const newForwardX = Math.cos(car.angle);
  const newForwardY = Math.sin(car.angle);
  car.vx = newForwardX * forwardSpeed - newForwardY * sideSpeed;
  car.vy = newForwardY * forwardSpeed + newForwardX * sideSpeed;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  return { forwardSpeed, sideSpeed };
}

// Keep cars on the circuit: past the kerb the gravel slows you, and the
// barrier at the edge scrapes you back with sparks (reported to render).
export function applyTrackLimits(car) {
  const near = nearestOnTrack(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.lateral = near.lateral;
  car.offTrack = Math.abs(near.lateral) > ROAD_HALF_WIDTH;
  let scraped = false;
  const barrier = ROAD_HALF_WIDTH + 58;
  if (Math.abs(near.lateral) > barrier) {
    const s = near.sample;
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    const clamped = Math.sign(near.lateral) * barrier;
    car.x = s.x + nx * clamped + Math.cos(s.angle) * ((car.x - s.x) * Math.cos(s.angle) + (car.y - s.y) * Math.sin(s.angle));
    car.y = s.y + ny * clamped + Math.sin(s.angle) * ((car.x - s.x) * Math.cos(s.angle) + (car.y - s.y) * Math.sin(s.angle));
    car.vx *= 0.55;
    car.vy *= 0.55;
    scraped = true;
  }
  return { near, scraped };
}

// AI driver: aim at a point up the racing line, brake by the worst curvature
// ahead, and lift when a rival is right in front. Rubber-banding is gentle:
// leaders ease off a touch, trailers find a little extra, so the field stays
// close for the whole race without ever teleporting.
export function driveAiCar(car, dt, playerProgress, allCars) {
  const speed = carSpeed(car);
  const lookAhead = 26 + speed * 0.16;
  const targetIndex = car.trackIndex + lookAhead / (TRACK.length / 864);
  const targetSample = sampleAt(targetIndex);
  const nx = -Math.sin(targetSample.angle);
  const ny = Math.cos(targetSample.angle);
  const tx = targetSample.x + nx * car.lineBias;
  const ty = targetSample.y + ny * car.lineBias;
  let desired = Math.atan2(ty - car.y, tx - car.x) - car.angle;
  while (desired > Math.PI) desired -= Math.PI * 2;
  while (desired < -Math.PI) desired += Math.PI * 2;
  car.steer = Math.max(-1, Math.min(1, desired * 2.4));

  const curvature = worstCurvatureAhead(car.trackIndex, 90);
  let targetSpeed = 430 * car.skill * (1 - Math.min(0.62, curvature * 1.15));
  const gap = playerProgress - car.progress;
  if (gap > 380) targetSpeed *= 1.06;
  else if (gap < -380) targetSpeed *= 0.95;

  // Don't drive through the car ahead: brake, and swing to the open side.
  for (const other of allCars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (ahead > 0 && ahead < 78 && Math.abs(side) < 30) {
      targetSpeed = Math.min(targetSpeed, carSpeed(other) * 0.98);
      car.steer += side > 0 ? -0.45 : 0.45;
    }
  }

  if (speed < targetSpeed - 8) {
    car.throttle = 1;
    car.brake = 0;
  } else if (speed > targetSpeed + 26) {
    car.throttle = 0;
    car.brake = Math.min(1, (speed - targetSpeed) / 130);
  } else {
    car.throttle = 0.35;
    car.brake = 0;
  }
  car.handbrake = curvature > 0.42 && speed > 250 && car.aggression > 1.0;
  car.boosting = false;
}

// Soft body contact: overlapping cars push apart and scrub speed.
export function resolveCarContacts(cars, onScrape) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = 40;
      if (dist > 0.01 && dist < minDist) {
        const push = (minDist - dist) / 2;
        const ux = dx / dist;
        const uy = dy / dist;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        const closing = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
        if (closing > 30) {
          a.vx -= ux * closing * 0.32;
          a.vy -= uy * closing * 0.32;
          b.vx += ux * closing * 0.32;
          b.vy += uy * closing * 0.32;
          if (onScrape) onScrape((a.x + b.x) / 2, (a.y + b.y) / 2, closing);
        }
      }
    }
  }
}
