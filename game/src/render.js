// Rendering: dusk harbour world, the circuit with kerbs and a chequered
// start/finish, eight liveried cars, particles, and a HUD that stays off
// the road — lap counter, position, speedometer and a full-track minimap.

import {
  BOOST_PADS, CORNERS, KERB_WIDTH, ROAD_HALF_WIDTH, START_INDEX, TOTAL_LAPS,
  TRACK, WORLD, sampleAt,
} from "./track.js";
import { CAR_LENGTH, CAR_WIDTH, speedKmh } from "./cars.js";

export const VIEW = { width: 1280, height: 800 };

// Deterministic scenery placement so every load (and screenshot) matches.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const scenery = (() => {
  const rand = seededRandom(20261202);
  const trees = [];
  const containers = [];
  const lamps = [];
  for (let i = 0; i < 260; i++) {
    trees.push({ x: rand() * WORLD.width, y: rand() * WORLD.height, r: 13 + rand() * 22, tone: rand() });
  }
  const palette = ["#c75146", "#3d7ea6", "#d9a441", "#5b8c5a", "#7a5ea8", "#b8c4ce"];
  for (let i = 0; i < 46; i++) {
    containers.push({
      x: 120 + rand() * (WORLD.width - 240),
      y: 64 + rand() * 140,
      w: 74 + rand() * 50, h: 30,
      angle: (rand() - 0.5) * 0.24,
      color: palette[i % palette.length],
    });
  }
  for (let i = 0; i < TRACK.samples.length; i += 54) {
    const s = sampleAt(i);
    const side = (i / 54) % 2 === 0 ? 1 : -1;
    lamps.push({
      x: s.x - Math.sin(s.angle) * (ROAD_HALF_WIDTH + 44) * side,
      y: s.y + Math.cos(s.angle) * (ROAD_HALF_WIDTH + 44) * side,
    });
  }
  return { trees, containers, lamps };
})();

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function traceCentreline(ctx, offset) {
  ctx.beginPath();
  const samples = TRACK.samples;
  for (let i = 0; i <= samples.length; i += 3) {
    const s = samples[i % samples.length];
    const x = s.x - Math.sin(s.angle) * offset;
    const y = s.y + Math.cos(s.angle) * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawGroundAndHarbour(ctx, camera) {
  const gradient = ctx.createLinearGradient(0, camera.y - 500, 0, camera.y + 900);
  gradient.addColorStop(0, "#2c5d46");
  gradient.addColorStop(0.55, "#256048");
  gradient.addColorStop(1, "#1d4c3c");
  ctx.fillStyle = gradient;
  ctx.fillRect(camera.x - 720, camera.y - 520, 1440, 1040);

  // Mown stripes across the infield grass.
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = "#ffffff";
  for (let x = Math.floor((camera.x - 720) / 160) * 160; x < camera.x + 720; x += 320) {
    ctx.fillRect(x, camera.y - 520, 160, 1040);
  }
  ctx.restore();

  // The harbour basin along the south edge, with dusk reflections.
  const waterTop = WORLD.height - 250;
  const water = ctx.createLinearGradient(0, waterTop, 0, WORLD.height + 400);
  water.addColorStop(0, "#1d5f7a");
  water.addColorStop(1, "#123c5c");
  ctx.fillStyle = water;
  ctx.fillRect(camera.x - 720, waterTop, 1440, 700);
  ctx.save();
  ctx.strokeStyle = "rgba(160, 220, 255, 0.35)";
  ctx.lineWidth = 2;
  const rand = seededRandom(77);
  for (let i = 0; i < 90; i++) {
    const wx = rand() * WORLD.width;
    const wy = waterTop + 24 + rand() * 210;
    const len = 26 + rand() * 60;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.lineTo(wx + len, wy);
    ctx.stroke();
  }
  ctx.restore();
  // Quay edge between grass and water.
  ctx.fillStyle = "#8d99a6";
  ctx.fillRect(camera.x - 720, waterTop - 12, 1440, 14);
}

function drawScenery(ctx) {
  for (const box of scenery.containers) {
    ctx.save();
    ctx.translate(box.x, box.y);
    ctx.rotate(box.angle);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(-box.w / 2 + 5, -box.h / 2 + 6, box.w, box.h);
    ctx.fillStyle = box.color;
    ctx.fillRect(-box.w / 2, -box.h / 2, box.w, box.h);
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 2;
    for (let x = -box.w / 2 + 10; x < box.w / 2; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, -box.h / 2);
      ctx.lineTo(x, box.h / 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const tree of scenery.trees) {
    // Keep trees off the road surface.
    let onRoad = false;
    for (let i = 0; i < TRACK.samples.length; i += 18) {
      const s = TRACK.samples[i];
      const dx = tree.x - s.x;
      const dy = tree.y - s.y;
      if (dx * dx + dy * dy < (ROAD_HALF_WIDTH + 46) ** 2) { onRoad = true; break; }
    }
    if (onRoad || tree.y > WORLD.height - 270) continue;
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(tree.x + 6, tree.y + 8, tree.r, tree.r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tree.tone > 0.5 ? "#1e6b3f" : "#175c35";
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(140, 230, 170, 0.5)";
    ctx.beginPath();
    ctx.arc(tree.x - tree.r * 0.3, tree.y - tree.r * 0.3, tree.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRoad(ctx) {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // Gravel trap, then kerbs, then asphalt.
  traceCentreline(ctx, 0);
  ctx.strokeStyle = "#c9b18c";
  ctx.lineWidth = (ROAD_HALF_WIDTH + KERB_WIDTH + 34) * 2;
  ctx.stroke();
  traceCentreline(ctx, 0);
  ctx.strokeStyle = "#e8e8ee";
  ctx.lineWidth = (ROAD_HALF_WIDTH + KERB_WIDTH) * 2;
  ctx.stroke();
  // Red kerb blocks over the white base.
  ctx.strokeStyle = "#d63a3a";
  ctx.lineWidth = (ROAD_HALF_WIDTH + KERB_WIDTH) * 2;
  ctx.setLineDash([46, 46]);
  traceCentreline(ctx, 0);
  ctx.stroke();
  ctx.setLineDash([]);
  traceCentreline(ctx, 0);
  const asphalt = ctx.createLinearGradient(0, 0, 0, WORLD.height);
  asphalt.addColorStop(0, "#3a3f4a");
  asphalt.addColorStop(1, "#2e323c");
  ctx.strokeStyle = asphalt;
  ctx.lineWidth = ROAD_HALF_WIDTH * 2;
  ctx.stroke();
  // Edge lines and a dashed centre line.
  for (const side of [-1, 1]) {
    traceCentreline(ctx, side * (ROAD_HALF_WIDTH - 7));
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  traceCentreline(ctx, 0);
  ctx.strokeStyle = "rgba(255, 214, 90, 0.55)";
  ctx.lineWidth = 5;
  ctx.setLineDash([34, 42]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawBoostPads(ctx, time) {
  for (const pad of BOOST_PADS) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.65 + 0.35 * Math.sin(time * 6);
    ctx.fillStyle = `rgba(46, 230, 168, ${0.22 * pulse})`;
    ctx.fillRect(-46, -ROAD_HALF_WIDTH + 12, 92, (ROAD_HALF_WIDTH - 12) * 2);
    ctx.strokeStyle = `rgba(46, 230, 168, ${pulse})`;
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    for (const dx of [-26, 2, 30]) {
      ctx.beginPath();
      ctx.moveTo(dx - 16, -44);
      ctx.lineTo(dx + 14, 0);
      ctx.lineTo(dx - 16, 44);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawStartFinish(ctx) {
  const s = sampleAt(START_INDEX);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  // Chequered line across the full road width.
  const rows = 3;
  const cols = 12;
  const cellW = 16;
  const cellH = (ROAD_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? "#11131c" : "#f6f7fb";
      ctx.fillRect(-rows * cellW / 2 + r * cellW, -ROAD_HALF_WIDTH + c * cellH, cellW, cellH);
    }
  }
  // Gantry just past the line, so the chequers stay visible under it.
  ctx.translate(86, 0);
  ctx.fillStyle = "#232946";
  ctx.fillRect(-14, -ROAD_HALF_WIDTH - 66, 28, 66);
  ctx.fillRect(-14, ROAD_HALF_WIDTH, 28, 66);
  ctx.fillStyle = "#ffd23f";
  roundedRect(ctx, -26, -ROAD_HALF_WIDTH - 58, 52, (ROAD_HALF_WIDTH + 58) * 2, 10);
  ctx.fill();
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = "#1b1f3b";
  ctx.font = "900 34px 'Trebuchet MS', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("NEON APEX GP", 0, 2);
  ctx.restore();
  ctx.restore();
}

function drawLamps(ctx) {
  for (const lamp of scenery.lamps) {
    const glow = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, 90);
    glow.addColorStop(0, "rgba(255, 230, 160, 0.30)");
    glow.addColorStop(1, "rgba(255, 230, 160, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe9a8";
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCarBody(ctx, car) {
  const L = CAR_LENGTH;
  const W = CAR_WIDTH;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(4, 6, L * 0.55, W * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = "#14161d";
  for (const [wx, wy] of [[L * 0.32, -W * 0.52], [L * 0.32, W * 0.52], [-L * 0.34, -W * 0.54], [-L * 0.34, W * 0.54]]) {
    roundedRect(ctx, wx - 8, wy - 5, 16, 10, 3);
    ctx.fill();
  }
  // Body silhouette differs by shape class.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  if (car.shape === "wedge") {
    ctx.moveTo(L * 0.56, 0);
    ctx.lineTo(L * 0.18, -W * 0.5);
    ctx.lineTo(-L * 0.5, -W * 0.46);
    ctx.lineTo(-L * 0.5, W * 0.46);
    ctx.lineTo(L * 0.18, W * 0.5);
  } else if (car.shape === "muscle") {
    roundedRect(ctx, -L * 0.52, -W * 0.5, L * 1.04, W, 9);
  } else if (car.shape === "formula") {
    ctx.moveTo(L * 0.6, 0);
    ctx.lineTo(L * 0.05, -W * 0.3);
    ctx.lineTo(-L * 0.28, -W * 0.52);
    ctx.lineTo(-L * 0.52, -W * 0.52);
    ctx.lineTo(-L * 0.52, W * 0.52);
    ctx.lineTo(-L * 0.28, W * 0.52);
    ctx.lineTo(L * 0.05, W * 0.3);
  } else {
    roundedRect(ctx, -L * 0.48, -W * 0.56, L * 0.96, W * 1.12, 12);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(10,12,24,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Racing stripe and cockpit.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-L * 0.5, -4, L * 0.98, 8);
  ctx.fillStyle = "#182038";
  roundedRect(ctx, -L * 0.16, -W * 0.34, L * 0.34, W * 0.68, 7);
  ctx.fill();
  ctx.fillStyle = "rgba(170, 220, 255, 0.75)";
  roundedRect(ctx, L * 0.02, -W * 0.28, L * 0.13, W * 0.56, 5);
  ctx.fill();
  // Rear wing.
  ctx.fillStyle = car.accent;
  roundedRect(ctx, -L * 0.58, -W * 0.62, 9, W * 1.24, 3);
  ctx.fill();
  // Headlights.
  ctx.fillStyle = "#fff3b0";
  ctx.beginPath();
  ctx.arc(L * 0.5, -W * 0.3, 3.4, 0, Math.PI * 2);
  ctx.arc(L * 0.5, W * 0.3, 3.4, 0, Math.PI * 2);
  ctx.fill();
  // Number roundel.
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(-L * 0.3, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1b1f3b";
  ctx.font = "900 12px 'Trebuchet MS', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(car.fieldIndex + 1), -L * 0.3, 0.5);
  ctx.restore();

  // Name plate for rivals, marker arrow for the player.
  ctx.save();
  ctx.font = "700 13px 'Trebuchet MS', sans-serif";
  ctx.textAlign = "center";
  if (car.isPlayer) {
    ctx.fillStyle = "#ffd23f";
    ctx.beginPath();
    ctx.moveTo(car.x, car.y - 44);
    ctx.lineTo(car.x - 10, car.y - 60);
    ctx.lineTo(car.x + 10, car.y - 60);
    ctx.closePath();
    ctx.fill();
  } else {
    const w = ctx.measureText(car.name).width + 14;
    ctx.fillStyle = "rgba(13, 17, 38, 0.72)";
    roundedRect(ctx, car.x - w / 2, car.y - 52, w, 19, 6);
    ctx.fill();
    ctx.fillStyle = "#eef2ff";
    ctx.fillText(car.name, car.x, car.y - 38);
  }
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    if (p.kind === "smoke") {
      ctx.fillStyle = `rgba(225, 230, 240, ${0.20 * alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.35 - alpha * 0.55), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === "spark") {
      ctx.strokeStyle = `rgba(255, 190, 70, ${alpha})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      ctx.stroke();
    } else if (p.kind === "flame") {
      ctx.fillStyle = `rgba(80, 200, 255, ${0.8 * alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === "confetti") {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.fillRect(-5, -2.5, 10, 5);
      ctx.restore();
    }
  }
}

function drawSkidMarks(ctx, skids) {
  ctx.strokeStyle = "rgba(12, 13, 18, 0.5)";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  for (const seg of skids) {
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();
  }
}

function formatTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return "--:--.-";
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

function hudPanel(ctx, x, y, w, h) {
  ctx.fillStyle = "rgba(13, 17, 38, 0.78)";
  roundedRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = "rgba(150, 180, 255, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawMinimap(ctx, state) {
  const w = 300;
  const h = 208;
  const x = VIEW.width - w - 22;
  const y = 22;
  hudPanel(ctx, x, y, w, h);
  const scale = Math.min((w - 36) / WORLD.width, (h - 52) / WORLD.height);
  const ox = x + (w - WORLD.width * scale) / 2;
  const oy = y + 34 + (h - 52 - WORLD.height * scale) / 2;
  const toMap = (wx, wy) => [ox + wx * scale, oy + wy * scale];
  ctx.fillStyle = "#9fb4ff";
  ctx.font = "800 13px 'Trebuchet MS', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("HARBOR LOOP", x + 16, y + 22);
  ctx.fillStyle = "#ffd23f";
  ctx.textAlign = "right";
  ctx.fillText(state.cornerName.toUpperCase(), x + w - 16, y + 22);
  // Circuit ribbon.
  ctx.beginPath();
  TRACK.samples.forEach((s, i) => {
    const [mx, my] = toMap(s.x, s.y);
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  });
  ctx.closePath();
  ctx.strokeStyle = "#e8ecf7";
  ctx.lineWidth = 9;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.strokeStyle = "#39415c";
  ctx.lineWidth = 5;
  ctx.stroke();
  // Start/finish tick.
  const start = sampleAt(START_INDEX);
  const [sx, sy] = toMap(start.x, start.y);
  ctx.strokeStyle = "#ffd23f";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(sx - 7, sy - 7);
  ctx.lineTo(sx + 7, sy + 7);
  ctx.stroke();
  // Corner names at their spots on the map.
  ctx.font = "600 10px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "rgba(200, 214, 255, 0.85)";
  for (const corner of CORNERS) {
    const s = sampleAt(corner.fraction * TRACK.samples.length);
    const [cx, cy] = toMap(s.x, s.y);
    ctx.textAlign = cx > x + w / 2 ? "right" : "left";
    ctx.fillText(corner.name, cx + (cx > x + w / 2 ? -10 : 10), cy - 8);
  }
  for (const car of state.cars) {
    const [mx, my] = toMap(car.x, car.y);
    ctx.fillStyle = car.color;
    ctx.strokeStyle = car.isPlayer ? "#ffffff" : "rgba(0,0,0,0.6)";
    ctx.lineWidth = car.isPlayer ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.arc(mx, my, car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function drawSpeedometer(ctx, state) {
  const cx = VIEW.width - 132;
  const cy = VIEW.height - 118;
  const r = 92;
  hudPanel(ctx, cx - r - 14, cy - r - 14, (r + 14) * 2, (r + 14) * 2);
  const kmh = speedKmh(state.player);
  const ratio = Math.min(1, kmh / 300);
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 14, Math.PI * 0.78, Math.PI * 2.22);
  ctx.stroke();
  const arcColor = state.player.boosting ? "#37d0d6" : ratio > 0.82 ? "#ff4d6d" : "#ffd23f";
  ctx.strokeStyle = arcColor;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 14, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * ratio));
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 56px 'Trebuchet MS', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(String(kmh), cx, cy + 12);
  ctx.fillStyle = "#9fb4ff";
  ctx.font = "800 15px 'Trebuchet MS', sans-serif";
  ctx.fillText("km/h", cx, cy + 38);
  // Nitro meter under the dial.
  const barW = 150;
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  roundedRect(ctx, cx - barW / 2, cy + 54, barW, 13, 6);
  ctx.fill();
  ctx.fillStyle = state.player.boosting ? "#37d0d6" : "#2ee6a8";
  if (state.player.nitro > 0.01) {
    roundedRect(ctx, cx - barW / 2, cy + 54, barW * Math.min(1, state.player.nitro), 13, 6);
    ctx.fill();
  }
  ctx.fillStyle = "#cfe0ff";
  ctx.font = "800 11px 'Trebuchet MS', sans-serif";
  ctx.fillText("NITRO  [SHIFT]", cx, cy + 82);
}

function drawRaceHud(ctx, state) {
  // Lap + position, top left.
  hudPanel(ctx, 22, 22, 252, 104);
  ctx.textAlign = "left";
  ctx.fillStyle = "#9fb4ff";
  ctx.font = "800 14px 'Trebuchet MS', sans-serif";
  ctx.fillText("LAP", 42, 52);
  ctx.fillText("POSITION", 142, 52);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 44px 'Trebuchet MS', sans-serif";
  ctx.fillText(`${Math.min(state.player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 40, 98);
  ctx.fillStyle = "#ffd23f";
  ctx.fillText(`P${state.playerPosition}`, 140, 98);
  ctx.fillStyle = "#cfe0ff";
  ctx.font = "700 15px 'Trebuchet MS', sans-serif";
  ctx.fillText(`of ${state.cars.length}`, 214, 98);

  // Timing tower, left under the lap panel.
  hudPanel(ctx, 22, 140, 252, 238);
  ctx.fillStyle = "#9fb4ff";
  ctx.font = "800 13px 'Trebuchet MS', sans-serif";
  ctx.fillText("RACE ORDER", 42, 166);
  ctx.font = "700 16px 'Trebuchet MS', sans-serif";
  state.standings.forEach((car, i) => {
    const y = 194 + i * 23;
    if (car.isPlayer) {
      ctx.fillStyle = "rgba(255, 210, 63, 0.20)";
      roundedRect(ctx, 34, y - 16, 228, 21, 6);
      ctx.fill();
    }
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(52, y - 5, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = car.isPlayer ? "#ffd23f" : "#eef2ff";
    ctx.fillText(`${i + 1}. ${car.name}`, 68, y);
    ctx.textAlign = "right";
    ctx.fillStyle = "#9fb4ff";
    const gap = car.isPlayer ? formatTime(state.raceTime) :
      car.finished ? "FIN" : `+${Math.max(0, (state.standings[0].progress - car.progress) / 380).toFixed(1)}s`;
    ctx.fillText(gap, 254, y);
    ctx.textAlign = "left";
  });

  // Clock + lap times, bottom left.
  hudPanel(ctx, 22, VIEW.height - 118, 252, 96);
  ctx.fillStyle = "#9fb4ff";
  ctx.font = "800 13px 'Trebuchet MS', sans-serif";
  ctx.fillText("TIME", 42, VIEW.height - 88);
  ctx.fillText("BEST LAP", 150, VIEW.height - 88);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 30px 'Trebuchet MS', sans-serif";
  ctx.fillText(formatTime(state.raceTime), 40, VIEW.height - 52);
  ctx.fillStyle = "#2ee6a8";
  ctx.fillText(formatTime(state.player.bestLap), 148, VIEW.height - 52);

  drawMinimap(ctx, state);
  drawSpeedometer(ctx, state);

  if (state.message) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.message.ttl);
    ctx.font = "900 54px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "rgba(10, 13, 32, 0.85)";
    ctx.strokeText(state.message.text, VIEW.width / 2, 150);
    ctx.fillStyle = state.message.color || "#ffd23f";
    ctx.fillText(state.message.text, VIEW.width / 2, 150);
    ctx.restore();
  }
  if (state.wrongWay) {
    ctx.font = "900 34px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ff4d6d";
    ctx.fillText("WRONG WAY!", VIEW.width / 2, 208);
  }
  if (state.player.drifting) {
    ctx.font = "900 26px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#2ee6a8";
    ctx.fillText(`DRIFT +${Math.floor(state.player.driftScore)}`, VIEW.width / 2, VIEW.height - 42);
  }
}

function drawTitleOverlay(ctx, state) {
  ctx.fillStyle = "rgba(8, 11, 30, 0.55)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd23f";
  ctx.font = "900 92px 'Trebuchet MS', sans-serif";
  ctx.fillText("NEON APEX", VIEW.width / 2, 196);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 34px 'Trebuchet MS', sans-serif";
  ctx.fillText("HARBOR LOOP GRAND PRIX", VIEW.width / 2, 248);
  ctx.fillStyle = "#cfe0ff";
  ctx.font = "600 21px 'Trebuchet MS', sans-serif";
  ctx.fillText("3 laps · 8 cars · drift to charge nitro · boost pads on the fast line", VIEW.width / 2, 292);
  // Controls card.
  hudPanel(ctx, VIEW.width / 2 - 330, 330, 660, 196);
  ctx.font = "700 21px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "#eef2ff";
  const lines = [
    "W A S D / arrows — drive        SPACE — handbrake drift",
    "SHIFT — nitro boost        hold mouse — steer to pointer",
    "Brake early for the Lighthouse Hairpin. Kerbs are fast,",
    "gravel is slow, and the barrier bites. R restarts, M mutes.",
  ];
  lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, 382 + i * 38));
  // Start button (also clickable).
  const hover = state.pointerInStartButton;
  ctx.fillStyle = hover ? "#ffe066" : "#ffd23f";
  roundedRect(ctx, VIEW.width / 2 - 170, 566, 340, 74, 16);
  ctx.fill();
  ctx.fillStyle = "#1b1f3b";
  ctx.font = "900 32px 'Trebuchet MS', sans-serif";
  ctx.fillText("START RACE", VIEW.width / 2, 614);
  ctx.fillStyle = "#9fb4ff";
  ctx.font = "600 17px 'Trebuchet MS', sans-serif";
  ctx.fillText("or press ENTER", VIEW.width / 2, 678);
}

function drawCountdown(ctx, state) {
  const lit = state.countdownLights;
  const cx = VIEW.width / 2;
  const cy = 150;
  hudPanel(ctx, cx - 170, cy - 74, 340, 148);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = lit > i ? "#ff4d6d" : "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.arc(cx - 92 + i * 92, cy - 22, 34, 0, Math.PI * 2);
    ctx.fill();
    if (lit > i) {
      ctx.fillStyle = "rgba(255,120,140,0.35)";
      ctx.beginPath();
      ctx.arc(cx - 92 + i * 92, cy - 22, 48, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 30px 'Trebuchet MS', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(lit >= 3 ? "GO!" : "READY…", cx, cy + 56);
}

function drawResultsOverlay(ctx, state) {
  ctx.fillStyle = "rgba(8, 11, 30, 0.62)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 620;
  const h = 560;
  const x = VIEW.width / 2 - w / 2;
  const y = 96;
  hudPanel(ctx, x, y, w, h);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd23f";
  ctx.font = "900 54px 'Trebuchet MS', sans-serif";
  ctx.fillText("🏁 FINISH", VIEW.width / 2, y + 76);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 27px 'Trebuchet MS', sans-serif";
  const place = state.playerPosition;
  const verdict = place === 1 ? "You win the Harbor Loop GP!" :
    place <= 3 ? `Podium finish — P${place}!` : `You finished P${place} of ${state.cars.length}`;
  ctx.fillText(verdict, VIEW.width / 2, y + 122);
  ctx.font = "700 21px 'Trebuchet MS', sans-serif";
  state.standings.forEach((car, i) => {
    const rowY = y + 176 + i * 40;
    if (car.isPlayer) {
      ctx.fillStyle = "rgba(255, 210, 63, 0.20)";
      roundedRect(ctx, x + 42, rowY - 27, w - 84, 36, 9);
      ctx.fill();
    }
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(x + 84, rowY - 7, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = "left";
    ctx.fillStyle = car.isPlayer ? "#ffd23f" : "#eef2ff";
    ctx.fillText(`${i + 1}.  ${car.name}`, x + 108, rowY);
    ctx.textAlign = "right";
    ctx.fillStyle = "#9fb4ff";
    ctx.fillText(car.finishTime != null ? formatTime(car.finishTime) :
      `+${Math.max(0, (state.standings[0].progress - car.progress) / 380).toFixed(1)}s`, x + w - 66, rowY);
    ctx.textAlign = "center";
  });
  ctx.fillStyle = "#2ee6a8";
  ctx.font = "800 22px 'Trebuchet MS', sans-serif";
  ctx.fillText(`Your best lap ${formatTime(state.player.bestLap)} · drift score ${Math.floor(state.player.driftScore)}`,
    VIEW.width / 2, y + h - 78);
  ctx.fillStyle = "#ffd23f";
  roundedRect(ctx, VIEW.width / 2 - 170, y + h - 62, 340, 48, 13);
  ctx.fill();
  ctx.fillStyle = "#1b1f3b";
  ctx.font = "900 24px 'Trebuchet MS', sans-serif";
  ctx.fillText("RACE AGAIN (R)", VIEW.width / 2, y + h - 30);
}

// Full frame: world under a follow camera, then screen-space HUD/overlays.
export function drawScene(ctx, state) {
  const camera = state.camera;
  ctx.save();
  // Speed lines at the frame edge sell velocity without hiding the road.
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  drawGroundAndHarbour(ctx, camera);
  drawScenery(ctx);
  drawRoad(ctx);
  drawSkidMarks(ctx, state.skids);
  drawBoostPads(ctx, state.time);
  drawStartFinish(ctx);
  drawLamps(ctx);
  drawParticles(ctx, state.particles);
  const sorted = [...state.cars].sort((a, b) => a.y - b.y);
  for (const car of sorted) drawCarBody(ctx, car);
  ctx.restore();

  // Dusk vignette.
  const vignette = ctx.createRadialGradient(
    VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42,
    VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.95);
  vignette.addColorStop(0, "rgba(10, 12, 40, 0)");
  vignette.addColorStop(1, "rgba(10, 12, 40, 0.42)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  if (state.phase === "title") {
    drawRaceHud(ctx, state);
    drawTitleOverlay(ctx, state);
  } else if (state.phase === "countdown") {
    drawRaceHud(ctx, state);
    drawCountdown(ctx, state);
  } else if (state.phase === "finished") {
    drawRaceHud(ctx, state);
    drawResultsOverlay(ctx, state);
  } else {
    drawRaceHud(ctx, state);
  }
}
