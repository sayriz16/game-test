/* =========================================================
   CIUDAD SANTOS — mini mundo abierto estilo GTA
   Three.js r128 · sin dependencias externas
   ========================================================= */
(function () {
'use strict';

// ---------- utilidades ----------
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// ---------- parámetros del mundo ----------
const ROADS = 9;            // líneas de calle por eje
const CELL = 64;            // distancia entre calles
const ROAD_W = 16;          // ancho de calle
const BLOCK = CELL - ROAD_W;
const LANE = 3.5;           // separación del carril al centro
const roadCoords = [];
for (let i = 0; i < ROADS; i++) roadCoords.push((i - (ROADS - 1) / 2) * CELL);
const WORLD = roadCoords[ROADS - 1] + ROAD_W / 2; // borde del mundo

// ---------- escena ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101828);
scene.fog = new THREE.Fog(0x101828, 120, 460);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 900);
camera.position.set(0, 8, -12);

scene.add(new THREE.HemisphereLight(0x93a7d6, 0x1c2318, 0.75));
const sun = new THREE.DirectionalLight(0xffd9a0, 0.55);
sun.position.set(120, 180, 60);
scene.add(sun);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- texturas de edificios ----------
function buildingTexture(baseHex, litColor) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = baseHex; g.fillRect(0, 0, 128, 128);
  const cols = 8, rows = 12, w = 128 / cols, h = 128 / rows;
  for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
    const lit = Math.random() < 0.32;
    g.fillStyle = lit ? litColor : 'rgba(10,14,22,0.9)';
    g.globalAlpha = lit ? rand(0.55, 1) : 1;
    g.fillRect(x * w + 2.5, y * h + 2.5, w - 5, h - 5);
    g.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  return tex;
}
const buildingBases = ['#2b3240', '#3a3340', '#22303a', '#403a30', '#33303c', '#2e3830'];
const buildingMats = buildingBases.map((b) => new THREE.MeshLambertMaterial({
  map: buildingTexture(b, Math.random() < 0.5 ? '#ffd98a' : '#bfe3ff'),
}));
const roofMat = new THREE.MeshLambertMaterial({ color: 0x1a1e26 });
const boxGeo = new THREE.BoxGeometry(1, 1, 1);

// ---------- construcción de la ciudad ----------
const buildingAABBs = []; // {x1,z1,x2,z2}
const blockCenters = [];  // para el minimapa
const parks = [];

// suelo (asfalto general)
{
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD * 2 + 200, WORLD * 2 + 200),
    new THREE.MeshLambertMaterial({ color: 0x1b1e23 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
}

// líneas discontinuas de las calles (instanciadas)
{
  const dashGeo = new THREE.PlaneGeometry(0.35, 3);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0x9aa0a6 });
  const len = WORLD * 2;
  const per = Math.floor(len / 8);
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, ROADS * per * 2);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const rot90 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2));
  let idx = 0;
  for (const rc of roadCoords) {
    for (let k = 0; k < per; k++) {
      const along = -WORLD + 4 + k * 8;
      m.compose(new THREE.Vector3(rc, 0.02, along), flat, new THREE.Vector3(1, 1, 1));
      dashes.setMatrixAt(idx++, m); // calle vertical (a lo largo de z)
      m.compose(new THREE.Vector3(along, 0.02, rc), rot90, new THREE.Vector3(1, 1, 1));
      dashes.setMatrixAt(idx++, m); // calle horizontal
    }
  }
  scene.add(dashes);
}

// manzanas: acera + edificios o parque
const sidewalkMat = new THREE.MeshLambertMaterial({ color: 0x363b42 });
const parkMat = new THREE.MeshLambertMaterial({ color: 0x24402a });
const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4a3826 });
const leafMat = new THREE.MeshLambertMaterial({ color: 0x2f5d34 });

for (let i = 0; i < ROADS - 1; i++) {
  for (let j = 0; j < ROADS - 1; j++) {
    const cx = (roadCoords[i] + roadCoords[i + 1]) / 2;
    const cz = (roadCoords[j] + roadCoords[j + 1]) / 2;
    blockCenters.push({ x: cx, z: cz });

    const isPark = Math.random() < 0.12;
    const slab = new THREE.Mesh(boxGeo, isPark ? parkMat : sidewalkMat);
    slab.scale.set(BLOCK, 0.3, BLOCK);
    slab.position.set(cx, 0.15, cz);
    scene.add(slab);

    if (isPark) {
      parks.push({ x: cx, z: cz });
      for (let t = 0; t < 6; t++) {
        const tx = cx + rand(-BLOCK / 2 + 5, BLOCK / 2 - 5);
        const tz = cz + rand(-BLOCK / 2 + 5, BLOCK / 2 - 5);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 3, 6), trunkMat);
        trunk.position.set(tx, 1.8, tz);
        const leaves = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5, 7), leafMat);
        leaves.position.set(tx, 5.5, tz);
        scene.add(trunk, leaves);
        buildingAABBs.push({ x1: tx - 0.6, z1: tz - 0.6, x2: tx + 0.6, z2: tz + 0.6 });
      }
      continue;
    }

    // 1 a 4 edificios por manzana en cuadrantes
    const inset = 5.5;
    const usable = BLOCK - inset * 2;
    const layout = pick([[1], [2, 'x'], [2, 'z'], [4], [4], [1]]);
    const rects = [];
    if (layout[0] === 1) {
      rects.push({ x: cx, z: cz, w: usable, d: usable });
    } else if (layout[0] === 2) {
      const half = usable / 2 - 1.5;
      if (layout[1] === 'x') {
        rects.push({ x: cx - usable / 4 - 0.75, z: cz, w: half, d: usable });
        rects.push({ x: cx + usable / 4 + 0.75, z: cz, w: half, d: usable });
      } else {
        rects.push({ x: cx, z: cz - usable / 4 - 0.75, w: usable, d: half });
        rects.push({ x: cx, z: cz + usable / 4 + 0.75, w: usable, d: half });
      }
    } else {
      const half = usable / 2 - 1.5;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        rects.push({ x: cx + sx * (usable / 4 + 0.75), z: cz + sz * (usable / 4 + 0.75), w: half, d: half });
      }
    }
    for (const r of rects) {
      if (Math.random() < 0.12) continue; // solar vacío
      const h = rand(8, 42) * (Math.random() < 0.15 ? 1.8 : 1); // algunos rascacielos
      const wm = pick(buildingMats);
      const mats = [wm, wm, roofMat, roofMat, wm, wm];
      const b = new THREE.Mesh(boxGeo, mats);
      b.scale.set(r.w, h, r.d);
      b.position.set(r.x, h / 2, r.z);
      scene.add(b);
      buildingAABBs.push({ x1: r.x - r.w / 2, z1: r.z - r.d / 2, x2: r.x + r.w / 2, z2: r.z + r.d / 2 });
    }
  }
}

// colisión círculo ↔ edificios: devuelve la posición corregida
function pushOutOfBuildings(pos, radius) {
  let hit = false;
  for (const b of buildingAABBs) {
    const nx = clamp(pos.x, b.x1, b.x2);
    const nz = clamp(pos.z, b.z1, b.z2);
    let dx = pos.x - nx, dz = pos.z - nz;
    let d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    hit = true;
    if (d2 < 1e-6) { // centro dentro de la caja: empuja por el eje más corto
      const left = pos.x - b.x1, right = b.x2 - pos.x;
      const near = pos.z - b.z1, far = b.z2 - pos.z;
      const m = Math.min(left, right, near, far);
      if (m === left) pos.x = b.x1 - radius;
      else if (m === right) pos.x = b.x2 + radius;
      else if (m === near) pos.z = b.z1 - radius;
      else pos.z = b.z2 + radius;
    } else {
      const d = Math.sqrt(d2);
      pos.x = nx + (dx / d) * radius;
      pos.z = nz + (dz / d) * radius;
    }
  }
  pos.x = clamp(pos.x, -WORLD + 1, WORLD - 1);
  pos.z = clamp(pos.z, -WORLD + 1, WORLD - 1);
  return hit;
}

// ---------- modelos ----------
const carColors = [0xc23b3b, 0x3b6fc2, 0xc2a53b, 0x9c9ca6, 0x3bc27a, 0x7a3bc2, 0xd97a2e, 0x4e5a66];
function makeCarMesh(color, isCop) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: isCop ? 0xf2f2f2 : color });
  const body = new THREE.Mesh(boxGeo, bodyMat);
  body.scale.set(2.2, 0.7, 4.6); body.position.y = 0.55;
  const cabinMat = new THREE.MeshLambertMaterial({ color: isCop ? 0x14161a : 0x181c22 });
  const cabin = new THREE.Mesh(boxGeo, cabinMat);
  cabin.scale.set(1.9, 0.6, 2.2); cabin.position.set(0, 1.15, -0.3);
  g.add(body, cabin);
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.4, 10);
  const wheelMat = new THREE.MeshLambertMaterial({ color: 0x0c0c0e });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(sx * 1.12, 0.42, sz * 1.5);
    g.add(w);
  }
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff2b8 });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xd42a2a });
  for (const sx of [-0.7, 0.7]) {
    const hl = new THREE.Mesh(boxGeo, hlMat);
    hl.scale.set(0.4, 0.18, 0.1); hl.position.set(sx, 0.62, 2.32);
    const tl = new THREE.Mesh(boxGeo, tlMat);
    tl.scale.set(0.4, 0.15, 0.1); tl.position.set(sx, 0.62, -2.32);
    g.add(hl, tl);
  }
  if (isCop) {
    const red = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0xff2222 }));
    red.scale.set(0.55, 0.22, 0.5); red.position.set(-0.35, 1.56, -0.3);
    const blue = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0x2266ff }));
    blue.scale.set(0.55, 0.22, 0.5); blue.position.set(0.35, 1.56, -0.3);
    g.add(red, blue);
    g.userData.lights = { red, blue };
    const stripe = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0x14161a }));
    stripe.scale.set(2.25, 0.25, 4.62); stripe.position.y = 0.42;
    g.add(stripe);
  }
  return g;
}

const shirtColors = [0xc2573b, 0x3b8ac2, 0xc2b23b, 0x8a3bc2, 0x3bc25e, 0xd9d9d9, 0x2e2e38];
function makePedMesh(shirt, pants) {
  const g = new THREE.Group();
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.75, 8),
    new THREE.MeshLambertMaterial({ color: pants }));
  legs.position.y = 0.42;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.75, 8),
    new THREE.MeshLambertMaterial({ color: shirt }));
  body.position.y = 1.12;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xd9a577 }));
  head.position.y = 1.75;
  g.add(legs, body, head);
  return g;
}

// ---------- estado del juego ----------
const input = { f: 0, b: 0, l: 0, r: 0, run: 0, hand: 0 };
const game = {
  started: false,
  mode: 'foot',          // 'foot' | 'car'
  money: 0,
  health: 100,
  heat: 0,               // 0..500 → estrellas = ceil(heat/100)
  frozen: 0,             // segundos sin control (busted / muerto)
  camMode: 0,
  time: 0,
  bustTimer: 0,
};

const player = {
  pos: new THREE.Vector3(6, 0, roadCoords[4]), // sobre la calle central
  heading: 0,
  mesh: makePedMesh(0xe8e8e8, 0x24303e),
  vehicle: null,
};
scene.add(player.mesh);

let camYaw = 0;

// ---------- coches ----------
function nextLineAfter(v, dir) {
  if (dir > 0) { for (const c of roadCoords) if (c - v > 0.6) return c; return null; }
  for (let i = ROADS - 1; i >= 0; i--) if (v - roadCoords[i] > 0.6) return roadCoords[i];
  return null;
}
function laneFixed(axis, dir, line) {
  // tráfico por la derecha
  return axis === 'x' ? line + LANE * dir : line - LANE * dir;
}

const traffic = [];   // NPC en circulación
const parked = [];    // coches estacionados (robables)
const cops = [];

function spawnTrafficCar(nearPos) {
  const axis = Math.random() < 0.5 ? 'x' : 'z';
  const dir = Math.random() < 0.5 ? 1 : -1;
  const line = pick(roadCoords);
  const along = nearPos
    ? clamp(nearPos + rand(-80, 80), -WORLD + 10, WORLD - 10)
    : rand(-WORLD + 10, WORLD - 10);
  const mesh = makeCarMesh(pick(carColors), false);
  scene.add(mesh);
  const car = {
    mesh, axis, dir, line, speed: rand(8, 14), cruise: rand(10, 16),
    pos: new THREE.Vector3(), nextCross: null,
  };
  if (axis === 'x') car.pos.set(along, 0, laneFixed('x', dir, line));
  else car.pos.set(laneFixed('z', dir, line), 0, along);
  car.nextCross = nextLineAfter(axis === 'x' ? car.pos.x : car.pos.z, dir);
  if (car.nextCross === null) car.dir = dir * -1, car.nextCross = nextLineAfter(axis === 'x' ? car.pos.x : car.pos.z, car.dir);
  traffic.push(car);
  return car;
}
for (let i = 0; i < 22; i++) spawnTrafficCar(null);

function spawnParkedCar(x, z, heading) {
  const mesh = makeCarMesh(pick(carColors), false);
  mesh.position.set(x, 0, z);
  mesh.rotation.y = heading;
  scene.add(mesh);
  parked.push({ mesh, pos: new THREE.Vector3(x, 0, z), heading, damage: 0, speed: 0, dead: false });
}
// estacionados junto a la acera
for (let i = 0; i < 12; i++) {
  const line = pick(roadCoords);
  const along = rand(-WORLD + 20, WORLD - 20);
  const side = Math.random() < 0.5 ? 1 : -1;
  const off = (ROAD_W / 2 - 1.6) * side;
  if (Math.random() < 0.5) spawnParkedCar(along, line + off, Math.PI / 2 * (side > 0 ? -1 : 1) + Math.PI / 2 + (side > 0 ? 0 : Math.PI));
  else spawnParkedCar(line + off, along, side > 0 ? Math.PI : 0);
}
// uno garantizado al lado del jugador
spawnParkedCar(player.pos.x + 3.5, player.pos.z + 1.5, 0);

// ---------- peatones ----------
const peds = [];
for (let i = 0; i < 46; i++) {
  const block = pick(blockCenters);
  const mesh = makePedMesh(pick(shirtColors), pick([0x24303e, 0x3e3428, 0x1e1e24, 0x4a2a2a]));
  scene.add(mesh);
  const p = {
    mesh,
    pos: new THREE.Vector3(block.x + rand(-BLOCK / 2, BLOCK / 2), 0, block.z + rand(-BLOCK / 2, BLOCK / 2)),
    target: null, speed: rand(1.6, 2.6), state: 'walk', stateT: 0, phase: rand(0, 6),
  };
  pushOutOfBuildings(p.pos, 0.5);
  peds.push(p);
}
function newPedTarget(p) {
  const block = pick(blockCenters);
  const edge = BLOCK / 2 - 2;
  const side = randInt(0, 3);
  const t = rand(-edge, edge);
  p.target = new THREE.Vector3(
    block.x + (side === 0 ? -edge : side === 1 ? edge : t),
    0,
    block.z + (side === 2 ? -edge : side === 3 ? edge : t)
  );
}
peds.forEach(newPedTarget);

// ---------- dinero ----------
const pickups = [];
const cashGeo = new THREE.BoxGeometry(0.7, 0.5, 0.9);
const cashMat = new THREE.MeshBasicMaterial({ color: 0x4ddb6a });
function dropCash(x, z, amount) {
  const mesh = new THREE.Mesh(cashGeo, cashMat);
  mesh.position.set(x + rand(-1, 1), 0.6, z + rand(-1, 1));
  scene.add(mesh);
  pickups.push({ mesh, amount });
}

// ---------- misión ----------
const marker = new THREE.Mesh(
  new THREE.CylinderGeometry(4, 4, 60, 20, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
);
scene.add(marker);
const mission = { x: 0, z: 0, reward: 0 };
function newMission() {
  let x, z;
  do {
    x = pick(roadCoords) + rand(-LANE, LANE);
    z = pick(roadCoords) + rand(-LANE, LANE);
  } while (Math.hypot(x - player.pos.x, z - player.pos.z) < 120);
  mission.x = x; mission.z = z;
  mission.reward = 80 + Math.round(Math.hypot(x - player.pos.x, z - player.pos.z) / 2);
  marker.position.set(x, 30, z);
  ui.mission.textContent = 'ENTREGA · lleva un vehículo al punto amarillo · recompensa $' + mission.reward;
}

// ---------- policía ----------
function spawnCop() {
  const mesh = makeCarMesh(0, true);
  scene.add(mesh);
  const a = rand(0, Math.PI * 2);
  const d = rand(120, 180);
  const pos = new THREE.Vector3(
    clamp(player.pos.x + Math.sin(a) * d, -WORLD + 8, WORLD - 8), 0,
    clamp(player.pos.z + Math.cos(a) * d, -WORLD + 8, WORLD - 8)
  );
  pushOutOfBuildings(pos, 3);
  cops.push({ mesh, pos, heading: rand(0, Math.PI * 2), speed: 0, stuck: 0, reversing: 0 });
}
function removeCop(c) {
  scene.remove(c.mesh);
  cops.splice(cops.indexOf(c), 1);
}

// ---------- HUD ----------
const ui = {
  stars: document.getElementById('stars'),
  money: document.getElementById('money'),
  healthFill: document.getElementById('health-fill'),
  damageBar: document.getElementById('damage-bar'),
  damageFill: document.getElementById('damage-fill'),
  speedo: document.getElementById('speedo'),
  message: document.getElementById('message'),
  mission: document.getElementById('mission'),
  hint: document.getElementById('hint'),
  overlay: document.getElementById('big-overlay'),
  bigTitle: document.getElementById('big-title'),
  bigSub: document.getElementById('big-sub'),
};
let msgTimer = null;
function showMessage(text, ms) {
  ui.message.textContent = text;
  ui.message.style.opacity = 1;
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => (ui.message.style.opacity = 0), ms || 2600);
}
function stars() { return Math.min(5, Math.ceil(game.heat / 100)); }
function updateHUD(speedKmh) {
  const s = stars();
  ui.stars.innerHTML = '★'.repeat(s) + '<span class="off">' + '★'.repeat(5 - s) + '</span>';
  ui.money.textContent = '$' + game.money;
  ui.healthFill.style.width = clamp(game.health, 0, 100) + '%';
  ui.healthFill.style.background = game.health > 40 ? '#4fc3f7' : '#ff5252';
  if (game.mode === 'car' && player.vehicle) {
    ui.speedo.style.display = 'block';
    ui.speedo.innerHTML = Math.round(Math.abs(speedKmh)) + ' <small>km/h</small>';
    ui.damageBar.style.display = 'block';
    ui.damageFill.style.width = clamp(player.vehicle.damage, 0, 100) + '%';
    ui.damageFill.style.background = player.vehicle.damage > 70 ? '#ff4030' : '#ff8a3d';
  } else {
    ui.speedo.style.display = 'none';
    ui.damageBar.style.display = 'none';
  }
}

// ---------- minimapa ----------
const mm = document.getElementById('minimap').getContext('2d');
function drawMinimap() {
  const S = 160, R = S / 2;
  const scale = 150 / (WORLD * 2);
  mm.clearRect(0, 0, S, S);
  mm.save();
  mm.beginPath(); mm.arc(R, R, R - 2, 0, Math.PI * 2); mm.clip();
  mm.fillStyle = '#12161d'; mm.fillRect(0, 0, S, S);
  const toMap = (x, z) => [R + x * scale, R + z * scale];
  // manzanas
  mm.fillStyle = '#2a3038';
  const bs = BLOCK * scale;
  for (const b of blockCenters) {
    const [mx, mz] = toMap(b.x, b.z);
    mm.fillRect(mx - bs / 2, mz - bs / 2, bs, bs);
  }
  mm.fillStyle = '#274a2d';
  for (const p of parks) {
    const [mx, mz] = toMap(p.x, p.z);
    mm.fillRect(mx - bs / 2, mz - bs / 2, bs, bs);
  }
  // misión
  {
    const [mx, mz] = toMap(mission.x, mission.z);
    mm.fillStyle = '#ffd24a';
    mm.beginPath(); mm.arc(mx, mz, 4, 0, Math.PI * 2); mm.fill();
  }
  // tráfico
  mm.fillStyle = 'rgba(255,255,255,0.55)';
  for (const c of traffic) {
    const [mx, mz] = toMap(c.pos.x, c.pos.z);
    mm.fillRect(mx - 1, mz - 1, 2, 2);
  }
  // policía
  mm.fillStyle = '#ff4040';
  for (const c of cops) {
    const [mx, mz] = toMap(c.pos.x, c.pos.z);
    mm.beginPath(); mm.arc(mx, mz, 3, 0, Math.PI * 2); mm.fill();
  }
  // jugador (triángulo orientado)
  {
    const [mx, mz] = toMap(player.pos.x, player.pos.z);
    mm.save();
    mm.translate(mx, mz);
    mm.rotate(Math.PI - player.heading);
    mm.fillStyle = '#7bd7ff';
    mm.beginPath();
    mm.moveTo(0, -5); mm.lineTo(3.5, 4); mm.lineTo(-3.5, 4); mm.closePath();
    mm.fill();
    mm.restore();
  }
  mm.restore();
}

// ---------- audio ----------
let AC = null, engineOsc = null, engineGain = null, sirenOsc = null, sirenGain = null;
function initAudio() {
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 60;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    engineGain = AC.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(lp); lp.connect(engineGain); engineGain.connect(master);
    engineOsc.start();
    sirenOsc = AC.createOscillator(); sirenOsc.type = 'square'; sirenOsc.frequency.value = 600;
    sirenGain = AC.createGain(); sirenGain.gain.value = 0;
    sirenOsc.connect(sirenGain); sirenGain.connect(master);
    sirenOsc.start();
    AC._master = master;
  } catch (e) { AC = null; }
}
function sfx(type) {
  if (!AC) return;
  const t = AC.currentTime;
  if (type === 'cash') {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(990, t + 0.07);
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g); g.connect(AC._master); o.start(t); o.stop(t + 0.25);
  } else { // golpe / choque
    const len = type === 'crash' ? 0.35 : 0.12;
    const buf = AC.createBuffer(1, AC.sampleRate * len, AC.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = AC.createBufferSource(); src.buffer = buf;
    const g = AC.createGain(); g.gain.value = type === 'crash' ? 0.5 : 0.25;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = type === 'crash' ? 900 : 500;
    src.connect(f); f.connect(g); g.connect(AC._master); src.start(t);
  }
}
function updateAudio(dt, speed, throttle) {
  if (!AC) return;
  if (game.mode === 'car' && player.vehicle && !player.vehicle.dead) {
    engineOsc.frequency.value = 55 + Math.abs(speed) * 4.5;
    engineGain.gain.value = lerp(engineGain.gain.value, 0.05 + throttle * 0.06, 0.15);
  } else {
    engineGain.gain.value = lerp(engineGain.gain.value, 0, 0.2);
  }
  let nearCop = false;
  for (const c of cops) if (c.pos.distanceTo(player.pos) < 90) { nearCop = true; break; }
  if (stars() > 0 && nearCop) {
    sirenOsc.frequency.value = Math.sin(game.time * 9) > 0 ? 620 : 470;
    sirenGain.gain.value = lerp(sirenGain.gain.value, 0.035, 0.1);
  } else {
    sirenGain.gain.value = lerp(sirenGain.gain.value, 0, 0.1);
  }
}

// ---------- partículas (explosiones) ----------
const particles = [];
function boom(x, z, big) {
  sfx('crash');
  const n = big ? 26 : 10;
  for (let i = 0; i < n; i++) {
    const size = rand(0.4, big ? 1.6 : 0.9);
    const mesh = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({
      color: pick([0xff7a2e, 0xffb02e, 0xff4020, 0x333333]), transparent: true,
    }));
    mesh.scale.setScalar(size);
    mesh.position.set(x, rand(0.5, 2), z);
    scene.add(mesh);
    particles.push({
      mesh, life: rand(0.5, big ? 1.4 : 0.8),
      vel: new THREE.Vector3(rand(-1, 1), rand(1, 4), rand(-1, 1)).multiplyScalar(big ? 8 : 4),
    });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.vel.y -= 9 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.material.opacity = clamp(p.life * 2, 0, 1);
    p.mesh.rotation.x += dt * 3; p.mesh.rotation.y += dt * 4;
    if (p.life <= 0) { scene.remove(p.mesh); particles.splice(i, 1); }
  }
}

// ---------- crimen y castigo ----------
function addHeat(v) { game.heat = clamp(game.heat + v, 0, 500); }
function busted() {
  if (game.frozen > 0) return;
  game.frozen = 3;
  const fine = Math.floor(game.money / 2);
  game.money -= fine;
  ui.bigTitle.textContent = 'TE ATRAPARON';
  ui.bigSub.textContent = 'Multa: $' + fine;
  ui.overlay.style.display = 'flex';
  setTimeout(() => respawn('busted'), 2600);
}
function die(reason) {
  if (game.frozen > 0) return;
  game.frozen = 3;
  const fine = Math.floor(game.money * 0.3);
  game.money -= fine;
  ui.bigTitle.textContent = 'LIQUIDADO';
  ui.bigSub.textContent = reason + ' · gastos de hospital: $' + fine;
  ui.overlay.style.display = 'flex';
  setTimeout(() => respawn('dead'), 2600);
}
function respawn() {
  ui.overlay.style.display = 'none';
  game.frozen = 0;
  game.health = 100;
  game.heat = 0;
  game.bustTimer = 0;
  if (player.vehicle) exitVehicle(true);
  player.pos.set(6, 0, roadCoords[4]);
  player.heading = 0;
  while (cops.length) removeCop(cops[0]);
  showMessage('De vuelta en la calle…');
}

// ---------- entrar / salir de vehículos ----------
function nearestEnterableCar() {
  let best = null, bestD = 5.5;
  for (const c of parked) {
    if (c.dead) continue;
    const d = c.pos.distanceTo(player.pos);
    if (d < bestD) { best = { kind: 'parked', car: c }; bestD = d; }
  }
  for (const c of traffic) {
    const d = c.pos.distanceTo(player.pos);
    if (d < bestD) { best = { kind: 'traffic', car: c }; bestD = d; }
  }
  return best;
}
function enterVehicle() {
  const found = nearestEnterableCar();
  if (!found) return;
  let v;
  if (found.kind === 'traffic') {
    const c = found.car;
    traffic.splice(traffic.indexOf(c), 1);
    v = {
      mesh: c.mesh, pos: c.pos.clone(),
      heading: Math.atan2(
        c.axis === 'x' ? c.dir : 0,
        c.axis === 'z' ? c.dir : 0
      ),
      speed: 0, damage: 0, dead: false, burnT: 0,
    };
    addHeat(70);
    showMessage('¡Auto robado!');
  } else {
    const c = found.car;
    parked.splice(parked.indexOf(c), 1);
    v = { mesh: c.mesh, pos: c.pos.clone(), heading: c.heading, speed: 0, damage: c.damage || 0, dead: false, burnT: 0 };
  }
  player.vehicle = v;
  game.mode = 'car';
  player.mesh.visible = false;
}
function exitVehicle(silent) {
  const v = player.vehicle;
  if (!v) return;
  v.heading = v.heading || 0;
  // el coche queda estacionado donde está
  if (!v.dead) {
    parked.push({ mesh: v.mesh, pos: v.pos.clone(), heading: v.heading, damage: v.damage, dead: false });
    v.mesh.position.copy(v.pos);
    v.mesh.rotation.y = v.heading;
  }
  const side = new THREE.Vector3(Math.cos(v.heading), 0, -Math.sin(v.heading));
  player.pos.copy(v.pos).addScaledVector(side, 2.4);
  pushOutOfBuildings(player.pos, 0.5);
  player.heading = v.heading;
  player.vehicle = null;
  game.mode = 'foot';
  player.mesh.visible = true;
  if (!silent) showMessage('A pie');
}

// ---------- puñetazo ----------
let punchCooldown = 0;
function punch() {
  if (punchCooldown > 0) return;
  punchCooldown = 0.5;
  const fwd = new THREE.Vector3(Math.sin(player.heading), 0, Math.cos(player.heading));
  for (const p of peds) {
    if (p.state === 'down') continue;
    const to = p.pos.clone().sub(player.pos);
    if (to.length() < 2.4 && to.normalize().dot(fwd) > 0.4) {
      knockPed(p);
      addHeat(60);
      sfx('punch');
      dropCash(p.pos.x, p.pos.z, randInt(15, 60));
      return;
    }
  }
  sfx('punch');
}
function knockPed(p) {
  p.state = 'down';
  p.stateT = 0;
  p.mesh.rotation.x = -Math.PI / 2;
}

// ---------- entrada ----------
const KEY = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b',
  KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'hand',
};
window.addEventListener('keydown', (e) => {
  if (KEY[e.code] !== undefined) { input[KEY[e.code]] = 1; e.preventDefault(); }
  if (!game.started || game.frozen > 0) return;
  if (e.code === 'KeyE') {
    if (game.mode === 'car') exitVehicle();
    else enterVehicle();
  }
  if (e.code === 'Space' && game.mode === 'foot') punch();
  if (e.code === 'KeyC') game.camMode = (game.camMode + 1) % 3;
  if (e.code === 'KeyR') respawn();
});
window.addEventListener('keyup', (e) => {
  if (KEY[e.code] !== undefined) input[KEY[e.code]] = 0;
});

// ---------- actualización: jugador a pie ----------
function updateFoot(dt) {
  const ix = input.r - input.l;
  const iz = input.f - input.b;
  const moving = ix !== 0 || iz !== 0;
  if (moving) {
    const wishYaw = Math.atan2(-ix, iz) + camYaw;
    player.heading = angleLerp(player.heading, wishYaw, clamp(dt * 12, 0, 1));
    const spd = input.run ? 11 : 5.5;
    player.pos.x += Math.sin(player.heading) * spd * dt;
    player.pos.z += Math.cos(player.heading) * spd * dt;
  }
  pushOutOfBuildings(player.pos, 0.55);
  player.mesh.position.copy(player.pos);
  player.mesh.rotation.y = player.heading;
  const bob = moving ? Math.sin(game.time * (input.run ? 16 : 10)) * 0.06 : 0;
  player.mesh.position.y = Math.abs(bob);

  // pista para robar autos
  ui.hint.style.opacity = nearestEnterableCar() ? 1 : 0;
  ui.hint.textContent = 'Pulsa E para subir al auto';

  // atropellado por tráfico
  for (const c of traffic) {
    if (c.speed > 4 && c.pos.distanceTo(player.pos) < 2.2) {
      game.health -= c.speed * 2.4;
      const away = player.pos.clone().sub(c.pos).setY(0).normalize();
      player.pos.addScaledVector(away, 3);
      sfx('punch');
      if (game.health <= 0) die('Atropellado');
    }
  }
}

// ---------- actualización: conduciendo ----------
function updateDrive(dt) {
  const v = player.vehicle;
  if (v.dead) {
    // el coche arde: cuenta atrás para explotar
    v.burnT += dt;
    if (v.burnT > 1.4) { boom(v.pos.x, v.pos.z, true); die('Tu auto explotó'); scene.remove(v.mesh); player.vehicle = null; game.mode = 'foot'; player.mesh.visible = true; }
    return;
  }
  const throttle = input.f - input.b;
  const maxSpeed = 46, accel = 26;
  if (throttle > 0) v.speed += accel * dt;
  else if (throttle < 0) v.speed -= (v.speed > 0 ? 42 : 14) * dt;
  v.speed -= v.speed * 0.45 * dt;                    // resistencia
  if (input.hand) v.speed -= v.speed * 2.2 * dt;     // freno de mano
  v.speed = clamp(v.speed, -13, maxSpeed);

  const steer = input.l - input.r;
  const grip = input.hand ? 1.7 : 1.0;
  v.heading += steer * 1.9 * grip * dt * clamp(v.speed / 14, -1, 1);

  v.pos.x += Math.sin(v.heading) * v.speed * dt;
  v.pos.z += Math.cos(v.heading) * v.speed * dt;

  // choque contra edificios
  const before = v.pos.clone();
  if (pushOutOfBuildings(v.pos, 1.8)) {
    const impact = Math.abs(v.speed);
    if (impact > 6) {
      v.damage += impact * 0.9;
      sfx('crash');
      boom(v.pos.x, v.pos.z, false);
    }
    v.speed *= -0.25;
  }

  // choque con tráfico y estacionados
  for (const list of [traffic, parked]) {
    for (const c of list) {
      if (c.mesh === v.mesh) continue;
      const d = c.pos.distanceTo(v.pos);
      if (d < 3.6) {
        const away = c.pos.clone().sub(v.pos).setY(0).normalize();
        c.pos.addScaledVector(away, (3.6 - d));
        if (list === traffic) c.speed = Math.max(0, c.speed - 6);
        else c.mesh.position.copy(c.pos);
        const impact = Math.abs(v.speed);
        if (impact > 8) { v.damage += impact * 0.35; addHeat(25); sfx('crash'); }
        v.speed *= 0.6;
        v.pos.addScaledVector(away, -(3.6 - d) * 0.4);
      }
    }
  }

  // atropellos
  for (const p of peds) {
    if (p.state === 'down') continue;
    if (Math.abs(v.speed) > 7 && p.pos.distanceTo(v.pos) < 2.4) {
      knockPed(p);
      addHeat(90);
      sfx('punch');
      dropCash(p.pos.x, p.pos.z, randInt(10, 50));
    }
  }

  if (v.damage >= 100 && !v.dead) {
    v.dead = true;
    v.burnT = 0;
    boom(v.pos.x, v.pos.z, false);
    showMessage('¡El motor arde! ¡SAL!', 1500);
  }

  v.mesh.position.copy(v.pos);
  v.mesh.rotation.y = v.heading;
  v.mesh.rotation.z = lerp(v.mesh.rotation.z, -steer * clamp(v.speed / maxSpeed, -1, 1) * 0.06, 0.2);
  player.pos.copy(v.pos);
  player.heading = v.heading;
  ui.hint.style.opacity = 0;
  return v.speed;
}

// ---------- tráfico NPC ----------
function updateTraffic(dt) {
  for (const c of traffic) {
    // frena si hay obstáculos delante
    const fwd = c.axis === 'x' ? new THREE.Vector3(c.dir, 0, 0) : new THREE.Vector3(0, 0, c.dir);
    const aheadDist = 5 + c.speed * 0.6;
    const probe = c.pos.clone().addScaledVector(fwd, aheadDist * 0.6);
    let blocked = false;
    const obstacles = [];
    for (const o of traffic) if (o !== c) obstacles.push(o.pos);
    for (const o of parked) obstacles.push(o.pos);
    if (player.vehicle && !player.vehicle.dead) obstacles.push(player.vehicle.pos);
    else obstacles.push(player.pos);
    for (const p of peds) if (p.state !== 'down') obstacles.push(p.pos);
    for (const o of obstacles) {
      const to = o.clone().sub(c.pos);
      if (to.length() < aheadDist && to.normalize().dot(fwd) > 0.75 && probe.distanceTo(o) < aheadDist * 0.55) {
        blocked = true; break;
      }
    }
    c.speed = blocked ? Math.max(0, c.speed - 30 * dt) : Math.min(c.cruise, c.speed + 8 * dt);

    // avanza
    if (c.axis === 'x') c.pos.x += c.dir * c.speed * dt;
    else c.pos.z += c.dir * c.speed * dt;

    // decisión en el cruce
    const along = c.axis === 'x' ? c.pos.x : c.pos.z;
    if (c.nextCross !== null && (along - c.nextCross) * c.dir >= 0) {
      const turn = Math.random() < 0.45;
      const straightNext = nextLineAfter(along, c.dir);
      if (turn || straightNext === null) {
        const crossLine = c.nextCross;
        const newAxis = c.axis === 'x' ? 'z' : 'x';
        const perpAlong = newAxis === 'x' ? c.pos.x : c.pos.z; // posición sobre el nuevo eje
        let newDir = Math.random() < 0.5 ? 1 : -1;
        if (nextLineAfter(perpAlong, newDir) === null) newDir = -newDir;
        if (nextLineAfter(perpAlong, newDir) !== null) {
          c.axis = newAxis; c.dir = newDir; c.line = crossLine;
          if (newAxis === 'x') {
            c.pos.z = laneFixed('x', newDir, c.line);
            c.nextCross = nextLineAfter(c.pos.x, newDir);
          } else {
            c.pos.x = laneFixed('z', newDir, c.line);
            c.nextCross = nextLineAfter(c.pos.z, newDir);
          }
        } else { // sin salida: media vuelta
          c.dir = -c.dir;
          if (c.axis === 'x') c.pos.z = laneFixed('x', c.dir, c.line);
          else c.pos.x = laneFixed('z', c.dir, c.line);
          c.nextCross = nextLineAfter(along, c.dir);
        }
      } else {
        c.nextCross = straightNext;
      }
    }

    c.mesh.position.copy(c.pos);
    c.mesh.rotation.y = c.axis === 'x' ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (c.dir > 0 ? 0 : Math.PI);
  }
}

// ---------- peatones ----------
function updatePeds(dt) {
  const threat = game.mode === 'car' && player.vehicle && Math.abs(player.vehicle.speed) > 12 ? player.pos : null;
  for (const p of peds) {
    p.stateT += dt;
    if (p.state === 'down') {
      if (p.stateT > 12) { // se recupera
        p.state = 'walk'; p.mesh.rotation.x = 0; newPedTarget(p);
      }
      p.mesh.position.copy(p.pos); p.mesh.position.y = 0.4;
      continue;
    }
    if (threat && p.pos.distanceTo(threat) < 14 && p.state !== 'flee') {
      p.state = 'flee'; p.stateT = 0;
    }
    let dir;
    let spd = p.speed;
    if (p.state === 'flee') {
      dir = p.pos.clone().sub(player.pos).setY(0);
      spd = 5.5;
      if (p.stateT > 4) { p.state = 'walk'; newPedTarget(p); }
    } else {
      if (!p.target || p.pos.distanceTo(p.target) < 1.5) newPedTarget(p);
      dir = p.target.clone().sub(p.pos).setY(0);
    }
    if (dir.lengthSq() > 0.01) {
      dir.normalize();
      p.pos.addScaledVector(dir, spd * dt);
      p.mesh.rotation.y = Math.atan2(dir.x, dir.z);
    }
    pushOutOfBuildings(p.pos, 0.45);
    p.mesh.position.copy(p.pos);
    p.mesh.position.y = Math.abs(Math.sin(game.time * 8 + p.phase)) * 0.05;
  }
}

// ---------- policía ----------
function updateCops(dt) {
  const s = stars();
  const want = s === 0 ? 0 : Math.min(6, s + 1);
  while (cops.length < want) spawnCop();
  while (cops.length > want) removeCop(cops[cops.length - 1]);

  let anyNear = false;
  for (const c of cops) {
    const toPlayer = player.pos.clone().sub(c.pos).setY(0);
    const dist = toPlayer.length();
    if (dist < 70) anyNear = true;

    if (c.reversing > 0) {
      c.reversing -= dt;
      c.speed = -8;
    } else {
      const wishYaw = Math.atan2(toPlayer.x, toPlayer.z);
      c.heading = angleLerp(c.heading, wishYaw, clamp(dt * (1.2 + c.speed / 25), 0, 1));
      const target = dist > 25 ? 40 : 26;
      c.speed = Math.min(target, c.speed + 24 * dt);
    }
    c.pos.x += Math.sin(c.heading) * c.speed * dt;
    c.pos.z += Math.cos(c.heading) * c.speed * dt;

    if (pushOutOfBuildings(c.pos, 1.8)) {
      c.speed *= 0.3;
      c.stuck += dt;
      if (c.stuck > 1.2) { c.reversing = 0.9; c.stuck = 0; }
    } else if (c.speed > 4) c.stuck = 0;

    // embiste al jugador en coche
    if (player.vehicle && !player.vehicle.dead) {
      if (c.pos.distanceTo(player.vehicle.pos) < 4) {
        const impact = Math.abs(c.speed - player.vehicle.speed) + 4;
        player.vehicle.damage += impact * 0.4;
        player.vehicle.speed *= 0.65;
        const away = player.vehicle.pos.clone().sub(c.pos).setY(0).normalize();
        player.vehicle.pos.addScaledVector(away, 1.5);
        c.speed *= 0.4;
        sfx('crash');
      }
    }

    // arresto
    if (game.mode === 'foot' && c.pos.distanceTo(player.pos) < 4 && c.speed < 16) {
      busted();
    } else if (game.mode === 'car' && player.vehicle && Math.abs(player.vehicle.speed) < 4 &&
               c.pos.distanceTo(player.pos) < 6) {
      game.bustTimer += dt;
      if (game.bustTimer > 2) busted();
    }

    // luces
    const L = c.mesh.userData.lights;
    if (L) {
      const on = Math.sin(game.time * 12) > 0;
      L.red.visible = on;
      L.blue.visible = !on;
    }
    c.mesh.position.copy(c.pos);
    c.mesh.rotation.y = c.heading;
  }
  if (game.mode !== 'car' || !player.vehicle || Math.abs(player.vehicle ? player.vehicle.speed : 0) >= 4) {
    if (game.mode === 'car') game.bustTimer = Math.max(0, game.bustTimer - dt);
  }

  // el nivel de búsqueda baja si te alejas
  if (!anyNear) game.heat = Math.max(0, game.heat - 9 * dt);
  else game.heat = Math.max(0, game.heat - 1.5 * dt);
}

// ---------- misiones y dinero ----------
function updateMissionAndCash(dt) {
  marker.rotation.y += dt;
  marker.material.opacity = 0.22 + Math.sin(game.time * 3) * 0.08;
  const d = Math.hypot(player.pos.x - mission.x, player.pos.z - mission.z);
  if (d < 6) {
    game.money += mission.reward;
    sfx('cash');
    showMessage('¡ENTREGA COMPLETADA! +$' + mission.reward);
    newMission();
  }
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.mesh.rotation.y += dt * 3;
    p.mesh.position.y = 0.6 + Math.sin(game.time * 4 + i) * 0.15;
    const r = game.mode === 'car' ? 3 : 1.6;
    if (p.mesh.position.distanceTo(player.pos) < r) {
      game.money += p.amount;
      sfx('cash');
      showMessage('+$' + p.amount, 900);
      scene.remove(p.mesh);
      pickups.splice(i, 1);
    }
  }
}

// ---------- cámara ----------
function updateCamera(dt) {
  const targetYaw = player.heading;
  camYaw = angleLerp(camYaw, targetYaw, clamp(dt * 3, 0, 1));
  let dist, height;
  if (game.camMode === 2) {
    // vista aérea
    camera.position.lerp(new THREE.Vector3(player.pos.x, 110, player.pos.z + 12), clamp(dt * 5, 0, 1));
    camera.lookAt(player.pos.x, 0, player.pos.z);
    return;
  }
  if (game.mode === 'car') { dist = game.camMode === 1 ? 22 : 13; height = game.camMode === 1 ? 9 : 5.5; }
  else { dist = game.camMode === 1 ? 16 : 9; height = game.camMode === 1 ? 7 : 4; }
  const behind = new THREE.Vector3(
    player.pos.x - Math.sin(camYaw) * dist,
    player.pos.y + height,
    player.pos.z - Math.cos(camYaw) * dist
  );
  camera.position.lerp(behind, clamp(dt * 5, 0, 1));
  camera.lookAt(player.pos.x, player.pos.y + 2, player.pos.z);
}

// ---------- bucle principal ----------
let last = performance.now();
let mmTick = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = clamp((now - last) / 1000, 0.001, 0.05);
  last = now;
  if (!game.started) { renderer.render(scene, camera); return; }
  game.time += dt;
  punchCooldown = Math.max(0, punchCooldown - dt);

  let speed = 0, throttle = 0;
  if (game.frozen <= 0) {
    if (game.mode === 'car' && player.vehicle) {
      throttle = clamp(input.f - input.b, 0, 1);
      speed = updateDrive(dt) || 0;
    } else {
      updateFoot(dt);
    }
  } else {
    game.frozen -= dt;
  }

  updateTraffic(dt);
  updatePeds(dt);
  updateCops(dt);
  updateMissionAndCash(dt);
  updateParticles(dt);
  updateAudio(dt, speed, throttle);
  updateCamera(dt);
  updateHUD(speed * 3.6);

  mmTick += dt;
  if (mmTick > 0.12) { drawMinimap(); mmTick = 0; }

  renderer.render(scene, camera);
}

// ---------- arranque ----------
document.getElementById('start-btn').addEventListener('click', () => {
  document.getElementById('title-screen').style.display = 'none';
  initAudio();
  game.started = true;
  newMission();
  showMessage('Bienvenido a CIUDAD SANTOS', 3200);
});

// referencia para depuración
window.__DBG = { game, player, cops, traffic, parked, peds, mission };

requestAnimationFrame(loop);
})();
