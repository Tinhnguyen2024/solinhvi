/* =====================================================================
   ĐIỀU PHỐI LINH ĐƯỜNG 3D (3 CẤP) + CHÚ TIỂU 3D AI AGENT + CHẾ ĐỘ 2D
   Kết nối chặt với lõi dữ liệu Excel & Quản trị trong app.js (SLV_API)
   ===================================================================== */
import { createTemple3DController } from './temple3d.js';
import { createHallMap3DController } from './hallMap3d.js';
import { createKhuCabinet3DController } from './khuCabinet3d.js';
import { createMonkAgentController } from './monkAgent3d.js';
import { supportsWebGL } from './threeLoader.js';

function initLinhDuong3D() {
  const api = window.SLV_API;
  if (!api) return;
  const cfg = api.getState().config || {};

  const workspaceGrid = document.getElementById('workspaceGrid');
  const viewModeBar = document.getElementById('viewModeBar');
  const btnMode3D = document.getElementById('btnMode3D');
  const btnMode2D = document.getElementById('btnMode2D');
  const viewModeTip = document.getElementById('viewModeTip');

  const temple3dStage = document.getElementById('temple3dStage');
  const hall3dStage = document.getElementById('hall3dStage');
  const khu3dStage = document.getElementById('khu3dStage');
  const temple2dWrap = document.getElementById('temple2dWrap');

  let activeTab = 'tra-cuu';
  let viewMode = cfg.MAC_DINH_3D === false || !supportsWebGL() ? '2d' : 'temple3d'; // 'temple3d' | 'hall3d' | 'khu3d' | '2d'
  let lastSearchRecords = [];

  if (viewModeBar) {
    viewModeBar.hidden = cfg.HIEN_NUT_2D !== true;
  }

  let temple3d = null;
  let hall3d = null;
  let khu3d = null;
  let monkAgent = null;

  function syncCornerMonk() {
    if (!monkAgent) return;
    const hide = activeTab !== 'tra-cuu' || viewMode === 'hall3d' || viewMode === 'khu3d';
    monkAgent.setCornerHidden(hide);
  }

  function setViewMode(nextMode) {
    viewMode = nextMode;
    const is3d = nextMode !== '2d';

    if (temple3dStage) temple3dStage.hidden = nextMode !== 'temple3d';
    if (hall3dStage) hall3dStage.hidden = nextMode !== 'hall3d';
    if (khu3dStage) khu3dStage.hidden = nextMode !== 'khu3d';
    if (temple2dWrap) temple2dWrap.hidden = nextMode !== '2d';

    if (workspaceGrid) {
      workspaceGrid.classList.toggle('mode-3d', nextMode === 'temple3d');
      workspaceGrid.classList.toggle('mode-hall3d', nextMode === 'hall3d');
      workspaceGrid.classList.toggle('mode-khu3d', nextMode === 'khu3d');
      workspaceGrid.classList.toggle('mode-2d', nextMode === '2d');
    }

    if (btnMode3D) {
      btnMode3D.classList.toggle('active', is3d);
      btnMode3D.setAttribute('aria-selected', String(is3d));
    }
    if (btnMode2D) {
      btnMode2D.classList.toggle('active', !is3d);
      btnMode2D.setAttribute('aria-selected', String(!is3d));
    }
    if (viewModeTip) {
      if (nextMode === 'temple3d') viewModeTip.textContent = 'Kéo xoay 360° • Chạm Cửa Chính hoặc Khu để vào';
      else if (nextMode === 'hall3d') viewModeTip.textContent = 'Chạm Khu A–H để Chú Tiểu dẫn vào • Chạm Chú Tiểu để hỏi';
      else if (nextMode === 'khu3d') viewModeTip.textContent = 'Kéo trượt & cuộn phóng to • Chạm Ô để xem danh sách bài vị';
      else viewModeTip.textContent = 'Nhấn vào từng Khu để mở sơ đồ lưới ô 2D';
    }

    if (temple3d) temple3d.setPaused(nextMode !== 'temple3d');
    if (hall3d) hall3d.setPaused(nextMode !== 'hall3d');
    if (khu3d) khu3d.setPaused(nextMode !== 'khu3d');

    syncCornerMonk();
  }

  async function enterHall3D({ resetMonk = false } = {}) {
    setViewMode('hall3d');
    const ok = await hall3d.open({ resetMonk });
    if (!ok) {
      api.toast('Thiết bị không hỗ trợ 3D, chuyển sang Bản 2D');
      setViewMode('2d');
    }
  }

  async function openKhuCabinet3D(khuId, { focusO = null, focusS = null, focusRec = null } = {}) {
    const st = api.getState();
    const khu = st.khuMap && st.khuMap[String(khuId || '').toUpperCase()];
    if (!khu) {
      api.toast('Không tìm thấy Khu ' + khuId);
      return;
    }
    setViewMode('khu3d');
    const ok = await khu3d.openKhu(khu, {
      focusO,
      focusS,
      focusRec,
      highlightRecords: lastSearchRecords
    });
    if (!ok) {
      setViewMode('2d');
      api.openKhu2D(khu.id, { o: focusO, s: focusS });
    }
  }

  /**
   * Luồng dẫn đường 3D trọn vẹn giống Tháp 3D:
   * - Nếu đã đứng trong Tủ 3D của đúng Khu -> Chú Tiểu chạy thẳng tới Ô mới & zoom
   * - Nếu đang ở Toàn cảnh / Đại sảnh / Khu khác -> vào Đại sảnh 3D, Chú Tiểu đi bộ tới Khu đích,
   *   tự động mở Tủ/Kệ 3D Khu đó, Chú Tiểu chạy dọc tủ chỉ đúng Ô & zoom cận cảnh!
   */
  async function guideToLocation({ khuId, oNum = null, stt = null, rec = null }) {
    const id = String(khuId || '').toUpperCase();
    const st = api.getState();
    if (!st.khuMap || !st.khuMap[id]) {
      api.toast('Không tìm thấy Khu ' + id);
      return;
    }

    if (viewMode === '2d') {
      api.openKhu2D(id, { o: oNum, s: stt });
      return;
    }

    // Nếu đang ở đúng Tủ 3D của Khu đó -> chạy Chú Tiểu thẳng đến Ô luôn
    if (viewMode === 'khu3d' && khu3d.getCurrentKhuId() === id) {
      if (oNum) khu3d.focusOnO(oNum, { stt, rec, runMonk: true });
      return;
    }

    // Luồng kể chuyện trọn vẹn qua Đại sảnh 3D
    setViewMode('hall3d');
    const ok = await hall3d.open({ resetMonk: false });
    if (!ok) {
      setViewMode('2d');
      api.openKhu2D(id, { o: oNum, s: stt });
      return;
    }

    // Cuộn nhẹ màn hình tới sân khấu 3D trên mobile
    if (window.innerWidth < 760 && hall3dStage) {
      hall3dStage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    hall3d.walkMonkToKhu(id, {
      autoEnter: false,
      onArrived: () => {
        setTimeout(() => {
          openKhuCabinet3D(id, { focusO: oNum, focusS: stt, focusRec: rec });
        }, 280);
      }
    });
  }

  // Khởi tạo 3 sân khấu 3D
  temple3d = createTemple3DController({
    mountEl: document.getElementById('temple3dMount'),
    hudEl: document.getElementById('temple3dHud'),
    railEl: document.getElementById('temple3dRail'),
    onEnterHall: () => enterHall3D({ resetMonk: true }),
    onSelectKhu: khuId => guideToLocation({ khuId }),
    onFallback2D: reason => {
      if (reason) api.toast(reason + ' Đang hiển thị Bản 2D.');
      setViewMode('2d');
    }
  });

  hall3d = createHallMap3DController({
    mountEl: document.getElementById('hall3dMount'),
    titleEl: document.getElementById('hall3dTitle'),
    statusEl: document.getElementById('hall3dStatus'),
    controlsEl: document.getElementById('hall3dControls'),
    personHeightCm: cfg.CHIEU_CAO_CHU_TIEU_CM || 170,
    onBackToTemple: () => setViewMode('temple3d'),
    onSelectKhu: khuId => openKhuCabinet3D(khuId),
    onClickMonk: () => monkAgent && monkAgent.openPanel()
  });

  khu3d = createKhuCabinet3DController({
    mountEl: document.getElementById('khu3dMount'),
    titleEl: document.getElementById('khu3dTitle'),
    subEl: document.getElementById('khu3dSub'),
    khuSelectEl: document.getElementById('khu3dSelect'),
    hudEl: document.getElementById('khu3dFocusHud'),
    rowsPerCabinet: cfg.SO_TANG_KE || 15,
    personHeightCm: cfg.CHIEU_CAO_CHU_TIEU_CM || 170,
    onSelectO: (khuId, oNum, targetStt) => {
      api.openO(khuId, oNum, targetStt);
    },
    onClickMonk: () => monkAgent && monkAgent.openPanel()
  });

  // Khởi tạo Chú Tiểu 3D AI Agent
  monkAgent = createMonkAgentController({
    widgetEl: document.getElementById('monkWidget'),
    avatarMountEl: document.getElementById('monkAvatarMount'),
    avatarBtnEl: document.getElementById('monkAvatarBtn'),
    bubbleEl: document.getElementById('monkBubble'),
    bubbleCloseBtn: document.getElementById('monkBubbleClose'),
    panelEl: document.getElementById('monkPanel'),
    panelCloseBtn: document.getElementById('monkPanelClose'),
    clearBtnEl: document.getElementById('monkClearBtn'),
    voiceToggleBtn: document.getElementById('monkVoiceBtn'),
    messagesEl: document.getElementById('monkMessages'),
    formEl: document.getElementById('monkForm'),
    inputEl: document.getElementById('monkInput'),
    micBtnEl: document.getElementById('monkMicBtn'),
    micStatusEl: document.getElementById('monkMicStatus'),
    onSearchLocal: (q, f) => {
      const res = api.searchQuery(q, f, { updateDom: true });
      lastSearchRecords = res.list || [];
      temple3d.setHighlights(lastSearchRecords);
      hall3d.setHighlights(lastSearchRecords);
      khu3d.setHighlights(lastSearchRecords);
      return res;
    },
    onGetThaiNhiSummary: () => {
      const st = api.getState();
      return (st.khus || [])
        .filter(k => k.thaiNhiOs && k.thaiNhiOs.size > 0)
        .map(k => ({ khuId: k.id, os: Array.from(k.thaiNhiOs).sort((a, b) => a - b) }))
        .sort((a, b) => b.os.length - a.os.length);
    },
    onNavigate: intent => {
      if (intent.target === 'temple') {
        setViewMode('temple3d');
        temple3d.init();
        temple3d.resetCamera();
      } else if (intent.target === 'hall') {
        enterHall3D({ resetMonk: false });
      } else if (intent.target === 'khu' && intent.khuId) {
        if (viewMode === '2d') setViewMode('temple3d');
        guideToLocation({ khuId: intent.khuId, oNum: intent.oNum || null });
      }
    },
    onGuideToRecord: rec => {
      if (viewMode === '2d') setViewMode('temple3d');
      guideToLocation({ khuId: rec.k, oNum: rec.o, stt: rec.s, rec });
    },
    onOpenDetail: rec => {
      api.openDetail(rec, false);
    }
  });

  // Nút chuyển chế độ 3D <-> 2D
  if (btnMode3D) {
    btnMode3D.addEventListener('click', () => {
      if (!supportsWebGL()) {
        api.toast('Thiết bị không hỗ trợ WebGL 3D.');
        return;
      }
      setViewMode('temple3d');
      temple3d.init();
    });
  }
  if (btnMode2D) {
    btnMode2D.addEventListener('click', () => setViewMode('2d'));
  }

  // Nút điều khiển trên các thanh công cụ 3D
  const btnTempleReset = document.getElementById('btnTemple3dReset');
  if (btnTempleReset) btnTempleReset.addEventListener('click', () => temple3d.resetCamera());

  const btnTempleEnter = document.getElementById('btnTemple3dEnter');
  if (btnTempleEnter) btnTempleEnter.addEventListener('click', () => enterHall3D({ resetMonk: true }));

  const btnHallBack = document.getElementById('btnHall3dBack');
  if (btnHallBack) btnHallBack.addEventListener('click', () => setViewMode('temple3d'));

  const btnHallReset = document.getElementById('btnHall3dReset');
  if (btnHallReset) btnHallReset.addEventListener('click', () => hall3d.resetCamera());

  const btnKhuBackHall = document.getElementById('btnKhu3dBackHall');
  if (btnKhuBackHall) btnKhuBackHall.addEventListener('click', () => enterHall3D({ resetMonk: false }));

  const btnKhuBackTemple = document.getElementById('btnKhu3dBackTemple');
  if (btnKhuBackTemple) btnKhuBackTemple.addEventListener('click', () => setViewMode('temple3d'));

  const btnKhuReset = document.getElementById('btnKhu3dReset');
  if (btnKhuReset) btnKhuReset.addEventListener('click', () => khu3d.clearFocus());

  const khu3dSelect = document.getElementById('khu3dSelect');
  if (khu3dSelect) {
    khu3dSelect.addEventListener('change', () => {
      if (khu3dSelect.value) openKhuCabinet3D(khu3dSelect.value);
    });
  }

  const khu3dGoInput = document.getElementById('khu3dGoO');
  const khu3dGoBtn = document.getElementById('btnKhu3dGoO');
  const triggerGoO3d = () => {
    const o = parseInt(khu3dGoInput && khu3dGoInput.value, 10);
    const curId = khu3d.getCurrentKhuId();
    const khu = curId && api.getState().khuMap[curId];
    if (!o || !khu) return;
    if (!khu.os.has(o)) {
      api.toast(`Không có ô số ${o} trong Khu ${curId}`);
      return;
    }
    khu3d.focusOnO(o, { runMonk: true });
  };
  if (khu3dGoBtn) khu3dGoBtn.addEventListener('click', triggerGoO3d);
  if (khu3dGoInput) {
    khu3dGoInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        triggerGoO3d();
      }
    });
  }

  // Đăng ký cầu nối cho app.js (khi bấm "Xem trên sơ đồ", khi có dữ liệu mới, khi tìm kiếm, khi đổi tab)
  window.SLV_3D = {
    is3DActive: () => viewMode !== '2d',
    guideToLocation,
    openKhu: (khuId, opt = {}) => guideToLocation({
      khuId,
      oNum: opt.o || null,
      stt: opt.s || null,
      rec: opt.rec || null
    })
  };

  function syncDataTo3D() {
    const st = api.getState();
    if (!st.khus || !st.khus.length) return;
    temple3d.setData({ khus: st.khus, title: (st.config && st.config.TEN_LINH_DUONG) || 'LINH ĐƯỜNG' });
    hall3d.setData({ khus: st.khus });
    khu3d.setAllKhus(st.khus);
    // Nếu đang mở Tủ 3D của 1 Khu mà nạp file Excel mới -> làm mới luôn
    if (viewMode === 'khu3d' && khu3d.getCurrentKhuId()) {
      const updated = st.khuMap[khu3d.getCurrentKhuId()];
      if (updated) khu3d.openKhu(updated, { highlightRecords: lastSearchRecords });
    }
  }

  window.addEventListener('slv:data', syncDataTo3D);
  window.addEventListener('slv:config', () => {
    const nextCfg = (api.getState().config) || {};
    if (viewModeBar) viewModeBar.hidden = nextCfg.HIEN_NUT_2D !== true;
    if (nextCfg.HIEN_NUT_2D !== true && viewMode === '2d' && supportsWebGL()) {
      setViewMode('temple3d');
      temple3d.init();
    }
    if (khu3d && nextCfg.SO_TANG_KE) khu3d.setRowsPerCabinet(nextCfg.SO_TANG_KE);
    syncDataTo3D();
  });
  window.addEventListener('slv:search', e => {
    lastSearchRecords = (e.detail && e.detail.list) || [];
    temple3d.setHighlights(lastSearchRecords);
    hall3d.setHighlights(lastSearchRecords);
    khu3d.setHighlights(lastSearchRecords);
  });
  window.addEventListener('slv:tab', e => {
    activeTab = (e.detail && e.detail.tab) || 'tra-cuu';
    syncCornerMonk();
  });

  // Khởi động giao diện mặc định
  setViewMode(viewMode);
  if (viewMode === 'temple3d') {
    temple3d.init();
  }
  syncDataTo3D();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initLinhDuong3D, 0));
} else {
  setTimeout(initLinhDuong3D, 0);
}
