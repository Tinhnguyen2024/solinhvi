/* =====================================================================
   CẤP 1: TOÀN CẢNH LINH ĐƯỜNG 3D (XOAY 360°)
   Nhà Linh Đường 1 tầng mái đao 2 tầng cổ truyền, cửa chính mở sáng ấm,
   biển định vị 8 Khu (A–D bên trái, E–H bên phải), tỏa sáng khi có kết quả.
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

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function fmt(n) {
  return Number(n || 0).toLocaleString('vi-VN');
}

function makeMainSignTexture(THREE, titleText = 'LINH ĐƯỜNG', khuCount = 8) {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 176;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#6d1515';
  ctx.fillRect(0, 0, 768, 176);
  ctx.strokeStyle = '#f5c542';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 752, 160);
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(20, 20, 728, 136);

  ctx.fillStyle = '#fef08a';
  ctx.font = "bold 62px Georgia, 'Times New Roman', serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(titleText || 'LINH ĐƯỜNG').slice(0, 22).toUpperCase(), 384, 72);

  ctx.fillStyle = '#fde68a';
  ctx.font = "bold 28px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(`SỔ LINH VỊ • ${khuCount} KHU THỜ TỰ • CHẠM ĐỂ VÀO`, 384, 130);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMainDoorTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 288;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#5c1414';
  ctx.fillRect(0, 0, 384, 288);
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 10;
  ctx.strokeRect(6, 6, 372, 276);

  // Ánh sáng vàng ấm từ chính điện Bàn Thờ Chư Hương Linh
  const glow = ctx.createRadialGradient(192, 148, 16, 192, 148, 155);
  glow.addColorStop(0, '#fff9db');
  glow.addColorStop(0.5, '#f59e0b');
  glow.addColorStop(1, '#451a03');
  ctx.fillStyle = glow;
  ctx.fillRect(28, 28, 328, 246);

  // Vầng bánh xe pháp mờ trong chính điện
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.78)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(192, 128, 34, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(192, 128);
    ctx.lineTo(192 + Math.cos(a) * 34, 128 + Math.sin(a) * 34);
    ctx.stroke();
  }

  // Hai cánh cửa gỗ mở rộng 2 bên
  const leafW = 68;
  ctx.fillStyle = '#7c1d1d';
  ctx.fillRect(28, 28, leafW, 246);
  ctx.fillRect(356 - leafW, 28, leafW, 246);

  ctx.strokeStyle = '#f5c542';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(36, 38, leafW - 16, 102);
  ctx.strokeRect(36, 152, leafW - 16, 110);
  ctx.strokeRect(356 - leafW + 8, 38, leafW - 16, 102);
  ctx.strokeRect(356 - leafW + 8, 152, leafW - 16, 110);

  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(28 + leafW - 12, 148, 6, 0, Math.PI * 2);
  ctx.arc(356 - leafW + 12, 148, 6, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWindowLatticeTexture(THREE, { highlight = false } = {}) {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 192;
  const ctx = c.getContext('2d');

  ctx.fillStyle = highlight ? '#8a2c0f' : '#5b1717';
  ctx.fillRect(0, 0, 160, 192);
  ctx.strokeStyle = highlight ? '#fde047' : '#d99b26';
  ctx.lineWidth = highlight ? 9 : 6;
  ctx.strokeRect(7, 7, 146, 178);

  // Ô vòm cửa sổ sáng ấm bên trong
  ctx.fillStyle = highlight ? '#fef08a' : '#b45309';
  ctx.beginPath();
  ctx.moveTo(22, 168);
  ctx.lineTo(22, 74);
  ctx.arc(80, 74, 58, Math.PI, 0, false);
  ctx.lineTo(138, 168);
  ctx.closePath();
  ctx.fill();

  // Nan gỗ chữ Thọ cách điệu
  ctx.strokeStyle = highlight ? '#9a3412' : '#5c1414';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(80, 20);
  ctx.lineTo(80, 168);
  ctx.moveTo(22, 96);
  ctx.lineTo(138, 96);
  ctx.moveTo(22, 134);
  ctx.lineTo(138, 134);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeKhuPlaqueTexture(THREE, khu, { hiCount = 0 } = {}) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 120;
  const ctx = c.getContext('2d');

  ctx.clearRect(0, 0, 256, 120);
  const bg = hiCount > 0 ? '#ea580c' : '#7c1818';
  const border = hiCount > 0 ? '#fef08a' : '#f5c542';

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 100, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fffdf5';
  ctx.font = "bold 36px Georgia, 'Times New Roman', serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(hiCount > 0 ? `KHU ${khu.id} ★${hiCount}` : `KHU ${khu.id}`, 128, 46);

  const pct = khu.total ? Math.round((khu.filled / khu.total) * 100) : 0;
  ctx.fillStyle = '#fde68a';
  ctx.font = "bold 22px 'Segoe UI', Roboto, sans-serif";
  ctx.fillText(`${fmt(khu.filled)} LV • ${pct}%`, 128, 84);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBeaconTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(255, 251, 210, 1)');
  g.addColorStop(0.35, 'rgba(251, 191, 36, 0.85)');
  g.addColorStop(0.7, 'rgba(234, 88, 12, 0.25)');
  g.addColorStop(1, 'rgba(234, 88, 12, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTemple3DController({
  mountEl,
  hudEl,
  railEl,
  onEnterHall,
  onSelectKhu,
  onFallback2D
}) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let templeGroup = null;
  let rafId = 0;
  let resizeObs = null;
  let initialized = false;
  let paused = false;
  let disposed = false;

  const state = {
    khus: [],
    title: 'LINH ĐƯỜNG',
    highlightKhus: new Map(), // khuId -> count
    selectedKhu: null,
    clickableMeshes: [],
    khuVisuals: new Map(), // khuId -> { badgeSprite, windowMesh, beacon }
    enterMeshes: [],
    lanternGlows: []
  };

  // Quỹ đạo camera quanh Linh Đường 3D
  const orbit = {
    yaw: 0.28,
    pitch: 0.34,
    dist: 17.8,
    targetYaw: 0.28,
    targetPitch: 0.34,
    targetDist: 17.8,
    targetY: 2.35,
    curY: 2.35,
    autoRotate: true,
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    pointers: new Map(),
    pinchStartDist: 0,
    pinchStartCamDist: 17.8
  };

  function getMinDist() {
    return 8.5;
  }
  function getMaxDist() {
    return 27;
  }

  function resetCamera() {
    orbit.targetYaw = 0.28;
    orbit.targetPitch = 0.34;
    orbit.targetDist = window.innerWidth < 700 ? 19.8 : 17.4;
    orbit.targetY = 2.35;
    orbit.autoRotate = true;
    state.selectedKhu = null;
    renderHud();
    renderRail();
  }

  function focusKhuOnExterior(khuId) {
    const id = String(khuId || '').toUpperCase();
    const vis = state.khuVisuals.get(id);
    state.selectedKhu = id;
    orbit.autoRotate = false;
    if (vis) {
      orbit.targetYaw = vis.side === 'L' ? -0.95 : 0.95;
      orbit.targetPitch = 0.30;
      orbit.targetDist = 14.2;
      orbit.targetY = 2.2;
    }
    renderHud();
    renderRail();
  }

  function renderRail() {
    if (!railEl) return;
    if (!state.khus.length) {
      railEl.innerHTML = '';
      return;
    }
    railEl.innerHTML = state.khus.map(k => {
      const hi = state.highlightKhus.get(k.id) || 0;
      const active = state.selectedKhu === k.id;
      return `<button type="button" class="t3d-rail-btn${active ? ' active' : ''}${hi > 0 ? ' is-hi' : ''}" data-rail-khu="${esc(k.id)}" title="Khu ${esc(k.id)} (${fmt(k.filled)}/${fmt(k.total)} linh vị)">${esc(k.id)}${hi > 0 ? '★' : ''}</button>`;
    }).join('');
  }

  function renderHud() {
    if (!hudEl) return;
    if (!state.khus.length) {
      hudEl.hidden = true;
      return;
    }

    const totalFilled = state.khus.reduce((s, k) => s + k.filled, 0);
    const totalSlots = state.khus.reduce((s, k) => s + k.total, 0);
    const totalHits = Array.from(state.highlightKhus.values()).reduce((a, b) => a + b, 0);

    const sel = state.selectedKhu ? state.khus.find(k => k.id === state.selectedKhu) : null;

    if (sel) {
      const pct = sel.total ? Math.round((sel.filled / sel.total) * 100) : 0;
      const hi = state.highlightKhus.get(sel.id) || 0;
      hudEl.hidden = false;
      hudEl.innerHTML = `
        <div class="t3d-hud-card">
          <div class="t3d-hud-top">
            <span class="t3d-hud-badge">🏮 KHU ${esc(sel.id)} • ${sel.id <= 'D' ? 'CÁNH TRÁI ĐẠI SẢNH' : 'CÁNH PHẢI ĐẠI SẢNH'}</span>
            <button type="button" class="t3d-hud-close" data-hud-close aria-label="Đóng">✕</button>
          </div>
          <div class="t3d-hud-title">Khu ${esc(sel.id)} — ${fmt(sel.filled)} / ${fmt(sel.total)} linh vị (${pct}%)</div>
          <div class="t3d-hud-sub">${fmt(sel.os.size)} ô${hi > 0 ? ` • <b style="color:#c2410c">★ Có ${hi} kết quả tìm kiếm</b>` : ''}</div>
          <div class="t3d-hud-actions">
            <button type="button" class="t3d-hud-btn primary" data-hud-enter-khu="${esc(sel.id)}">🚶 Chú Tiểu dẫn vào Khu ${esc(sel.id)}</button>
            <button type="button" class="t3d-hud-btn secondary" data-hud-enter-hall>🏛️ Vào Đại sảnh</button>
          </div>
        </div>
      `;
      return;
    }

    hudEl.hidden = false;
    hudEl.innerHTML = `
      <div class="t3d-hud-card">
        <div class="t3d-hud-top">
          <span class="t3d-hud-badge">🏯 TOÀN CẢNH ${esc(state.title.toUpperCase())} 3D</span>
          <span class="t3d-hud-mini">${state.khus.length} Khu • ${fmt(totalFilled)} linh vị</span>
        </div>
        <div class="t3d-hud-sub">
          ${totalHits > 0
            ? `<b style="color:#c2410c">★ Tìm thấy ${totalHits} linh vị</b> — chạm Khu phát sáng hoặc vào Đại sảnh.`
            : `Chạm <b>Cửa Chính</b> để bước vào Đại sảnh, hoặc chọn nhanh một Khu bên dưới:`}
        </div>
        <div class="t3d-zone-strip">
          ${state.khus.map(k => {
            const hi = state.highlightKhus.get(k.id) || 0;
            return `<button type="button" class="t3d-zone-pill${hi > 0 ? ' is-hi' : ''}" data-hud-enter-khu="${esc(k.id)}">Khu ${esc(k.id)}${hi > 0 ? ` ★${hi}` : ''}</button>`;
          }).join('')}
        </div>
        <div class="t3d-hud-actions">
          <button type="button" class="t3d-hud-btn primary" data-hud-enter-hall>🏛️ Bước vào Đại sảnh 3D (Chú Tiểu dẫn đường)</button>
        </div>
      </div>
    `;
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

  function buildTempleModel() {
    if (!THREE || !templeGroup) return;
    clearGroup(templeGroup);
    state.clickableMeshes = [];
    state.enterMeshes = [];
    state.khuVisuals.clear();
    state.lanternGlows = [];

    // Vật liệu kiến trúc chùa cổ Việt Nam
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8cec0, roughness: 0.88, metalness: 0.04 });
    const stoneDarkMat = new THREE.MeshStandardMaterial({ color: 0xb9aa96, roughness: 0.9 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xfbf3e2, roughness: 0.82, metalness: 0.02 });
    const redWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c1818, roughness: 0.52, metalness: 0.08 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4e1410, roughness: 0.62 });
    const roofTileMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.48, metalness: 0.12 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.32, metalness: 0.62 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x784421, roughness: 0.38, metalness: 0.7 });
    const courtMat = new THREE.MeshStandardMaterial({ color: 0xebe0ce, roughness: 0.92 });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x6b8e58, roughness: 0.92 });

    // 1. Sân chùa rộng hình tròn/bát giác dịu mắt
    const courtyard = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 12.2, 0.24, 32), courtMat);
    courtyard.position.y = -0.12;
    courtyard.receiveShadow = true;
    templeGroup.add(courtyard);

    const outerRing = new THREE.Mesh(new THREE.RingGeometry(11.4, 12.0, 32), grassMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.01;
    templeGroup.add(outerRing);

    // 2. Nền đá 2 bậc + Bậc tam cấp trước cửa chính
    const base1 = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.36, 9.2), stoneDarkMat);
    base1.position.y = 0.18;
    base1.receiveShadow = true;
    templeGroup.add(base1);

    const base2 = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.34, 8.4), stoneMat);
    base2.position.y = 0.52;
    base2.receiveShadow = true;
    templeGroup.add(base2);

    // Bậc tam cấp dẫn lên cửa chính (hướng +Z)
    for (let i = 0; i < 3; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(3.4 - i * 0.15, 0.22, 0.44), stoneMat);
      step.position.set(0, 0.11 + i * 0.22, 4.9 - i * 0.36);
      step.receiveShadow = true;
      templeGroup.add(step);
    }
    // Thành bậc tam cấp 2 bên
    [-1.78, 1.78].forEach(sx => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 1.45), stoneDarkMat);
      rail.position.set(sx, 0.34, 4.65);
      templeGroup.add(rail);
    });

    // 3. Lư hương đồng ở sân trước
    const censerGroup = new THREE.Group();
    censerGroup.position.set(0, 0, 6.25);
    const censerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.32, 16), stoneDarkMat);
    censerBase.position.y = 0.16;
    censerGroup.add(censerBase);
    const censerBody = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.56, 18), bronzeMat);
    censerBody.position.y = 0.62;
    censerBody.castShadow = true;
    censerGroup.add(censerBody);
    const censerRim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 8, 20), goldMat);
    censerRim.rotation.x = Math.PI / 2;
    censerRim.position.y = 0.90;
    censerGroup.add(censerRim);
    templeGroup.add(censerGroup);

    // 4. Thân nhà Linh Đường (1 tầng rộng rãi, trang nghiêm)
    const hallW = 8.8;
    const hallH = 3.15;
    const hallD = 7.4;
    const floorY = 0.69;

    const mainWall = new THREE.Mesh(new THREE.BoxGeometry(hallW, hallH, hallD), wallMat);
    mainWall.position.y = floorY + hallH / 2;
    mainWall.castShadow = true;
    mainWall.receiveShadow = true;
    mainWall.userData = { action: 'enterHall' };
    templeGroup.add(mainWall);
    state.clickableMeshes.push(mainWall);
    state.enterMeshes.push(mainWall);

    // Chân tường đá & diềm gỗ trên
    const wallTrimBot = new THREE.Mesh(new THREE.BoxGeometry(hallW + 0.14, 0.35, hallD + 0.14), darkWoodMat);
    wallTrimBot.position.y = floorY + 0.175;
    templeGroup.add(wallTrimBot);

    const wallTrimTop = new THREE.Mesh(new THREE.BoxGeometry(hallW + 0.2, 0.24, hallD + 0.2), redWoodMat);
    wallTrimTop.position.y = floorY + hallH - 0.12;
    templeGroup.add(wallTrimTop);

    // Hàng cột gỗ sơn son vòng quanh hiên
    const colPositions = [
      [-4.6, 3.95], [-2.2, 3.95], [2.2, 3.95], [4.6, 3.95],
      [-4.6, -3.95], [-2.2, -3.95], [2.2, -3.95], [4.6, -3.95],
      [-4.6, 1.3], [-4.6, -1.3], [4.6, 1.3], [4.6, -1.3]
    ];
    colPositions.forEach(([cx, cz]) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, hallH, 14), redWoodMat);
      col.position.set(cx, floorY + hallH / 2, cz);
      col.castShadow = true;
      templeGroup.add(col);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.22, 12), stoneDarkMat);
      foot.position.set(cx, floorY + 0.11, cz);
      templeGroup.add(foot);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.16, 0.18, 12), goldMat);
      cap.position.set(cx, floorY + hallH - 0.09, cz);
      templeGroup.add(cap);
    });

    // 5. Cửa chính lớn ở mặt tiền (+Z) mở sáng ấm
    const doorTex = makeMainDoorTexture(THREE);
    const doorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 2.35),
      new THREE.MeshBasicMaterial({ map: doorTex })
    );
    doorMesh.position.set(0, floorY + 1.24, hallD / 2 + 0.05);
    doorMesh.userData = { action: 'enterHall' };
    templeGroup.add(doorMesh);
    state.clickableMeshes.push(doorMesh);
    state.enterMeshes.push(doorMesh);

    // Đèn lồng đỏ treo 2 bên cửa chính
    [-2.15, 2.15].forEach(lx => {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6), goldMat);
      cord.position.set(lx, floorY + hallH - 0.32, 4.15);
      templeGroup.add(cord);

      const lanternMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.65,
        roughness: 0.4
      });
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), lanternMat);
      lantern.scale.set(0.85, 1.18, 0.85);
      lantern.position.set(lx, floorY + hallH - 0.68, 4.15);
      templeGroup.add(lantern);
      state.lanternGlows.push(lanternMat);

      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.07, 10), goldMat);
      capTop.position.set(lx, floorY + hallH - 0.42, 4.15);
      templeGroup.add(capTop);
    });

    // 6. Mái đao 2 tầng cổ truyền (tầng mái dưới rộng + cổ lầu + tầng mái trên + đỉnh bảo châu)
    function addPagodaRoof(yBase, wBot, dBot, wTop, dTop, height) {
      const g = new THREE.Group();
      // Khối mái chóp cụt 4 mặt
      const roofGeo = new THREE.CylinderGeometry(1, 1.38, height, 4);
      roofGeo.rotateY(Math.PI / 4);
      const roofMesh = new THREE.Mesh(roofGeo, roofTileMat);
      roofMesh.scale.set(wTop * 0.72, 1, dTop * 0.72);
      roofMesh.position.y = yBase + height / 2;
      roofMesh.castShadow = true;
      g.add(roofMesh);

      // Diềm vàng viền mái
      const eave = new THREE.Mesh(new THREE.BoxGeometry(wBot, 0.14, dBot), goldMat);
      eave.position.y = yBase + 0.02;
      g.add(eave);

      // 4 góc đao mái cong vút đặc trưng chùa Việt
      const corners = [
        [-wBot / 2, -dBot / 2], [wBot / 2, -dBot / 2],
        [-wBot / 2, dBot / 2], [wBot / 2, dBot / 2]
      ];
      corners.forEach(([cx, cz]) => {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.68, 6), goldMat);
        tip.position.set(cx * 1.01, yBase + 0.28, cz * 1.01);
        tip.rotation.z = cx > 0 ? -0.52 : 0.52;
        tip.rotation.x = cz > 0 ? 0.52 : -0.52;
        g.add(tip);
      });
      return g;
    }

    const roof1Y = floorY + hallH;
    templeGroup.add(addPagodaRoof(roof1Y, 11.1, 9.6, 8.0, 6.9, 1.32));

    // Cổ lầu giữa 2 tầng mái
    const neckY = roof1Y + 1.24;
    const neck = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.96, 5.2), redWoodMat);
    neck.position.y = neckY + 0.48;
    neck.castShadow = true;
    templeGroup.add(neck);

    const neckGold = new THREE.Mesh(new THREE.BoxGeometry(6.74, 0.1, 5.34), goldMat);
    neckGold.position.y = neckY + 0.92;
    templeGroup.add(neckGold);

    // Biển hiệu LINH ĐƯỜNG trang nghiêm ngay trên cổ lầu mặt tiền
    const signTex = makeMainSignTexture(THREE, state.title, state.khus.length || 8);
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 0.98),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signBoard.position.set(0, neckY + 0.48, 2.66);
    signBoard.userData = { action: 'enterHall' };
    templeGroup.add(signBoard);
    state.clickableMeshes.push(signBoard);
    state.enterMeshes.push(signBoard);

    // Tầng mái trên
    const roof2Y = neckY + 0.94;
    templeGroup.add(addPagodaRoof(roof2Y, 8.5, 6.9, 4.9, 3.8, 1.28));

    // Bờ nóc & Đỉnh Bảo Châu (Bánh xe pháp / Búp sen vàng)
    const ridgeY = roof2Y + 1.24;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.22, 0.28), goldMat);
    ridge.position.y = ridgeY;
    templeGroup.add(ridge);

    const finialBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.26, 12), goldMat);
    finialBase.position.y = ridgeY + 0.22;
    templeGroup.add(finialBase);
    const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 16), goldMat);
    finialOrb.position.y = ridgeY + 0.56;
    templeGroup.add(finialOrb);
    const finialTip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.56, 10), goldMat);
    finialTip.position.y = ridgeY + 1.02;
    templeGroup.add(finialTip);

    // 7. 8 Khu (A–D dọc cánh trái -X, E–H dọc cánh phải +X) với ô cửa sổ sáng & biển Khu nổi 3D
    const beaconTex = makeBeaconTexture(THREE);
    const leftKhus = state.khus.slice(0, Math.ceil(state.khus.length / 2));
    const rightKhus = state.khus.slice(Math.ceil(state.khus.length / 2));

    const placeSideKhus = (list, side) => {
      const count = list.length;
      if (!count) return;
      const xWall = side === 'L' ? -hallW / 2 - 0.05 : hallW / 2 + 0.05;
      const rotY = side === 'L' ? -Math.PI / 2 : Math.PI / 2;
      const xPlaque = side === 'L' ? -5.35 : 5.35;

      list.forEach((khu, idx) => {
        // Từ trước (+Z) ra sau (-Z): A..D và E..H
        const frac = count === 1 ? 0.5 : idx / (count - 1);
        const zPos = 2.55 - frac * 5.1;
        const hiCount = state.highlightKhus.get(khu.id) || 0;

        const winTex = makeWindowLatticeTexture(THREE, { highlight: hiCount > 0 });
        const winMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(1.15, 1.38),
          new THREE.MeshBasicMaterial({ map: winTex })
        );
        winMesh.position.set(xWall, floorY + 1.55, zPos);
        winMesh.rotation.y = rotY;
        winMesh.userData = { action: 'khu', khuId: khu.id };
        templeGroup.add(winMesh);
        state.clickableMeshes.push(winMesh);

        // Biển nhãn Khu 3D nổi gọn bên hông mái hiên
        const badgeTex = makeKhuPlaqueTexture(THREE, khu, { hiCount });
        const badgeMat = new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false });
        const badge = new THREE.Sprite(badgeMat);
        badge.scale.set(1.75, 0.82, 1);
        badge.position.set(xPlaque, floorY + 2.45, zPos);
        badge.userData = { action: 'khu', khuId: khu.id };
        templeGroup.add(badge);
        state.clickableMeshes.push(badge);

        // Đèn tỏa sáng nếu Khu có kết quả tìm kiếm
        let beacon = null;
        if (hiCount > 0) {
          const bMat = new THREE.SpriteMaterial({
            map: beaconTex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          beacon = new THREE.Sprite(bMat);
          beacon.scale.set(2.4, 2.4, 1);
          beacon.position.set(xPlaque, floorY + 2.45, zPos);
          templeGroup.add(beacon);
        }

        state.khuVisuals.set(khu.id, { side, zPos, badge, winMesh, beacon });
      });
    };

    placeSideKhus(leftKhus, 'L');
    placeSideKhus(rightKhus, 'R');

    // 8. Cây cảnh nhỏ 4 góc sân tạo không gian thanh tịnh
    const potMat = new THREE.MeshStandardMaterial({ color: 0x7c3f1c, roughness: 0.75 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6f3e, roughness: 0.85 });
    [[-6.8, 5.4], [6.8, 5.4], [-6.8, -5.2], [6.8, -5.2]].forEach(([tx, tz]) => {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.34, 0.56, 10), potMat);
      pot.position.set(tx, 0.28, tz);
      templeGroup.add(pot);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.85, 8), darkWoodMat);
      trunk.position.set(tx, 0.9, tz);
      templeGroup.add(trunk);
      const crown1 = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), leafMat);
      crown1.position.set(tx, 1.65, tz);
      crown1.castShadow = true;
      templeGroup.add(crown1);
      const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.54, 12, 10), leafMat);
      crown2.position.set(tx, 2.28, tz);
      templeGroup.add(crown2);
    });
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
    const hits = ray.intersectObjects(state.clickableMeshes, false);
    if (!hits.length) return;

    const ud = hits[0].object.userData || {};
    if (ud.action === 'khu' && ud.khuId) {
      if (state.selectedKhu === ud.khuId) {
        if (onSelectKhu) onSelectKhu(ud.khuId);
      } else {
        focusKhuOnExterior(ud.khuId);
      }
    } else if (ud.action === 'enterHall') {
      if (onEnterHall) onEnterHall();
    }
  }

  function bindCanvasEvents(dom) {
    dom.addEventListener('pointerdown', e => {
      dom.setPointerCapture(e.pointerId);
      orbit.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      orbit.autoRotate = false;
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
          orbit.targetDist = clamp(
            orbit.pinchStartCamDist * (orbit.pinchStartDist / d),
            getMinDist(),
            getMaxDist()
          );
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
      orbit.targetYaw -= dx * 0.0082;
      orbit.targetPitch = clamp(orbit.targetPitch + dy * 0.0062, 0.08, 1.12);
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
      orbit.autoRotate = false;
      orbit.targetDist = clamp(orbit.targetDist + e.deltaY * 0.012, getMinDist(), getMaxDist());
    }, { passive: false });
  }

  function animate(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (paused || document.hidden || !renderer || !scene || !camera) return;

    const t = nowMs * 0.001;
    if (orbit.autoRotate && !orbit.dragging) {
      orbit.targetYaw += 0.0018;
    }

    orbit.yaw += shortestAngleDiff(orbit.yaw, orbit.targetYaw) * 0.1;
    orbit.pitch += (orbit.targetPitch - orbit.pitch) * 0.1;
    orbit.dist += (orbit.targetDist - orbit.dist) * 0.1;
    orbit.curY += (orbit.targetY - orbit.curY) * 0.1;

    const cosP = Math.cos(orbit.pitch);
    camera.position.set(
      Math.sin(orbit.yaw) * cosP * orbit.dist,
      orbit.curY + Math.sin(orbit.pitch) * orbit.dist,
      Math.cos(orbit.yaw) * cosP * orbit.dist
    );
    camera.lookAt(0, orbit.curY, 0);

    // Nhịp thở ánh đèn lồng & đèn đánh dấu Khu tìm kiếm
    const glow = 0.55 + Math.sin(t * 2.4) * 0.15;
    state.lanternGlows.forEach(m => { m.emissiveIntensity = glow; });

    state.khuVisuals.forEach(vis => {
      if (vis.beacon) {
        const sc = 2.25 + Math.sin(t * 4.5) * 0.45;
        vis.beacon.scale.set(sc, sc, 1);
      }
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
    if (!supportsWebGL()) {
      if (onFallback2D) onFallback2D('Thiết bị không hỗ trợ WebGL 3D.');
      return false;
    }

    mountEl.innerHTML = '<div class="t3d-loading">✨ Đang khởi tạo mô hình Linh Đường 3D…</div>';

    try {
      THREE = await loadThree();
      if (disposed) return false;

      const w = mountEl.clientWidth || 640;
      const h = mountEl.clientHeight || 480;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(40, w / Math.max(1, h), 0.1, 120);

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

      const hemi = new THREE.HemisphereLight(0xfffbeb, 0xa78a70, 1.05);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight(0xfff4d6, 1.35);
      sun.position.set(10, 16, 12);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 45;
      sun.shadow.camera.left = -13;
      sun.shadow.camera.right = 13;
      sun.shadow.camera.top = 13;
      sun.shadow.camera.bottom = -13;
      scene.add(sun);

      const fill = new THREE.DirectionalLight(0xfde68a, 0.45);
      fill.position.set(-10, 8, -9);
      scene.add(fill);

      templeGroup = new THREE.Group();
      scene.add(templeGroup);

      bindCanvasEvents(renderer.domElement);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObs = new ResizeObserver(syncSize);
        resizeObs.observe(mountEl);
      }

      initialized = true;
      resetCamera();
      if (state.khus.length) buildTempleModel();
      rafId = requestAnimationFrame(animate);
      return true;
    } catch (err) {
      console.error('Temple3D error:', err);
      if (onFallback2D) onFallback2D('Không tải được đồ họa 3D.');
      return false;
    }
  }

  // Sự kiện HUD & thanh chọn nhanh bên phải
  if (hudEl) {
    hudEl.addEventListener('click', e => {
      const btnHall = e.target.closest('[data-hud-enter-hall]');
      if (btnHall) {
        if (onEnterHall) onEnterHall();
        return;
      }
      const btnKhu = e.target.closest('[data-hud-enter-khu]');
      if (btnKhu) {
        if (onSelectKhu) onSelectKhu(btnKhu.dataset.hudEnterKhu);
        return;
      }
      if (e.target.closest('[data-hud-close]')) {
        state.selectedKhu = null;
        renderHud();
        renderRail();
      }
    });
  }

  if (railEl) {
    railEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-rail-khu]');
      if (!btn) return;
      const id = btn.dataset.railKhu;
      if (state.selectedKhu === id) {
        if (onSelectKhu) onSelectKhu(id);
      } else {
        focusKhuOnExterior(id);
      }
    });
  }

  return {
    init,
    setData({ khus, title }) {
      state.khus = Array.isArray(khus) ? khus : [];
      if (title) state.title = title;
      if (initialized) buildTempleModel();
      renderHud();
      renderRail();
    },
    setHighlights(records) {
      state.highlightKhus.clear();
      (records || []).forEach(r => {
        if (!r || !r.k) return;
        state.highlightKhus.set(r.k, (state.highlightKhus.get(r.k) || 0) + 1);
      });
      if (initialized) buildTempleModel();
      renderHud();
      renderRail();
    },
    clearHighlights() {
      state.highlightKhus.clear();
      state.selectedKhu = null;
      if (initialized) buildTempleModel();
      renderHud();
      renderRail();
    },
    resetCamera,
    focusKhu: focusKhuOnExterior,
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
