import * as THREE from 'three';
import {
  DISTRICTS,
  EAST_WEST_ROADS,
  NORTH_SOUTH_ROADS,
  TRAM_ROUTE,
  ROAD_SIGNS,
  WORLD_BOUNDS,
  distanceToOcean,
  getCurrentLocation,
  getDistrictById
} from './casablanca-map.js';
import { MoroccanAudioEngine } from './moroccan-audio.js';
import { VoiceChatManager } from './voice-chat.js';

// ---- DOM Elements ----
const canvas = document.getElementById('game-canvas');
const entryOverlay = document.getElementById('entry-overlay');
const nameInput = document.getElementById('player-name-input');
const spawnSelect = document.getElementById('spawn-district-select');
const startBtn = document.getElementById('start-btn');
const hud = document.getElementById('hud');
const hudDistrict = document.getElementById('hud-district');
const hudStreet = document.getElementById('hud-street');
const hudCoords = document.getElementById('hud-coords');
const hudRouteText = document.getElementById('hud-route-text');
const speedNum = document.getElementById('speed-num');
const onlineCountEl = document.getElementById('online-count');
const speakingBanner = document.getElementById('speaking-banner');
const speakingNamesEl = document.getElementById('speaking-names');
const arrivalToast = document.getElementById('arrival-toast');
const voiceStatusToast = document.getElementById('voice-status-toast');
const micBtn = document.getElementById('mic-btn');
const micIcon = document.getElementById('mic-icon');
const micLabel = document.getElementById('mic-label');
const voiceModeBtn = document.getElementById('voice-mode-btn');
const voiceModeLabel = document.getElementById('voice-mode-label');
const hornBtn = document.getElementById('horn-btn');
const radioBtn = document.getElementById('radio-btn');
const voiceNavBtn = document.getElementById('voice-nav-btn');
const sfxBtn = document.getElementById('sfx-btn');
const timeBtn = document.getElementById('time-btn');
const camBtn = document.getElementById('cam-btn');
const destDrawer = document.getElementById('dest-drawer');
const destList = document.getElementById('dest-list');
const playersDrawer = document.getElementById('players-drawer');
const playersList = document.getElementById('players-list');
const chatFeed = document.getElementById('chat-feed');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapCtx = minimapCanvas.getContext('2d');

// ---- Core Systems ----
const audio = new MoroccanAudioEngine();
let ws = null;
let selfId = null;
let hasJoined = false;
let selectedVehicle = 'petit_taxi';
let selectedColor = '#c8372d';
let selectedVoiceMode = 'global';
let activeDestination = null;
let lastDistrictId = null;
let cameraMode = 0; // 0 chase, 1 hood, 2 aerial
let timeMode = 0; // 0 day, 1 sunset, 2 night
let lastNetSend = 0;
let arrivalTimeout = null;
let pushToTalkHeld = false;

const selfState = {
  x: 0,
  z: 22,
  yaw: 0, // 0 faces -Z (North toward Hassan II / Twin Center)
  speed: 0,
  steer: 0,
  district: 'المعاريف',
  street: 'شارع المسيرة الخضراء / الزرقطوني',
  speaking: false,
  muted: true
};

/** @type {Map<string, object>} */
const remotePlayers = new Map();
/** @type {Array<object>} */
const aiCars = [];
let tramGroup = null;
let tramDir = 1;
let tramX = 120;
let mosqueLaser = null;
let oceanMesh = null;
const nightLights = [];
const windowMaterials = [];
const buildingColliders = [];
let destBeacon = null;

// ---- Voice Chat Manager ----
const voice = new VoiceChatManager({
  sendSignal: (to, signal) => wsSend({ type: 'rtc_signal', to, signal }),
  sendVoiceState: (state) => wsSend({ type: 'voice_state', ...state }),
  onSpeakingChange: (id, speaking) => {
    if (id === selfId) selfState.speaking = speaking;
    const rp = remotePlayers.get(id);
    if (rp) rp.speaking = speaking;
    updateSpeakingBanner();
  },
  onStatusChange: (msg, kind) => {
    voiceStatusToast.textContent = msg;
    voiceStatusToast.classList.toggle('error', kind === 'error');
  }
});
voice.loadRtcConfig();

// ---- Populate UI selectors ----
for (const d of DISTRICTS) {
  const opt = document.createElement('option');
  opt.value = d.id;
  opt.textContent = `${d.nameAr} — ${d.nameFr}`;
  spawnSelect.appendChild(opt);
}

// Vehicle selector
document.querySelectorAll('.vehicle-option').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.vehicle-option').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedVehicle = btn.dataset.vehicle;
    selectedColor = btn.dataset.color;
  });
});

// Entry voice mode pills
const entryGlobalBtn = document.getElementById('entry-voice-global');
const entryProxBtn = document.getElementById('entry-voice-prox');
entryGlobalBtn.addEventListener('click', () => {
  selectedVoiceMode = 'global';
  entryGlobalBtn.classList.add('active');
  entryProxBtn.classList.remove('active');
});
entryProxBtn.addEventListener('click', () => {
  selectedVoiceMode = 'proximity';
  entryProxBtn.classList.add('active');
  entryGlobalBtn.classList.remove('active');
});

// Restore saved name if any
try {
  const savedName = localStorage.getItem('casa_drive_name');
  if (savedName) nameInput.value = savedName;
} catch {}

// ---- Three.js Scene Setup ----
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#7ec2e4');
scene.fog = new THREE.Fog('#b5dced', 240, 820);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 1600);
camera.position.set(0, 12, 36);

// Lights
const hemiLight = new THREE.HemisphereLight('#e0f4ff', '#d6c7ae', 0.92);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#fff4dc', 1.75);
sunLight.position.set(160, 260, 120);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 40;
sunLight.shadow.camera.far = 700;
const dShadow = 180;
sunLight.shadow.camera.left = -dShadow;
sunLight.shadow.camera.right = dShadow;
sunLight.shadow.camera.top = dShadow;
sunLight.shadow.camera.bottom = -dShadow;
scene.add(sunLight);

// ---- Helper: Sprite Label ----
function createTextSprite(text, { sub = '', bg = 'rgba(14,22,30,0.82)', border = '#ffffff', color = '#ffffff', width = 256, height = 84, scale = 1 } = {}) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(6, 6, width - 12, height - 12, 16);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = sub ? 'bold 26px Cairo, sans-serif' : 'bold 30px Cairo, sans-serif';
  ctx.fillText(text, width / 2, sub ? height / 2 - 12 : height / 2);

  if (sub) {
    ctx.fillStyle = '#fde68a';
    ctx.font = '600 18px sans-serif';
    ctx.fillText(sub, width / 2, height / 2 + 18);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set((width / 40) * scale, (height / 40) * scale, 1);
  return sprite;
}

// ---- Build Vehicle Mesh ----
function buildVehicleMesh(vehicleType = 'petit_taxi', color = '#c8372d') {
  const group = new THREE.Group();
  const bodyColor = vehicleType === 'petit_taxi' ? '#c8372d' : vehicleType === 'grand_taxi' ? '#f5f2ea' : color;
  const matBody = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.32, metalness: 0.38 });
  const matGlass = new THREE.MeshStandardMaterial({ color: '#1b3140', roughness: 0.12, metalness: 0.78 });
  const matDark = new THREE.MeshStandardMaterial({ color: '#1f2933', roughness: 0.85 });

  let len = 4.4;
  let wid = 1.9;
  let h = 1.0;
  let cabH = 0.72;
  let cabLen = 2.2;

  if (vehicleType === 'grand_taxi') {
    len = 4.9;
    wid = 1.98;
    h = 0.96;
    cabLen = 2.6;
  } else if (vehicleType === 'suv') {
    len = 4.7;
    wid = 2.08;
    h = 1.18;
    cabH = 0.88;
    cabLen = 3.1;
  } else if (vehicleType === 'coupe') {
    len = 4.5;
    wid = 1.98;
    h = 0.82;
    cabH = 0.62;
    cabLen = 1.9;
  }

  // Chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(wid, h * 0.75, len), matBody);
  chassis.position.y = 0.52 + h * 0.2;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  // Cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.86, cabH, cabLen), matBody);
  cabin.position.set(0, 0.52 + h * 0.55 + cabH * 0.45, 0.2);
  cabin.castShadow = true;
  group.add(cabin);

  // Windshield & rear glass
  const glass = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.88, cabH * 0.74, cabLen * 0.86), matGlass);
  glass.position.set(0, cabin.position.y + 0.02, 0.2);
  group.add(glass);

  // Petit Taxi iconic roof sign & Casablanca side stripe
  if (vehicleType === 'petit_taxi') {
    const signBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.24, 0.28),
      new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#f59e0b', emissiveIntensity: 0.7 })
    );
    signBase.position.set(0, cabin.position.y + cabH * 0.5 + 0.12, 0.15);
    group.add(signBase);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(wid + 0.03, 0.12, len * 0.88),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
    );
    stripe.position.set(0, chassis.position.y + 0.05, 0);
    group.add(stripe);
  } else if (vehicleType === 'grand_taxi') {
    const taxiLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.2, 0.24),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.65 })
    );
    taxiLight.position.set(0, cabin.position.y + cabH * 0.5 + 0.1, 0.15);
    group.add(taxiLight);
  }

  // Headlights (front = -Z)
  const headMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fde68a', emissiveIntensity: 1.5 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.9 });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.12), headMat);
    hl.position.set(side * (wid * 0.34), 0.76, -len / 2 - 0.01);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.1), tailMat);
    tl.position.set(side * (wid * 0.33), 0.76, len / 2 + 0.01);
    group.add(tl);
  }

  // 4 Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.32, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelCoords = [
    [-wid / 2 - 0.05, 0.4, -len * 0.32],
    [wid / 2 + 0.05, 0.4, -len * 0.32],
    [-wid / 2 - 0.05, 0.4, len * 0.32],
    [wid / 2 + 0.05, 0.4, len * 0.32]
  ];
  const wheels = [];
  for (const [wx, wy, wz] of wheelCoords) {
    const w = new THREE.Mesh(wheelGeo, matDark);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }

  group.userData.wheels = wheels;
  group.userData.tailMat = tailMat;
  return group;
}

// ---- Build Casablanca 3D World ----
function buildCity() {
  // Base land (warm Casablanca sandy limestone tone)
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(3400, 2600),
    new THREE.MeshStandardMaterial({ color: '#ddd5c5', roughness: 0.96 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.08;
  ground.receiveShadow = true;
  scene.add(ground);

  // Atlantic Ocean along the North & West coast
  const oceanMat = new THREE.MeshStandardMaterial({
    color: '#0b6e8c',
    roughness: 0.18,
    metalness: 0.45
  });
  oceanMesh = new THREE.Group();
  const northSea = new THREE.Mesh(new THREE.PlaneGeometry(3400, 900), oceanMat);
  northSea.rotation.x = -Math.PI / 2;
  northSea.position.set(0, -0.02, -985);
  oceanMesh.add(northSea);

  const westSea = new THREE.Mesh(new THREE.PlaneGeometry(900, 2600), oceanMat);
  westSea.rotation.x = -Math.PI / 2;
  westSea.position.set(-1255, -0.02, 0);
  oceanMesh.add(westSea);
  scene.add(oceanMesh);

  // Corniche seawall / promenade
  const seawallMat = new THREE.MeshStandardMaterial({ color: '#ebe4d6', roughness: 0.85 });
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(2400, 1.4, 24), seawallMat);
  northWall.position.set(200, 0.5, -525);
  northWall.receiveShadow = true;
  scene.add(northWall);

  const westWall = new THREE.Mesh(new THREE.BoxGeometry(24, 1.4, 1500), seawallMat);
  westWall.position.set(-785, 0.5, 100);
  westWall.receiveShadow = true;
  scene.add(westWall);

  // Sand beach strip near Aïn Diab / Corniche
  const beach = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 1050),
    new THREE.MeshStandardMaterial({ color: '#e6c999', roughness: 0.98 })
  );
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(-796, 0.02, 20);
  scene.add(beach);

  // Road materials
  const roadMat = new THREE.MeshStandardMaterial({ color: '#343b42', roughness: 0.92 });
  const laneMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
  const curbMat = new THREE.MeshStandardMaterial({ color: '#cfc7b8', roughness: 0.85 });

  // East-West Boulevards
  for (const r of EAST_WEST_ROADS) {
    const roadLen = 2000;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, r.width), roadMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(140, 0.02, r.z);
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Dashed centerline
    for (let x = -800; x < 1080; x += 18) {
      if (r.tram && Math.abs(x - 0) < 20) continue;
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.35), laneMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.04, r.z);
      scene.add(dash);
    }

    // Sidewalks
    for (const s of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.25, 2.2), curbMat);
      curb.position.set(140, 0.05, r.z + s * (r.width / 2 + 1.1));
      scene.add(curb);
    }

    // Streetlights along main avenues
    for (let x = -720; x <= 960; x += 88) {
      addStreetLight(x, r.z - r.width / 2 - 2.6);
    }
  }

  // North-South Boulevards
  for (const r of NORTH_SOUTH_ROADS) {
    const roadLen = 1120;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(r.width, roadLen), roadMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(r.x, 0.025, 20);
    mesh.receiveShadow = true;
    scene.add(mesh);

    for (let z = -500; z < 540; z += 18) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 8), laneMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(r.x, 0.045, z);
      scene.add(dash);
    }

    for (let z = -460; z <= 460; z += 92) {
      addPalmTree(r.x + r.width / 2 + 4.2, z);
    }
  }

  // Casa Tramway T1 Tracks along Boulevard Mohammed V (z = -120)
  const railMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.85, roughness: 0.3 });
  for (const offset of [-1.2, 1.2]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1260, 0.08, 0.2), railMat);
    rail.position.set(350, 0.06, TRAM_ROUTE.z + offset);
    scene.add(rail);
  }
  buildCasaTramway();

  // ---- Iconic Casablanca Landmarks ----
  buildTwinCenter();
  buildHassanIIMosque();
  buildParcLigueArabe();
  buildCasaFinanceCity();
  buildCasaVoyageurs();
  buildPlaceNationsUnies();

  // Populate typical Casablanca Art-Deco whitewashed blocks between boulevards
  const blockMatWhite = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.85 });
  const blockMatCream = new THREE.MeshStandardMaterial({ color: '#e8dcc8', roughness: 0.88 });
  const blockMatTerra = new THREE.MeshStandardMaterial({ color: '#c98765', roughness: 0.9 });
  const blockWinMat = new THREE.MeshStandardMaterial({
    color: '#2a4152',
    emissive: '#fbbf24',
    emissiveIntensity: 0.08,
    roughness: 0.25
  });
  windowMaterials.push(blockWinMat);

  const bMats = [blockMatWhite, blockMatCream, blockMatWhite, blockMatTerra];

  for (let i = 0; i < EAST_WEST_ROADS.length - 1; i++) {
    const z1 = EAST_WEST_ROADS[i].z;
    const z2 = EAST_WEST_ROADS[i + 1].z;
    const cz = (z1 + z2) / 2;
    const spanZ = z2 - z1 - 36;
    if (spanZ < 30) continue;

    for (let j = 0; j < NORTH_SOUTH_ROADS.length - 1; j++) {
      const x1 = NORTH_SOUTH_ROADS[j].x;
      const x2 = NORTH_SOUTH_ROADS[j + 1].x;
      const cx = (x1 + x2) / 2;
      const spanX = x2 - x1 - 38;
      if (spanX < 30) continue;

      // Skip landmark plazas
      if (Math.hypot(cx - 0, cz - 0) < 90) continue; // Twin Center
      if (Math.hypot(cx - 0, cz - (-495)) < 180) continue; // Hassan II Mosque
      if (Math.hypot(cx - 210, cz - (-28)) < 100) continue; // Parc Ligue Arabe
      if (Math.hypot(cx - (-500), cz - 450) < 120) continue; // CFC
      if (Math.hypot(cx - 830, cz - (-76)) < 110) continue; // Casa Voyageurs

      // Place 2–4 buildings per city block
      const cols = spanX > 160 ? 2 : 1;
      const rows = spanZ > 110 ? 2 : 1;
      const cellW = spanX / cols;
      const cellD = spanZ / rows;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const bx = cx - spanX / 2 + cellW * (c + 0.5);
          const bz = cz - spanZ / 2 + cellD * (r + 0.5);
          const seed = Math.abs(Math.sin(bx * 0.13 + bz * 0.29));
          const bw = cellW * (0.58 + seed * 0.22);
          const bd = cellD * (0.56 + ((seed * 7) % 1) * 0.22);
          const isOldQuarter = bx > 240 && bz > -300 && bz < 360;
          const bh = isOldQuarter
            ? 12 + seed * 16
            : 18 + seed * 32;

          const mat = bMats[Math.floor(seed * bMats.length) % bMats.length];
          const building = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
          building.position.set(bx, bh / 2, bz);
          building.castShadow = true;
          building.receiveShadow = true;
          scene.add(building);

          // Window bands
          const floors = Math.max(2, Math.floor(bh / 6.5));
          for (let f = 1; f < floors; f++) {
            const winBand = new THREE.Mesh(
              new THREE.BoxGeometry(bw + 0.25, 1.5, bd + 0.25),
              blockWinMat
            );
            winBand.position.set(bx, f * 6.0, bz);
            scene.add(winBand);
          }

          // Terracotta Moroccan roof trim
          const trim = new THREE.Mesh(
            new THREE.BoxGeometry(bw + 0.8, 0.9, bd + 0.8),
            new THREE.MeshStandardMaterial({ color: '#d8ccb8', roughness: 0.9 })
          );
          trim.position.set(bx, bh + 0.45, bz);
          scene.add(trim);

          buildingColliders.push({ x: bx, z: bz, hw: bw / 2 + 1.4, hd: bd / 2 + 1.4 });
        }
      }
    }
  }

  // Green Moroccan Highway/Boulevard Signs
  for (const sign of ROAD_SIGNS) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8),
      new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.5 })
    );
    post.position.set(sign.x, 3.1, sign.z);
    scene.add(post);

    const sprite = createTextSprite(sign.labelAr, {
      sub: sign.labelFr,
      bg: '#047857',
      border: '#f8fafc',
      width: 300,
      height: 86,
      scale: 1.05
    });
    sprite.position.set(sign.x, 7.6, sign.z);
    scene.add(sprite);
  }

  // Floating district labels at iconic centers
  for (const d of DISTRICTS) {
    const lbl = createTextSprite(d.nameAr, {
      sub: d.nameFr,
      bg: 'rgba(14, 24, 34, 0.78)',
      border: d.color,
      width: 280,
      height: 78,
      scale: 1.65
    });
    lbl.position.set(d.x, d.id === 'hassan2' ? 92 : 48, d.z);
    scene.add(lbl);
  }

  // Destination GPS Beacon (hidden until user picks a destination)
  destBeacon = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 5.2, 160, 18, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  beam.position.y = 80;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(10, 13, 32),
    new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.25;
  destBeacon.add(beam, ring);
  destBeacon.visible = false;
  scene.add(destBeacon);
}

function buildTwinCenter() {
  // Twin Center — Iconic 28-floor white twin towers in Maarif (origin area)
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 28, 0.2, 24),
    new THREE.MeshStandardMaterial({ color: '#d6cfc2', roughness: 0.8 })
  );
  plaza.position.set(-48, 0.05, -48);
  scene.add(plaza);

  const glassMat = new THREE.MeshStandardMaterial({
    color: '#cfe7f3',
    emissive: '#38bdf8',
    emissiveIntensity: 0.08,
    metalness: 0.72,
    roughness: 0.16
  });
  windowMaterials.push(glassMat);

  for (const dx of [-13, 13]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(16, 98, 16), glassMat);
    tower.position.set(-48 + dx, 49, -48);
    tower.castShadow = true;
    scene.add(tower);

    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(8.5, 16, 4),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
    );
    cap.rotation.y = Math.PI / 4;
    cap.position.set(-48 + dx, 106, -48);
    scene.add(cap);
  }
  buildingColliders.push({ x: -48, z: -48, hw: 24, hd: 14 });
}

function buildHassanIIMosque() {
  // Iconic Hassan II Mosque perched on the Atlantic shore
  const mx = -16;
  const mz = -505;
  const whiteStone = new THREE.MeshStandardMaterial({ color: '#f2eadb', roughness: 0.7 });
  const greenTile = new THREE.MeshStandardMaterial({ color: '#047857', roughness: 0.42, metalness: 0.2 });

  // Grand esplanade platform extending over the water
  const deck = new THREE.Mesh(new THREE.BoxGeometry(150, 3.2, 78), whiteStone);
  deck.position.set(mx, 1.2, mz);
  deck.receiveShadow = true;
  scene.add(deck);

  // Prayer hall
  const hall = new THREE.Mesh(new THREE.BoxGeometry(82, 26, 44), whiteStone);
  hall.position.set(mx, 15.5, mz - 6);
  hall.castShadow = true;
  scene.add(hall);

  // Iconic green pitched tiled roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(46, 12, 4), greenTile);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.35, 1, 0.75);
  roof.position.set(mx, 34, mz - 6);
  scene.add(roof);

  // Towering 210m-inspired square minaret
  const minaret = new THREE.Mesh(new THREE.BoxGeometry(16, 118, 16), whiteStone);
  minaret.position.set(mx + 48, 60, mz - 4);
  minaret.castShadow = true;
  scene.add(minaret);

  const lantern = new THREE.Mesh(new THREE.BoxGeometry(9.5, 16, 9.5), whiteStone);
  lantern.position.set(mx + 48, 125, mz - 4);
  scene.add(lantern);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(5.2, 16, 12), new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.85, roughness: 0.22 }));
  dome.position.set(mx + 48, 134, mz - 4);
  scene.add(dome);

  // Iconic green laser pointing from top of minaret at night
  mosqueLaser = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 2.2, 420, 8),
    new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.0 })
  );
  mosqueLaser.rotation.z = Math.PI / 2;
  mosqueLaser.position.set(mx + 48 - 210, 128, mz - 4);
  scene.add(mosqueLaser);

  buildingColliders.push({ x: mx, z: mz - 6, hw: 44, hd: 26 });
}

function buildParcLigueArabe() {
  const px = 210;
  const pz = -28;
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(118, 92),
    new THREE.MeshStandardMaterial({ color: '#3f7d4a', roughness: 0.96 })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(px, 0.03, pz);
  scene.add(grass);

  for (let i = -3; i <= 3; i++) {
    addPalmTree(px + i * 16, pz - 24);
    addPalmTree(px + i * 16, pz + 24);
  }
}

function buildCasaFinanceCity() {
  const cx = -492;
  const cz = 446;
  const cfcGlass = new THREE.MeshStandardMaterial({
    color: '#254e66',
    emissive: '#0ea5e9',
    emissiveIntensity: 0.14,
    metalness: 0.8,
    roughness: 0.15
  });
  windowMaterials.push(cfcGlass);

  const mainTower = new THREE.Mesh(new THREE.BoxGeometry(22, 112, 22), cfcGlass);
  mainTower.position.set(cx - 32, 56, cz + 38);
  mainTower.rotation.y = 0.25;
  mainTower.castShadow = true;
  scene.add(mainTower);

  const twin = new THREE.Mesh(new THREE.BoxGeometry(18, 72, 18), cfcGlass);
  twin.position.set(cx + 28, 36, cz + 42);
  twin.castShadow = true;
  scene.add(twin);
  buildingColliders.push({ x: cx - 32, z: cz + 38, hw: 13, hd: 13 });
}

function buildCasaVoyageurs() {
  const gx = 830;
  const gz = -76;
  const mat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.55 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(74, 16, 26), mat);
  roof.position.set(gx, 8, gz - 28);
  roof.castShadow = true;
  scene.add(roof);

  const arch = new THREE.Mesh(
    new THREE.BoxGeometry(76, 3, 30),
    new THREE.MeshStandardMaterial({ color: '#0e7490', roughness: 0.4 })
  );
  arch.position.set(gx, 17, gz - 28);
  scene.add(arch);
}

function buildPlaceNationsUnies() {
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(8.5, 20, 16),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.65, roughness: 0.25, wireframe: true })
  );
  globe.position.set(266, 9, -182);
  scene.add(globe);
}

function buildCasaTramway() {
  tramGroup = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#d62828', roughness: 0.3, metalness: 0.4 });
  const silverMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25, metalness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.12 });

  for (let i = -1; i <= 1; i++) {
    const car = new THREE.Mesh(new THREE.BoxGeometry(14, 3.3, 2.7), i === 0 ? silverMat : bodyMat);
    car.position.set(i * 14.8, 1.9, 0);
    car.castShadow = true;
    tramGroup.add(car);

    const win = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.4, 2.8), glassMat);
    win.position.set(i * 14.8, 2.1, 0);
    tramGroup.add(win);
  }
  tramGroup.position.set(tramX, 0.08, TRAM_ROUTE.z);
  scene.add(tramGroup);
}

function addPalmTree(x, z) {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.45, 9.5, 7),
    new THREE.MeshStandardMaterial({ color: '#8b684c', roughness: 0.96 })
  );
  trunk.position.set(x, 4.75, z);
  scene.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: '#2f7a44', roughness: 0.8 });
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 4.8), leafMat);
    frond.position.set(x + Math.cos(ang) * 1.9, 9.4, z + Math.sin(ang) * 1.9);
    frond.rotation.y = -ang + Math.PI / 2;
    frond.rotation.x = 0.35;
    scene.add(frond);
  }
}

function addStreetLight(x, z) {
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.16, 7.2, 6),
    new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6 })
  );
  pole.position.set(x, 3.6, z);
  scene.add(pole);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#fbbf24',
    emissiveIntensity: 0.15
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), bulbMat);
  bulb.position.set(x, 7.3, z);
  scene.add(bulb);
  nightLights.push(bulbMat);
}

// ---- AI Moroccan Traffic ----
function spawnAITraffic() {
  const specs = [
    { axis: 'ew', road: EAST_WEST_ROADS[3], dir: 1, pos: -220, v: 'petit_taxi', c: '#c8372d', speed: 16 },
    { axis: 'ew', road: EAST_WEST_ROADS[3], dir: -1, pos: 310, v: 'grand_taxi', c: '#f5f2ea', speed: 18 },
    { axis: 'ew', road: EAST_WEST_ROADS[0], dir: 1, pos: -460, v: 'coupe', c: '#0e7490', speed: 20 },
    { axis: 'ew', road: EAST_WEST_ROADS[0], dir: -1, pos: 140, v: 'petit_taxi', c: '#c8372d', speed: 15 },
    { axis: 'ew', road: EAST_WEST_ROADS[4], dir: 1, pos: -380, v: 'suv', c: '#047857', speed: 17 },
    { axis: 'ew', road: EAST_WEST_ROADS[1], dir: -1, pos: 260, v: 'petit_taxi', c: '#c8372d', speed: 16 },
    { axis: 'ns', road: NORTH_SOUTH_ROADS[3], dir: 1, pos: -240, v: 'petit_taxi', c: '#c8372d', speed: 15 },
    { axis: 'ns', road: NORTH_SOUTH_ROADS[3], dir: -1, pos: 220, v: 'grand_taxi', c: '#f5f2ea', speed: 17 },
    { axis: 'ns', road: NORTH_SOUTH_ROADS[1], dir: 1, pos: -180, v: 'suv', c: '#334155', speed: 18 },
    { axis: 'ns', road: NORTH_SOUTH_ROADS[5], dir: -1, pos: 340, v: 'petit_taxi', c: '#c8372d', speed: 15 },
    { axis: 'ns', road: NORTH_SOUTH_ROADS[0], dir: 1, pos: -200, v: 'coupe', c: '#d97706', speed: 21 }
  ];

  for (const s of specs) {
    const mesh = buildVehicleMesh(s.v, s.c);
    scene.add(mesh);
    aiCars.push({ ...s, mesh });
  }
}

buildCity();
spawnAITraffic();

// ---- Player Car ----
let playerCar = buildVehicleMesh('petit_taxi', '#c8372d');
playerCar.position.set(selfState.x, 0, selfState.z);
scene.add(playerCar);

// ---- Input Handling ----
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    return;
  }
  const code = e.code;
  keys.add(code);

  if (!hasJoined) return;

  if (code === 'KeyH') {
    triggerHorn();
  } else if (code === 'KeyC') {
    cycleCamera();
  } else if (code === 'KeyR') {
    toggleRadio();
  } else if (code === 'KeyV' && !pushToTalkHeld) {
    pushToTalkHeld = true;
    voice.enableMicrophone().then((ok) => {
      if (ok) audio.playMicClick(true);
      syncMicUI();
    });
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyV' && pushToTalkHeld) {
    pushToTalkHeld = false;
    voice.disableMicrophone();
    audio.playMicClick(false);
    syncMicUI();
  }
});

// Touch controls
function bindTouch(id, keyCode) {
  const el = document.getElementById(id);
  if (!el) return;
  const down = (ev) => { ev.preventDefault(); keys.add(keyCode); };
  const up = (ev) => { ev.preventDefault(); keys.delete(keyCode); };
  el.addEventListener('touchstart', down, { passive: false });
  el.addEventListener('touchend', up, { passive: false });
  el.addEventListener('touchcancel', up, { passive: false });
  el.addEventListener('mousedown', down);
  el.addEventListener('mouseup', up);
  el.addEventListener('mouseleave', up);
}
bindTouch('touch-gas', 'ArrowUp');
bindTouch('touch-brake', 'ArrowDown');
bindTouch('touch-left', 'ArrowLeft');
bindTouch('touch-right', 'ArrowRight');

// ---- Actions & UI Controls ----
function triggerHorn() {
  audio.playHorn('double', 0.85);
  wsSend({ type: 'horn', pattern: 'double' });
}

function cycleCamera() {
  cameraMode = (cameraMode + 1) % 3;
  camBtn.textContent = cameraMode === 0 ? '🎥 خلف' : cameraMode === 1 ? '🚘 مقود' : '🛰️ جوي';
}

function toggleRadio() {
  const playing = audio.toggleRadio();
  radioBtn.classList.toggle('active', playing);
}

function syncMicUI() {
  const on = voice.micEnabled;
  micBtn.classList.toggle('mic-on', on);
  micBtn.classList.toggle('mic-off', !on);
  micIcon.textContent = on ? '🟢' : '🎙️';
  micLabel.textContent = on ? 'المايك مفتوح' : 'افتح المايك';
}

function syncVoiceModeUI() {
  voiceModeLabel.textContent = voice.voiceMode === 'global' ? '🌐 عام' : '📍 حسب القرب';
}

micBtn.addEventListener('click', async () => {
  const on = await voice.toggleMicrophone();
  audio.playMicClick(on);
  syncMicUI();
});

voiceModeBtn.addEventListener('click', () => {
  voice.setVoiceMode(voice.voiceMode === 'global' ? 'proximity' : 'global');
  syncVoiceModeUI();
});

hornBtn.addEventListener('click', triggerHorn);
radioBtn.addEventListener('click', toggleRadio);
camBtn.addEventListener('click', cycleCamera);

voiceNavBtn.addEventListener('click', () => {
  audio.voiceNavEnabled = !audio.voiceNavEnabled;
  voiceNavBtn.classList.toggle('active', audio.voiceNavEnabled);
});

sfxBtn.addEventListener('click', () => {
  const enabled = audio.toggleSfx();
  sfxBtn.classList.toggle('active', enabled);
  sfxBtn.textContent = enabled ? '🔊 أصوات' : '🔇 صامت';
});

timeBtn.addEventListener('click', () => {
  timeMode = (timeMode + 1) % 3;
  applyTimeOfDay();
});

function applyTimeOfDay() {
  if (timeMode === 0) {
    // Sunny Casablanca morning
    scene.background.set('#7ec2e4');
    scene.fog.color.set('#b5dced');
    sunLight.color.set('#fff4dc');
    sunLight.intensity = 1.75;
    sunLight.position.set(160, 260, 120);
    hemiLight.intensity = 0.92;
    nightLights.forEach((m) => { m.emissiveIntensity = 0.12; });
    windowMaterials.forEach((m) => { m.emissiveIntensity = 0.08; });
    if (mosqueLaser) mosqueLaser.material.opacity = 0;
    timeBtn.textContent = '☀️ صباح';
  } else if (timeMode === 1) {
    // Golden Atlantic Sunset on Corniche
    scene.background.set('#d97745');
    scene.fog.color.set('#e59866');
    sunLight.color.set('#ffd08a');
    sunLight.intensity = 1.35;
    sunLight.position.set(-280, 95, 60);
    hemiLight.intensity = 0.62;
    nightLights.forEach((m) => { m.emissiveIntensity = 0.95; });
    windowMaterials.forEach((m) => { m.emissiveIntensity = 0.35; });
    if (mosqueLaser) mosqueLaser.material.opacity = 0.25;
    timeBtn.textContent = '🌅 غروب';
  } else {
    // Maarif & Corniche Night
    scene.background.set('#0e1c2b');
    scene.fog.color.set('#132436');
    sunLight.color.set('#93c5fd');
    sunLight.intensity = 0.42;
    sunLight.position.set(-90, 210, -140);
    hemiLight.intensity = 0.28;
    nightLights.forEach((m) => { m.emissiveIntensity = 2.2; });
    windowMaterials.forEach((m) => { m.emissiveIntensity = 0.72; });
    if (mosqueLaser) mosqueLaser.material.opacity = 0.55;
    timeBtn.textContent = '🌙 ليل';
  }
}

// Destination Picker Drawer
document.getElementById('open-dest-btn').addEventListener('click', () => {
  renderDestinations();
  destDrawer.classList.toggle('hidden');
});
document.getElementById('minimap-card').addEventListener('click', () => {
  renderDestinations();
  destDrawer.classList.toggle('hidden');
});
document.getElementById('close-dest-btn').addEventListener('click', () => destDrawer.classList.add('hidden'));

function renderDestinations() {
  destList.innerHTML = '';
  for (const d of DISTRICTS) {
    const dist = Math.round(Math.hypot(d.x - selfState.x, d.z - selfState.z));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dest-item' + (activeDestination && activeDestination.id === d.id ? ' active' : '');
    btn.innerHTML = `
      <div>
        <div class="dest-name">${d.nameAr}</div>
        <div class="dest-sub">${d.nameFr} · ${d.subtitleAr}</div>
      </div>
      <span class="dest-dist">${dist >= 1000 ? (dist / 1000).toFixed(1) + ' كم' : dist + ' م'}</span>
    `;
    btn.addEventListener('click', () => {
      activeDestination = d;
      destBeacon.position.set(d.x, 0, d.z);
      destBeacon.visible = true;
      destDrawer.classList.add('hidden');
      showToast(`توجه نحو ${d.nameAr} (${d.nameFr})`);
      audio.speakArabic(`طريق السلامة نحو ${d.nameAr}`);
    });
    destList.appendChild(btn);
  }
}

// Players Drawer
document.getElementById('players-btn').addEventListener('click', () => {
  renderPlayersList();
  playersDrawer.classList.toggle('hidden');
});
document.getElementById('close-players-btn').addEventListener('click', () => playersDrawer.classList.add('hidden'));

function renderPlayersList() {
  playersList.innerHTML = '';
  const selfRow = document.createElement('div');
  selfRow.className = 'player-item';
  selfRow.innerHTML = `
    <div class="player-meta">
      <div class="player-name">
        <span style="color:#10b981;">●</span>
        <span>${escapeHtml(nameInput.value.trim() || 'أنت')} (أنت)</span>
      </div>
      <div class="dest-sub">${selfState.district} · ${voice.micEnabled ? 'المايك مفتوح' : 'مكتوم'}</div>
    </div>
  `;
  playersList.appendChild(selfRow);

  for (const [id, rp] of remotePlayers.entries()) {
    const muted = voice.isPeerMuted(id);
    const row = document.createElement('div');
    row.className = 'player-item';
    row.innerHTML = `
      <div class="player-meta">
        <div class="player-name">
          <span style="color:${rp.speaking ? '#10b981' : '#94a3b8'};">${rp.speaking ? '🔊' : '●'}</span>
          <span>${escapeHtml(rp.name)}</span>
        </div>
        <div class="dest-sub">${escapeHtml(rp.district || 'الدار البيضاء')}</div>
      </div>
    `;
    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'mini-btn' + (muted ? ' muted' : '');
    muteBtn.textContent = muted ? 'مكتوم' : 'كتم';
    muteBtn.addEventListener('click', () => {
      const nowMuted = voice.toggleMutePeer(id);
      muteBtn.classList.toggle('muted', nowMuted);
      muteBtn.textContent = nowMuted ? 'مكتوم' : 'كتم';
    });
    row.appendChild(muteBtn);
    playersList.appendChild(row);
  }
}

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const txt = chatInput.value.trim();
  if (!txt) return;
  wsSend({ type: 'chat', text: txt });
  chatInput.value = '';
});

function appendChatMessage(name, text, district) {
  const el = document.createElement('div');
  el.className = 'chat-msg';
  el.innerHTML = `<strong>${escapeHtml(name)}</strong> <span style="opacity:.65;font-size:.66rem;">(${escapeHtml(district)})</span>: ${escapeHtml(text)}`;
  chatFeed.appendChild(el);
  while (chatFeed.children.length > 5) {
    chatFeed.removeChild(chatFeed.firstChild);
  }
}

function showToast(text, duration = 3800) {
  arrivalToast.textContent = text;
  arrivalToast.classList.remove('hidden');
  clearTimeout(arrivalTimeout);
  arrivalTimeout = setTimeout(() => arrivalToast.classList.add('hidden'), duration);
}

function updateSpeakingBanner() {
  const speakers = [];
  if (selfState.speaking) speakers.push('أنت');
  for (const rp of remotePlayers.values()) {
    if (rp.speaking) speakers.push(rp.name);
  }
  if (speakers.length > 0) {
    speakingNamesEl.textContent = `يتكلم الآن: ${speakers.slice(0, 3).join(' · ')}`;
    speakingBanner.classList.remove('hidden');
  } else {
    speakingBanner.classList.add('hidden');
  }
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

// ---- WebSocket Multiplayer ----
function connectSocket() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/ws`);

  ws.addEventListener('open', () => {
    if (hasJoined) {
      sendJoinPacket();
    }
  });

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    switch (msg.type) {
      case 'welcome':
        selfId = msg.id;
        voice.setSelfId(selfId);
        break;

      case 'joined':
        for (const p of msg.players || []) {
          addOrUpdateRemotePlayer(p);
          voice.connectToPeer(p.id);
        }
        updateOnlineCount();
        break;

      case 'player_join':
        if (msg.player && msg.player.id !== selfId) {
          addOrUpdateRemotePlayer(msg.player);
          voice.connectToPeer(msg.player.id);
          updateOnlineCount();
          showToast(`انضم ${msg.player.name} إلى شوارع كازا!`, 2600);
        }
        break;

      case 'player_leave':
        removeRemotePlayer(msg.id);
        voice.removePeer(msg.id);
        updateOnlineCount();
        updateSpeakingBanner();
        break;

      case 'snap':
        for (const row of msg.p || []) {
          const [id, x, z, yaw, speed, district, street, speaking, muted] = row;
          if (id === selfId) continue;
          const rp = remotePlayers.get(id);
          if (rp) {
            rp.targetX = x;
            rp.targetZ = z;
            rp.targetYaw = yaw;
            rp.speed = speed;
            rp.district = district;
            rp.street = street;
            rp.speaking = Boolean(speaking);
            rp.muted = Boolean(muted);
          }
        }
        updateSpeakingBanner();
        break;

      case 'voice_state': {
        const rp = remotePlayers.get(msg.id);
        if (rp) {
          rp.speaking = Boolean(msg.speaking);
          rp.muted = Boolean(msg.muted);
          updateSpeakingBanner();
        }
        break;
      }

      case 'horn': {
        const dist = Math.hypot((msg.x || 0) - selfState.x, (msg.z || 0) - selfState.z);
        if (dist < 280) {
          audio.playHorn(msg.pattern || 'double', Math.max(0.18, 1 - dist / 280) * 0.72);
        }
        break;
      }

      case 'chat':
        appendChatMessage(msg.name, msg.text, msg.district);
        break;

      case 'rtc_signal':
        voice.handleSignal(msg.from, msg.signal);
        break;

      default:
        break;
    }
  });

  ws.addEventListener('close', () => {
    setTimeout(() => {
      if (hasJoined) connectSocket();
    }, 2500);
  });
}

function wsSend(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendJoinPacket() {
  const name = nameInput.value.trim() || 'سائق كازاوي';
  wsSend({
    type: 'join',
    name,
    vehicle: selectedVehicle,
    color: selectedColor,
    x: selfState.x,
    z: selfState.z,
    yaw: selfState.yaw,
    district: selfState.district,
    street: selfState.street,
    voiceMode: selectedVoiceMode
  });
}

function addOrUpdateRemotePlayer(p) {
  if (remotePlayers.has(p.id)) {
    Object.assign(remotePlayers.get(p.id), p);
    return;
  }
  const mesh = buildVehicleMesh(p.vehicle || 'petit_taxi', p.color || '#0e7490');
  mesh.position.set(p.x || 0, 0, p.z || 0);
  mesh.rotation.y = p.yaw || 0;

  const label = createTextSprite(p.name || 'سائق', {
    bg: 'rgba(14, 24, 34, 0.85)',
    border: '#38bdf8',
    width: 240,
    height: 62,
    scale: 0.72
  });
  label.position.set(0, 3.6, 0);
  mesh.add(label);

  const speakDot = createTextSprite('🔊 يتكلم', {
    bg: 'rgba(5, 150, 105, 0.94)',
    border: '#6ee7b7',
    width: 170,
    height: 52,
    scale: 0.65
  });
  speakDot.position.set(0, 5.1, 0);
  speakDot.visible = false;
  mesh.add(speakDot);

  scene.add(mesh);
  remotePlayers.set(p.id, {
    ...p,
    targetX: p.x || 0,
    targetZ: p.z || 0,
    targetYaw: p.yaw || 0,
    mesh,
    speakDot
  });
}

function removeRemotePlayer(id) {
  const rp = remotePlayers.get(id);
  if (!rp) return;
  scene.remove(rp.mesh);
  remotePlayers.delete(id);
}

function updateOnlineCount() {
  onlineCountEl.textContent = String(1 + remotePlayers.size);
  if (!playersDrawer.classList.contains('hidden')) {
    renderPlayersList();
  }
}

// Start Game Handler
startBtn.addEventListener('click', () => {
  const name = nameInput.value.trim() || 'سائق كازاوي';
  try { localStorage.setItem('casa_drive_name', name); } catch {}

  const spawn = getDistrictById(spawnSelect.value);
  selfState.x = spawn.x + (Math.random() * 14 - 7);
  selfState.z = spawn.z + (Math.random() * 14 - 7);
  selfState.yaw = spawn.spawnYaw || 0;
  selfState.speed = 0;

  scene.remove(playerCar);
  playerCar = buildVehicleMesh(selectedVehicle, selectedColor);
  playerCar.position.set(selfState.x, 0, selfState.z);
  playerCar.rotation.y = selfState.yaw;
  scene.add(playerCar);

  voice.setVoiceMode(selectedVoiceMode);
  syncVoiceModeUI();
  audio.init();

  hasJoined = true;
  entryOverlay.classList.add('hidden');
  hud.classList.remove('hidden');

  lastDistrictId = spawn.id;
  showToast(spawn.arrivalVoice, 4200);
  audio.speakArabic(spawn.arrivalVoice);

  if (!ws || ws.readyState === WebSocket.CLOSED) {
    connectSocket();
  } else if (ws.readyState === WebSocket.OPEN) {
    sendJoinPacket();
  }
});

// Pre-connect socket silently for fast join
connectSocket();

// ---- Resize Handler ----
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---- Physics & Minimap Loop ----
function resolveCollisions(nx, nz) {
  let x = Math.max(WORLD_BOUNDS.minX + 185, Math.min(WORLD_BOUNDS.maxX - 30, nx));
  let z = Math.max(-522, Math.min(WORLD_BOUNDS.maxZ - 80, nz));

  // Keep car out of west ocean past Corniche
  if (x < -775) x = -775;

  // Soft bounce against building footprints
  for (const b of buildingColliders) {
    const dx = x - b.x;
    const dz = z - b.z;
    if (Math.abs(dx) < b.hw && Math.abs(dz) < b.hd) {
      const penX = b.hw - Math.abs(dx);
      const penZ = b.hd - Math.abs(dz);
      if (penX < penZ) {
        x += dx > 0 ? penX : -penX;
      } else {
        z += dz > 0 ? penZ : -penZ;
      }
      selfState.speed *= 0.45;
    }
  }
  return { x, z };
}

function drawMinimap() {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  minimapCtx.clearRect(0, 0, w, h);

  // Dark GPS radar background
  minimapCtx.fillStyle = '#0d1b26';
  minimapCtx.fillRect(0, 0, w, h);

  // View range around player (meters)
  const range = 520;
  const cx = w / 2;
  const cy = h / 2;
  const scale = w / (range * 2);

  const toMap = (wx, wz) => [cx + (wx - selfState.x) * scale, cy + (wz - selfState.z) * scale];

  // Ocean overlay (North & West of Casablanca)
  minimapCtx.fillStyle = '#0b4f6c';
  const [, seaNorthY] = toMap(0, -545);
  if (seaNorthY > 0) minimapCtx.fillRect(0, 0, w, Math.min(h, seaNorthY));
  const [seaWestX] = toMap(-805, 0);
  if (seaWestX > 0) minimapCtx.fillRect(0, 0, Math.min(w, seaWestX), h);

  // Boulevards
  minimapCtx.strokeStyle = '#3b4e5e';
  minimapCtx.lineWidth = 7;
  for (const r of EAST_WEST_ROADS) {
    const [, y] = toMap(0, r.z);
    if (y >= -20 && y <= h + 20) {
      minimapCtx.beginPath();
      minimapCtx.moveTo(0, y);
      minimapCtx.lineTo(w, y);
      minimapCtx.stroke();
    }
  }
  for (const r of NORTH_SOUTH_ROADS) {
    const [x] = toMap(r.x, 0);
    if (x >= -20 && x <= w + 20) {
      minimapCtx.beginPath();
      minimapCtx.moveTo(x, 0);
      minimapCtx.lineTo(x, h);
      minimapCtx.stroke();
    }
  }

  // Casa Tramway T1 line in red
  const [, tramY] = toMap(0, TRAM_ROUTE.z);
  minimapCtx.strokeStyle = '#ef4444';
  minimapCtx.lineWidth = 2.5;
  minimapCtx.setLineDash([7, 5]);
  minimapCtx.beginPath();
  minimapCtx.moveTo(0, tramY);
  minimapCtx.lineTo(w, tramY);
  minimapCtx.stroke();
  minimapCtx.setLineDash([]);

  // Destination GPS Route line
  if (activeDestination) {
    const [dx, dy] = toMap(activeDestination.x, activeDestination.z);
    minimapCtx.strokeStyle = '#38bdf8';
    minimapCtx.lineWidth = 4;
    minimapCtx.beginPath();
    minimapCtx.moveTo(cx, cy);
    minimapCtx.lineTo(dx, dy);
    minimapCtx.stroke();

    minimapCtx.fillStyle = '#38bdf8';
    minimapCtx.beginPath();
    minimapCtx.arc(dx, dy, 8, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  // Real Casablanca District labels on GPS
  minimapCtx.font = 'bold 16px Cairo, sans-serif';
  minimapCtx.textAlign = 'center';
  minimapCtx.textBaseline = 'middle';
  for (const d of DISTRICTS) {
    const [mx, my] = toMap(d.x, d.z);
    if (mx < -40 || mx > w + 40 || my < -20 || my > h + 20) continue;
    minimapCtx.fillStyle = 'rgba(0,0,0,0.65)';
    minimapCtx.fillText(d.nameAr, mx + 1, my + 1);
    minimapCtx.fillStyle = '#fde68a';
    minimapCtx.fillText(d.nameAr, mx, my);
  }

  // Remote Players (with green voice ring if talking)
  for (const rp of remotePlayers.values()) {
    const [px, py] = toMap(rp.mesh.position.x, rp.mesh.position.z);
    if (px < -12 || px > w + 12 || py < -12 || py > h + 12) continue;
    if (rp.speaking) {
      minimapCtx.strokeStyle = '#10b981';
      minimapCtx.lineWidth = 4;
      minimapCtx.beginPath();
      minimapCtx.arc(px, py, 12, 0, Math.PI * 2);
      minimapCtx.stroke();
    }
    minimapCtx.fillStyle = rp.color || '#38bdf8';
    minimapCtx.beginPath();
    minimapCtx.arc(px, py, 6.5, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  // Self GPS directional arrow
  minimapCtx.save();
  minimapCtx.translate(cx, cy);
  minimapCtx.rotate(-selfState.yaw);
  minimapCtx.fillStyle = selfState.speaking ? '#10b981' : '#f8fafc';
  minimapCtx.beginPath();
  minimapCtx.moveTo(0, -11);
  minimapCtx.lineTo(8, 9);
  minimapCtx.lineTo(0, 5);
  minimapCtx.lineTo(-8, 9);
  minimapCtx.closePath();
  minimapCtx.fill();
  minimapCtx.restore();
}

const clock = new THREE.Clock();
let orbitAngle = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());

  // Animate Casa Tramway T1 along Boulevard Mohammed V
  if (tramGroup) {
    tramX += tramDir * 19 * dt;
    if (tramX > TRAM_ROUTE.maxX) tramDir = -1;
    if (tramX < TRAM_ROUTE.minX) tramDir = 1;
    tramGroup.position.x = tramX;

    if (hasJoined) {
      const tramDist = Math.hypot(tramX - selfState.x, TRAM_ROUTE.z - selfState.z);
      if (tramDist < 95) audio.playTramBell(tramDist);
    }
  }

  // Animate AI Casablanca Traffic
  for (const car of aiCars) {
    car.pos += car.dir * car.speed * dt;
    if (car.axis === 'ew') {
      if (car.pos > 1050) car.pos = -780;
      if (car.pos < -780) car.pos = 1050;
      car.mesh.position.set(car.pos, 0, car.road.z + (car.dir > 0 ? 5.2 : -5.2));
      car.mesh.rotation.y = car.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    } else {
      if (car.pos > 520) car.pos = -500;
      if (car.pos < -500) car.pos = 520;
      car.mesh.position.set(car.road.x + (car.dir > 0 ? -5.2 : 5.2), 0, car.pos);
      car.mesh.rotation.y = car.dir > 0 ? Math.PI : 0;
    }
  }

  if (!hasJoined) {
    // Scenic rotating camera around Twin Center / Maarif
    orbitAngle += dt * 0.16;
    camera.position.set(Math.cos(orbitAngle) * 105, 42, Math.sin(orbitAngle) * 105 - 15);
    camera.lookAt(-28, 28, -42);
    renderer.render(scene, camera);
    return;
  }

  // ---- Player Driving Physics ----
  const forward = keys.has('ArrowUp') || keys.has('KeyW');
  const backward = keys.has('ArrowDown') || keys.has('KeyS');
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  const handbrake = keys.has('Space');

  const maxSpeed = 62;
  const accel = 42;
  const brakeForce = 64;

  if (forward) {
    selfState.speed += accel * dt;
  } else if (backward) {
    selfState.speed -= (selfState.speed > 0 ? brakeForce : accel * 0.65) * dt;
  } else {
    selfState.speed *= Math.pow(0.28, dt);
  }

  if (handbrake) {
    selfState.speed *= Math.pow(0.06, dt);
  }
  selfState.speed = Math.max(-22, Math.min(maxSpeed, selfState.speed));

  const steerInput = (left ? 1 : 0) - (right ? 1 : 0);
  const turnStrength = Math.min(1, Math.abs(selfState.speed) / 9) * (selfState.speed >= 0 ? 1 : -1);
  selfState.yaw += steerInput * 2.15 * turnStrength * dt;

  const nx = selfState.x - Math.sin(selfState.yaw) * selfState.speed * dt;
  const nz = selfState.z - Math.cos(selfState.yaw) * selfState.speed * dt;
  const pos = resolveCollisions(nx, nz);
  selfState.x = pos.x;
  selfState.z = pos.z;

  playerCar.position.set(selfState.x, 0, selfState.z);
  playerCar.rotation.y = selfState.yaw;

  // Spin wheels & brake lights
  const wheelSpin = selfState.speed * dt * 2.2;
  for (const w of playerCar.userData.wheels || []) w.rotation.x -= wheelSpin;
  if (playerCar.userData.tailMat) {
    playerCar.userData.tailMat.emissiveIntensity = (backward || handbrake) ? 2.4 : 0.7;
  }

  // Smooth Camera modes
  if (cameraMode === 0) {
    // Chase camera behind car
    const targetCamX = selfState.x + Math.sin(selfState.yaw) * 14.5;
    const targetCamZ = selfState.z + Math.cos(selfState.yaw) * 14.5;
    camera.position.x += (targetCamX - camera.position.x) * Math.min(1, dt * 8);
    camera.position.y += (6.2 - camera.position.y) * Math.min(1, dt * 8);
    camera.position.z += (targetCamZ - camera.position.z) * Math.min(1, dt * 8);
    camera.lookAt(
      selfState.x - Math.sin(selfState.yaw) * 8,
      2.1,
      selfState.z - Math.cos(selfState.yaw) * 8
    );
  } else if (cameraMode === 1) {
    // Hood / driver view
    camera.position.set(
      selfState.x - Math.sin(selfState.yaw) * 0.4,
      2.25,
      selfState.z - Math.cos(selfState.yaw) * 0.4
    );
    camera.lookAt(
      selfState.x - Math.sin(selfState.yaw) * 28,
      1.8,
      selfState.z - Math.cos(selfState.yaw) * 28
    );
  } else {
    // High aerial GPS view
    camera.position.x += (selfState.x - camera.position.x) * Math.min(1, dt * 5);
    camera.position.y += (92 - camera.position.y) * Math.min(1, dt * 5);
    camera.position.z += (selfState.z + 55 - camera.position.z) * Math.min(1, dt * 5);
    camera.lookAt(selfState.x, 0, selfState.z);
  }

  // Interpolate Remote Players
  for (const rp of remotePlayers.values()) {
    rp.mesh.position.x += (rp.targetX - rp.mesh.position.x) * Math.min(1, dt * 10);
    rp.mesh.position.z += (rp.targetZ - rp.mesh.position.z) * Math.min(1, dt * 10);
    rp.mesh.rotation.y += (rp.targetYaw - rp.mesh.rotation.y) * Math.min(1, dt * 10);
    if (rp.speakDot) rp.speakDot.visible = Boolean(rp.speaking);
  }

  // Update GPS Location & Speedometer
  const loc = getCurrentLocation(selfState.x, selfState.z);
  selfState.district = loc.district.nameAr;
  selfState.street = loc.streetAr;
  hudDistrict.textContent = `${loc.district.nameAr} · ${loc.district.nameFr}`;
  hudStreet.textContent = loc.streetAr;
  hudCoords.textContent = `${loc.lat.toFixed(4)}° N, ${loc.lon.toFixed(4)}° W`;
  speedNum.textContent = String(Math.round(Math.abs(selfState.speed) * 2.1));

  if (loc.district.id !== lastDistrictId) {
    lastDistrictId = loc.district.id;
    showToast(`أنت الآن في ${loc.district.nameAr} (${loc.district.nameFr})`, 3200);
  }

  if (activeDestination) {
    const dist = Math.round(Math.hypot(activeDestination.x - selfState.x, activeDestination.z - selfState.z));
    if (dist < 42) {
      showToast(activeDestination.arrivalVoice, 5000);
      audio.speakArabic(activeDestination.arrivalVoice);
      activeDestination = null;
      destBeacon.visible = false;
      hudRouteText.textContent = 'الوجهة: وصلت بالسلامة! ✓';
    } else {
      const distLabel = dist >= 1000 ? `${(dist / 1000).toFixed(1)} كم` : `${dist} م`;
      hudRouteText.textContent = `إلى ${activeDestination.nameAr} · ${distLabel}`;
    }
  }

  // Soundscape & 3D spatial voice update
  const drifting = Math.abs(steerInput) > 0.5 && (handbrake || Math.abs(selfState.speed) > 38);
  audio.updateDriving(Math.abs(selfState.speed) * 2, forward, drifting, distanceToOcean(selfState.x, selfState.z));
  voice.updateSpatialAudio(selfState, remotePlayers);

  // Rotate destination beacon subtly
  if (destBeacon && destBeacon.visible) {
    destBeacon.rotation.y += dt * 1.4;
  }

  // Network sync ~16Hz
  const now = performance.now();
  if (now - lastNetSend > 62) {
    lastNetSend = now;
    wsSend({
      type: 'update',
      x: Number(selfState.x.toFixed(2)),
      z: Number(selfState.z.toFixed(2)),
      yaw: Number(selfState.yaw.toFixed(3)),
      speed: Math.round(selfState.speed * 2.1),
      district: selfState.district,
      street: selfState.street
    });
  }

  drawMinimap();
  renderer.render(scene, camera);
}

animate();
