/* =====================================================================
   CHÚ TIỂU 3D AI AGENT CHO SỔ LINH VỊ - LINH ĐƯỜNG 3D
   - Avatar 3D ngồi đài sen nổi ở góc màn hình (tự ẩn khi vào cảnh có Chú Tiểu 1m7)
   - Gõ chữ + Micro giọng nói (Web Speech API) + Đọc trả lời giọng nam tiếng Việt ấm
   - Tự lọc câu hỏi ngoài lề ("đang bận tu tập" + nhắm mắt ngồi thiền)
   - Điều khiển 3D & tự động dẫn đường đến đúng Khu - Ô - Vị trí
   ===================================================================== */
import { loadThree, supportsWebGL } from './threeLoader.js';

const BUSY_REPLIES = [
  '🙏 A Di Đà Phật, thí chủ hoan hỷ! Tiểu tăng đang bận tu tập, chỉ xin phép hỗ trợ tìm người và dẫn đến vị trí trong Linh Đường thôi ạ.',
  '🙏 Mô Phật! Tiểu tăng đang bận tu tập nên xin phép không bàn việc khác. Thí chủ cần tìm linh vị của ai trong Linh Đường ạ?',
  '🙏 A Di Đà Phật! Chuyện ngoài Linh Đường tiểu tăng xin phép không trả lời vì đang bận tu tập. Thí chủ hãy gõ hoặc nói họ tên, pháp danh hay mã vị trí (VD: A-12) cần tìm nhé.'
];

let busyIdx = 0;

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function removeDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function isPhoneLike(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 12;
}

function isPosCodeLike(raw) {
  const s = removeDiacritics(raw).replace(/\s+/g, ' ').trim();
  return /^(?:khu\s*)?([a-h])\s*[-.\/:, ]?\s*(?:o\s*)?(\d{1,4})(?:\s*[-.\/:, ]\s*(?:vt\s*|vi tri\s*)?(\d{1,3}))?$/.test(s);
}

/**
 * Phân loại ý định người dùng cho Linh Đường:
 * - greeting: chào hỏi đơn thuần
 * - navigate: ra toàn cảnh / vào đại sảnh / vào khu A..H / mở ô cụ thể
 * - offtopic: hỏi chuyện ngoài lề -> "đang bận tu tập"
 * - search: tìm họ tên / pháp danh / mã vị trí / SĐT (tự tách bộ lọc Khu / năm mất)
 */
export function analyzeUserMessage(rawText) {
  const original = String(rawText || '').replace(/\s+/g, ' ').trim();
  const norm = removeDiacritics(original);
  const normClean = norm.replace(/[?!.,;:()[\]"'`~]+/g, ' ').replace(/\s+/g, ' ').trim();

  if (!normClean) return { type: 'greeting' };

  // 1. Mã vị trí (A-12, A-12-3, khu B ô 15) hoặc SĐT -> tra cứu ngay
  if (isPosCodeLike(original) || isPhoneLike(original)) {
    return { type: 'search', q: original, f: '', explicitLookup: true };
  }

  // 1b. Lệnh điều hướng 3D trực tiếp
  if (/^(ra ngoai|toan canh|ve toan canh|ngoai san|linh duong 3d|quay ra|ra toan canh)$/.test(normClean)) {
    return { type: 'navigate', target: 'temple' };
  }
  if (/^(vao trong|vao dai sanh|dai sanh|ve dai sanh|mo dai sanh|ben trong|vao linh duong)$/.test(normClean)) {
    return { type: 'navigate', target: 'hall' };
  }
  const navKhu = normClean.match(
    /^(?:(?:di|vao|den|toi|qua|mo|xem|dan den|dan toi)\s+)*khu\s*([a-h])(?:\s*(?:o\s*(\d{1,4})))?$/i
  );
  if (navKhu) {
    return {
      type: 'navigate',
      target: 'khu',
      khuId: navKhu[1].toUpperCase(),
      oNum: navKhu[2] ? parseInt(navKhu[2], 10) : null
    };
  }

  // 1c. Hỏi về các Ô Thai Nhi (đánh dấu màu hồng sen)
  if (/^(?:(?:xem|tim|cho|hoi|chi|cac|nhung|vi tri|khu|o)\s+)*(?:o\s+)?thai\s*nhi(?:\s+(?:o dau|cho nao|khu nao|o nao))?$/.test(normClean)) {
    return { type: 'thainhi' };
  }

  // 2. Lời chào đơn thuần
  if (
    /^(xin chao|chao)(\s+(chu tieu|thay|ban|chu|su|nha chua))?$|^(hello|hi|hey|a di da phat|nam mo a di da phat|mo phat|aloha|alo)$/.test(normClean)
  ) {
    return { type: 'greeting' };
  }

  // 3. Từ khóa tìm kiếm tường minh
  const hasExplicitLookupVerb = /\b(tim|tra cuu|tra|kiem|dan den|dan toi|chi duong|vi tri|huong linh|linh vi|phap danh|ho so|khu [a-h]|o so)\b/.test(normClean);

  // Phát hiện chủ đề ngoài lề
  const offTopicPatterns = [
    /\b(thoi tiet|troi mua|troi nang|nhiet do|du bao)\b/,
    /\b(may gio|gio giac|hom nay ngay may|thu may|lich am hom nay|ngay tot|ngay xau|xem boi|tu vi|phong thuy)\b/,
    /\b(gia vang|gia xang|chung khoan|co phieu|bitcoin|crypto|ty gia|usd|ngoai te)\b/,
    /\b(xo so|vietlott|lo de|ket qua bong da|bong da|world cup|the thao|ca do)\b/,
    /\b(chinh tri|chien tranh|bau cu|tong thong|thu tuong|phap luat|tin tuc the gioi)\b/,
    /\b(an gi|nau an|mon ngon|cong thuc|tra sua|ca phe|quan an|nha hang|du lich|khach san)\b/,
    /\b(lap trinh|code|python|javascript|html|css|chatgpt|gemini|openai|ai la gi|tri tue nhan tao)\b/,
    /\b(ke chuyen|chuyen cuoi|truyen cuoi|hat di|hat mot bai|lam tho|viet bai|viet van|dich sang|tieng anh|english)\b/,
    /\b(tinh yeu|nguoi yeu|chia tay|ket hon|ban gai|ban trai|co don|buon qua|tam su)\b/,
    /\b(benh vien|thuoc gi|dau bung|dau dau|chua benh|suc khoe|giam can)\b/,
    /\b(ban la ai|chu tieu ten gi|chu tieu bao nhieu tuoi|may tuoi|an com chua|ngu chua|khoe khong)\b/
  ];

  if (/\d+\s*[+\-*/×÷=^]\s*\d+/.test(norm)) return { type: 'offtopic' };
  for (const rx of offTopicPatterns) {
    if (rx.test(normClean)) return { type: 'offtopic' };
  }

  const words = normClean.split(' ').filter(Boolean);
  if (original.includes('?') && !hasExplicitLookupVerb && words.length >= 4) return { type: 'offtopic' };
  if (!hasExplicitLookupVerb && words.length > 8) return { type: 'offtopic' };

  // 4. Trích xuất mã vị trí hoặc SĐT nằm trong câu
  const codeInSentence = original.match(/\b([A-Ha-h]\s*[-./]\s*\d{1,4}(?:\s*[-./]\s*\d{1,3})?)\b/);
  if (codeInSentence) {
    return {
      type: 'search',
      q: codeInSentence[1].replace(/\s+/g, '').toUpperCase(),
      f: '',
      explicitLookup: true
    };
  }
  const phoneInSentence = original.match(/\b(0\d{8,10})\b/);
  if (phoneInSentence) {
    return { type: 'search', q: phoneInSentence[1], f: '', explicitLookup: true };
  }

  // Tách bộ lọc Khu hoặc Năm ra khỏi tên
  let query = original;
  let filter = '';

  const khuFilter = query.match(/(?:ở\s+|tại\s+|o\s+|tai\s+)?khu\s+([a-h])\b/i);
  if (khuFilter) {
    const rest = query.replace(khuFilter[0], ' ').replace(/\s+/g, ' ').trim();
    if (rest.length >= 2) {
      filter = `khu ${khuFilter[1].toLowerCase()}`;
      query = rest;
    }
  }

  const yearMatch = query.match(/(?:mất\s+|mat\s+|năm\s+|nam\s+)?\b((?:19|20)\d{2})\b/i);
  if (yearMatch) {
    const rest = query.replace(yearMatch[0], ' ').replace(/\s+/g, ' ').trim();
    if (rest.length >= 2) {
      filter = filter ? `${filter}, ${yearMatch[1]}` : yearMatch[1];
      query = rest;
    }
  }

  const leadingPhrases = [
    /^(?:a\s*di\s*đà\s*phật|a\s*di\s*da\s*phat|mô\s*phật|mo\s*phat|chú\s*tiểu\s*ơi|chu\s*tieu\s*oi|chú\s*ơi|chu\s*oi|thầy\s*ơi|thay\s*oi|xin\s*chào|xin\s*chao)[,!\s]*/i,
    /^(?:tôi\s+muốn|toi\s+muon|mình\s+muốn|minh\s+muon|con\s+muốn|con\s+muon|em\s+muốn|em\s+muon|cho\s+tôi|cho\s+toi|cho\s+mình|cho\s+minh|cho\s+con|nhờ\s+chú\s+tiểu|nho\s+chu\s+tieu|nhờ|nho|giúp\s+tôi|giup\s+toi|làm\s+ơn|lam\s+on)\s+/i,
    /^(?:tìm\s+giúp\s+(?:tôi|mình|con|em)|tim\s+giup\s+(?:toi|minh|con|em)|tìm\s+hộ\s+(?:tôi|mình|con|em)|tim\s+ho\s+(?:toi|minh|con|em)|tìm\s+dùm\s+(?:tôi|mình|con|em)|tim\s+dum\s+(?:toi|minh|con|em)|tìm\s+giúp|tim\s+giup|tìm\s+hộ|tim\s+ho|tìm\s+dùm|tim\s+dum|tìm\s+kiếm|tim\s+kiem|tra\s+cứu|tra\s+cuu|dẫn\s+đến|dan\s+den|chỉ\s+đường\s+đến|chi\s+duong\s+den|xem\s+vị\s+trí|xem\s+vi\s+tri|tìm\s+vị\s+trí|tim\s+vi\s+tri|tìm|tim|tra|kiếm|kiem)\s+/i,
    /^(?:vị\s+trí\s+của|vi\s+tri\s+cua|hồ\s+sơ\s+của|ho\s+so\s+cua|linh\s+vị\s+của|linh\s+vi\s+cua|bài\s+vị\s+của|bai\s+vi\s+cua|thông\s+tin\s+của|thong\s+tin\s+cua|của|cua)\s+/i,
    /^(?:người\s+tên|nguoi\s+ten|tên\s+là|ten\s+la|tên|ten|pháp\s+danh|phap\s+danh|pháp\s+húy|phap\s+huy)\s+/i,
    /^(?:cụ\s+ông|cu\s+ong|cụ\s+bà|cu\s+ba|hương\s+linh|huong\s+linh|phật\s+tử|phat\s+tu|cố|co|ông|ong|bà|ba|cụ|cu|bác|bac|chú|chu|cô|co|anh|chị|chi)\s+/i
  ];

  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const rx of leadingPhrases) {
      const next = query.replace(rx, '').trim();
      if (next !== query) {
        query = next;
        changed = true;
      }
    }
    if (!changed) break;
  }

  query = query
    .replace(/\s+(?:nằm\s+ở\s+đâu|nam\s+o\s+dau|ở\s+đâu|o\s+dau|chỗ\s+nào|cho\s+nao|khu\s+nào|khu\s+nao|giúp\s+tôi|giup\s+toi|giúp|giup|giùm|gium|dùm|dum|với|voi|nhé|nhe|nha|ạ|đi|di)[?!.\s]*$/i, '')
    .replace(/^[?!.,;:\s]+|[?!.,;:\s]+$/g, '')
    .trim();

  if (!query) return { type: 'greeting' };
  const qWords = query.split(/\s+/).filter(Boolean);
  if (qWords.length > 6 && !hasExplicitLookupVerb) return { type: 'offtopic' };

  return { type: 'search', q: query, f: filter, explicitLookup: hasExplicitLookupVerb };
}

function createMonkAvatar3D(canvasMountEl) {
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let root = null;
  let headGroup = null;
  let leftEye = null;
  let rightEye = null;
  let leftClosedEye = null;
  let rightClosedEye = null;
  let handsGroup = null;
  let haloRing = null;
  let lotusGroup = null;
  let rafId = 0;
  let mood = 'idle'; // idle | listening | thinking | guiding | meditating
  let moodUntil = 0;
  let blinkNext = 2.5;
  let paused = false;
  let disposed = false;

  function renderFallbackSvg() {
    canvasMountEl.innerHTML = `
      <div class="monk-svg-fallback" aria-hidden="true">
        <svg viewBox="0 0 120 130" width="94" height="104">
          <ellipse cx="60" cy="112" rx="34" ry="11" fill="#f9a8d4" opacity="0.85"/>
          <path d="M28 106 Q60 92 92 106 Q78 118 60 118 Q42 118 28 106 Z" fill="#f472b6"/>
          <path d="M32 104 C32 72 88 72 88 104 Z" fill="#8d5524"/>
          <path d="M47 76 L60 92 L73 76 Z" fill="#f59e0b"/>
          <circle cx="60" cy="46" r="24" fill="#fde2c4" stroke="#e5b78c" stroke-width="1.5"/>
          <circle cx="51" cy="45" r="2.8" fill="#2d1e15"/>
          <circle cx="69" cy="45" r="2.8" fill="#2d1e15"/>
          <circle cx="44" cy="51" r="3.5" fill="#f9a8a8" opacity="0.6"/>
          <circle cx="76" cy="51" r="3.5" fill="#f9a8a8" opacity="0.6"/>
          <path d="M53 54 Q60 60 67 54" fill="none" stroke="#8b3a2b" stroke-width="2" stroke-linecap="round"/>
          <ellipse cx="60" cy="88" rx="6" ry="9" fill="#fde2c4"/>
        </svg>
      </div>
    `;
  }

  async function init() {
    if (!supportsWebGL()) {
      renderFallbackSvg();
      return;
    }

    try {
      THREE = await loadThree();
      if (disposed) return;

      const w = canvasMountEl.clientWidth || 112;
      const h = canvasMountEl.clientHeight || 128;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 30);
      camera.position.set(0, 1.05, 4.35);
      camera.lookAt(0, 0.85, 0);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;

      canvasMountEl.innerHTML = '';
      renderer.domElement.className = 'monk-3d-canvas';
      canvasMountEl.appendChild(renderer.domElement);

      scene.add(new THREE.HemisphereLight(0xfffbeb, 0x9c7b63, 1.1));
      const key = new THREE.DirectionalLight(0xfff4d6, 1.35);
      key.position.set(2.5, 4.2, 3.8);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xfde68a, 0.55);
      rim.position.set(-2.5, 2.2, -2.5);
      scene.add(rim);

      root = new THREE.Group();
      scene.add(root);

      const skinMat = new THREE.MeshStandardMaterial({ color: 0xfbe0c4, roughness: 0.62, metalness: 0.02 });
      const blushMat = new THREE.MeshStandardMaterial({ color: 0xf8a5a5, roughness: 0.7, transparent: true, opacity: 0.55 });
      const robeMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.75, metalness: 0.04 });
      const robeDarkMat = new THREE.MeshStandardMaterial({ color: 0x6f3e16, roughness: 0.78 });
      const sashMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.25 });
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1f140e, roughness: 0.2, metalness: 0.1 });
      const beadMat = new THREE.MeshStandardMaterial({ color: 0x5c2c12, roughness: 0.35, metalness: 0.2 });
      const lotusPetalMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.45, metalness: 0.08 });
      const lotusInnerMat = new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.4 });
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.7
      });

      // 1. Đài sen nổi
      lotusGroup = new THREE.Group();
      lotusGroup.position.y = 0.16;
      root.add(lotusGroup);

      lotusGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.52, 0.16, 18), goldMat));
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), i % 2 === 0 ? lotusPetalMat : lotusInnerMat);
        petal.scale.set(0.75, 0.45, 1.35);
        petal.position.set(Math.sin(ang) * 0.62, 0.02, Math.cos(ang) * 0.62);
        petal.rotation.y = ang;
        petal.rotation.x = 0.28;
        lotusGroup.add(petal);
      }

      // 2. Thân áo nâu sòng
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.62, 0.86, 22), robeMat);
      torso.position.y = 0.64;
      root.add(torso);

      const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), sashMat);
      collarL.position.set(-0.11, 0.92, 0.35);
      collarL.rotation.z = -0.45;
      root.add(collarL);

      const collarR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), sashMat);
      collarR.position.set(0.11, 0.92, 0.35);
      collarR.rotation.z = 0.45;
      root.add(collarR);

      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.045, 8, 24), robeDarkMat);
      belt.rotation.x = Math.PI / 2;
      belt.position.y = 0.56;
      root.add(belt);

      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), beadMat);
        bead.position.set(Math.sin(a) * 0.35, 1.03 - Math.cos(a) * 0.08, Math.cos(a) * 0.34);
        root.add(bead);
      }

      const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 6, 12), robeMat);
      leftArm.position.set(-0.34, 0.78, 0.2);
      leftArm.rotation.z = -0.58;
      leftArm.rotation.x = 0.45;
      root.add(leftArm);

      const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 6, 12), robeMat);
      rightArm.position.set(0.34, 0.78, 0.2);
      rightArm.rotation.z = 0.58;
      rightArm.rotation.x = 0.45;
      root.add(rightArm);

      handsGroup = new THREE.Group();
      handsGroup.position.set(0, 0.76, 0.48);
      root.add(handsGroup);

      [-0.045, 0.045].forEach((hx, idx) => {
        const palm = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 10), skinMat);
        palm.scale.set(0.55, 1.2, 0.85);
        palm.position.set(hx, 0, 0);
        palm.rotation.z = idx === 0 ? -0.15 : 0.15;
        handsGroup.add(palm);
      });

      // 3. Đầu chú tiểu bầu bĩnh hiền hòa
      headGroup = new THREE.Group();
      headGroup.position.set(0, 1.46, 0.02);
      root.add(headGroup);

      headGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.46, 26, 26), skinMat));

      [-0.44, 0.44].forEach(ex => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), skinMat);
        ear.scale.set(0.65, 1.15, 0.7);
        ear.position.set(ex, -0.02, -0.02);
        headGroup.add(ear);
      });

      leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), eyeMat);
      leftEye.position.set(-0.15, 0.03, 0.42);
      headGroup.add(leftEye);

      rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), eyeMat);
      rightEye.position.set(0.15, 0.03, 0.42);
      headGroup.add(rightEye);

      const closedMat = new THREE.MeshBasicMaterial({ color: 0x3b2314 });
      leftClosedEye = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.013, 6, 12, Math.PI), closedMat);
      leftClosedEye.position.set(-0.15, 0.02, 0.435);
      leftClosedEye.rotation.z = Math.PI;
      leftClosedEye.visible = false;
      headGroup.add(leftClosedEye);

      rightClosedEye = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.013, 6, 12, Math.PI), closedMat);
      rightClosedEye.position.set(0.15, 0.02, 0.435);
      rightClosedEye.rotation.z = Math.PI;
      rightClosedEye.visible = false;
      headGroup.add(rightClosedEye);

      [-0.24, 0.24].forEach(bx => {
        const blush = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), blushMat);
        blush.scale.set(1.2, 0.75, 0.35);
        blush.position.set(bx, -0.06, 0.39);
        headGroup.add(blush);
      });

      const smile = new THREE.Mesh(
        new THREE.TorusGeometry(0.095, 0.014, 6, 14, Math.PI * 0.85),
        new THREE.MeshBasicMaterial({ color: 0x993d2b })
      );
      smile.position.set(0, -0.11, 0.425);
      smile.rotation.z = Math.PI * 1.075;
      headGroup.add(smile);

      const bindi = new THREE.Mesh(
        new THREE.SphereGeometry(0.024, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      bindi.position.set(0, 0.16, 0.445);
      headGroup.add(bindi);

      haloRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.026, 10, 32),
        new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.42 })
      );
      haloRing.position.set(0, 1.46, -0.22);
      root.add(haloRing);

      rafId = requestAnimationFrame(animate);
    } catch {
      renderFallbackSvg();
    }
  }

  function animate(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (paused || document.hidden || !renderer || !scene || !camera || !root) return;

    const t = nowMs * 0.001;
    if (moodUntil && t > moodUntil && mood !== 'listening') {
      mood = 'idle';
      moodUntil = 0;
    }

    root.position.y = Math.sin(t * 2.1) * 0.045;
    if (lotusGroup) lotusGroup.rotation.y = t * 0.25;

    const isBlinking = t >= blinkNext && t <= blinkNext + 0.14;
    if (t > blinkNext + 0.14) blinkNext = t + 2.6 + Math.random() * 2.6;
    const eyesClosed = mood === 'meditating' || isBlinking;
    if (leftEye && rightEye && leftClosedEye && rightClosedEye) {
      leftEye.visible = !eyesClosed;
      rightEye.visible = !eyesClosed;
      leftClosedEye.visible = eyesClosed;
      rightClosedEye.visible = eyesClosed;
    }

    if (headGroup && handsGroup && haloRing) {
      if (mood === 'listening') {
        headGroup.rotation.z = Math.sin(t * 4) * 0.09 + 0.08;
        headGroup.rotation.x = 0.08;
        headGroup.rotation.y = Math.sin(t * 2) * 0.12;
        handsGroup.position.y = 0.78 + Math.sin(t * 4) * 0.02;
        haloRing.material.opacity = 0.65 + Math.sin(t * 6) * 0.25;
        const sc = 1.05 + Math.sin(t * 6) * 0.07;
        haloRing.scale.set(sc, sc, 1);
      } else if (mood === 'thinking') {
        headGroup.rotation.z = -0.1;
        headGroup.rotation.x = -0.05 + Math.sin(t * 3.2) * 0.05;
        headGroup.rotation.y = Math.sin(t * 1.8) * 0.18;
        haloRing.material.opacity = 0.55;
        haloRing.scale.set(1, 1, 1);
      } else if (mood === 'guiding') {
        headGroup.rotation.x = Math.sin(t * 7) * 0.12;
        headGroup.rotation.z = Math.sin(t * 3.5) * 0.06;
        headGroup.rotation.y = -0.18;
        handsGroup.position.y = 0.82 + Math.sin(t * 7) * 0.04;
        haloRing.material.opacity = 0.85;
        const sc = 1.08 + Math.sin(t * 5) * 0.06;
        haloRing.scale.set(sc, sc, 1);
      } else if (mood === 'meditating') {
        headGroup.rotation.x = 0.12;
        headGroup.rotation.z = 0;
        headGroup.rotation.y = Math.sin(t * 0.7) * 0.05;
        handsGroup.position.y = 0.72;
        haloRing.material.opacity = 0.32 + Math.sin(t * 1.5) * 0.1;
        haloRing.scale.set(0.96, 0.96, 1);
      } else {
        headGroup.rotation.x = Math.sin(t * 1.3) * 0.04;
        headGroup.rotation.z = Math.sin(t * 0.9) * 0.05;
        headGroup.rotation.y = Math.sin(t * 0.65) * 0.14;
        handsGroup.position.y = 0.76 + Math.sin(t * 2.1) * 0.015;
        haloRing.material.opacity = 0.36;
        haloRing.scale.set(1, 1, 1);
      }
    }

    renderer.render(scene, camera);
  }

  function setMood(nextMood, durationSec = 0) {
    mood = nextMood || 'idle';
    moodUntil = durationSec > 0 ? performance.now() * 0.001 + durationSec : 0;
  }

  init();

  return {
    setMood,
    setPaused(v) { paused = Boolean(v); },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (renderer) renderer.dispose();
    }
  };
}

export function createMonkAgentController({
  widgetEl,
  avatarMountEl,
  avatarBtnEl,
  bubbleEl,
  bubbleCloseBtn,
  panelEl,
  panelCloseBtn,
  clearBtnEl,
  voiceToggleBtn,
  messagesEl,
  formEl,
  inputEl,
  micBtnEl,
  micStatusEl,
  onSearchLocal,
  onGetThaiNhiSummary,
  onNavigate,
  onGuideToRecord,
  onOpenDetail
}) {
  const avatar3d = createMonkAvatar3D(avatarMountEl);
  let isOpen = false;
  let voiceReplyEnabled = true;
  let isListening = false;
  let recognition = null;
  let lastMatchedRecords = [];
  let cachedVoices = [];

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  function refreshVoicesCache() {
    if (!('speechSynthesis' in window)) return [];
    try {
      const list = window.speechSynthesis.getVoices();
      if (Array.isArray(list) && list.length) cachedVoices = list;
    } catch {}
    return cachedVoices;
  }
  if ('speechSynthesis' in window) {
    refreshVoicesCache();
    try {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoicesCache);
    } catch {
      window.speechSynthesis.onvoiceschanged = refreshVoicesCache;
    }
  }

  function pickWarmMaleVietnameseVoice() {
    const voices = refreshVoicesCache();
    const viVoices = voices.filter(
      v => /^vi\b/i.test(String(v.lang || '').trim()) || /vietnam/i.test(String(v.name || ''))
    );
    if (!viVoices.length) return { voice: null, isMale: false };

    const maleRegex = /\b(namminh|nam\s*minh|microsoft\s+an|an|minh|hung|duy|tuan|hoang|nam|male|man|boy)\b|vi-vn-x-(vid|vif)/i;
    const femaleRegex = /\b(hoaimy|hoai\s*my|linh|mai|lan|chi|huong|thao|ngoc|trang|female|woman|girl|nu)\b|vi-vn-x-(gft|vic|vie)/i;

    const scoreVoice = v => {
      const combined = `${v.name || ''} ${v.voiceURI || ''}`;
      let score = 0;
      if (/namminh|nam\s*minh/i.test(combined)) score += 130;
      else if (/vi-vn-x-(vid|vif)/i.test(combined)) score += 120;
      else if (/microsoft\s+an\b/i.test(combined)) score += 110;
      else if (maleRegex.test(combined) && !femaleRegex.test(combined)) score += 95;
      if (/natural|neural|wavenet|studio/i.test(combined)) score += 22;
      if (/online/i.test(combined)) score += 8;
      if (femaleRegex.test(combined)) score -= 90;
      return score;
    };

    const ranked = [...viVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
    const best = ranked[0];
    const bestCombined = `${best.name || ''} ${best.voiceURI || ''}`;
    const isMale = maleRegex.test(bestCombined) && !femaleRegex.test(bestCombined);
    return { voice: best, isMale };
  }

  function speakVietnamese(text) {
    if (!voiceReplyEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = String(text || '')
        .replace(/[🙏📍✨🗿📋🔎🎙️🔊🔇•★🏛️🚶]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!clean) return;
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'vi-VN';
      const { voice, isMale } = pickWarmMaleVietnameseVoice();
      if (voice) utter.voice = voice;
      utter.rate = isMale ? 0.96 : 0.94;
      utter.pitch = isMale ? 0.94 : 0.78;
      utter.volume = 1.0;
      window.speechSynthesis.speak(utter);
    } catch {}
  }

  function appendMsg(role, html) {
    if (!messagesEl) return;
    const div = document.createElement('div');
    div.className = `monk-msg monk-msg-${role}`;
    div.innerHTML = `<div class="monk-msg-bubble">${html}</div>`;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function renderGreeting() {
    if (!messagesEl) return;
    messagesEl.innerHTML = '';
    appendMsg(
      'bot',
      '🙏 <b>A Di Đà Phật!</b> Tiểu tăng có thể giúp thí chủ tìm linh vị và dẫn đường trong <b>Linh Đường</b>.<br>' +
      'Thí chủ hãy <b>gõ</b> hoặc bấm 🎙️ <b>nói</b> họ tên, pháp danh, mã vị trí (VD: <i>A-12</i>) hoặc lệnh như <i>"vào khu B"</i> nhé.'
    );
  }

  function openPanel({ focusInput = true } = {}) {
    isOpen = true;
    if (panelEl) panelEl.hidden = false;
    if (bubbleEl) bubbleEl.hidden = true;
    if (focusInput && inputEl) setTimeout(() => inputEl.focus(), 60);
  }

  function closePanel() {
    isOpen = false;
    if (panelEl) panelEl.hidden = true;
    stopListening();
  }

  function setCornerHidden(hide) {
    if (!widgetEl) return;
    widgetEl.classList.toggle('corner-hidden', Boolean(hide));
    avatar3d.setPaused(Boolean(hide));
  }

  function stopListening() {
    isListening = false;
    if (micBtnEl) micBtnEl.classList.remove('is-listening');
    if (micStatusEl) micStatusEl.hidden = true;
    if (recognition) {
      try { recognition.stop(); } catch {}
      recognition = null;
    }
    avatar3d.setMood('idle');
  }

  function startListening() {
    if (!SpeechRec) {
      appendMsg('bot', '⚠️ Trình duyệt này chưa hỗ trợ nhận diện giọng nói. Thí chủ vui lòng gõ tên cần tìm nhé.');
      return;
    }
    if (isListening) {
      stopListening();
      return;
    }
    openPanel({ focusInput: false });
    try {
      const rec = new SpeechRec();
      rec.lang = 'vi-VN';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      recognition = rec;
      isListening = true;
      if (micBtnEl) micBtnEl.classList.add('is-listening');
      if (micStatusEl) {
        micStatusEl.hidden = false;
        micStatusEl.textContent = '🎙️ Tiểu tăng đang lắng nghe thí chủ nói…';
      }
      avatar3d.setMood('listening');

      let finalTranscript = '';
      rec.onresult = ev => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const t = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finalTranscript += t;
          else interim += t;
        }
        const live = (finalTranscript || interim).trim();
        if (inputEl && live) inputEl.value = live;
        if (micStatusEl && live) micStatusEl.textContent = `🎙️ Đang nghe: "${live}"`;
      };

      rec.onerror = () => {
        stopListening();
      };

      rec.onend = () => {
        const spoken = (finalTranscript || (inputEl && inputEl.value) || '').trim();
        stopListening();
        if (spoken) handleUserText(spoken);
      };

      rec.start();
    } catch {
      stopListening();
    }
  }

  function handleUserText(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    if (inputEl) inputEl.value = '';
    appendMsg('user', esc(text));

    const intent = analyzeUserMessage(text);

    if (intent.type === 'greeting') {
      avatar3d.setMood('idle');
      const reply = '🙏 A Di Đà Phật! Thí chủ cần tìm linh vị của ai trong Linh Đường ạ? Hãy nói hoặc gõ họ tên, pháp danh hay mã vị trí nhé.';
      appendMsg('bot', reply);
      speakVietnamese(reply);
      return;
    }

    if (intent.type === 'offtopic') {
      avatar3d.setMood('meditating', 6);
      const reply = BUSY_REPLIES[busyIdx % BUSY_REPLIES.length];
      busyIdx++;
      appendMsg('bot', reply);
      speakVietnamese(reply);
      return;
    }

    if (intent.type === 'thainhi') {
      avatar3d.setMood('guiding', 5);
      const summary = onGetThaiNhiSummary ? onGetThaiNhiSummary() : [];
      if (!summary.length) {
        appendMsg('bot', '🙏 Hiện chưa có dữ liệu các Ô Thai Nhi (hồng sen) trong sổ.');
        return;
      }
      const totalOs = summary.reduce((s, x) => s + x.os.length, 0);
      const listHtml = summary.map(x => {
        const preview = x.os.slice(0, 12).join(', ') + (x.os.length > 12 ? ', …' : '');
        return `
          <div class="monk-rec-card" style="border-color:#f472b6;background:#fff5fa">
            <div class="monk-rec-name" style="color:#9d2658">🪷 Khu ${esc(x.khuId)} (${x.os.length} ô hồng sen)</div>
            <div class="monk-rec-meta">Các ô: ${esc(preview)}</div>
            <div class="monk-rec-actions">
              <button type="button" class="monk-rec-btn primary" style="background:#be185d" data-monk-khu="${esc(x.khuId)}">🚶 Vào Khu ${esc(x.khuId)}</button>
            </div>
          </div>
        `;
      }).join('');
      appendMsg(
        'bot',
        `🪷 <b>Các Ô Thai Nhi</b> đã được đánh dấu màu <b>hồng sen</b> trên sơ đồ (tổng <b>${totalOs} ô</b>):${listHtml}`
      );
      speakVietnamese(`Các ô thai nhi đã được đánh dấu màu hồng sen, tập trung nhiều nhất ở Khu D và Khu A. Thí chủ bấm vào từng khu để xem nhé.`);
      return;
    }

    if (intent.type === 'navigate') {
      avatar3d.setMood('guiding', 4);
      let reply = '';
      if (intent.target === 'temple') {
        reply = '🏯 Dạ, tiểu tăng mời thí chủ quay ra ngắm Toàn cảnh Linh Đường ạ.';
      } else if (intent.target === 'hall') {
        reply = '🏛️ Dạ, tiểu tăng mời thí chủ bước vào Đại sảnh Linh Đường ạ.';
      } else if (intent.target === 'khu') {
        reply = intent.oNum
          ? `🚶 Dạ, tiểu tăng dẫn thí chủ đến Khu ${intent.khuId}, Ô số ${intent.oNum} ngay ạ!`
          : `🚶 Dạ, tiểu tăng dẫn thí chủ vào Khu ${intent.khuId} ngay ạ!`;
      }
      appendMsg('bot', reply);
      speakVietnamese(reply);
      if (onNavigate) onNavigate(intent);
      closePanel();
      return;
    }

    // Tra cứu cục bộ tức thì
    avatar3d.setMood('thinking', 2);
    const res = onSearchLocal ? onSearchLocal(intent.q, intent.f) : { ready: false, list: [] };

    if (!res.ready) {
      appendMsg('bot', '⏳ Dữ liệu Sổ Linh Vị đang tải, thí chủ vui lòng đợi một lát rồi hỏi lại nhé.');
      return;
    }

    const list = res.list || [];
    lastMatchedRecords = list;

    if (!list.length) {
      avatar3d.setMood('idle');
      const reply = `🙏 Tiểu tăng chưa tìm thấy linh vị nào khớp với "${esc(intent.q)}"${intent.f ? ` (lọc: ${esc(intent.f)})` : ''}. Thí chủ thử nói hoặc gõ ngắn hơn (chỉ họ tên, không cần dấu) nhé.`;
      appendMsg('bot', reply);
      speakVietnamese(`Chưa tìm thấy linh vị nào khớp với ${intent.q}. Thí chủ thử nói ngắn hơn nhé.`);
      return;
    }

    if (list.length === 1) {
      const r = list[0];
      avatar3d.setMood('guiding', 5);
      const loc = `Khu ${r.k}, Ô ${r.o}, Vị trí ${r.s}`;
      const spoken = `A Di Đà Phật! Đã tìm thấy hương linh ${r.t} tại ${loc}. Tiểu tăng đang dẫn thí chủ đến ngay ạ.`;
      appendMsg(
        'bot',
        `✨ Đã tìm thấy <b>1 linh vị</b>:<br>` +
        renderCardHtml(r, 0) +
        `<div class="monk-more-note">🚶 Tiểu tăng đang tự động dẫn đường đến <b>${esc(loc)}</b>…</div>`
      );
      speakVietnamese(spoken);
      if (onGuideToRecord) {
        setTimeout(() => {
          closePanel();
          onGuideToRecord(r);
        }, 420);
      }
      return;
    }

    avatar3d.setMood('guiding', 4);
    const shown = list.slice(0, 8);
    const cardsHtml = shown.map((r, i) => renderCardHtml(r, i)).join('');
    const moreHtml = list.length > shown.length
      ? `<div class="monk-more-note">Hiển thị ${shown.length} / ${list.length} kết quả phù hợp nhất. Thí chủ có thể thêm tên Khu hoặc năm mất để lọc chính xác hơn.</div>`
      : '';
    appendMsg(
      'bot',
      `🙏 Tiểu tăng tìm thấy <b>${list.length} linh vị</b> phù hợp. Thí chủ chọn đúng người để tiểu tăng dẫn đường nhé:${cardsHtml}${moreHtml}`
    );
    speakVietnamese(`Tiểu tăng tìm thấy ${list.length} linh vị phù hợp. Thí chủ chọn đúng người trên màn hình để tiểu tăng dẫn đường nhé.`);
  }

  function renderCardHtml(r, idx) {
    const meta = [r.p ? `PD: ${r.p}` : '', r.tu ? `Tuổi ${r.tu}` : '', r.n ? `Mất: ${r.n}` : '']
      .filter(Boolean)
      .join(' · ');
    return `
      <div class="monk-rec-card">
        <div class="monk-rec-name">${esc(r.t)}</div>
        ${meta ? `<div class="monk-rec-meta">${esc(meta)}</div>` : ''}
        <div class="monk-rec-loc">📍 Khu ${esc(r.k)} · Ô ${esc(r.o)} · Vị trí ${esc(r.s)}</div>
        <div class="monk-rec-actions">
          <button type="button" class="monk-rec-btn primary" data-monk-guide="${idx}">📍 Dẫn đường</button>
          <button type="button" class="monk-rec-btn secondary" data-monk-detail="${idx}">📋 Chi tiết</button>
        </div>
      </div>
    `;
  }

  // Gắn sự kiện UI Chú Tiểu
  renderGreeting();

  if (avatarBtnEl) {
    avatarBtnEl.addEventListener('click', () => {
      if (isOpen) closePanel();
      else openPanel();
    });
  }
  if (bubbleEl) {
    bubbleEl.addEventListener('click', e => {
      if (e.target.closest('[data-bubble-close]')) {
        bubbleEl.hidden = true;
        return;
      }
      openPanel();
    });
  }
  if (bubbleCloseBtn) {
    bubbleCloseBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (bubbleEl) bubbleEl.hidden = true;
    });
  }
  if (panelCloseBtn) panelCloseBtn.addEventListener('click', closePanel);
  if (clearBtnEl) {
    clearBtnEl.addEventListener('click', () => {
      renderGreeting();
      lastMatchedRecords = [];
    });
  }
  if (voiceToggleBtn) {
    voiceToggleBtn.addEventListener('click', () => {
      voiceReplyEnabled = !voiceReplyEnabled;
      voiceToggleBtn.textContent = voiceReplyEnabled ? '🔊' : '🔇';
      voiceToggleBtn.title = voiceReplyEnabled ? 'Đang bật giọng đọc Chú Tiểu' : 'Đã tắt giọng đọc Chú Tiểu';
      if (!voiceReplyEnabled && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
    });
  }
  if (micBtnEl) {
    if (!SpeechRec) micBtnEl.title = 'Trình duyệt chưa hỗ trợ micro';
    micBtnEl.addEventListener('click', startListening);
  }
  if (formEl) {
    formEl.addEventListener('submit', e => {
      e.preventDefault();
      handleUserText(inputEl ? inputEl.value : '');
    });
  }
  if (messagesEl) {
    messagesEl.addEventListener('click', e => {
      const btnKhu = e.target.closest('[data-monk-khu]');
      if (btnKhu && onNavigate) {
        closePanel();
        onNavigate({ target: 'khu', khuId: btnKhu.dataset.monkKhu });
        return;
      }
      const btnGuide = e.target.closest('[data-monk-guide]');
      if (btnGuide) {
        const rec = lastMatchedRecords[Number(btnGuide.dataset.monkGuide)];
        if (rec && onGuideToRecord) {
          closePanel();
          onGuideToRecord(rec);
        }
        return;
      }
      const btnDetail = e.target.closest('[data-monk-detail]');
      if (btnDetail) {
        const rec = lastMatchedRecords[Number(btnDetail.dataset.monkDetail)];
        if (rec && onOpenDetail) onOpenDetail(rec);
      }
    });
  }

  return {
    openPanel,
    closePanel,
    setCornerHidden,
    speakVietnamese,
    dispose() {
      stopListening();
      avatar3d.dispose();
    }
  };
}
