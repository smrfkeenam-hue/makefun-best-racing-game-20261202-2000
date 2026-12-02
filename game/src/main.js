// NEON APEX — Harbor Loop GP. Race state, input, lap/position logic and
// the main loop. Eight cars, three laps, drift-charged nitro, boost pads.

import {
  BOOST_PADS, START_INDEX, TOTAL_LAPS, TRACK, cornerNameAt, pointAtProgress,
  sampleAt,
} from "./track.js";
import {
  FIELD, applyTrackLimits, carSpeed, driveAiCar, makeCar,
  resolveCarContacts, stepCarPhysics,
} from "./cars.js";
import { VIEW, drawScene } from "./render.js";
import {
  boostWhoosh, countdownBeep, ensureAudio, finishJingle, scrapeNoise,
  setEngineSound, silenceEngine, toggleMute,
} from "./audio.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const toast = document.getElementById("toast");
const params = new URLSearchParams(location.search);
const shotMode = params.get("shot");

const keys = new Set();
const pointer = { x: VIEW.width / 2, y: VIEW.height / 2, down: false };

function freshRace() {
  const cars = FIELD.map((_, i) => makeCar(i, i));
  return {
    phase: "title",
    time: 0,
    raceTime: 0,
    countdown: 0,
    countdownLights: 0,
    cars,
    player: cars[0],
    standings: [...cars],
    playerPosition: 8,
    particles: [],
    skids: [],
    message: null,
    wrongWay: false,
    cornerName: cornerNameAt(START_INDEX),
    camera: { x: cars[0].x, y: cars[0].y, zoom: 0.92 },
    pointerInStartButton: false,
    finishedCount: 0,
  };
}

let state = freshRace();

function showMessage(text, color = "#ffd23f", ttl = 1.6) {
  state.message = { text, color, ttl };
}

function spawnParticles(kind, x, y, count, spread = 160) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * spread;
    state.particles.push({
      kind, x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.5 + Math.random() * 0.7,
      maxLife: 1.2,
      size: 7 + Math.random() * 12,
      spin: Math.random() * Math.PI,
      color: ["#ffd23f", "#ff4d6d", "#2ee6a8", "#4da3ff"][i % 4],
    });
  }
}

function startCountdown() {
  ensureAudio();
  state = freshRace();
  state.phase = "countdown";
  state.countdown = 3.6;
  state.countdownLights = 0;
  showMessage("HARBOR LOOP GP", "#ffffff", 1.2);
}

function updateStandings() {
  state.standings = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  state.playerPosition = state.standings.indexOf(state.player) + 1;
}

// Progress is unwrapped distance along the centreline; crossing the start
// sample with a full lap of progress behind you completes the lap.
function updateProgress(car, previousIndex) {
  const n = TRACK.samples.length;
  let delta = car.trackIndex - previousIndex;
  if (delta > n / 2) delta -= n;
  if (delta < -n / 2) delta += n;
  car.progress += delta * (TRACK.length / n);
  const lapsDone = Math.floor(car.progress / TRACK.length);
  const newLap = lapsDone + 1;
  if (newLap > car.lap && state.phase === "racing") {
    const lapTime = state.raceTime - car.lapStart;
    car.lastLap = lapTime;
    if (car.bestLap == null || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lapStart = state.raceTime;
    car.lap = newLap;
    if (car.isPlayer && newLap <= TOTAL_LAPS) {
      showMessage(newLap === TOTAL_LAPS ? "FINAL LAP!" : `LAP ${newLap}`, "#2ee6a8");
    }
    if (newLap > TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = state.raceTime;
      state.finishedCount++;
      if (car.isPlayer) finishRace();
    }
  }
}

function finishRace() {
  state.phase = "finished";
  updateStandings();
  finishJingle();
  silenceEngine();
  for (let i = 0; i < 5; i++) {
    spawnParticles("confetti",
      state.player.x + (Math.random() - 0.5) * 500,
      state.player.y - 120 - Math.random() * 160, 26, 240);
  }
}

function readPlayerInput() {
  const car = state.player;
  const left = keys.has("ArrowLeft") || keys.has("KeyA");
  const right = keys.has("ArrowRight") || keys.has("KeyD");
  const up = keys.has("ArrowUp") || keys.has("KeyW");
  const down = keys.has("ArrowDown") || keys.has("KeyS");
  car.steer = (right ? 1 : 0) - (left ? 1 : 0);
  car.throttle = up ? 1 : 0;
  car.brake = down ? 1 : 0;
  car.handbrake = keys.has("Space");
  const wantsBoost = (keys.has("ShiftLeft") || keys.has("ShiftRight")) && car.nitro > 0.02;
  if (wantsBoost && !car.boosting) boostWhoosh();
  car.boosting = wantsBoost;
  if (car.boosting) car.nitro = Math.max(0, car.nitro - 0.32 * lastDt);

  // Mouse driving: hold the button and the car steers toward the pointer.
  if (pointer.down && state.phase === "racing") {
    const worldX = state.camera.x + (pointer.x - VIEW.width / 2) / state.camera.zoom;
    const worldY = state.camera.y + (pointer.y - VIEW.height / 2) / state.camera.zoom;
    let desired = Math.atan2(worldY - car.y, worldX - car.x) - car.angle;
    while (desired > Math.PI) desired -= Math.PI * 2;
    while (desired < -Math.PI) desired += Math.PI * 2;
    car.steer = Math.max(-1, Math.min(1, desired * 2.2));
    car.throttle = Math.abs(desired) > 2.4 ? 0 : 1;
    car.brake = Math.abs(desired) > 2.4 ? 1 : 0;
  }
}

function checkBoostPads(car) {
  for (const pad of BOOST_PADS) {
    const dx = car.x - pad.x;
    const dy = car.y - pad.y;
    if (dx * dx + dy * dy < 70 * 70) {
      if (car.isPlayer) {
        car.nitro = Math.min(1, car.nitro + 0.45);
        car.boosting = true;
        boostWhoosh();
        showMessage("BOOST PAD!", "#2ee6a8", 0.9);
      } else {
        car.vx += Math.cos(car.angle) * 130;
        car.vy += Math.sin(car.angle) * 130;
      }
    }
  }
}

let lastDt = 1 / 60;

function stepRace(dt) {
  lastDt = dt;
  state.time += dt;
  if (state.message) {
    state.message.ttl -= dt;
    if (state.message.ttl <= 0) state.message = null;
  }
  if (state.phase === "countdown") {
    const before = Math.ceil(state.countdown);
    state.countdown -= dt;
    const after = Math.ceil(state.countdown);
    state.countdownLights = Math.max(0, Math.min(3, 4 - Math.ceil(state.countdown)));
    if (after !== before && after >= 1 && after <= 3) countdownBeep(false);
    if (state.countdown <= 0.6 && state.phase === "countdown") {
      state.phase = "racing";
      state.countdownLights = 3;
      countdownBeep(true);
      showMessage("GO!", "#2ee6a8", 1.1);
      for (const car of state.cars) car.lapStart = 0;
    }
  }
  if (state.phase === "racing") state.raceTime += dt;

  const racing = state.phase === "racing" || state.phase === "finished";
  if (racing) {
    readPlayerInput();
    for (const car of state.cars) {
      if (!car.isPlayer) {
        driveAiCar(car, dt, state.player.progress, state.cars);
      }
      const previousIndex = car.trackIndex;
      const rearX = car.x - Math.cos(car.angle) * 18;
      const rearY = car.y - Math.sin(car.angle) * 18;
      stepCarPhysics(car, dt);
      const { scraped } = applyTrackLimits(car);
      updateProgress(car, previousIndex);
      if (scraped && carSpeed(car) > 140) {
        spawnParticles("spark", car.x, car.y, 7, 220);
        if (car.isPlayer) scrapeNoise();
      }
      if (car.drifting) {
        spawnParticles("smoke", rearX, rearY, 2, 46);
        const newRearX = car.x - Math.cos(car.angle) * 18;
        const newRearY = car.y - Math.sin(car.angle) * 18;
        state.skids.push({ x1: rearX, y1: rearY, x2: newRearX, y2: newRearY });
        if (state.skids.length > 900) state.skids.splice(0, state.skids.length - 900);
        if (car.isPlayer) {
          car.driftScore += dt * carSpeed(car) * 0.14;
          car.nitro = Math.min(1, car.nitro + dt * 0.16);
        }
      }
      if (car.boosting) {
        spawnParticles("flame", rearX, rearY, 3, 60);
      }
      checkBoostPads(car);
    }
    resolveCarContacts(state.cars, (x, y) => spawnParticles("spark", x, y, 8, 240));
    updateStandings();
    state.cornerName = cornerNameAt(state.player.trackIndex);
    const facing = Math.cos(state.player.angle - sampleAt(state.player.trackIndex).angle);
    state.wrongWay = facing < -0.35 && carSpeed(state.player) > 90;
    setEngineSound(Math.min(1, carSpeed(state.player) / 480),
      state.player.throttle, state.player.boosting);
  }

  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-1.6 * dt);
    p.vy *= Math.exp(-1.6 * dt);
    if (p.kind === "confetti") { p.vy += 130 * dt; p.spin += dt * 7; }
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  // Camera follows with velocity lookahead and a touch of speed zoom-out.
  const player = state.player;
  const lookX = player.x + player.vx * 0.34;
  const lookY = player.y + player.vy * 0.34;
  const ease = 1 - Math.exp(-4.2 * dt);
  state.camera.x += (lookX - state.camera.x) * ease;
  state.camera.y += (lookY - state.camera.y) * ease;
  const targetZoom = 0.94 - Math.min(0.16, carSpeed(player) / 3200);
  state.camera.zoom += (targetZoom - state.camera.zoom) * ease;
}

// ---- input ---------------------------------------------------------------

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW.width / rect.width),
    y: (event.clientY - rect.top) * (VIEW.height / rect.height),
  };
}

function inStartButton(point) {
  return point.x > VIEW.width / 2 - 170 && point.x < VIEW.width / 2 + 170 &&
    point.y > 566 && point.y < 640;
}

window.addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if (event.code === "Enter" && state.phase === "title") startCountdown();
  if (event.code === "KeyR" && state.phase !== "title") startCountdown();
  if (event.code === "KeyM") {
    const muted = toggleMute();
    toast.textContent = muted ? "Sound off" : "Sound on";
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 1400);
  }
});
window.addEventListener("keyup", (event) => keys.delete(event.code));
canvas.addEventListener("pointermove", (event) => {
  const point = canvasPoint(event);
  pointer.x = point.x;
  pointer.y = point.y;
  state.pointerInStartButton = inStartButton(point);
});
canvas.addEventListener("pointerdown", (event) => {
  const point = canvasPoint(event);
  pointer.x = point.x;
  pointer.y = point.y;
  pointer.down = true;
  ensureAudio();
  if (state.phase === "title" && inStartButton(point)) startCountdown();
  else if (state.phase === "finished") startCountdown();
});
window.addEventListener("pointerup", () => { pointer.down = false; });

// ---- deterministic screenshot staging ------------------------------------
// ?shot=start|play|drift|finish places the field in a real race moment so
// screenshots are honest renders of the game, identical on every load.

function placeCar(car, progress, lateral, speed, angleOffset = 0) {
  const point = pointAtProgress(progress, lateral);
  car.x = point.x;
  car.y = point.y;
  car.angle = point.angle + angleOffset;
  car.vx = Math.cos(point.angle) * speed;
  car.vy = Math.sin(point.angle) * speed;
  car.progress = progress;
  car.trackIndex = Math.round(((progress % TRACK.length) + TRACK.length) % TRACK.length /
    TRACK.length * TRACK.samples.length);
  car.lap = Math.min(TOTAL_LAPS, Math.floor(progress / TRACK.length) + 1);
}

function stageShot(name) {
  state = freshRace();
  const lap = TRACK.length;
  if (name === "start") {
    state.phase = "countdown";
    state.countdownLights = 2;
    state.camera = { x: state.player.x + 130, y: state.player.y - 30, zoom: 0.9 };
  } else if (name === "play") {
    state.phase = "racing";
    state.raceTime = 31.4;
    const base = lap * 1 + lap * 0.325;
    placeCar(state.cars[1], base + 210, -38, 392);
    placeCar(state.cars[2], base + 120, 44, 388);
    placeCar(state.player, base, -6, 405);
    placeCar(state.cars[3], base - 130, 52, 384);
    placeCar(state.cars[4], base - 260, -55, 378);
    placeCar(state.cars[5], base - 420, 30, 372);
    placeCar(state.cars[6], base - 590, -30, 366);
    placeCar(state.cars[7], base - 760, 48, 360);
    state.player.nitro = 0.72;
    state.player.bestLap = 18.6;
    state.player.driftScore = 412;
    state.cornerName = cornerNameAt(state.player.trackIndex);
    state.camera = { x: state.player.x + 90, y: state.player.y - 40, zoom: 0.86 };
    showMessage("LAP 2", "#2ee6a8", 2);
  } else if (name === "drift") {
    state.phase = "racing";
    state.raceTime = 44.7;
    const base = lap * 2 + lap * 0.695;
    placeCar(state.cars[1], base + 330, -30, 300);
    placeCar(state.player, base, 18, 318, 0.52);
    state.player.drifting = true;
    state.player.driftScore = 918;
    state.player.nitro = 0.58;
    state.player.bestLap = 17.9;
    placeCar(state.cars[2], base - 190, -48, 306);
    placeCar(state.cars[3], base - 380, 40, 298);
    placeCar(state.cars[4], base - 560, -20, 292);
    placeCar(state.cars[5], base - 740, 55, 286);
    placeCar(state.cars[6], base - 920, -44, 280);
    placeCar(state.cars[7], base - 1100, 26, 274);
    for (let i = 0; i < 46; i++) {
      const back = pointAtProgress(base - i * 13, 18 + i * 1.5);
      state.skids.push({ x1: back.x, y1: back.y, x2: back.x + 12, y2: back.y + 4 });
      if (i % 2 === 0) {
        state.particles.push({
          kind: "smoke", x: back.x, y: back.y, vx: 0, vy: 0,
          life: 1.1, maxLife: 1.2, size: 10 + i * 0.32, spin: 0, color: "#fff",
        });
      }
    }
    state.cornerName = cornerNameAt(state.player.trackIndex);
    state.camera = { x: state.player.x + 40, y: state.player.y - 30, zoom: 0.88 };
  } else if (name === "finish") {
    state.phase = "finished";
    state.raceTime = 56.4;
    const base = lap * TOTAL_LAPS + 160;
    placeCar(state.player, base, -10, 360);
    state.player.finished = true;
    state.player.finishTime = 56.4;
    state.player.bestLap = 17.6;
    state.player.driftScore = 1246;
    const gaps = [2.4, 5.1, 8.7, 12.3, 16.0, 21.5, 27.9];
    for (let i = 1; i < state.cars.length; i++) {
      placeCar(state.cars[i], base - gaps[i - 1] * 380, (i % 2 ? 44 : -44), 350 - i * 6);
      state.cars[i].finished = i <= 3;
      if (i <= 3) state.cars[i].finishTime = 56.4 + gaps[i - 1];
    }
    for (let i = 0; i < 90; i++) {
      state.particles.push({
        kind: "confetti",
        x: state.player.x + (Math.sin(i * 2.7) * 420),
        y: state.player.y - 60 - (i % 9) * 34,
        vx: 0, vy: 0, life: 1.2, maxLife: 1.2, size: 8,
        spin: i * 0.7, color: ["#ffd23f", "#ff4d6d", "#2ee6a8", "#4da3ff"][i % 4],
      });
    }
    state.camera = { x: state.player.x + 60, y: state.player.y - 20, zoom: 0.88 };
  }
  updateStandings();
  drawScene(ctx, state);
}

if (shotMode) {
  stageShot(shotMode);
} else {
  let previous = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.033, (now - previous) / 1000);
    previous = now;
    if (state.phase !== "title") stepRace(dt);
    else {
      state.time += dt;
      // Slow attract pan across the grid behind the title.
      state.camera.x = state.player.x + 160 + Math.sin(state.time * 0.24) * 90;
      state.camera.y = state.player.y - 60;
      state.camera.zoom = 0.84;
      updateStandings();
    }
    drawScene(ctx, state);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
