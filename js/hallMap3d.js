/* =====================================================================
   CẤP 2: ĐẠI SẢNH LINH ĐƯỜNG 3D (8 KHU A–H + CHÚ TIỂU 1M7 ĐI BỘ)
   - Bàn Thờ Chư Hương Linh chính diện ở cuối sảnh (phía Bắc, -Z)
   - Cửa chính ở phía Nam (+Z)
   - 4 Khu bên trái (A, B, C, D) và 4 Khu bên phải (E, F, G, H) đối xứng
   - Chú Tiểu 3D 1m7 đi bộ dẫn đường trên lối đi giữa, có D-pad & chạm hỏi
   ===================================================================== */
import { loadThree, supportsWebGL } from './threeLoader.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function shortestAngleDiff(from, to) {
  let d = (to - from + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

function fmt(n) {
  return Number(n || 0).toLocaleString('vi-VN');
}

function makeSpeechBubbleTexture(THREE, title, sub = 'Chạm để nói hoặc gõ tên') {
  const c = document.createElement('canvas');
  c.width = 920;
  c.height = 296;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 920, 296);

  ctx.fillStyle = '#fffdf5';
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.roundRect(16, 14, 888, 218, 48);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.moveTo(426, 232);
  ctx.lineTo(494, 232);
  ctx.lineTo(460, 284);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#7c1414';
  ctx.font = "bold 62px 'Segoe UI', Roboto, sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(title || '').slice(0, 28), 460, 92);

  ctx.fillStyle = '#5c4434';
  ctx.font = "700 40px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(String(sub || '').slice(0, 34), 460, 174);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeKhuTopTexture(THREE, khu, hiCount, maxAniso = 8) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 512;
  const ctx = c.getContext('2d');

  const isHi = hiCount > 0;
  ctx.fillStyle = isHi ? '#8a2c0f' : '#5d2e17';
  ctx.fillRect(0, 0, 640, 512);

  ctx.strokeStyle = isHi ? '#fde047' : '#d99b26';
  ctx.lineWidth = isHi ? 20 : 14;
  ctx.strokeRect(10, 10, 620, 492);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = "bold 124px Georgia, 'Times New Roman', serif";
  ctx.fillText(`KHU ${khu.id}`, 320, 155);

  const pct = khu.total ? Math.round((khu.filled / khu.total) * 100) : 0;
  ctx.fillStyle = isHi ? '#fef08a' : '#ffeaa7';
  ctx.font = "bold 46px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(
    isHi ? `★ ${hiCount} KQ • ${pct}% đầy` : `${fmt(khu.filled)} / ${fmt(khu.total)} LV`,
    320,
    290
  );

  const tnCount = khu.thaiNhiOs ? khu.thaiNhiOs.size : 0;
  ctx.fillStyle = '#f3d5a5';
  ctx.font = "600 34px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(
    tnCount > 0 ? `${fmt(khu.os.size)} ô • ${tnCount} ô Thai Nhi` : `${fmt(khu.os.size)} ô • ${pct}% đã thờ`,
    320,
    355
  );

  // Thanh tiến độ đầy/trống/hồng sen thai nhi
  const padX = 56, barY = 408, barW = 528, barH = 44;
  ctx.fillStyle = '#26140c';
  ctx.fillRect(padX, barY, barW, barH);

  let emptyO = 0, partO = 0, fullO = 0, lotusO = 0;
  khu.os.forEach((arr, oNum) => {
    if (khu.thaiNhiOs && khu.thaiNhiOs.has(oNum)) {
      lotusO++;
      return;
    }
    const f = arr.filter(r => r.t).length;
    if (f === 0) emptyO++;
    else if (f >= arr.length) fullO++;
    else partO++;
  });
  const totO = Math.max(1, emptyO + partO + fullO + lotusO);
  const segs = [
    [emptyO, '#27ae60'],
    [partO, '#e0a526'],
    [fullO, '#c0392b'],
    [lotusO, '#ec4899']
  ];
  let curX = padX;
  segs.forEach(([cnt, col]) => {
    if (!cnt) return;
    const sw = (cnt / totO) * barW;
    ctx.fillStyle = col;
    ctx.fillRect(curX, barY, sw, barH);
    curX += sw;
  });
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(padX, barY, barW, barH);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeKhuFrontShelvesTexture(THREE, khu, isHi) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#471912';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 12, cols = 10, pad = 10;
  const availW = 256 - pad * 2, availH = 256 - pad * 2;
  const rowH = availH / rows, colW = availW / cols;
  const pct = khu.total ? khu.filled / khu.total : 0;

  let idx = 0;
  const tot = rows * cols;
  for (let r = 0; r < rows; r++) {
    const py = pad + (rows - 1 - r) * rowH;
    ctx.fillStyle = '#c8962e';
    ctx.fillRect(pad, py + rowH - 2, availW, 2);
    for (let col = 0; col < cols; col++) {
      const frac = idx / tot;
      ctx.fillStyle = frac < pct * 0.65 ? '#c0392b' : frac < pct ? '#e0a526' : '#27ae60';
      ctx.fillRect(pad + col * colW + 1.5, py + 1.5, Math.max(2, colW - 3), Math.max(2, rowH - 4));
      idx++;
    }
  }

  ctx.strokeStyle = isHi ? '#fde047' : '#d99b26';
  ctx.lineWidth = isHi ? 10 : 6;
  ctx.strokeRect(4, 4, 248, 248);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAltarBannerTexture(THREE, title = 'BÀN THỜ CHƯ HƯƠNG LINH') {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#5c1212';
  ctx.fillRect(0, 0, 768, 256);
  ctx.strokeStyle = '#f5c542';
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, 748, 236);

  ctx.fillStyle = '#fde047';
  ctx.font = '88px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('☸', 384, 92);

  ctx.fillStyle = '#fef08a';
  ctx.font = "bold 46px Georgia, 'Times New Roman', serif";
  ctx.fillText(title, 384, 186);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorLabelTexture(THREE, text, { fg = '#8b6a46', w = 384, h = 96, fontSize = 36 } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.font = `bold ${fontSize}px 'Segoe UI', Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Chú Tiểu 3D cao 1m70 có hoạt ảnh bước đi, vung tay, nháy mắt & bong bóng hỏi
 */
function buildWalkwayMonk170(THREE, heightM = 1.70) {
  const outer = new THREE.Group();
  const rig = new THREE.Group();
  outer.add(rig);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfbe0c4, roughness: 0.6 });
  const blushMat = new THREE.MeshStandardMaterial({ color: 0xf8a5a5, roughness: 0.7, transparent: true, opacity: 0.5 });
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.76 });
  const robeDarkMat = new THREE.MeshStandardMaterial({ color: 0x6b3b14, roughness: 0.8 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 });
  const sandalMat = new THREE.MeshStandardMaterial({ color: 0x4a2511, roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1f140e, roughness: 0.2 });
  const beadMat = new THREE.MeshStandardMaterial({ color: 0x5c2c12, roughness: 0.35, metalness: 0.2 });

  const leftFoot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.19), sandalMat);
  leftFoot.position.set(-0.08, 0.028, 0.02);
  rig.add(leftFoot);

  const rightFoot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.19), sandalMat);
  rightFoot.position.set(0.08, 0.028, 0.02);
  rig.add(rightFoot);

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.26, 0.82, 18), robeMat);
  lower.position.y = 0.46;
  lower.castShadow = true;
  rig.add(lower);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.43, 18), robeMat);
  upper.position.y = 1.08;
  upper.castShadow = true;
  rig.add(upper);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.022, 8, 20), robeDarkMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.90;
  rig.add(belt);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 12), robeMat);
  shoulders.scale.set(1.06, 0.52, 0.86);
  shoulders.position.y = 1.28;
  rig.add(shoulders);

  const colL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.03), sashMat);
  colL.position.set(-0.05, 1.22, 0.165);
  colL.rotation.z = -0.36;
  rig.add(colL);
  const colR = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.03), sashMat);
  colR.position.set(0.05, 1.22, 0.165);
  colR.rotation.z = 0.36;
  rig.add(colR);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), beadMat);
    bead.position.set(Math.sin(a) * 0.15, 1.30 - Math.cos(a) * 0.05, Math.cos(a) * 0.15);
    rig.add(bead);
  }

  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.31, 6, 10), robeMat);
  leftArm.position.set(-0.20, 1.06, 0.08);
  leftArm.rotation.z = 0.25;
  leftArm.rotation.x = 0.35;
  rig.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.31, 6, 10), robeMat);
  rightArm.position.set(0.20, 1.06, 0.08);
  rightArm.rotation.z = -0.25;
  rightArm.rotation.x = 0.35;
  rig.add(rightArm);

  const hands = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), skinMat);
  hands.scale.set(0.85, 1.1, 0.7);
  hands.position.set(0, 1.04, 0.21);
  rig.add(hands);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.07, 0.08, 10), skinMat);
  neck.position.y = 1.35;
  rig.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.525;
  rig.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 20, 20), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  [-0.17, 0.17].forEach(ex => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), skinMat);
    ear.scale.set(0.6, 1.15, 0.7);
    ear.position.set(ex, -0.01, 0);
    headGroup.add(ear);
  });

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 10), eyeMat);
  eyeL.position.set(-0.058, 0.015, 0.16);
  headGroup.add(eyeL);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 10), eyeMat);
  eyeR.position.set(0.058, 0.015, 0.16);
  headGroup.add(eyeR);

  [-0.095, 0.095].forEach(bx => {
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), blushMat);
    blush.scale.set(1.2, 0.7, 0.35);
    blush.position.set(bx, -0.022, 0.152);
    headGroup.add(blush);
  });

  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.036, 0.006, 6, 12, Math.PI * 0.85),
    new THREE.MeshBasicMaterial({ color: 0x993d2b })
  );
  smile.position.set(0, -0.045, 0.162);
  smile.rotation.z = Math.PI * 1.075;
  headGroup.add(smile);

  const bindi = new THREE.Mesh(
    new THREE.SphereGeometry(0.01, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  bindi.position.set(0, 0.068, 0.168);
  headGroup.add(bindi);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.011, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.48 })
  );
  halo.position.set(0, 1.52, -0.10);
  rig.add(halo);

  // Vòng sáng dưới chân
  const footRing = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.40, 24),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.6 })
  );
  footRing.rotation.x = -Math.PI / 2;
  footRing.position.y = 0.012;
  outer.add(footRing);

  const scale = heightM / 1.70;
  rig.scale.setScalar(scale);

  // Bong bóng thoại phía trên đầu Chú Tiểu
  const bubbleTex = makeSpeechBubbleTexture(THREE, '🙏 Thí chủ tìm ai?');
  const bubbleMat = new THREE.SpriteMaterial({ map: bubbleTex, transparent: true, depthTest: false });
  const bubbleSprite = new THREE.Sprite(bubbleMat);
  bubbleSprite.scale.set(2.35, 0.76, 1);
  bubbleSprite.position.set(0, heightM + 0.52, 0);
  bubbleSprite.userData = { isMonk: true };
  outer.add(bubbleSprite);

  // Hitbox vô hình giúp chạm vào Chú Tiểu thật dễ
  const hitBox = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, heightM + 0.3, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitBox.position.y = heightM * 0.5;
  hitBox.userData = { isMonk: true };
  outer.add(hitBox);

  return {
    group: outer,
    rig,
    leftFoot,
    rightFoot,
    leftArm,
    rightArm,
    hands,
    headGroup,
    halo,
    bubbleSprite,
    hitMeshes: [hitBox, bubbleSprite]
  };
}

export function createHallMap3DController({
  mountEl,
  titleEl,
  statusEl,
  controlsEl,
  personHeightCm = 170,
  onBackToTemple,
  onSelectKhu,
  onClickMonk
}) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let hallGroup = null;
  let monkActor = null;
  let rafId = 0;
  let resizeObs = null;
  let initialized = false;
  let paused = false;
  let disposed = false;

  const HALL_W = 11.4;
  const HALL_D = 12.2;

  const state = {
    khus: [],
    highlightKhus: new Map(), // khuId -> count
    khuSpots: new Map(),      // khuId -> { side, cx, cz, standX, standZ, faceYaw }
    clickableKhuMeshes: [],
    clickableMonkMeshes: [],
    walkableMeshes: [],
    destMarker: null,
    beaconMeshes: [],
    nearKhuId: null
  };

  // Trạng thái di chuyển của Chú Tiểu 1m7 trên lối đi giữa
  const walk = {
    x: 0,
    z: 4.5,
    yaw: Math.PI, // quay mặt hướng vào trong Bàn Thờ (-Z)
    speed: 4.4,
    phase: 0,
    queue: [],
    onArrive: null,
    activeDir: { x: 0, z: 0 },
    keys: new Set()
  };

  // Quỹ đạo camera trong Đại sảnh
  const orbit = {
    yaw: 0.0,
    pitch: 0.72,
    dist: 13.8,
    targetYaw: 0.0,
    targetPitch: 0.72,
    targetDist: 13.8,
    lookX: 0,
    lookZ: 0.2,
    targetLookX: 0,
    targetLookZ: 0.2,
    followMonk: false,
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    pointers: new Map(),
    pinchStartDist: 0,
    pinchStartCamDist: 13.8
  };

  function setStatus(msg) {
    if (!statusEl) return;
    if (!msg) {
      statusEl.hidden = true;
      statusEl.textContent = '';
    } else {
      statusEl.hidden = false;
      statusEl.textContent = msg;
    }
  }

  function setMonkBubble(title, sub = 'Chạm Chú Tiểu để hỏi') {
    if (!THREE || !monkActor || !monkActor.bubbleSprite) return;
    const mat = monkActor.bubbleSprite.material;
    if (mat.map) mat.map.dispose();
    mat.map = makeSpeechBubbleTexture(THREE, title, sub);
    mat.needsUpdate = true;
  }

  function resetCamera() {
    orbit.followMonk = false;
    orbit.targetYaw = 0;
    orbit.targetPitch = 0.72;
    orbit.targetDist = window.innerWidth < 700 ? 15.8 : 13.6;
    orbit.targetLookX = 0;
    orbit.targetLookZ = 0.1;
  }

  function clearGroup(group) {
    while (group.children.length) {
      const ch = group.children[0];
      group.remove(ch);
      ch.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach(m => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
    }
  }

  function buildHallScene({ resetMonk = false } = {}) {
    if (!THREE || !hallGroup) return;
    clearGroup(hallGroup);
    state.clickableKhuMeshes = [];
    state.clickableMonkMeshes = [];
    state.walkableMeshes = [];
    state.destMarker = null;
    state.khuSpots.clear();
    state.beaconMeshes = [];

    const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

    const floorMat = new THREE.MeshStandardMaterial({ color: 0xf4ead8, roughness: 0.85 });
    const runnerMat = new THREE.MeshStandardMaterial({ color: 0xa63a2b, roughness: 0.82 });
    const runnerBorderMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.5 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xfbf3e2, roughness: 0.88 });
    const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x5c2314, roughness: 0.65 });
    const redWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c1818, roughness: 0.55 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.55 });

    // 1. Sàn đại sảnh & thảm đỏ lối đi giữa (nhấn vào sàn/thảm để điều khiển Chú Tiểu đi đến)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(HALL_W, 0.24, HALL_D), floorMat);
    floor.position.y = -0.12;
    floor.receiveShadow = true;
    hallGroup.add(floor);
    state.walkableMeshes.push(floor);

    const runner = new THREE.Mesh(new THREE.PlaneGeometry(2.1, HALL_D - 1.6), runnerMat);
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(0, 0.008, 0.35);
    runner.receiveShadow = true;
    hallGroup.add(runner);
    state.walkableMeshes.push(runner);

    // Vòng sáng định vị điểm đến trên sàn khi người dùng chạm màn hình di chuyển Chú Tiểu
    const destGroup = new THREE.Group();
    const destOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.34, 28),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    destOuter.rotation.x = -Math.PI / 2;
    destGroup.add(destOuter);
    const destInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 20),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    destInner.rotation.x = -Math.PI / 2;
    destInner.position.y = 0.002;
    destGroup.add(destInner);
    destGroup.position.set(0, 0.02, 0);
    destGroup.visible = false;
    hallGroup.add(destGroup);
    state.destMarker = destGroup;

    [-1.1, 1.1].forEach(rx => {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.08, HALL_D - 1.6), runnerBorderMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(rx, 0.01, 0.35);
      hallGroup.add(strip);
    });

    // Chữ "LỐI ĐI GIỮA" & "CỬA CHÍNH" trên sàn
    const walkLbl = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.55),
      new THREE.MeshBasicMaterial({ map: makeFloorLabelTexture(THREE, 'LỐI ĐI GIỮA', { fg: '#fef3c7', fontSize: 34 }), transparent: true })
    );
    walkLbl.rotation.x = -Math.PI / 2;
    walkLbl.position.set(0, 0.015, 2.0);
    hallGroup.add(walkLbl);

    const gateLbl = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.65),
      new THREE.MeshBasicMaterial({ map: makeFloorLabelTexture(THREE, '⬇ CỬA CHÍNH ⬇', { fg: '#7c1818', fontSize: 34 }), transparent: true })
    );
    gateLbl.rotation.x = -Math.PI / 2;
    gateLbl.position.set(0, 0.015, 5.55);
    hallGroup.add(gateLbl);

    // 2. Tường bao thấp (để camera nhìn trên xuống không bị che khuất)
    const wallH = 1.9;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(HALL_W, wallH + 0.9, 0.25), wallMat);
    backWall.position.set(0, (wallH + 0.9) / 2, -HALL_D / 2);
    hallGroup.add(backWall);

    [-HALL_W / 2, HALL_W / 2].forEach(wx => {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallH, HALL_D), wallMat);
      sw.position.set(wx, wallH / 2, 0);
      hallGroup.add(sw);
    });

    // 3. Bàn Thờ Chư Hương Linh chính diện cuối sảnh (z = -4.9)
    const altarGroup = new THREE.Group();
    altarGroup.position.set(0, 0, -4.95);

    const altarStep = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 1.85), woodDarkMat);
    altarStep.position.y = 0.11;
    altarGroup.add(altarStep);

    const altarTable = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.12, 1.15), redWoodMat);
    altarTable.position.set(0, 0.78, -0.15);
    altarTable.castShadow = true;
    altarGroup.add(altarTable);

    const altarTrim = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.1, 1.24), goldMat);
    altarTrim.position.set(0, 1.36, -0.15);
    altarGroup.add(altarTrim);

    // Lư hương & 2 đèn sen trên bàn thờ
    const incense = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.28, 14), goldMat);
    incense.position.set(0, 1.54, 0.05);
    altarGroup.add(incense);

    [-1.25, 1.25].forEach(lx => {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.9 })
      );
      lamp.position.set(lx, 1.62, 0.05);
      altarGroup.add(lamp);
    });

    // Bảng BÀN THỜ CHƯ HƯƠNG LINH treo trang nghiêm phía sau
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.26),
      new THREE.MeshBasicMaterial({ map: makeAltarBannerTexture(THREE) })
    );
    banner.position.set(0, 2.25, -0.82);
    altarGroup.add(banner);
    hallGroup.add(altarGroup);

    // 4. Bố trí 8 Khu đối xứng: Trái A–D (từ Cửa chính vào Bàn thờ), Phải E–H
    const leftKhus = state.khus.slice(0, Math.ceil(state.khus.length / 2));
    const rightKhus = state.khus.slice(Math.ceil(state.khus.length / 2));
    const cabW = 2.65;
    const cabD = 2.05;
    const cabH = 1.92;

    const placeBank = (list, side) => {
      const count = list.length;
      if (!count) return;
      const cx = side === 'L' ? -3.75 : 3.75;
      const standX = side === 'L' ? -1.45 : 1.45;
      const faceYaw = side === 'L' ? -Math.PI / 2 : Math.PI / 2;

      list.forEach((khu, idx) => {
        // Từ cửa chính (z = +3.8) vào gần bàn thờ (z = -2.8)
        const frac = count === 1 ? 0.5 : idx / (count - 1);
        const cz = 3.75 - frac * 6.6;
        const hi = state.highlightKhus.get(khu.id) || 0;

        const topTex = makeKhuTopTexture(THREE, khu, hi, maxAniso);
        const frontTex = makeKhuFrontShelvesTexture(THREE, khu, hi > 0);

        const bodyMat = new THREE.MeshStandardMaterial({ color: hi > 0 ? 0x7c2d12 : 0x5c2314, roughness: 0.6 });
        const topMat = new THREE.MeshBasicMaterial({ map: topTex });
        const frontMat = new THREE.MeshBasicMaterial({ map: frontTex });

        // BoxGeometry material order: [+X, -X, +Y (top), -Y, +Z, -Z]
        // Mặt quay vào lối đi giữa: nếu bên Trái (-X) -> mặt +X; nếu bên Phải (+X) -> mặt -X
        const mats = [
          side === 'L' ? frontMat : bodyMat,
          side === 'R' ? frontMat : bodyMat,
          topMat,
          bodyMat,
          bodyMat,
          bodyMat
        ];

        const mesh = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, cabD), mats);
        mesh.position.set(cx, cabH / 2, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { khuId: khu.id };
        hallGroup.add(mesh);
        state.clickableKhuMeshes.push(mesh);

        // Viền phát sáng nếu Khu có kết quả tìm kiếm
        if (hi > 0) {
          const glowRing = new THREE.Mesh(
            new THREE.BoxGeometry(cabW + 0.12, 0.12, cabD + 0.12),
            new THREE.MeshBasicMaterial({ color: 0xfacc15 })
          );
          glowRing.position.set(cx, cabH + 0.06, cz);
          hallGroup.add(glowRing);
          state.beaconMeshes.push(glowRing);
        }

        state.khuSpots.set(khu.id, { side, cx, cz, standX, standZ: cz, faceYaw });
      });
    };

    placeBank(leftKhus, 'L');
    placeBank(rightKhus, 'R');

    // 5. Chú Tiểu 3D 1m7 đi bộ trên lối đi giữa
    const heightM = clamp((Number(personHeightCm) || 170) / 100, 1.3, 2.0);
    monkActor = buildWalkwayMonk170(THREE, heightM);
    if (resetMonk) {
      walk.x = 0;
      walk.z = 4.4;
      walk.yaw = Math.PI;
      walk.queue = [];
      walk.onArrive = null;
    }
    monkActor.group.position.set(walk.x, 0, walk.z);
    monkActor.group.rotation.y = walk.yaw;
    hallGroup.add(monkActor.group);
    state.clickableMonkMeshes = monkActor.hitMeshes;
  }

  function updateNearKhuUi() {
    let bestId = null;
    let bestD = Infinity;
    state.khuSpots.forEach((sp, id) => {
      const d = Math.hypot(walk.x - sp.standX, walk.z - sp.standZ);
      if (d < bestD) {
        bestD = d;
        bestId = id;
      }
    });
    const nextNear = bestD <= 2.4 ? bestId : null;
    if (nextNear !== state.nearKhuId) {
      state.nearKhuId = nextNear;
      const enterBtn = controlsEl && controlsEl.querySelector('[data-f3d-enter]');
      if (enterBtn) {
        if (nextNear) {
          enterBtn.hidden = false;
          enterBtn.textContent = `🚪 Vào Khu ${nextNear}`;
          enterBtn.dataset.khuId = nextNear;
        } else {
          enterBtn.hidden = true;
        }
      }
    }
  }

  function hideDestMarker() {
    if (state.destMarker) state.destMarker.visible = false;
  }

  function walkMonkToPoint(worldX, worldZ) {
    const tx = clamp(worldX, -2.05, 2.05);
    const tz = clamp(worldZ, -3.55, 5.15);
    if (Math.hypot(tx - walk.x, tz - walk.z) < 0.16) return;

    walk.queue = [{ x: tx, z: tz }];
    orbit.followMonk = false;
    setStatus('');

    if (state.destMarker) {
      state.destMarker.position.set(tx, 0.02, tz);
      state.destMarker.visible = true;
    }

    walk.onArrive = () => {
      hideDestMarker();
      setMonkBubble('🙏 Thí chủ tìm ai?', 'Chạm Chú Tiểu để hỏi');
    };
  }

  function walkMonkToKhu(khuId, { autoEnter = true, onArrived = null } = {}) {
    hideDestMarker();
    const id = String(khuId || '').toUpperCase();
    const sp = state.khuSpots.get(id);
    if (!sp) {
      if (autoEnter && onSelectKhu) onSelectKhu(id);
      if (onArrived) onArrived();
      return;
    }

    // Lộ trình an toàn: ra giữa lối đi -> đi tới độ sâu Z của Khu -> tiến sát trước mặt tủ Khu
    const pts = [];
    if (Math.abs(walk.x) > 0.65 && Math.abs(walk.z - sp.standZ) > 0.9) {
      pts.push({ x: 0, z: walk.z });
    }
    pts.push({ x: 0, z: sp.standZ });
    pts.push({ x: sp.standX, z: sp.standZ, faceYaw: sp.faceYaw });

    walk.queue = pts;
    orbit.followMonk = true;
    setMonkBubble(`🚶 Đang dẫn đến Khu ${id}...`, 'Thí chủ vui lòng chờ giây lát');
    setStatus(`🚶 Chú Tiểu đang dẫn đường tới Khu ${id}…`);

    walk.onArrive = () => {
      setMonkBubble('🙏 Đã tới Khu ' + id + '!', 'Chạm vào Khu để xem tủ kệ');
      setStatus('');
      orbit.followMonk = false;
      if (onArrived) {
        onArrived();
      } else if (autoEnter && onSelectKhu) {
        setTimeout(() => {
          setMonkBubble('🙏 Thí chủ tìm ai?', 'Chạm Chú Tiểu để hỏi');
          onSelectKhu(id);
        }, 320);
      }
    };
  }

  function handlePointerClick(clientX, clientY) {
    if (!THREE || !renderer || !camera) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);

    // 1. Ưu tiên chạm Chú Tiểu để mở hộp thoại hỏi đáp
    const monkHits = ray.intersectObjects(state.clickableMonkMeshes, false);
    if (monkHits.length) {
      if (onClickMonk) onClickMonk();
      return;
    }

    // 2. Chạm vào Khu A..H -> Chú Tiểu đi tới Khu đó rồi mở Tủ/Kệ 3D
    const khuHits = ray.intersectObjects(state.clickableKhuMeshes, false);
    if (khuHits.length) {
      const id = khuHits[0].object.userData && khuHits[0].object.userData.khuId;
      if (id) walkMonkToKhu(id, { autoEnter: true });
      return;
    }

    // 3. Chạm vào sàn/thảm lối đi giữa -> Chú Tiểu 3D bước thẳng tới vị trí vừa chạm
    const floorHits = ray.intersectObjects(state.walkableMeshes, false);
    if (floorHits.length) {
      const pt = floorHits[0].point;
      walkMonkToPoint(pt.x, pt.z);
    }
  }

  function bindEvents(dom) {
    dom.addEventListener('pointerdown', e => {
      dom.setPointerCapture(e.pointerId);
      orbit.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      orbit.followMonk = false;
      if (orbit.pointers.size === 1) {
        orbit.dragging = true;
        orbit.moved = false;
        orbit.startX = orbit.lastX = e.clientX;
        orbit.startY = orbit.lastY = e.clientY;
      } else if (orbit.pointers.size === 2) {
        orbit.dragging = false;
        const pts = Array.from(orbit.pointers.values());
        orbit.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        orbit.pinchStartCamDist = orbit.targetDist;
      }
    });

    dom.addEventListener('pointermove', e => {
      if (!orbit.pointers.has(e.pointerId)) return;
      orbit.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (orbit.pointers.size === 2) {
        const pts = Array.from(orbit.pointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (orbit.pinchStartDist > 10) {
          orbit.targetDist = clamp(orbit.pinchStartCamDist * (orbit.pinchStartDist / d), 6.5, 22);
        }
        orbit.moved = true;
        return;
      }
      if (!orbit.dragging) return;
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      if (Math.hypot(e.clientX - orbit.startX, e.clientY - orbit.startY) > 6) {
        orbit.moved = true;
      }
      orbit.targetYaw -= dx * 0.0075;
      orbit.targetPitch = clamp(orbit.targetPitch + dy * 0.006, 0.24, 1.38);
    });

    const endPtr = e => {
      const wasClick = orbit.pointers.size === 1 && orbit.dragging && !orbit.moved;
      orbit.pointers.delete(e.pointerId);
      if (orbit.pointers.size === 0) orbit.dragging = false;
      if (wasClick) handlePointerClick(e.clientX, e.clientY);
    };
    dom.addEventListener('pointerup', endPtr);
    dom.addEventListener('pointercancel', endPtr);

    dom.addEventListener('wheel', e => {
      e.preventDefault();
      orbit.targetDist = clamp(orbit.targetDist + e.deltaY * 0.011, 6.5, 22);
    }, { passive: false });

    // Bàn phím mũi tên / WASD di chuyển Chú Tiểu khi đang ở Đại sảnh
    window.addEventListener('keydown', e => {
      if (paused || document.hidden) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
        walk.keys.add(k);
        walk.queue = [];
        walk.onArrive = null;
        hideDestMarker();
      }
    });
    window.addEventListener('keyup', e => {
      walk.keys.delete(e.key.toLowerCase());
    });
  }

  function bindDpadControls() {
    if (!controlsEl) return;
    controlsEl.innerHTML = `
      <div class="f3d-dpad" aria-label="Điều khiển Chú Tiểu đi bộ">
        <button type="button" class="f3d-pad-btn up" data-dir="0,-1" title="Đi vào trong">▲</button>
        <button type="button" class="f3d-pad-btn left" data-dir="-1,0" title="Sang trái (Khu A–D)">◀</button>
        <button type="button" class="f3d-pad-btn right" data-dir="1,0" title="Sang phải (Khu E–H)">▶</button>
        <button type="button" class="f3d-pad-btn down" data-dir="0,1" title="Đi ra cửa">▼</button>
      </div>
      <div class="f3d-floor-steps">
        <button type="button" class="f3d-enter-btn" data-f3d-enter hidden>🚪 Vào Khu</button>
      </div>
    `;

    controlsEl.querySelectorAll('[data-dir]').forEach(btn => {
      const [dx, dz] = btn.dataset.dir.split(',').map(Number);
      const start = e => {
        e.preventDefault();
        walk.queue = [];
        walk.onArrive = null;
        hideDestMarker();
        walk.activeDir.x = dx;
        walk.activeDir.z = dz;
      };
      const stop = () => {
        walk.activeDir.x = 0;
        walk.activeDir.z = 0;
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointerleave', stop);
      btn.addEventListener('pointercancel', stop);
    });

    const enterBtn = controlsEl.querySelector('[data-f3d-enter]');
    if (enterBtn) {
      enterBtn.addEventListener('click', () => {
        const id = enterBtn.dataset.khuId;
        if (id && onSelectKhu) onSelectKhu(id);
      });
    }
  }

  let lastTs = 0;
  function animate(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (paused || document.hidden || !renderer || !scene || !camera) {
      lastTs = nowMs;
      return;
    }

    const dt = Math.min(0.05, lastTs ? (nowMs - lastTs) * 0.001 : 0.016);
    lastTs = nowMs;
    const t = nowMs * 0.001;

    let isMoving = false;

    if (monkActor) {
      if (walk.queue.length) {
        const tgt = walk.queue[0];
        const dx = tgt.x - walk.x;
        const dz = tgt.z - walk.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 0.14) {
          walk.x = tgt.x;
          walk.z = tgt.z;
          if (typeof tgt.faceYaw === 'number') walk.yaw = tgt.faceYaw;
          walk.queue.shift();
          if (!walk.queue.length && walk.onArrive) {
            const cb = walk.onArrive;
            walk.onArrive = null;
            cb();
          }
        } else {
          const step = Math.min(dist, walk.speed * dt);
          walk.x += (dx / dist) * step;
          walk.z += (dz / dist) * step;
          const moveYaw = Math.atan2(dx, dz);
          walk.yaw += shortestAngleDiff(walk.yaw, moveYaw) * Math.min(1, dt * 12);
          isMoving = true;
        }
      } else {
        // Điều khiển thủ công bằng D-pad hoặc bàn phím
        let mx = walk.activeDir.x;
        let mz = walk.activeDir.z;
        if (walk.keys.has('arrowleft') || walk.keys.has('a')) mx -= 1;
        if (walk.keys.has('arrowright') || walk.keys.has('d')) mx += 1;
        if (walk.keys.has('arrowup') || walk.keys.has('w')) mz -= 1;
        if (walk.keys.has('arrowdown') || walk.keys.has('s')) mz += 1;

        const len = Math.hypot(mx, mz);
        if (len > 0.01) {
          const nx = walk.x + (mx / len) * 3.4 * dt;
          const nz = walk.z + (mz / len) * 3.4 * dt;
          // Giới hạn Chú Tiểu đi trong khu vực lối đi giữa (không xuyên qua dãy tủ)
          walk.x = clamp(nx, -2.05, 2.05);
          walk.z = clamp(nz, -3.5, 5.1);
          const targetYaw = Math.atan2(mx, mz);
          walk.yaw += shortestAngleDiff(walk.yaw, targetYaw) * Math.min(1, dt * 12);
          isMoving = true;
        }
      }

      monkActor.group.position.set(walk.x, 0, walk.z);
      monkActor.group.rotation.y = walk.yaw;

      if (isMoving) {
        walk.phase += dt * 10.5;
        const s = Math.sin(walk.phase);
        monkActor.leftFoot.position.z = 0.02 + s * 0.14;
        monkActor.rightFoot.position.z = 0.02 - s * 0.14;
        monkActor.leftArm.rotation.x = 0.35 - s * 0.32;
        monkActor.rightArm.rotation.x = 0.35 + s * 0.32;
        monkActor.rig.position.y = Math.abs(Math.cos(walk.phase)) * 0.05;
        monkActor.headGroup.rotation.y = Math.sin(walk.phase * 0.5) * 0.08;
      } else {
        monkActor.leftFoot.position.z += (0.02 - monkActor.leftFoot.position.z) * 0.18;
        monkActor.rightFoot.position.z += (0.02 - monkActor.rightFoot.position.z) * 0.18;
        monkActor.leftArm.rotation.x += (0.35 - monkActor.leftArm.rotation.x) * 0.18;
        monkActor.rightArm.rotation.x += (0.35 - monkActor.rightArm.rotation.x) * 0.18;
        monkActor.rig.position.y = Math.sin(t * 2.2) * 0.015;
        monkActor.headGroup.rotation.y = Math.sin(t * 0.9) * 0.12;
      }

      updateNearKhuUi();
    }

    if (orbit.followMonk && monkActor) {
      orbit.targetLookX = walk.x * 0.45;
      orbit.targetLookZ = walk.z * 0.65;
    }

    orbit.yaw += shortestAngleDiff(orbit.yaw, orbit.targetYaw) * 0.1;
    orbit.pitch += (orbit.targetPitch - orbit.pitch) * 0.1;
    orbit.dist += (orbit.targetDist - orbit.dist) * 0.1;
    orbit.lookX += (orbit.targetLookX - orbit.lookX) * 0.1;
    orbit.lookZ += (orbit.targetLookZ - orbit.lookZ) * 0.1;

    const cosP = Math.cos(orbit.pitch);
    camera.position.set(
      orbit.lookX + Math.sin(orbit.yaw) * cosP * orbit.dist,
      0.9 + Math.sin(orbit.pitch) * orbit.dist,
      orbit.lookZ + Math.cos(orbit.yaw) * cosP * orbit.dist
    );
    camera.lookAt(orbit.lookX, 0.9, orbit.lookZ);

    // Nhịp thở vòng định vị điểm đến trên sàn
    if (state.destMarker && state.destMarker.visible) {
      const sc = 0.92 + Math.sin(t * 6.5) * 0.16;
      state.destMarker.scale.set(sc, 1, sc);
    }

    // Nhấp nháy nhẹ viền vàng Khu có kết quả tìm kiếm
    const pulse = 0.6 + Math.sin(t * 5) * 0.4;
    state.beaconMeshes.forEach(m => {
      m.material.opacity = pulse;
      m.material.transparent = true;
    });

    renderer.render(scene, camera);
  }

  function syncSize() {
    if (!renderer || !camera || !mountEl) return;
    const w = mountEl.clientWidth || 640;
    const h = mountEl.clientHeight || 480;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  async function init() {
    if (initialized) return true;
    if (!supportsWebGL()) return false;

    mountEl.innerHTML = '<div class="t3d-loading">🏛️ Đang dựng Đại sảnh Linh Đường…</div>';

    try {
      THREE = await loadThree();
      if (disposed) return false;

      const w = mountEl.clientWidth || 640;
      const h = mountEl.clientHeight || 480;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(42, w / Math.max(1, h), 0.1, 100);

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;

      mountEl.innerHTML = '';
      renderer.domElement.className = 't3d-canvas';
      mountEl.appendChild(renderer.domElement);

      scene.add(new THREE.HemisphereLight(0xfffbeb, 0xa88f75, 1.15));
      const dir = new THREE.DirectionalLight(0xfff3d4, 1.2);
      dir.position.set(6, 14, 8);
      dir.castShadow = true;
      dir.shadow.mapSize.set(1024, 1024);
      scene.add(dir);

      const altarLight = new THREE.PointLight(0xfbbf24, 1.1, 12);
      altarLight.position.set(0, 3.2, -4.4);
      scene.add(altarLight);

      hallGroup = new THREE.Group();
      scene.add(hallGroup);

      bindEvents(renderer.domElement);
      bindDpadControls();

      if (typeof ResizeObserver !== 'undefined') {
        resizeObs = new ResizeObserver(syncSize);
        resizeObs.observe(mountEl);
      }

      initialized = true;
      resetCamera();
      if (state.khus.length) buildHallScene({ resetMonk: true });
      rafId = requestAnimationFrame(animate);
      return true;
    } catch (err) {
      console.error('HallMap3D error:', err);
      return false;
    }
  }

  return {
    init,
    async open({ resetMonk = false } = {}) {
      const ok = await init();
      if (!ok) return false;
      paused = false;
      if (titleEl) titleEl.textContent = `Đại sảnh Linh Đường • ${state.khus.length} Khu (A–${state.khus.length ? state.khus[state.khus.length - 1].id : 'H'})`;
      buildHallScene({ resetMonk });
      resetCamera();
      syncSize();
      return true;
    },
    setData({ khus }) {
      state.khus = Array.isArray(khus) ? khus : [];
      if (initialized) buildHallScene({ resetMonk: false });
    },
    setHighlights(records) {
      state.highlightKhus.clear();
      (records || []).forEach(r => {
        if (!r || !r.k) return;
        state.highlightKhus.set(r.k, (state.highlightKhus.get(r.k) || 0) + 1);
      });
      if (initialized) buildHallScene({ resetMonk: false });
    },
    clearHighlights() {
      state.highlightKhus.clear();
      if (initialized) buildHallScene({ resetMonk: false });
    },
    walkMonkToKhu,
    resetCamera,
    setPaused(v) {
      paused = Boolean(v);
      if (!paused) syncSize();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (resizeObs) resizeObs.disconnect();
      if (renderer) renderer.dispose();
    }
  };
}
