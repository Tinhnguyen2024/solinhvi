/* =====================================================================
   CẤP 3: TỦ / KỆ 3D BÊN TRONG TỪNG KHU (360–454 Ô) + CHÚ TIỂU 1M7
   - Xếp các Ô từ dưới lên trên (mặc định 15 hàng kệ × ~24–31 cột ngang)
   - Có cột phân khu từng 10 cột, nhãn hàng/cột & bảng tên Khu sơn son thếp vàng
   - Chú Tiểu 3D 1m7 đứng sàn đối chiếu chiều cao & chạy dọc tủ chỉ đúng Ô
   - Camera zoom cận cảnh + thẻ tên nổi trên Ô mục tiêu; chạm Ô mở danh sách bài vị
   ===================================================================== */
import { loadThree, supportsWebGL } from './threeLoader.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function fmt(n) {
  return Number(n || 0).toLocaleString('vi-VN');
}

function makeCabinetSignTexture(THREE, title, subtitle, maxAniso = 8) {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 200;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#5c1414';
  ctx.fillRect(0, 0, 1280, 200);
  ctx.strokeStyle = '#f5c542';
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, 1260, 180);

  ctx.fillStyle = '#fef08a';
  ctx.font = "bold 70px Georgia, 'Times New Roman', serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 640, 74);

  ctx.fillStyle = '#fde68a';
  ctx.font = "600 34px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(subtitle, 640, 144);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeNameTagTexture(THREE, { khuId, oNum, stt, hoTen, phapDanh }) {
  const c = document.createElement('canvas');
  c.width = 960;
  c.height = 300;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 960, 300);

  ctx.fillStyle = '#fffdf5';
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.roundRect(14, 12, 932, 232, 34);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.moveTo(450, 244);
  ctx.lineTo(510, 244);
  ctx.lineTo(480, 290);
  ctx.closePath();
  ctx.fill();

  const title = (hoTen || phapDanh || `KHU ${khuId} • Ô ${oNum}`).toUpperCase();
  ctx.fillStyle = '#7c1414';
  const fontSz = title.length > 24 ? 42 : title.length > 18 ? 48 : 54;
  ctx.font = `800 ${fontSz}px 'Segoe UI', Roboto, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.slice(0, 30), 480, 92);

  const subParts = [`Khu ${khuId} • Ô ${oNum}`];
  if (stt) subParts.push(`VT ${stt}`);
  if (phapDanh && hoTen) subParts.push(`PD: ${phapDanh}`);
  ctx.fillStyle = '#4a3f38';
  ctx.font = "700 36px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(subParts.join(' • ').slice(0, 42), 480, 178);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMonkBubbleTexture(THREE, title = '🙏 Thí chủ tìm ai?', sub = 'Chạm để gõ hoặc nói tên') {
  const c = document.createElement('canvas');
  c.width = 880;
  c.height = 280;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 880, 280);

  ctx.fillStyle = '#fffdf5';
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.roundRect(16, 14, 848, 206, 44);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.moveTo(408, 220);
  ctx.lineTo(472, 220);
  ctx.lineTo(440, 268);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#7c1414';
  ctx.font = "bold 60px 'Segoe UI', Roboto, sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(title || '').slice(0, 26), 440, 88);

  ctx.fillStyle = '#5c4434';
  ctx.font = "700 38px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(String(sub || '').slice(0, 32), 440, 166);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Vẽ toàn bộ mặt lưới 360–454 Ô của 1 Khu (HiDPI sắc nét)
 * Sắp xếp theo hàng từ DƯỚI lên TRÊN (row 0 = tầng dưới cùng, row N-1 = tầng cao nhất)
 * Đánh số Ô lần lượt từ trái sang phải, dưới lên trên (1..maxO)
 */
function buildKhuGridTexture(THREE, { khu, numRows, numCols, highlightOs, focusO, maxAniso = 8 }) {
  const cellW = 112;
  const cellH = 88;
  const gapX = 6;
  const gapY = 6;
  const groupGapX = 18; // khoảng cách phân cụm mỗi 10 cột cho dễ đếm
  const padX = 24;
  const padY = 20;

  const numGroupGaps = Math.floor((numCols - 1) / 10);
  const logicalW = padX * 2 + numCols * cellW + (numCols - 1) * gapX + numGroupGaps * groupGapX;
  const logicalH = padY * 2 + numRows * cellH + (numRows - 1) * gapY;

  const maxTex = 4096;
  const scale = Math.min(1, maxTex / logicalW, maxTex / logicalH);
  const c = document.createElement('canvas');
  c.width = Math.max(512, Math.round(logicalW * scale));
  c.height = Math.max(512, Math.round(logicalH * scale));
  const ctx = c.getContext('2d');
  ctx.scale(c.width / logicalW, c.height / logicalH);

  // Nền gỗ trầm
  ctx.fillStyle = '#3b140d';
  ctx.fillRect(0, 0, logicalW, logicalH);

  const colLeftX = col => padX + col * (cellW + gapX) + Math.floor(col / 10) * groupGapX;

  // Vẽ thanh phân khu đứng màu vàng nhạt sau mỗi 10 cột
  for (let g = 10; g < numCols; g += 10) {
    const gx = colLeftX(g) - groupGapX / 2 - gapX / 2;
    ctx.fillStyle = '#d99b26';
    ctx.fillRect(gx - 3, padY - 6, 6, logicalH - padY * 2 + 12);
  }

  for (let row = 0; row < numRows; row++) {
    // row 0 = tầng dưới cùng, row (numRows-1) = tầng trên cùng
    const rowFromTop = numRows - 1 - row;
    const py = padY + rowFromTop * (cellH + gapY);

    for (let col = 0; col < numCols; col++) {
      const oNum = row * numCols + col + 1;
      const px = colLeftX(col);

      if (oNum > khu.maxO) {
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        ctx.fillRect(px, py, cellW, cellH);
        continue;
      }

      const arr = khu.os.get(oNum);
      if (!arr) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.roundRect(px, py, cellW, cellH, 8);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.font = "bold 30px 'Segoe UI', Roboto, sans-serif";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(oNum), px + cellW / 2, py + cellH / 2);
        continue;
      }

      const filled = arr.filter(r => r.t).length;
      const cap = arr.length;
      const isFocus = focusO === oNum || highlightOs.has(oNum);
      const isThaiNhi = khu.thaiNhiOs && khu.thaiNhiOs.has(oNum);

      let bg, border, fg, subFg;
      if (isFocus) {
        bg = '#facc15';
        border = '#fffbeb';
        fg = '#7c1414';
        subFg = '#7c2d12';
      } else if (isThaiNhi) {
        // Màu hồng sen trang nghiêm cho các Ô Thai Nhi
        bg = filled >= cap ? '#d84c82' : '#f472b6';
        border = '#9d2658';
        fg = '#ffffff';
        subFg = '#fdf2f8';
      } else if (filled === 0) {
        bg = '#27ae60';
        border = '#1e8449';
        fg = '#ffffff';
        subFg = '#dcfce7';
      } else if (filled >= cap) {
        bg = '#c0392b';
        border = '#922b21';
        fg = '#ffffff';
        subFg = '#fee2e2';
      } else {
        bg = '#e0a526';
        border = '#b7791f';
        fg = '#2b1606';
        subFg = '#4a2511';
      }

      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(px, py, cellW, cellH, 9);
      ctx.fill();

      ctx.strokeStyle = border;
      ctx.lineWidth = isFocus ? 7 : isThaiNhi ? 4 : 3;
      ctx.stroke();

      // Chấm cánh sen nhẹ ở góc trên phải cho Ô Thai Nhi
      if (isThaiNhi && !isFocus) {
        ctx.fillStyle = '#fbcfe8';
        ctx.beginPath();
        ctx.arc(px + cellW - 14, py + 14, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = fg;
      ctx.font = "800 36px 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(oNum), px + cellW / 2, py + cellH * 0.40);

      ctx.fillStyle = subFg;
      ctx.font = "700 22px 'Segoe UI', Roboto, sans-serif";
      ctx.fillText(`${filled}/${cap}`, px + cellW / 2, py + cellH * 0.76);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;

  return {
    tex,
    layout: { cellW, cellH, gapX, gapY, groupGapX, padX, padY, logicalW, logicalH, numRows, numCols }
  };
}

/**
 * Chú Tiểu 3D toàn thân đứng thẳng trước tủ kệ để đối chiếu chiều cao (đỉnh đầu đúng 1m70)
 */
function buildStandingMonk3D(THREE, heightM = 1.70) {
  const outer = new THREE.Group();
  const rig = new THREE.Group();
  outer.add(rig);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfbe0c4, roughness: 0.6 });
  const blushMat = new THREE.MeshStandardMaterial({ color: 0xf8a5a5, roughness: 0.7, transparent: true, opacity: 0.5 });
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.76 });
  const robeDarkMat = new THREE.MeshStandardMaterial({ color: 0x6b3b14, roughness: 0.8 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42, metalness: 0.25 });
  const sandalMat = new THREE.MeshStandardMaterial({ color: 0x4a2511, roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1f140e, roughness: 0.2 });
  const beadMat = new THREE.MeshStandardMaterial({ color: 0x5c2c12, roughness: 0.35, metalness: 0.2 });

  const leftFoot = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.055, 0.20), sandalMat);
  leftFoot.position.set(-0.08, 0.028, 0.03);
  leftFoot.castShadow = true;
  rig.add(leftFoot);

  const rightFoot = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.055, 0.20), sandalMat);
  rightFoot.position.set(0.08, 0.028, 0.03);
  rightFoot.castShadow = true;
  rig.add(rightFoot);

  const lowerRobe = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.265, 0.82, 22), robeMat);
  lowerRobe.position.y = 0.465;
  lowerRobe.castShadow = true;
  rig.add(lowerRobe);

  const upperRobe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.175, 0.43, 22), robeMat);
  upperRobe.position.y = 1.08;
  upperRobe.castShadow = true;
  rig.add(upperRobe);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.205, 20, 14), robeMat);
  shoulders.scale.set(1.08, 0.52, 0.88);
  shoulders.position.y = 1.28;
  rig.add(shoulders);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 8, 22), robeDarkMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.91;
  rig.add(belt);

  const colL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.03), sashMat);
  colL.position.set(-0.052, 1.22, 0.168);
  colL.rotation.z = -0.36;
  rig.add(colL);

  const colR = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.03), sashMat);
  colR.position.set(0.052, 1.22, 0.168);
  colR.rotation.z = 0.36;
  rig.add(colR);

  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), beadMat);
    bead.position.set(Math.sin(a) * 0.155, 1.30 - Math.cos(a) * 0.055, Math.cos(a) * 0.155);
    rig.add(bead);
  }

  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.33, 6, 12), robeMat);
  leftArm.position.set(-0.18, 1.07, 0.10);
  leftArm.rotation.z = -0.36;
  leftArm.rotation.x = 0.45;
  rig.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.33, 6, 12), robeMat);
  rightArm.position.set(0.18, 1.07, 0.10);
  rightArm.rotation.z = 0.36;
  rightArm.rotation.x = 0.45;
  rig.add(rightArm);

  const handsGroup = new THREE.Group();
  handsGroup.position.set(0, 1.04, 0.24);
  rig.add(handsGroup);
  [-0.025, 0.025].forEach(hx => {
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), skinMat);
    palm.scale.set(0.55, 1.2, 0.85);
    palm.position.set(hx, 0, 0);
    handsGroup.add(palm);
  });

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.072, 0.08, 12), skinMat);
  neck.position.y = 1.355;
  rig.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.525, 0);
  rig.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 22, 22), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  [-0.17, 0.17].forEach(ex => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), skinMat);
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
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), blushMat);
    blush.scale.set(1.2, 0.72, 0.35);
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
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.45 })
  );
  halo.position.set(0, 1.52, -0.10);
  rig.add(halo);

  rig.scale.setScalar(heightM / 1.70);

  const bubbleTex = makeMonkBubbleTexture(THREE);
  const bubbleSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: bubbleTex, transparent: true, depthTest: false })
  );
  bubbleSprite.scale.set(1.65, 0.52, 1);
  bubbleSprite.position.set(0, heightM + 0.36, 0);
  bubbleSprite.userData = { isMonk: true };
  outer.add(bubbleSprite);

  const hitBox = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, heightM + 0.2, 10),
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
    handsGroup,
    headGroup,
    bubbleSprite,
    hitMeshes: [hitBox, bubbleSprite]
  };
}

export function createKhuCabinet3DController({
  mountEl,
  titleEl,
  subEl,
  khuSelectEl,
  hudEl,
  rowsPerCabinet = 15,
  personHeightCm = 170,
  onSelectO,
  onClickMonk
}) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let cabGroup = null;
  let monkObj = null;
  let rafId = 0;
  let resizeObs = null;
  let initialized = false;
  let paused = false;
  let disposed = false;

  let rowsPerCab = clamp(Number(rowsPerCabinet) || 15, 8, 20);

  const state = {
    khu: null,
    allKhus: [],
    highlightOs: new Set(),
    focusO: null,
    focusS: null,
    focusRec: null,
    gridMesh: null,
    floorMesh: null,
    destMarker: null,
    gridBox: null, // { width, height, centerY, frontZ, layout }
    glowMesh: null,
    nameTagSprite: null,
    clickableMonkMeshes: [],
    cabHalfW: 3.0
  };

  // Trạng thái Chú Tiểu chạy dọc tủ đến Ô đang tìm
  const monkWalk = {
    x: 0,
    targetX: 0,
    yaw: 0,
    targetYaw: 0,
    z: 0.78,
    phase: 0,
    running: false,
    arrived: false,
    lookAtY: 1.4
  };

  // Camera pan + zoom trước mặt tủ 3D
  const cam = {
    x: 0,
    y: 1.32,
    z: 6.2,
    tx: 0,
    ty: 1.32,
    tz: 6.2,
    yaw: 0,
    tyaw: 0,
    minZ: 1.9,
    maxZ: 12.0,
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    pointers: new Map(),
    pinchStartDist: 0,
    pinchStartZ: 6.2
  };

  function getMonkHeightM() {
    return clamp((Number(personHeightCm) || 170) / 100, 1.3, 2.0);
  }

  function setMonkBubble(title, sub = 'Chạm để hỏi Chú Tiểu') {
    if (!THREE || !monkObj || !monkObj.bubbleSprite) return;
    const mat = monkObj.bubbleSprite.material;
    if (mat.map) mat.map.dispose();
    mat.map = makeMonkBubbleTexture(THREE, title, sub);
    mat.needsUpdate = true;
    monkObj.bubbleSprite.visible = true;
  }

  function getCellWorldCenter(oNum) {
    if (!state.gridBox || !oNum) return null;
    const { width, height, centerY, frontZ, layout } = state.gridBox;
    const idx = oNum - 1;
    const row = Math.floor(idx / layout.numCols);
    const col = idx % layout.numCols;
    if (row < 0 || row >= layout.numRows || col < 0 || col >= layout.numCols) return null;

    const px = layout.padX + col * (layout.cellW + layout.gapX) + Math.floor(col / 10) * layout.groupGapX + layout.cellW / 2;
    const rowFromTop = layout.numRows - 1 - row;
    const py = layout.padY + rowFromTop * (layout.cellH + layout.gapY) + layout.cellH / 2;

    const u = px / layout.logicalW;
    const v = 1 - py / layout.logicalH;

    const wx = (u - 0.5) * width;
    const wy = centerY + (v - 0.5) * height;
    const cellWorldW = (layout.cellW / layout.logicalW) * width;
    const cellWorldH = (layout.cellH / layout.logicalH) * height;

    return { wx, wy, wz: frontZ + 0.02, cellWorldW, cellWorldH, row, col };
  }

  function uvToONum(u, v) {
    if (!state.gridBox || !state.khu) return null;
    const { layout } = state.gridBox;
    const px = u * layout.logicalW;
    const py = (1 - v) * layout.logicalH;

    // Tìm hàng
    const rowFromTop = Math.floor((py - layout.padY) / (layout.cellH + layout.gapY));
    const row = layout.numRows - 1 - rowFromTop;
    if (row < 0 || row >= layout.numRows) return null;

    // Tìm cột (tính cả khoảng trống phân cụm 10 cột)
    let matchedCol = -1;
    for (let c = 0; c < layout.numCols; c++) {
      const left = layout.padX + c * (layout.cellW + layout.gapX) + Math.floor(c / 10) * layout.groupGapX;
      if (px >= left - 3 && px <= left + layout.cellW + 3) {
        matchedCol = c;
        break;
      }
    }
    if (matchedCol < 0) return null;

    const oNum = row * layout.numCols + matchedCol + 1;
    if (oNum < 1 || oNum > state.khu.maxO) return null;
    return oNum;
  }

  function renderFocusHud() {
    if (!hudEl) return;
    if (!state.khu || !state.focusO) {
      hudEl.hidden = true;
      hudEl.innerHTML = '';
      return;
    }
    const arr = state.khu.os.get(state.focusO) || [];
    const filled = arr.filter(r => r.t).length;
    const rec = state.focusRec;
    const nameLine = rec
      ? `<b>${rec.t}</b>${rec.p ? ` <i>(${rec.p})</i>` : ''} — Vị trí ${rec.s}`
      : `Ô số ${state.focusO} (${filled}/${arr.length} linh vị)`;

    hudEl.hidden = false;
    hudEl.innerHTML = `
      <div class="d3d-focus-card">
        <div class="d3d-focus-info">
          <div class="d3d-focus-badge">✨ ĐANG ĐỊNH VỊ • KHU ${state.khu.id} · Ô ${state.focusO}${state.focusS ? ` · VT ${state.focusS}` : ''}</div>
          <div class="d3d-focus-name">${nameLine}</div>
        </div>
        <div class="d3d-focus-actions">
          <button type="button" class="d3d-focus-btn primary" data-open-o="${state.focusO}">📋 Xem bài vị Ô ${state.focusO}</button>
          <button type="button" class="d3d-focus-btn secondary" data-clear-focus>Toàn tủ</button>
        </div>
      </div>
    `;
  }

  function resetCamera() {
    if (!state.gridBox || !camera) return;
    const aspect = camera.aspect || 1.3;
    const fullW = state.gridBox.width + 1.4;
    const fullH = state.gridBox.height + 1.1;
    const vFovRad = (camera.fov * Math.PI) / 180;
    const distH = fullH / (2 * Math.tan(vFovRad / 2));
    const distW = fullW / (2 * Math.tan(vFovRad / 2) * aspect);
    const fitDist = clamp(Math.max(distH, distW) * 1.06, 4.2, 12.0);

    cam.tx = 0;
    cam.ty = state.gridBox.centerY + 0.05;
    cam.tz = fitDist;
    cam.tyaw = 0;
    cam.maxZ = Math.max(11.5, fitDist * 1.35);
  }

  function focusOnO(oNum, { stt = null, rec = null, runMonk = true } = {}) {
    if (!state.khu || !state.gridBox) return;
    const o = Number(oNum);
    if (!o || !state.khu.os.has(o)) return;

    state.focusO = o;
    state.focusS = stt ? Number(stt) : null;
    state.focusRec = rec || null;

    // Dựng lại texture tô sáng ô mục tiêu
    rebuildGridVisualOnly();

    const pos = getCellWorldCenter(o);
    if (!pos) return;

    // Khung phát sáng quanh ô mục tiêu
    if (state.glowMesh) {
      state.glowMesh.visible = true;
      state.glowMesh.position.set(pos.wx, pos.wy, pos.wz + 0.015);
      state.glowMesh.scale.set(pos.cellWorldW * 1.12, pos.cellWorldH * 1.16, 1);
    }

    // Thẻ tên nổi phía trên Ô mục tiêu
    if (state.nameTagSprite && THREE) {
      const mat = state.nameTagSprite.material;
      if (mat.map) mat.map.dispose();
      mat.map = makeNameTagTexture(THREE, {
        khuId: state.khu.id,
        oNum: o,
        stt: state.focusS,
        hoTen: rec ? rec.t : '',
        phapDanh: rec ? rec.p : ''
      });
      mat.needsUpdate = true;
      state.nameTagSprite.position.set(pos.wx, pos.wy + pos.cellWorldH * 0.5 + 0.28, pos.wz + 0.14);
      state.nameTagSprite.visible = true;
    }

    // Cho Chú Tiểu 1m7 chạy dọc theo tủ đến sát bên cạnh Ô (không che mặt Ô!)
    const standOffset = pos.wx > 0 ? -0.58 : 0.58;
    const standX = clamp(pos.wx + standOffset, -state.cabHalfW + 0.2, state.cabHalfW - 0.2);

    if (monkObj && runMonk) {
      monkWalk.targetX = standX;
      monkWalk.lookAtY = pos.wy;
      monkWalk.running = true;
      monkWalk.arrived = false;
      monkWalk.targetYaw = pos.wx >= standX ? 0.55 : -0.55;
      setMonkBubble(`🚶 Đến Ô ${o}...`, 'Chú Tiểu đang chỉ vị trí');
    }

    // Camera zoom cận cảnh vừa ôm gọn Ô phát sáng và Chú Tiểu đứng cạnh
    const midX = (pos.wx + standX) * 0.5;
    cam.tx = clamp(midX, -state.cabHalfW + 0.6, state.cabHalfW - 0.6);
    cam.ty = clamp((pos.wy + 1.15) * 0.5, 0.85, state.gridBox.centerY + 0.65);
    cam.tz = window.innerWidth < 700 ? 3.55 : 2.95;
    cam.tyaw = 0;

    renderFocusHud();
  }

  function clearFocus() {
    state.focusO = null;
    state.focusS = null;
    state.focusRec = null;
    if (state.glowMesh) state.glowMesh.visible = false;
    if (state.nameTagSprite) state.nameTagSprite.visible = false;
    if (monkObj) {
      monkWalk.running = false;
      monkWalk.arrived = false;
      setMonkBubble('🙏 Thí chủ tìm ai?', 'Chạm để gõ hoặc nói tên');
    }
    rebuildGridVisualOnly();
    resetCamera();
    renderFocusHud();
  }

  function rebuildGridVisualOnly() {
    if (!THREE || !state.gridMesh || !state.khu || !state.gridBox) return;
    const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    const { numRows, numCols } = state.gridBox.layout;
    const { tex } = buildKhuGridTexture(THREE, {
      khu: state.khu,
      numRows,
      numCols,
      highlightOs: state.highlightOs,
      focusO: state.focusO,
      maxAniso
    });
    if (state.gridMesh.material.map) state.gridMesh.material.map.dispose();
    state.gridMesh.material.map = tex;
    state.gridMesh.material.needsUpdate = true;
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

  function buildCabinetScene() {
    if (!THREE || !cabGroup || !state.khu) return;
    clearGroup(cabGroup);
    state.clickableMonkMeshes = [];
    state.gridMesh = null;
    state.floorMesh = null;
    state.destMarker = null;
    state.glowMesh = null;
    state.nameTagSprite = null;

    const khu = state.khu;
    const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    const numRows = rowsPerCab;
    const numCols = Math.max(10, Math.ceil((khu.maxO || 1) / numRows));

    const { tex: gridTex, layout } = buildKhuGridTexture(THREE, {
      khu,
      numRows,
      numCols,
      highlightOs: state.highlightOs,
      focusO: state.focusO,
      maxAniso
    });

    // Chiều cao thực tế của tủ: bệ gỗ 0.20m + mặt lưới kệ 2.15m = 2.35m (so với Chú Tiểu cao 1m70 rất tự nhiên!)
    const baseH = 0.20;
    const gridH = 2.15;
    const aspect = layout.logicalW / layout.logicalH;
    const gridW = clamp(gridH * aspect, 4.2, 8.8);
    const cabDepth = 0.56;
    const frontZ = cabDepth / 2 + 0.012;
    const centerY = baseH + gridH / 2;

    state.gridBox = { width: gridW, height: gridH, centerY, frontZ, layout };
    state.cabHalfW = gridW / 2;

    const floorMat = new THREE.MeshStandardMaterial({ color: 0xf1e5d2, roughness: 0.88 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c2314, roughness: 0.62 });
    const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x3b140d, roughness: 0.72 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.32, metalness: 0.55 });

    // 1. Sàn gỗ trước mặt tủ (chạm lên sàn để Chú Tiểu đi ngang đến vị trí đó)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(gridW + 5.6, 0.16, 6.2), floorMat);
    floor.position.set(0, -0.08, 2.2);
    floor.receiveShadow = true;
    cabGroup.add(floor);
    state.floorMesh = floor;

    const destRing = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.27, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    destRing.rotation.x = -Math.PI / 2;
    destRing.position.set(0, 0.015, monkWalk.z);
    destRing.visible = false;
    cabGroup.add(destRing);
    state.destMarker = destRing;

    // 2. Khung tủ chính + chân đế + mái đỉnh
    const base = new THREE.Mesh(new THREE.BoxGeometry(gridW + 0.34, baseH, cabDepth + 0.12), woodDarkMat);
    base.position.set(0, baseH / 2, 0);
    base.receiveShadow = true;
    cabGroup.add(base);

    const body = new THREE.Mesh(new THREE.BoxGeometry(gridW + 0.24, gridH + 0.14, cabDepth), woodMat);
    body.position.set(0, centerY, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    cabGroup.add(body);

    // Viền vàng trên/dưới tủ
    const trimTop = new THREE.Mesh(new THREE.BoxGeometry(gridW + 0.44, 0.10, cabDepth + 0.16), goldMat);
    trimTop.position.set(0, baseH + gridH + 0.11, 0);
    cabGroup.add(trimTop);

    // Bảng tên Khu sơn son thếp vàng gắn trên đỉnh tủ
    const pct = khu.total ? Math.round((khu.filled / khu.total) * 100) : 0;
    const signTex = makeCabinetSignTexture(
      THREE,
      `KHU ${khu.id} • SỔ HƯƠNG LINH ${khu.id}`,
      `${fmt(khu.filled)} / ${fmt(khu.total)} linh vị (${pct}%) • ${fmt(khu.os.size)} Ô • Chạm Ô để xem bài vị`,
      maxAniso
    );
    const signW = Math.min(gridW * 0.72, 4.4);
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(signW, signW * (200 / 1280)),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signBoard.position.set(0, baseH + gridH + 0.48, frontZ);
    cabGroup.add(signBoard);

    // 3. Mặt lưới các Ô tương tác (clickable)
    const gridMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(gridW, gridH),
      new THREE.MeshBasicMaterial({ map: gridTex })
    );
    gridMesh.position.set(0, centerY, frontZ);
    gridMesh.userData = { isGrid: true };
    cabGroup.add(gridMesh);
    state.gridMesh = gridMesh;

    // 4. Khung phát sáng cho Ô đang được định vị
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });
    const glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
    glowMesh.visible = false;
    cabGroup.add(glowMesh);
    state.glowMesh = glowMesh;

    // 5. Thẻ tên nổi phía trên Ô đang tìm
    const tagSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: makeNameTagTexture(THREE, { khuId: khu.id, oNum: 1 }), transparent: true, depthTest: false })
    );
    tagSprite.scale.set(1.45, 0.46, 1);
    tagSprite.visible = false;
    cabGroup.add(tagSprite);
    state.nameTagSprite = tagSprite;

    // 6. Chú Tiểu 3D 1m7 đứng bên cạnh trái tủ đối chiếu chiều cao thực tế
    monkObj = buildStandingMonk3D(THREE, getMonkHeightM());
    const initX = -gridW / 2 - 0.56;
    monkWalk.x = initX;
    monkWalk.targetX = initX;
    monkWalk.z = 0.78;
    monkWalk.yaw = 0.25;
    monkWalk.targetYaw = 0.25;
    monkWalk.running = false;
    monkWalk.arrived = false;
    monkObj.group.position.set(monkWalk.x, 0, monkWalk.z);
    monkObj.group.rotation.y = monkWalk.yaw;
    cabGroup.add(monkObj.group);
    state.clickableMonkMeshes = monkObj.hitMeshes;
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

    // 1. Chạm Chú Tiểu -> mở hộp thoại hỏi đáp
    const monkHits = ray.intersectObjects(state.clickableMonkMeshes, false);
    if (monkHits.length) {
      if (onClickMonk) onClickMonk();
      return;
    }

    // 2. Chạm trực tiếp vào mặt lưới Ô -> mở bảng bài vị của Ô đó
    if (state.gridMesh) {
      const gridHits = ray.intersectObject(state.gridMesh, false);
      if (gridHits.length && gridHits[0].uv) {
        const oNum = uvToONum(gridHits[0].uv.x, gridHits[0].uv.y);
        if (oNum && state.khu && state.khu.os.has(oNum)) {
          const targetStt = state.focusO === oNum ? state.focusS : null;
          if (onSelectO) onSelectO(state.khu.id, oNum, targetStt);
          return;
        }
      }
    }

    // 3. Chạm vào sàn gỗ trước tủ -> Chú Tiểu bước ngang tới vị trí vừa chạm
    if (state.floorMesh && monkObj) {
      const floorHits = ray.intersectObject(state.floorMesh, false);
      if (floorHits.length) {
        const tx = clamp(floorHits[0].point.x, -state.cabHalfW - 0.65, state.cabHalfW + 0.65);
        monkWalk.targetX = tx;
        monkWalk.targetYaw = 0;
        monkWalk.running = true;
        monkWalk.arrived = false;
        if (state.destMarker) {
          state.destMarker.position.set(tx, 0.015, monkWalk.z);
          state.destMarker.visible = true;
        }
      }
    }
  }

  function bindEvents(dom) {
    dom.addEventListener('pointerdown', e => {
      dom.setPointerCapture(e.pointerId);
      cam.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (cam.pointers.size === 1) {
        cam.dragging = true;
        cam.moved = false;
        cam.startX = cam.lastX = e.clientX;
        cam.startY = cam.lastY = e.clientY;
      } else if (cam.pointers.size === 2) {
        cam.dragging = false;
        const pts = Array.from(cam.pointers.values());
        cam.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        cam.pinchStartZ = cam.tz;
      }
    });

    dom.addEventListener('pointermove', e => {
      if (!cam.pointers.has(e.pointerId)) return;
      cam.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (cam.pointers.size === 2) {
        const pts = Array.from(cam.pointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (cam.pinchStartDist > 10) {
          cam.tz = clamp(cam.pinchStartZ * (cam.pinchStartDist / d), cam.minZ, cam.maxZ);
        }
        cam.moved = true;
        return;
      }

      if (!cam.dragging) return;
      const dx = e.clientX - cam.lastX;
      const dy = e.clientY - cam.lastY;
      cam.lastX = e.clientX;
      cam.lastY = e.clientY;
      if (Math.hypot(e.clientX - cam.startX, e.clientY - cam.startY) > 6) {
        cam.moved = true;
      }
      // Kéo ngang/dọc mượt để trượt dọc theo bức tường tủ 360-454 ô
      const panScale = cam.z * 0.0021;
      cam.tx = clamp(cam.tx - dx * panScale, -state.cabHalfW - 0.8, state.cabHalfW + 0.8);
      cam.ty = clamp(cam.ty + dy * panScale, 0.55, 2.55);
    });

    const endPtr = e => {
      const wasClick = cam.pointers.size === 1 && cam.dragging && !cam.moved;
      cam.pointers.delete(e.pointerId);
      if (cam.pointers.size === 0) cam.dragging = false;
      if (wasClick) handlePointerClick(e.clientX, e.clientY);
    };
    dom.addEventListener('pointerup', endPtr);
    dom.addEventListener('pointercancel', endPtr);

    dom.addEventListener('wheel', e => {
      e.preventDefault();
      cam.tz = clamp(cam.tz + e.deltaY * 0.0065, cam.minZ, cam.maxZ);
    }, { passive: false });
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

    // Hoạt ảnh Chú Tiểu 1m7 chạy dọc sàn đến trước Ô đang tìm
    if (monkObj) {
      const dx = monkWalk.targetX - monkWalk.x;
      if (Math.abs(dx) > 0.04) {
        const dir = dx > 0 ? 1 : -1;
        const speed = 3.8;
        const step = Math.min(Math.abs(dx), speed * dt);
        monkWalk.x += dir * step;
        monkWalk.yaw += ((dir > 0 ? Math.PI / 2 : -Math.PI / 2) - monkWalk.yaw) * Math.min(1, dt * 12);
        monkWalk.phase += dt * 12;

        const s = Math.sin(monkWalk.phase);
        monkObj.leftFoot.position.z = 0.03 + s * 0.14;
        monkObj.rightFoot.position.z = 0.03 - s * 0.14;
        monkObj.leftArm.rotation.x = 0.45 - s * 0.35;
        monkObj.rightArm.rotation.x = 0.45 + s * 0.35;
        monkObj.rig.position.y = Math.abs(Math.cos(monkWalk.phase)) * 0.05;
      } else {
        if (monkWalk.running) {
          monkWalk.running = false;
          monkWalk.arrived = Boolean(state.focusO);
          if (state.destMarker) state.destMarker.visible = false;
          if (state.focusO) {
            setMonkBubble(`📍 Đây là Ô ${state.focusO}!`, 'Chạm vào Ô để xem bài vị');
          } else {
            setMonkBubble('🙏 Thí chủ tìm ai?', 'Chạm để gõ hoặc nói tên');
          }
        }
        monkWalk.yaw += (monkWalk.targetYaw - monkWalk.yaw) * Math.min(1, dt * 8);
        monkObj.leftFoot.position.z += (0.03 - monkObj.leftFoot.position.z) * 0.18;
        monkObj.rightFoot.position.z += (0.03 - monkObj.rightFoot.position.z) * 0.18;
        monkObj.rig.position.y = Math.sin(t * 2.1) * 0.012;

        if (monkWalk.arrived) {
          // Ngước nhìn & giơ nhẹ tay chỉ về phía Ô
          const pitchLook = clamp((1.5 - monkWalk.lookAtY) * 0.25, -0.35, 0.25);
          monkObj.headGroup.rotation.x += (pitchLook - monkObj.headGroup.rotation.x) * 0.12;
          monkObj.rightArm.rotation.x += (1.15 - monkObj.rightArm.rotation.x) * 0.12;
        } else {
          monkObj.headGroup.rotation.x += (0 - monkObj.headGroup.rotation.x) * 0.12;
          monkObj.headGroup.rotation.y = Math.sin(t * 0.8) * 0.14;
          monkObj.rightArm.rotation.x += (0.45 - monkObj.rightArm.rotation.x) * 0.12;
        }
      }

      monkObj.group.position.set(monkWalk.x, 0, monkWalk.z);
      monkObj.group.rotation.y = monkWalk.yaw;
    }

    // Nhịp thở vòng định vị điểm đến trên sàn
    if (state.destMarker && state.destMarker.visible) {
      const sc = 0.9 + Math.sin(t * 6.5) * 0.16;
      state.destMarker.scale.set(sc, sc, 1);
    }

    // Nhấp nháy ô phát sáng
    if (state.glowMesh && state.glowMesh.visible) {
      state.glowMesh.material.opacity = 0.28 + Math.sin(t * 6) * 0.22;
    }

    // Camera mượt
    cam.x += (cam.tx - cam.x) * 0.12;
    cam.y += (cam.ty - cam.y) * 0.12;
    cam.z += (cam.tz - cam.z) * 0.12;
    cam.yaw += (cam.tyaw - cam.yaw) * 0.12;

    camera.position.set(cam.x + Math.sin(cam.yaw) * 0.8, cam.y, cam.z);
    camera.lookAt(cam.x, cam.y - 0.05, 0.25);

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

    mountEl.innerHTML = '<div class="t3d-loading">🏮 Đang dựng Tủ/Kệ…</div>';

    try {
      THREE = await loadThree();
      if (disposed) return false;

      const w = mountEl.clientWidth || 640;
      const h = mountEl.clientHeight || 480;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(40, w / Math.max(1, h), 0.1, 80);

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;

      mountEl.innerHTML = '';
      renderer.domElement.className = 't3d-canvas';
      mountEl.appendChild(renderer.domElement);

      scene.add(new THREE.HemisphereLight(0xfffbeb, 0xb59c80, 1.2));
      const key = new THREE.DirectionalLight(0xfff6dd, 1.1);
      key.position.set(3, 6, 8);
      key.castShadow = true;
      scene.add(key);

      cabGroup = new THREE.Group();
      scene.add(cabGroup);

      bindEvents(renderer.domElement);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObs = new ResizeObserver(syncSize);
        resizeObs.observe(mountEl);
      }

      initialized = true;
      rafId = requestAnimationFrame(animate);
      return true;
    } catch (err) {
      console.error('KhuCabinet3D error:', err);
      return false;
    }
  }

  if (hudEl) {
    hudEl.addEventListener('click', e => {
      const btnOpen = e.target.closest('[data-open-o]');
      if (btnOpen && state.khu) {
        const oNum = Number(btnOpen.dataset.openO);
        if (onSelectO) onSelectO(state.khu.id, oNum, state.focusS);
        return;
      }
      if (e.target.closest('[data-clear-focus]')) {
        clearFocus();
      }
    });
  }

  return {
    init,
    setRowsPerCabinet(n) {
      const next = clamp(Number(n) || 15, 8, 20);
      if (next === rowsPerCab) return;
      rowsPerCab = next;
      if (initialized && state.khu) {
        buildCabinetScene();
        resetCamera();
      }
    },
    setAllKhus(khus) {
      state.allKhus = Array.isArray(khus) ? khus : [];
      if (khuSelectEl) {
        khuSelectEl.innerHTML = state.allKhus
          .map(k => `<option value="${k.id}">Khu ${k.id} (${fmt(k.filled)}/${fmt(k.total)})</option>`)
          .join('');
      }
    },
    setHighlights(records) {
      state.highlightOs.clear();
      if (state.khu) {
        (records || []).forEach(r => {
          if (r && r.k === state.khu.id) state.highlightOs.add(r.o);
        });
        if (initialized && state.gridMesh) rebuildGridVisualOnly();
      }
    },
    async openKhu(khu, { focusO = null, focusS = null, focusRec = null, highlightRecords = [] } = {}) {
      if (!khu) return false;
      const ok = await init();
      if (!ok) return false;
      paused = false;

      state.khu = khu;
      state.focusO = focusO ? Number(focusO) : null;
      state.focusS = focusS ? Number(focusS) : null;
      state.focusRec = focusRec || null;
      state.highlightOs.clear();
      (highlightRecords || []).forEach(r => {
        if (r && r.k === khu.id) state.highlightOs.add(r.o);
      });

      if (titleEl) titleEl.textContent = `Khu ${khu.id} • Sổ Hương Linh ${khu.id}`;
      if (subEl) subEl.textContent = `${fmt(khu.filled)}/${fmt(khu.total)} linh vị · ${fmt(khu.os.size)} ô`;
      if (khuSelectEl) khuSelectEl.value = khu.id;

      buildCabinetScene();
      syncSize();
      resetCamera();

      if (state.focusO) {
        focusOnO(state.focusO, { stt: state.focusS, rec: state.focusRec, runMonk: true });
      } else {
        renderFocusHud();
      }
      return true;
    },
    focusOnO,
    clearFocus,
    resetCamera,
    getCurrentKhuId() {
      return state.khu ? state.khu.id : null;
    },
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
