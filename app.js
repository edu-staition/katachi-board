(() => {
  'use strict';

  // ==================== CONSTANTS & PALETTE ====================
  const PALETTE = [
    { id: 'paper',  name: 'きなり（メモ）',     bg: '#ffffff', accent: '#8c8578', soft: '#f4f1ea' },
    { id: 'blue',   name: 'みずいろ（事実）',   bg: '#eef5fb', accent: '#528fc7', soft: '#dcebf7' },
    { id: 'yellow', name: 'あわ黄（考え）',     bg: '#fdf7e6', accent: '#cf9938', soft: '#f7e9c3' },
    { id: 'red',    name: 'さくら（大事）',     bg: '#fdefef', accent: '#cf6b73', soft: '#f8dada' },
    { id: 'green',  name: 'わかくさ（疑問）',   bg: '#edf7f0', accent: '#5d9f70', soft: '#d7eedd' },
    { id: 'purple', name: 'ふじ（アイデア）',   bg: '#f4f0fb', accent: '#8573bc', soft: '#e5dcf5' },
  ];

  const PALETTE_MAP = Object.fromEntries(PALETTE.map(c => [c.id, c]));

  const SPLIT_SECTOR_COLORS = [
    { bg: '#eef5fb', border: '#c5ddf2', accent: '#427db5' },
    { bg: '#fdf7e6', border: '#eed9a5', accent: '#b58122' },
    { bg: '#edf7f0', border: '#c1e3cb', accent: '#48885a' },
    { bg: '#fdefef', border: '#f0c7cb', accent: '#b9555d' },
    { bg: '#f4f0fb', border: '#d8ccf0', accent: '#725ea9' },
  ];

  const PYRAMID_TIER_DEFAULTS = [
    { label: 'いちばん大事・まとめ', bg: '#fdefef', accent: '#cf6b73' },
    { label: 'ポイント・理由',       bg: '#fdf7e6', accent: '#cf9938' },
    { label: '調べたこと・事実',     bg: '#eef5fb', accent: '#528fc7' },
    { label: 'メモ・細かいこと',     bg: '#edf7f0', accent: '#5d9f70' },
  ];

  // Venn region color-blending styles
  const VENN_REGION_STYLES = {
    a:   { tag: 'Aだけ',       bg: 'rgba(238, 245, 251, 0.94)', border: '#8bb8e0' },
    b:   { tag: 'Bだけ',       bg: 'rgba(253, 247, 230, 0.94)', border: '#e2bc6b' },
    ab:  { tag: '同じところ',  bg: 'rgba(227, 244, 233, 0.96)', border: '#65a87d' }, // Blue + Yellow -> Blended Soft Green!
    c:   { tag: 'Cだけ',       bg: 'rgba(253, 239, 239, 0.94)', border: '#e1959b' },
    ac:  { tag: 'AとCが同じ',  bg: 'rgba(241, 235, 250, 0.95)', border: '#9c89ca' }, // Blue + Red -> Soft Lavender
    bc:  { tag: 'BとCが同じ',  bg: 'rgba(253, 239, 226, 0.95)', border: '#df9969' }, // Yellow + Red -> Soft Peach
    abc: { tag: '3つとも同じ', bg: 'rgba(240, 239, 233, 0.97)', border: '#8c8578' },
  };

  // ==================== STATE ====================
  let state = {
    title: '調べたことをまとめよう',
    items: [],
    panX: -1200,
    panY: -900,
    zoom: 1,
    nudgeDismissed: false,
    supporterEnabled: true,
    supporterChar: 'owl',
  };

  let selectedId = null;
  let undoStack = [];
  let redoStack = [];
  let saveTimer = null;
  let toastTimer = null;
  let cameraTweenRaf = null;
  let minimapTransform = null;
  let supporterEditCount = 0;
  let supporterLastLensIdx = -1;
  let supporterBusy = false;
  const localVideoUrls = new Map(); // session-only ObjectURLs for local videos
  const justSpawnedIds = new Set(); // only newly added items play spawn animation
  const vennLayoutCache = new Map(); // previous venn geometry for smooth tweening
  const vennTweens = new Map(); // active RAF handles per venn item

  // ==================== DOM REFERENCES ====================
  const viewport = document.getElementById('viewport');
  const canvasWorld = document.getElementById('canvasWorld');
  const worldSvgLayer = document.getElementById('worldSvgLayer');
  const itemsLayer = document.getElementById('itemsLayer');
  const boardTitleInput = document.getElementById('boardTitle');
  const saveBadge = document.getElementById('saveBadge');
  const emptyGuide = document.getElementById('emptyGuide');
  const nudgePill = document.getElementById('nudgePill');
  const contextBar = document.getElementById('contextBar');
  const contextColors = document.getElementById('contextColors');
  const contextExtras = document.getElementById('contextExtras');
  const contextExtraDivider = document.getElementById('contextExtraDivider');
  const btnUndo = document.getElementById('btnUndo');
  const btnRedo = document.getElementById('btnRedo');
  const btnZoomReset = document.getElementById('btnZoomReset');
  const moreMenu = document.getElementById('moreMenu');
  const videoModal = document.getElementById('videoModal');
  const videoUrlInput = document.getElementById('videoUrlInput');
  const videoTitleInput = document.getElementById('videoTitleInput');
  const imageFileInput = document.getElementById('imageFileInput');
  const videoFileInput = document.getElementById('videoFileInput');
  const jsonFileInput = document.getElementById('jsonFileInput');
  const toastEl = document.getElementById('toast');
  const lostReturnPill = document.getElementById('lostReturnPill');
  const minimapCanvas = document.getElementById('minimapCanvas');
  const btnToggleSupporter = document.getElementById('btnToggleSupporter');
  const supporterWidget = document.getElementById('supporterWidget');
  const supporterBubble = document.getElementById('supporterBubble');
  const supporterLensTag = document.getElementById('supporterLensTag');
  const supporterMessage = document.getElementById('supporterMessage');
  const supporterModeNote = document.getElementById('supporterModeNote');
  const supporterSvgHost = document.getElementById('supporterSvgHost');
  const supporterNamePill = document.getElementById('supporterNamePill');
  const supporterIdeaDot = document.getElementById('supporterIdeaDot');
  const supporterPicker = document.getElementById('supporterPicker');
  const pickerGrid = document.getElementById('pickerGrid');
  const geminiApiKeyInput = document.getElementById('geminiApiKeyInput');

  // ==================== UTILITIES ====================
  const uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2400);
  }

  function autoResizeTextarea(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.max(24, ta.scrollHeight) + 'px';
  }

  function getViewportCenterWorld() {
    const rect = viewport.getBoundingClientRect();
    return {
      x: (rect.width / 2 - state.panX) / state.zoom,
      y: (rect.height / 2 - state.panY) / state.zoom,
    };
  }

  function applyWorldTransform() {
    canvasWorld.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    const dotStep = Math.max(10, 24 * state.zoom);
    viewport.style.backgroundSize = `${dotStep}px ${dotStep}px`;
    viewport.style.backgroundPosition = `${state.panX}px ${state.panY}px`;
    btnZoomReset.textContent = `${Math.round(state.zoom * 100)}%`;
    updateLostGuard();
    renderMinimap();
  }

  function animateCameraTo(targetPanX, targetPanY, targetZoom, duration = 280) {
    if (cameraTweenRaf) cancelAnimationFrame(cameraTweenRaf);
    const sPanX = state.panX;
    const sPanY = state.panY;
    const sZoom = state.zoom;
    const start = performance.now();

    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      state.panX = sPanX + (targetPanX - sPanX) * e;
      state.panY = sPanY + (targetPanY - sPanY) * e;
      state.zoom = sZoom + (targetZoom - sZoom) * e;
      applyWorldTransform();
      if (p < 1) {
        cameraTweenRaf = requestAnimationFrame(step);
      } else {
        cameraTweenRaf = null;
        scheduleSave();
      }
    };
    cameraTweenRaf = requestAnimationFrame(step);
  }

  function cloneStateSnapshot() {
    return JSON.stringify({ title: state.title, items: state.items });
  }

  function pushUndo() {
    undoStack.push(cloneStateSnapshot());
    if (undoStack.length > 40) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    btnUndo.disabled = undoStack.length === 0;
    btnRedo.disabled = redoStack.length === 0;
  }

  function undo() {
    if (undoStack.length === 0) return;
    redoStack.push(cloneStateSnapshot());
    const prev = JSON.parse(undoStack.pop());
    state.title = prev.title;
    state.items = prev.items;
    boardTitleInput.value = state.title;
    selectedId = null;
    updateHistoryButtons();
    renderAll();
    scheduleSave();
    showToast('元に戻しました');
  }

  function redo() {
    if (redoStack.length === 0) return;
    undoStack.push(cloneStateSnapshot());
    const next = JSON.parse(redoStack.pop());
    state.title = next.title;
    state.items = next.items;
    boardTitleInput.value = state.title;
    selectedId = null;
    updateHistoryButtons();
    renderAll();
    scheduleSave();
    showToast('やり直しました');
  }

  // ==================== INDEXEDDB PERSISTENCE ====================
  const DB_NAME = 'KatachiBoardDB';
  const STORE_NAME = 'boards';

  function openDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveBoardToStorage() {
    const payload = {
      title: state.title,
      items: state.items,
      panX: state.panX,
      panY: state.panY,
      zoom: state.zoom,
      nudgeDismissed: state.nudgeDismissed,
      supporterEnabled: state.supporterEnabled,
      supporterChar: state.supporterChar,
      savedAt: Date.now(),
    };
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(payload, 'current');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      saveBadge.textContent = '自動保存ずみ';
    } catch {
      try {
        localStorage.setItem('katachi_board_current', JSON.stringify(payload));
        saveBadge.textContent = '自動保存ずみ';
      } catch {
        saveBadge.textContent = '保存容量いっぱい';
      }
    }
  }

  async function loadBoardFromStorage() {
    try {
      const db = await openDB();
      const data = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get('current');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (data && Array.isArray(data.items)) {
        state = { ...state, ...data };
        return true;
      }
    } catch {
      const raw = localStorage.getItem('katachi_board_current');
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.items)) {
            state = { ...state, ...parsed };
            return true;
          }
        } catch {}
      }
    }
    return false;
  }

  function scheduleSave() {
    saveBadge.textContent = '保存中…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveBoardToStorage, 450);
    // Quietly signal the supporter has a fresh prompt after meaningful edits
    if (state.supporterEnabled && state.items.length > 0 && supporterBubble.classList.contains('hidden')) {
      supporterEditCount++;
      if (supporterEditCount >= 3) {
        supporterIdeaDot.classList.remove('hidden');
      }
    }
    renderMinimap();
    updateLostGuard();
  }

  // ==================== ITEM FACTORIES ====================
  function computeDefaultJellyLegs(count, domeW) {
    const legW = 160;
    const gap = 14;
    const totalW = count * legW + (count - 1) * gap;
    const startX = Math.round(domeW / 2 - totalW / 2);
    return Array.from({ length: count }, (_, i) => ({
      ox: startX + i * (legW + gap),
      oy: 126,
    }));
  }

  function getJellyDomeWidth(legCount) {
    return Math.max(340, Math.min(680, legCount * 150));
  }

  function ensureJellyLegPositions(item) {
    const domeW = getJellyDomeWidth(item.legs.length);
    const defaults = computeDefaultJellyLegs(item.legs.length, domeW);
    item.legs.forEach((leg, i) => {
      if (typeof leg.ox !== 'number' || typeof leg.oy !== 'number') {
        leg.ox = defaults[i].ox;
        leg.oy = defaults[i].oy;
      }
    });
  }

  function getNextJellyLegPos(item) {
    ensureJellyLegPositions(item);
    if (item.legs.length === 0) return { ox: 90, oy: 126 };
    let rightmost = item.legs[0];
    for (const l of item.legs) {
      if (l.ox > rightmost.ox) rightmost = l;
    }
    return { ox: Math.round(rightmost.ox + 174), oy: Math.round(rightmost.oy) };
  }

  function alignJellyLegs(item) {
    const domeW = getJellyDomeWidth(item.legs.length);
    const defaults = computeDefaultJellyLegs(item.legs.length, domeW);
    item.legs.forEach((leg, i) => {
      leg.ox = defaults[i].ox;
      leg.oy = defaults[i].oy;
    });
  }

  function createJellyfish(x, y) {
    const domeW = getJellyDomeWidth(3);
    const pos = computeDefaultJellyLegs(3, domeW);
    return {
      id: uid('jelly'),
      type: 'jellyfish',
      x,
      y,
      color: 'blue',
      headText: '',
      legs: pos.map(p => ({ id: uid('leg'), text: '', image: null, ox: p.ox, oy: p.oy })),
    };
  }

  function createPyramid(x, y) {
    return {
      id: uid('pyr'),
      type: 'pyramid',
      x,
      y,
      color: 'red',
      tierCount: 3,
      tiers: [
        { id: uid('t'), label: PYRAMID_TIER_DEFAULTS[0].label, chips: [{ id: uid('ch'), text: '', image: null }] },
        { id: uid('t'), label: PYRAMID_TIER_DEFAULTS[1].label, chips: [{ id: uid('ch'), text: '', image: null }, { id: uid('ch'), text: '', image: null }] },
        { id: uid('t'), label: PYRAMID_TIER_DEFAULTS[2].label, chips: [{ id: uid('ch'), text: '', image: null }, { id: uid('ch'), text: '', image: null }] },
      ],
    };
  }

  function createVenn(x, y) {
    return {
      id: uid('venn'),
      type: 'venn',
      x,
      y,
      color: 'blue',
      circleCount: 2,
      titles: { a: 'Aのこと', b: 'Bのこと', c: 'Cのこと' },
      regions: {
        a: [{ id: uid('v'), text: '', image: null }],
        b: [{ id: uid('v'), text: '', image: null }],
        ab: [{ id: uid('v'), text: '', image: null }],
        c: [],
        ac: [],
        bc: [],
        abc: [],
      },
    };
  }

  function createSplit(x, y) {
    return {
      id: uid('split'),
      type: 'split',
      x,
      y,
      color: 'green',
      sectorCount: 3,
      sectors: [
        { id: uid('s'), title: '視点 1', cards: [{ id: uid('sc'), text: '', image: null }] },
        { id: uid('s'), title: '視点 2', cards: [{ id: uid('sc'), text: '', image: null }] },
        { id: uid('s'), title: '視点 3', cards: [{ id: uid('sc'), text: '', image: null }] },
      ],
    };
  }

  function createWebbingGroup(cx, cy) {
    const rootId = uid('bub');
    const root = {
      id: rootId,
      type: 'bubble',
      x: cx - 85,
      y: cy - 35,
      color: 'purple',
      text: '',
      image: null,
      parentId: null,
      isRoot: true,
    };
    const child1 = {
      id: uid('bub'),
      type: 'bubble',
      x: cx + 150,
      y: cy - 95,
      color: 'paper',
      text: '',
      image: null,
      parentId: rootId,
      isRoot: false,
    };
    const child2 = {
      id: uid('bub'),
      type: 'bubble',
      x: cx + 150,
      y: cy + 35,
      color: 'paper',
      text: '',
      image: null,
      parentId: rootId,
      isRoot: false,
    };
    return [root, child1, child2];
  }

  function createSticky(x, y, text = '', color = 'yellow') {
    return {
      id: uid('sticky'),
      type: 'sticky',
      x,
      y,
      color,
      text,
    };
  }

  function createImageCard(x, y, src, caption = '') {
    return {
      id: uid('img'),
      type: 'image',
      x,
      y,
      color: 'paper',
      src,
      caption,
    };
  }

  function createVideoCard(x, y, url, title, isLocal = false) {
    return {
      id: uid('vid'),
      type: 'video',
      x,
      y,
      color: 'paper',
      url,
      title: title || '動画メモ',
      caption: '',
      isLocal,
    };
  }

  // ==================== ADDING TOOLS ====================
  function addTool(toolType) {
    pushUndo();
    const center = getViewportCenterWorld();
    const jitterX = (Math.random() - 0.5) * 40;
    const jitterY = (Math.random() - 0.5) * 30;

    if (toolType === 'jellyfish') {
      const item = createJellyfish(center.x - 270 + jitterX, center.y - 140 + jitterY);
      state.items.push(item);
      justSpawnedIds.add(item.id);
      selectedId = item.id;
    } else if (toolType === 'pyramid') {
      const item = createPyramid(center.x - 260 + jitterX, center.y - 160 + jitterY);
      state.items.push(item);
      justSpawnedIds.add(item.id);
      selectedId = item.id;
    } else if (toolType === 'venn') {
      const item = createVenn(center.x - 310 + jitterX, center.y - 190 + jitterY);
      state.items.push(item);
      justSpawnedIds.add(item.id);
      selectedId = item.id;
    } else if (toolType === 'split') {
      const item = createSplit(center.x - 280 + jitterX, center.y - 180 + jitterY);
      state.items.push(item);
      justSpawnedIds.add(item.id);
      selectedId = item.id;
    } else if (toolType === 'webbing') {
      const nodes = createWebbingGroup(center.x - 60 + jitterX, center.y + jitterY);
      state.items.push(...nodes);
      nodes.forEach(n => justSpawnedIds.add(n.id));
      selectedId = nodes[0].id;
    } else if (toolType === 'sticky') {
      const item = createSticky(center.x - 105 + jitterX, center.y - 60 + jitterY);
      state.items.push(item);
      justSpawnedIds.add(item.id);
      selectedId = item.id;
    }

    renderAll();
    scheduleSave();
  }

  // ==================== IMAGE COMPRESSION ====================
  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 880;
          let { width, height } = img;
          if (width > maxSide || height > maxSide) {
            const ratio = Math.min(maxSide / width, maxSide / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const c = document.createElement('canvas');
          c.width = width;
          c.height = height;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(c.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function addImageFromFile(file, worldPos = null) {
    try {
      const dataUrl = await compressImageFile(file);
      pushUndo();
      const pos = worldPos || getViewportCenterWorld();
      const card = createImageCard(pos.x - 140, pos.y - 110, dataUrl, '');
      state.items.push(card);
      selectedId = card.id;
      renderAll();
      scheduleSave();
      showToast('画像をはりました（思考ツールの中にもドラッグできます）');
    } catch {
      showToast('画像を読み込めませんでした');
    }
  }

  // ==================== YOUTUBE URL PARSER ====================
  function extractYouTubeId(url) {
    if (!url) return null;
    try {
      const u = new URL(url.trim());
      if (u.hostname.includes('youtu.be')) {
        return u.pathname.slice(1).split('/')[0];
      }
      if (u.hostname.includes('youtube.com')) {
        if (u.pathname.startsWith('/shorts/')) return u.pathname.split('/')[2];
        if (u.pathname.startsWith('/embed/')) return u.pathname.split('/')[2];
        return u.searchParams.get('v');
      }
    } catch {}
    return null;
  }

  // ==================== RENDERING ENGINE ====================
  function renderAll() {
    // Cancel any running venn tweens cleanly before rebuilding DOM
    for (const rafId of vennTweens.values()) cancelAnimationFrame(rafId);
    vennTweens.clear();

    itemsLayer.innerHTML = '';

    for (const item of state.items) {
      let el = null;
      if (item.type === 'jellyfish') el = renderJellyfish(item);
      else if (item.type === 'pyramid') el = renderPyramid(item);
      else if (item.type === 'venn') el = renderVenn(item);
      else if (item.type === 'split') el = renderSplit(item);
      else if (item.type === 'bubble') el = renderBubble(item);
      else if (item.type === 'sticky') el = renderSticky(item);
      else if (item.type === 'image') el = renderImageCard(item);
      else if (item.type === 'video') el = renderVideoCard(item);

      if (el) {
        const sc = item.scale || 1;
        el.dataset.id = item.id;
        el.style.left = `${item.x}px`;
        el.style.top = `${item.y}px`;
        el.style.transform = sc === 1 ? '' : `scale(${sc})`;
        if (item.id === selectedId) el.classList.add('selected');
        if (justSpawnedIds.has(item.id)) el.classList.add('just-spawned');
        attachCornerResizeHandles(el, item);
        itemsLayer.appendChild(el);
      }
    }
    justSpawnedIds.clear();

    // Auto-resize all textareas after mounting
    itemsLayer.querySelectorAll('textarea.editable-box').forEach(autoResizeTextarea);

    // Render dynamic layouts: webbing curves, jellyfish tentacles, fluid venn circles
    renderWebbingConnections();
    updateAllJellyTentacles();
    layoutAllVenns(false);
    updateEmptyAndNudgeUI();
    renderContextBar();
    updateLostGuard();
    renderMinimap();
  }

  // ==================== 4-CORNER RESIZE HANDLES ====================
  function getUnscaledItemBox(el, item) {
    if (item.type === 'jellyfish') {
      ensureJellyLegPositions(item);
      const dome = el.querySelector('.jelly-dome');
      const domeW = dome ? dome.offsetWidth : getJellyDomeWidth(item.legs.length);
      const domeH = dome ? dome.offsetHeight : 76;
      let minX = 0, minY = 0, maxX = domeW, maxY = domeH;
      for (const leg of item.legs) {
        const card = el.querySelector(`.jelly-leg-card[data-leg-id="${leg.id}"]`);
        const cw = card ? card.offsetWidth : 160;
        const ch = card ? card.offsetHeight : 120;
        minX = Math.min(minX, leg.ox);
        minY = Math.min(minY, leg.oy);
        maxX = Math.max(maxX, leg.ox + cw);
        maxY = Math.max(maxY, leg.oy + ch);
      }
      return { ox: minX, oy: minY, w: maxX - minX, h: maxY - minY };
    }
    return { ox: 0, oy: 0, w: el.offsetWidth || 260, h: el.offsetHeight || 160 };
  }

  function updateJellyResizeOverlay(jellyEl, item) {
    const overlay = jellyEl.querySelector(':scope > .resize-overlay');
    if (!overlay) return;
    const box = getUnscaledItemBox(jellyEl, item);
    const pad = 10;
    overlay.style.inset = 'auto';
    overlay.style.left = `${box.ox - pad}px`;
    overlay.style.top = `${box.oy - pad}px`;
    overlay.style.width = `${box.w + pad * 2}px`;
    overlay.style.height = `${box.h + pad * 2}px`;
  }

  function attachCornerResizeHandles(el, item) {
    const overlay = document.createElement('div');
    overlay.className = 'resize-overlay';

    const badge = document.createElement('div');
    badge.className = 'resize-badge';
    badge.textContent = `${Math.round((item.scale || 1) * 100)}%`;
    overlay.appendChild(badge);

    ['nw', 'ne', 'sw', 'se'].forEach(corner => {
      const handle = document.createElement('div');
      handle.className = `resize-handle ${corner}`;
      handle.title = '角をドラッグして大きさをかえる';

      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();

        if (selectedId !== item.id) {
          selectedId = item.id;
          itemsLayer.querySelectorAll('.board-item.selected').forEach(node => node.classList.remove('selected'));
          el.classList.add('selected');
          renderContextBar();
        }

        const box = getUnscaledItemBox(el, item);
        const origScale = item.scale || 1;
        const origX = item.x;
        const origY = item.y;

        // World coordinates of the unscaled box corners
        const leftW = origX + box.ox * origScale;
        const topW = origY + box.oy * origScale;
        const rightW = origX + (box.ox + box.w) * origScale;
        const bottomW = origY + (box.oy + box.h) * origScale;

        // Fixed opposite anchor corner in world coordinates
        const anchorX = (corner === 'se' || corner === 'ne') ? leftW : rightW;
        const anchorY = (corner === 'se' || corner === 'sw') ? topW : bottomW;

        const rect = viewport.getBoundingClientRect();
        const startWorldX = (e.clientX - rect.left - state.panX) / state.zoom;
        const startWorldY = (e.clientY - rect.top - state.panY) / state.zoom;
        const startDist = Math.max(20, Math.hypot(startWorldX - anchorX, startWorldY - anchorY));
        let changed = false;

        const onMove = (ev) => {
          const curWorldX = (ev.clientX - rect.left - state.panX) / state.zoom;
          const curWorldY = (ev.clientY - rect.top - state.panY) / state.zoom;
          const curDist = Math.hypot(curWorldX - anchorX, curWorldY - anchorY);

          if (!changed && Math.abs(curDist - startDist) > 3) {
            changed = true;
            pushUndo();
            el.classList.add('resizing');
          }
          if (!changed) return;

          const nextScale = Math.round(Math.min(2.0, Math.max(0.55, origScale * (curDist / startDist))) * 100) / 100;
          item.scale = nextScale;

          // Keep opposite corner fixed in world space
          if (corner === 'se' || corner === 'ne') {
            item.x = Math.round(anchorX - box.ox * nextScale);
          } else {
            item.x = Math.round(anchorX - (box.ox + box.w) * nextScale);
          }
          if (corner === 'se' || corner === 'sw') {
            item.y = Math.round(anchorY - box.oy * nextScale);
          } else {
            item.y = Math.round(anchorY - (box.oy + box.h) * nextScale);
          }

          el.style.left = `${item.x}px`;
          el.style.top = `${item.y}px`;
          el.style.transform = nextScale === 1 ? '' : `scale(${nextScale})`;
          badge.textContent = `${Math.round(nextScale * 100)}%`;

          if (item.type === 'bubble') {
            renderWebbingConnections();
          }
        };

        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          el.classList.remove('resizing');
          if (changed) {
            renderContextBar();
            scheduleSave();
          }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      overlay.appendChild(handle);
    });

    el.appendChild(overlay);
  }

  function updateEmptyAndNudgeUI() {
    emptyGuide.classList.toggle('hidden', state.items.length > 0);

    const stickyCount = state.items.filter(i => i.type === 'sticky').length;
    const hasThinkingTool = state.items.some(i =>
      ['jellyfish', 'pyramid', 'venn', 'split', 'bubble'].includes(i.type)
    );
    const shouldNudge = !state.nudgeDismissed && stickyCount >= 3 && !hasThinkingTool;
    nudgePill.classList.toggle('hidden', !shouldNudge);
  }

  function makeEditableTextarea(value, placeholder, onChange, extraClass = '') {
    const ta = document.createElement('textarea');
    ta.className = `editable-box ${extraClass}`.trim();
    ta.rows = 1;
    ta.value = value || '';
    ta.placeholder = placeholder;
    ta.addEventListener('pointerdown', (e) => e.stopPropagation());
    ta.addEventListener('input', () => {
      autoResizeTextarea(ta);
      onChange(ta.value);
      scheduleSave();
    });
    ta.addEventListener('focus', () => {
      // Save undo snapshot once when user starts editing text
      ta.dataset.initial = ta.value;
    });
    ta.addEventListener('blur', () => {
      if (ta.dataset.initial !== undefined && ta.dataset.initial !== ta.value) {
        // Lightweight checkpoint on blur
        scheduleSave();
      }
    });
    return ta;
  }

  function makeSlotImage(src, onRemove) {
    const wrap = document.createElement('div');
    wrap.className = 'slot-image-wrap';
    const img = document.createElement('img');
    img.src = src;
    img.alt = '添付画像';
    img.addEventListener('load', () => {
      layoutAllVenns();
      updateAllJellyTentacles();
    });
    const rm = document.createElement('button');
    rm.className = 'slot-image-remove';
    rm.textContent = '×';
    rm.title = '画像をはずす';
    rm.addEventListener('pointerdown', e => e.stopPropagation());
    rm.addEventListener('click', (e) => {
      e.stopPropagation();
      pushUndo();
      onRemove();
      renderAll();
      scheduleSave();
    });
    wrap.append(img, rm);
    return wrap;
  }

  function attachSelectAndDrag(rootEl, handleEl, item) {
    rootEl.addEventListener('pointerdown', (e) => {
      if (selectedId !== item.id) {
        selectedId = item.id;
        itemsLayer.querySelectorAll('.board-item.selected').forEach(el => el.classList.remove('selected'));
        rootEl.classList.add('selected');
        renderContextBar();
      }
    });

    handleEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button, input, textarea, a, video, iframe')) return;
      e.stopPropagation();

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const origX = item.x;
      const origY = item.y;
      let moved = false;
      let currentDropZone = null;

      const isAssimilable = item.type === 'sticky' || item.type === 'image';

      const onMove = (ev) => {
        const dx = (ev.clientX - startClientX) / state.zoom;
        const dy = (ev.clientY - startClientY) / state.zoom;
        if (!moved && Math.hypot(dx, dy) > 4) {
          moved = true;
          pushUndo();
          rootEl.classList.add('dragging');
        }
        if (!moved) return;

        item.x = Math.round(origX + dx);
        item.y = Math.round(origY + dy);
        rootEl.style.left = `${item.x}px`;
        rootEl.style.top = `${item.y}px`;

        if (item.type === 'bubble') {
          renderWebbingConnections();
        }

        // Check drop zones when dragging a Sticky Note or Image Card
        if (isAssimilable) {
          rootEl.style.pointerEvents = 'none';
          const under = document.elementFromPoint(ev.clientX, ev.clientY);
          rootEl.style.pointerEvents = '';
          const dz = under ? under.closest('.drop-zone') : null;
          if (dz !== currentDropZone) {
            if (currentDropZone) currentDropZone.classList.remove('drop-hover');
            currentDropZone = dz;
            if (currentDropZone) currentDropZone.classList.add('drop-hover');
          }
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        rootEl.classList.remove('dragging');

        if (currentDropZone) {
          currentDropZone.classList.remove('drop-hover');
          assimilateItemIntoDropZone(item, currentDropZone);
          return;
        }
        if (moved) {
          scheduleSave();
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  // ==================== ASSIMILATION (STICKY / IMAGE -> SHAPE) ====================
  function assimilateItemIntoDropZone(sourceItem, dzEl) {
    const targetId = dzEl.dataset.targetId;
    const zoneType = dzEl.dataset.zoneType;
    const zoneIndex = dzEl.dataset.zoneIndex;
    const target = state.items.find(i => i.id === targetId);
    if (!target) return;

    const incomingText = sourceItem.type === 'sticky' ? sourceItem.text.trim() : sourceItem.caption.trim();
    const incomingImg = sourceItem.type === 'image' ? sourceItem.src : null;

    if (target.type === 'jellyfish') {
      if (zoneType === 'jelly-add-leg') {
        if (target.legs.length >= 8) {
          showToast('足は8本まで増やせます');
          return;
        }
        const pos = getNextJellyLegPos(target);
        target.legs.push({ id: uid('leg'), text: incomingText, image: incomingImg, ox: pos.ox, oy: pos.oy });
        showToast('クラゲの新しい足になりました！');
      } else if (zoneType === 'jelly-leg') {
        const leg = target.legs[Number(zoneIndex)];
        if (leg) {
          if (incomingText) leg.text = leg.text ? `${leg.text}\n${incomingText}` : incomingText;
          if (incomingImg) leg.image = incomingImg;
          showToast('クラゲの足に入りました！');
        }
      }
    } else if (target.type === 'pyramid') {
      const tier = target.tiers[Number(zoneIndex)];
      if (tier) {
        const emptyChip = tier.chips.find(c => !c.text.trim() && !c.image);
        if (emptyChip) {
          emptyChip.text = incomingText;
          if (incomingImg) emptyChip.image = incomingImg;
        } else {
          tier.chips.push({ id: uid('ch'), text: incomingText, image: incomingImg });
        }
        showToast('ピラミッドの段に入りました！');
      }
    } else if (target.type === 'venn') {
      const arr = target.regions[zoneIndex];
      if (arr) {
        const empty = arr.find(e => !e.text.trim() && !e.image);
        if (empty) {
          empty.text = incomingText;
          if (incomingImg) empty.image = incomingImg;
        } else {
          arr.push({ id: uid('v'), text: incomingText, image: incomingImg });
        }
        showToast(zoneIndex.length >= 2 ? 'ベン図の重なりに入りました（色がまざったよ！）' : 'ベン図に入りました！');
      }
    } else if (target.type === 'split') {
      const sec = target.sectors[Number(zoneIndex)];
      if (sec) {
        const empty = sec.cards.find(c => !c.text.trim() && !c.image);
        if (empty) {
          empty.text = incomingText;
          if (incomingImg) empty.image = incomingImg;
        } else {
          sec.cards.push({ id: uid('sc'), text: incomingText, image: incomingImg });
        }
        showToast('わけチャートに入りました！');
      }
    } else if (target.type === 'bubble') {
      if (incomingText) target.text = target.text ? `${target.text}\n${incomingText}` : incomingText;
      if (incomingImg) target.image = incomingImg;
      showToast('バブルに入りました！');
    }

    // Remove the absorbed source card
    state.items = state.items.filter(i => i.id !== sourceItem.id);
    selectedId = target.id;
    renderAll();
    scheduleSave();
  }

  // ==================== 1. JELLYFISH RENDERER (FREE-MOVING LEGS) ====================
  function renderJellyfish(item) {
    ensureJellyLegPositions(item);
    const pal = PALETTE_MAP[item.color] || PALETTE_MAP.blue;
    const el = document.createElement('div');
    el.className = 'board-item jellyfish-tool';
    el.style.setProperty('--theme-bg', pal.bg);
    el.style.setProperty('--accent-color', pal.accent);

    const legCount = item.legs.length;
    const canAdd = legCount < 8;
    const domeW = getJellyDomeWidth(legCount);

    const stage = document.createElement('div');
    stage.className = 'jelly-stage';
    stage.style.width = `${domeW}px`;

    // Organic tentacles SVG overlay (dynamically updated as legs move!)
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'jelly-tentacles-svg');
    stage.appendChild(svg);

    // Dome head (drags the whole jellyfish)
    const dome = document.createElement('div');
    dome.className = 'jelly-dome';
    dome.style.width = `${domeW}px`;

    const hint = document.createElement('div');
    hint.className = 'jelly-dome-hint';
    hint.textContent = `クラゲチャート（足 ${legCount}本・足も自由に動かせます）`;

    const headInput = makeEditableTextarea(
      item.headText,
      'まとめ・わかったこと・テーマ',
      (val) => {
        item.headText = val;
        updateJellyTentacles(el, item);
      },
      'editable-title'
    );
    dome.append(hint, headInput);
    stage.appendChild(dome);

    // Freely movable leg cards
    item.legs.forEach((leg, idx) => {
      const card = document.createElement('div');
      card.className = 'jelly-leg-card drop-zone';
      card.dataset.targetId = item.id;
      card.dataset.zoneType = 'jelly-leg';
      card.dataset.zoneIndex = String(idx);
      card.dataset.legId = leg.id;
      card.style.left = `${leg.ox}px`;
      card.style.top = `${leg.oy}px`;

      const grip = document.createElement('div');
      grip.className = 'jelly-leg-grip';
      grip.textContent = '⋯ ⠿ ⋯';
      grip.title = 'ドラッグで足を自由に動かせます';

      const controls = document.createElement('div');
      controls.className = 'jelly-leg-controls';

      if (legCount > 1) {
        const btnDel = document.createElement('button');
        btnDel.className = 'mini-circle-btn danger';
        btnDel.textContent = '×';
        btnDel.title = 'この足をへらす';
        btnDel.addEventListener('pointerdown', e => e.stopPropagation());
        btnDel.addEventListener('click', (e) => {
          e.stopPropagation();
          pushUndo();
          item.legs.splice(idx, 1);
          renderAll();
          scheduleSave();
        });
        controls.appendChild(btnDel);
      }

      const ta = makeEditableTextarea(
        leg.text,
        `理由・調べたこと ${idx + 1}`,
        (val) => {
          leg.text = val;
          updateJellyTentacles(el, item);
        }
      );

      card.append(grip, controls, ta);
      if (leg.image) {
        card.appendChild(makeSlotImage(leg.image, () => { leg.image = null; }));
      }

      // Free dragging for individual leg!
      card.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.target.closest('button, input, textarea, a')) return;
        e.stopPropagation();

        // Also select the parent jellyfish
        if (selectedId !== item.id) {
          selectedId = item.id;
          itemsLayer.querySelectorAll('.board-item.selected').forEach(node => node.classList.remove('selected'));
          el.classList.add('selected');
          renderContextBar();
        }

        const startX = e.clientX;
        const startY = e.clientY;
        const origOx = leg.ox;
        const origOy = leg.oy;
        let moved = false;

        const onMove = (ev) => {
          const effScale = state.zoom * (item.scale || 1);
          const dx = (ev.clientX - startX) / effScale;
          const dy = (ev.clientY - startY) / effScale;
          if (!moved && Math.hypot(dx, dy) > 3) {
            moved = true;
            pushUndo();
            card.classList.add('leg-dragging');
          }
          if (!moved) return;
          leg.ox = Math.round(origOx + dx);
          leg.oy = Math.round(origOy + dy);
          card.style.left = `${leg.ox}px`;
          card.style.top = `${leg.oy}px`;
          updateJellyTentacles(el, item);
        };

        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          card.classList.remove('leg-dragging');
          if (moved) scheduleSave();
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      stage.appendChild(card);
    });

    // Ghost "+ Add Leg" button positioned beside the rightmost leg
    if (canAdd) {
      const nextPos = getNextJellyLegPos(item);
      const addLegBtn = document.createElement('button');
      addLegBtn.className = 'jelly-add-leg drop-zone';
      addLegBtn.dataset.targetId = item.id;
      addLegBtn.dataset.zoneType = 'jelly-add-leg';
      addLegBtn.style.left = `${nextPos.ox}px`;
      addLegBtn.style.top = `${nextPos.oy}px`;
      addLegBtn.title = '足を1本ふやす（メモをドロップもOK）';
      addLegBtn.innerHTML = `<span class="plus-sign">＋</span><span>ふやす</span>`;
      addLegBtn.addEventListener('pointerdown', e => e.stopPropagation());
      addLegBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pushUndo();
        const pos = getNextJellyLegPos(item);
        item.legs.push({ id: uid('leg'), text: '', image: null, ox: pos.ox, oy: pos.oy });
        selectedId = item.id;
        renderAll();
        scheduleSave();
      });
      stage.appendChild(addLegBtn);
    }

    el.appendChild(stage);
    attachSelectAndDrag(el, dome, item);
    return el;
  }

  function updateJellyTentacles(jellyEl, item) {
    const pal = PALETTE_MAP[item.color] || PALETTE_MAP.blue;
    const dome = jellyEl.querySelector('.jelly-dome');
    const svg = jellyEl.querySelector('.jelly-tentacles-svg');
    const addBtn = jellyEl.querySelector('.jelly-add-leg');
    if (!dome || !svg) return;

    const domeW = dome.offsetWidth || getJellyDomeWidth(item.legs.length);
    const domeH = dome.offsetHeight || 76;

    // Sort legs left-to-right so tentacles naturally uncross when legs are swapped!
    const sorted = item.legs
      .map((leg, i) => ({ leg, idx: i, cx: leg.ox + 80 }))
      .sort((a, b) => a.cx - b.cx);

    svg.innerHTML = '';
    const svgNS = 'http://www.w3.org/2000/svg';
    const n = sorted.length;

    sorted.forEach((entry, rank) => {
      const { leg } = entry;
      const ratio = n === 1 ? 0.5 : rank / (n - 1);
      const originX = domeW * (0.14 + ratio * 0.72);
      const originY = domeH - 2;

      const cardEl = jellyEl.querySelector(`.jelly-leg-card[data-leg-id="${leg.id}"]`);
      const cardW = cardEl ? cardEl.offsetWidth : 160;
      const cardH = cardEl ? cardEl.offsetHeight : 112;
      const targetX = leg.ox + cardW / 2;
      // If leg is dragged above dome, attach to bottom of card; otherwise top of card
      const isAbove = leg.oy + cardH < originY;
      const targetY = isAbove ? leg.oy + cardH : leg.oy + 2;

      const dy = targetY - originY;
      const pull = Math.max(36, Math.abs(dy) * 0.55);
      const wave = (rank % 2 === 0 ? -12 : 12);
      const c1x = originX + wave;
      const c1y = originY + (dy >= 0 ? pull : -pull * 0.5);
      const c2x = targetX - wave;
      const c2y = targetY - (dy >= 0 ? pull : -pull * 0.5);

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', `M ${originX} ${originY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${targetX} ${targetY}`);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', pal.accent);
      path.setAttribute('stroke-width', '2.3');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    });

    if (addBtn) {
      const nextPos = getNextJellyLegPos(item);
      addBtn.style.left = `${nextPos.ox}px`;
      addBtn.style.top = `${nextPos.oy}px`;
    }
    updateJellyResizeOverlay(jellyEl, item);
  }

  function updateAllJellyTentacles() {
    for (const item of state.items) {
      if (item.type !== 'jellyfish') continue;
      const el = itemsLayer.querySelector(`[data-id="${item.id}"]`);
      if (el) updateJellyTentacles(el, item);
    }
  }

  // ==================== 2. PYRAMID RENDERER ====================
  function renderPyramid(item) {
    const pal = PALETTE_MAP[item.color] || PALETTE_MAP.red;
    const el = document.createElement('div');
    el.className = 'board-item pyramid-tool';
    el.style.setProperty('--accent-color', pal.accent);

    const dragBar = document.createElement('div');
    dragBar.className = 'item-drag-bar';
    dragBar.innerHTML = `<span class="item-badge">▲ ピラミッド（${item.tiers.length}段）</span><span>ドラッグで移動</span>`;

    const stack = document.createElement('div');
    stack.className = 'pyramid-stack';

    const count = item.tiers.length;
    item.tiers.forEach((tier, tIdx) => {
      const styleMeta = PYRAMID_TIER_DEFAULTS[tIdx % PYRAMID_TIER_DEFAULTS.length];
      const tierEl = document.createElement('div');
      tierEl.className = `pyramid-tier drop-zone ${tIdx === 0 ? 'is-top' : ''}`;
      const widthPct = Math.round(48 + (tIdx / Math.max(1, count - 1)) * 52);
      tierEl.style.width = `${widthPct}%`;
      tierEl.style.setProperty('--tier-bg', styleMeta.bg);
      tierEl.style.setProperty('--tier-accent', styleMeta.accent);
      tierEl.dataset.targetId = item.id;
      tierEl.dataset.zoneType = 'pyramid-tier';
      tierEl.dataset.zoneIndex = String(tIdx);

      const labelEl = document.createElement('div');
      labelEl.className = 'pyramid-tier-label';
      labelEl.textContent = tier.label;

      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'pyramid-chips';

      tier.chips.forEach((chip, cIdx) => {
        const chipEl = document.createElement('div');
        chipEl.className = 'pyramid-chip';

        const actions = document.createElement('div');
        actions.className = 'pyramid-chip-actions';

        if (tIdx > 0) {
          const upBtn = document.createElement('button');
          upBtn.className = 'mini-circle-btn';
          upBtn.textContent = '▲';
          upBtn.title = '上の段へ';
          upBtn.addEventListener('pointerdown', e => e.stopPropagation());
          upBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            pushUndo();
            const [movedChip] = tier.chips.splice(cIdx, 1);
            item.tiers[tIdx - 1].chips.push(movedChip);
            renderAll();
            scheduleSave();
          });
          actions.appendChild(upBtn);
        }

        if (tIdx < count - 1) {
          const dnBtn = document.createElement('button');
          dnBtn.className = 'mini-circle-btn';
          dnBtn.textContent = '▼';
          dnBtn.title = '下の段へ';
          dnBtn.addEventListener('pointerdown', e => e.stopPropagation());
          dnBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            pushUndo();
            const [movedChip] = tier.chips.splice(cIdx, 1);
            item.tiers[tIdx + 1].chips.push(movedChip);
            renderAll();
            scheduleSave();
          });
          actions.appendChild(dnBtn);
        }

        if (tier.chips.length > 1) {
          const delBtn = document.createElement('button');
          delBtn.className = 'mini-circle-btn danger';
          delBtn.textContent = '×';
          delBtn.title = 'けす';
          delBtn.addEventListener('pointerdown', e => e.stopPropagation());
          delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            pushUndo();
            tier.chips.splice(cIdx, 1);
            renderAll();
            scheduleSave();
          });
          actions.appendChild(delBtn);
        }

        const ta = makeEditableTextarea(
          chip.text,
          tIdx === 0 ? 'まとめ・いちばん大事なこと' : '書く...',
          (val) => { chip.text = val; }
        );
        chipEl.append(actions, ta);
        if (chip.image) {
          chipEl.appendChild(makeSlotImage(chip.image, () => { chip.image = null; }));
        }
        chipsWrap.appendChild(chipEl);
      });

      const addChipBtn = document.createElement('button');
      addChipBtn.className = 'tier-add-btn';
      addChipBtn.textContent = '＋';
      addChipBtn.title = 'この段にわくをふやす';
      addChipBtn.addEventListener('pointerdown', e => e.stopPropagation());
      addChipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pushUndo();
        tier.chips.push({ id: uid('ch'), text: '', image: null });
        renderAll();
        scheduleSave();
      });
      chipsWrap.appendChild(addChipBtn);

      tierEl.append(labelEl, chipsWrap);
      stack.appendChild(tierEl);
    });

    el.append(dragBar, stack);
    attachSelectAndDrag(el, dragBar, item);
    return el;
  }

  // ==================== 3. VENN DIAGRAM RENDERER (SILKY SMOOTH AUTO-EXPANDING) ====================
  function buildVennEntryEl(vennEl, item, key, entry) {
    const rStyle = VENN_REGION_STYLES[key];
    const card = document.createElement('div');
    card.className = 'venn-entry';
    card.style.setProperty('--entry-bg', rStyle.bg);
    card.style.setProperty('--entry-border', rStyle.border);

    const delBtn = document.createElement('button');
    delBtn.className = 'mini-circle-btn danger venn-entry-del';
    delBtn.textContent = '×';
    delBtn.addEventListener('pointerdown', e => e.stopPropagation());
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      pushUndo();
      const arr = item.regions[key] || [];
      const idx = arr.indexOf(entry);
      if (idx !== -1) arr.splice(idx, 1);
      card.remove();
      layoutVennElement(vennEl, item, true);
      scheduleSave();
    });

    const ta = makeEditableTextarea(
      entry.text,
      key.length >= 2 ? '共通すること' : 'ちがい・特徴',
      (val) => {
        entry.text = val;
        layoutVennElement(vennEl, item, true);
      }
    );
    card.append(delBtn, ta);
    if (entry.image) {
      card.appendChild(makeSlotImage(entry.image, () => { entry.image = null; }));
    }
    return { card, ta };
  }

  function renderVenn(item) {
    const pal = PALETTE_MAP[item.color] || PALETTE_MAP.blue;
    const is3 = item.circleCount === 3;
    const el = document.createElement('div');
    el.className = 'board-item venn-tool';
    el.style.setProperty('--accent-color', pal.accent);

    const dragBar = document.createElement('div');
    dragBar.className = 'item-drag-bar';
    dragBar.innerHTML = `<span class="item-badge">◯ ベン図（${is3 ? '3つの円' : '2つの円'}・自動で大きくなります）</span><span>ドラッグで移動</span>`;

    const stage = document.createElement('div');
    stage.className = `venn-stage ${is3 ? 'mode-3' : ''}`;

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'venn-svg-bg');
    stage.appendChild(svg);

    // Editable Circle Titles
    const titleKeys = is3
      ? [
          { key: 'a', color: '#427db5' },
          { key: 'b', color: '#b58122' },
          { key: 'c', color: '#b9555d' },
        ]
      : [
          { key: 'a', color: '#427db5' },
          { key: 'b', color: '#b58122' },
        ];

    for (const tp of titleKeys) {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'venn-circle-title';
      inp.dataset.titleKey = tp.key;
      inp.value = item.titles[tp.key] || '';
      inp.placeholder = 'テーマ';
      inp.style.color = tp.color;
      inp.addEventListener('pointerdown', e => e.stopPropagation());
      inp.addEventListener('input', () => {
        item.titles[tp.key] = inp.value;
        scheduleSave();
      });
      stage.appendChild(inp);
    }

    // Regions (in-place updates -> zero DOM flash!)
    const regionKeys = is3
      ? ['a', 'b', 'ab', 'abc', 'ac', 'bc', 'c']
      : ['a', 'ab', 'b'];

    for (const key of regionKeys) {
      const rStyle = VENN_REGION_STYLES[key];
      const regEl = document.createElement('div');
      regEl.className = 'venn-region drop-zone';
      regEl.dataset.targetId = item.id;
      regEl.dataset.zoneType = 'venn-region';
      regEl.dataset.zoneIndex = key;

      const tag = document.createElement('div');
      tag.className = 'venn-region-tag';
      tag.textContent = rStyle.tag;
      regEl.appendChild(tag);

      const entriesWrap = document.createElement('div');
      entriesWrap.style.width = '100%';
      entriesWrap.style.display = 'flex';
      entriesWrap.style.flexDirection = 'column';
      entriesWrap.style.gap = '6px';
      regEl.appendChild(entriesWrap);

      const entries = item.regions[key] || [];
      entries.forEach((entry) => {
        const { card } = buildVennEntryEl(el, item, key, entry);
        entriesWrap.appendChild(card);
      });

      const addBtn = document.createElement('button');
      addBtn.className = 'venn-add-btn';
      addBtn.textContent = '＋ 書く';
      addBtn.addEventListener('pointerdown', e => e.stopPropagation());
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pushUndo();
        if (!item.regions[key]) item.regions[key] = [];
        const newEntry = { id: uid('v'), text: '', image: null };
        item.regions[key].push(newEntry);
        const { card, ta } = buildVennEntryEl(el, item, key, newEntry);
        entriesWrap.appendChild(card);
        autoResizeTextarea(ta);
        layoutVennElement(el, item, true);
        ta.focus();
        scheduleSave();
      });
      regEl.appendChild(addBtn);

      stage.appendChild(regEl);
    }

    el.append(dragBar, stage);
    attachSelectAndDrag(el, dragBar, item);
    return el;
  }

  function applyVennLayoutFrame(stage, svg, regionMap, layout) {
    stage.style.width = `${layout.stageW}px`;
    stage.style.height = `${layout.stageH}px`;
    drawVennSvgCircles(svg, layout.stageW, layout.stageH, layout.circles);

    for (const [tk, tp] of Object.entries(layout.titles)) {
      const inp = stage.querySelector(`[data-title-key="${tk}"]`);
      if (inp) {
        inp.style.left = `${tp.x - 75}px`;
        inp.style.top = `${tp.y - 4}px`;
      }
    }
    for (const [rk, rp] of Object.entries(layout.regions)) {
      const regEl = regionMap[rk];
      if (regEl) {
        regEl.style.left = `${rp.left}px`;
        regEl.style.top = `${rp.top}px`;
      }
    }
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function interpolateVennLayout(from, to, t) {
    const circles = to.circles.map((c, i) => {
      const f = from.circles[i] || c;
      return { cx: lerp(f.cx, c.cx, t), cy: lerp(f.cy, c.cy, t), r: lerp(f.r, c.r, t), fill: c.fill };
    });
    const titles = {};
    for (const [k, tp] of Object.entries(to.titles)) {
      const f = from.titles[k] || tp;
      titles[k] = { x: lerp(f.x, tp.x, t), y: lerp(f.y, tp.y, t) };
    }
    const regions = {};
    for (const [k, rp] of Object.entries(to.regions)) {
      const f = from.regions[k] || rp;
      regions[k] = {
        left: lerp(f.left, rp.left, t),
        top: lerp(f.top, rp.top, t),
        x: lerp(f.x, rp.x, t),
        y: lerp(f.y, rp.y, t),
        w: rp.w,
      };
    }
    return {
      is3: to.is3,
      stageW: lerp(from.stageW, to.stageW, t),
      stageH: lerp(from.stageH, to.stageH, t),
      circles,
      titles,
      regions,
    };
  }

  function layoutVennElement(vennEl, item, animate = true) {
    const stage = vennEl.querySelector('.venn-stage');
    const svg = vennEl.querySelector('.venn-svg-bg');
    if (!stage || !svg) return;

    const is3 = item.circleCount === 3;
    const regionMap = {};
    stage.querySelectorAll('.venn-region').forEach(r => {
      regionMap[r.dataset.zoneIndex] = r;
    });

    const wSide = is3 ? 160 : 176;
    const wMid = is3 ? 140 : 156;
    const wSub = 132;
    let targetLayout = null;

    if (!is3) {
      if (regionMap.a) regionMap.a.style.width = `${wSide}px`;
      if (regionMap.b) regionMap.b.style.width = `${wSide}px`;
      if (regionMap.ab) regionMap.ab.style.width = `${wMid}px`;

      const hA = regionMap.a ? regionMap.a.offsetHeight : 90;
      const hB = regionMap.b ? regionMap.b.offsetHeight : 90;
      const hAB = regionMap.ab ? regionMap.ab.offsetHeight : 90;

      let R = 172;
      while (R < 640) {
        const sep = 1.12 * R;
        const halfSep = sep / 2;
        const dxAB = halfSep + wMid * 0.44;
        const chordAB = dxAB < R ? 2 * Math.sqrt(R * R - dxAB * dxAB) : 0;
        const sideUsableH = 1.56 * R - 62;
        const sideUsableW = sep - wMid / 2 - 14;
        if (chordAB >= hAB + 30 && sideUsableH >= Math.max(hA, hB) + 22 && sideUsableW >= wSide - 8) {
          break;
        }
        R += 6;
      }

      const pad = 16;
      const sep = 1.12 * R;
      const cxA = pad + R;
      const cxB = cxA + sep;
      const cy = pad + R;
      const midX = (cxA + cxB) / 2;
      const stageW = Math.round(cxB + R + pad);
      const stageH = Math.round(2 * R + pad * 2);

      const aCenterX = cxA - R * 0.30;
      const bCenterX = cxB + R * 0.30;
      const aTop = Math.round(Math.max(cy - R + 54, cy - hA / 2 + 12));
      const bTop = Math.round(Math.max(cy - R + 54, cy - hB / 2 + 12));
      const abTop = Math.round(cy - hAB / 2);

      targetLayout = {
        is3: false, stageW, stageH,
        circles: [
          { cx: cxA, cy, r: R, fill: '#528fc7' },
          { cx: cxB, cy, r: R, fill: '#cf9938' },
        ],
        titles: {
          a: { x: aCenterX, y: cy - R + 22 },
          b: { x: bCenterX, y: cy - R + 22 },
        },
        regions: {
          a:  { left: Math.round(aCenterX - wSide / 2), top: aTop,  x: aCenterX, y: aTop + 18,  w: wSide },
          ab: { left: Math.round(midX - wMid / 2),      top: abTop, x: midX,     y: abTop + 18, w: wMid },
          b:  { left: Math.round(bCenterX - wSide / 2), top: bTop,  x: bCenterX, y: bTop + 18,  w: wSide },
        },
      };
    } else {
      ['a', 'b', 'c'].forEach(k => { if (regionMap[k]) regionMap[k].style.width = `${wSide}px`; });
      ['ab', 'abc'].forEach(k => { if (regionMap[k]) regionMap[k].style.width = `${wMid}px`; });
      ['ac', 'bc'].forEach(k => { if (regionMap[k]) regionMap[k].style.width = `${wSub}px`; });

      const h = {};
      ['a', 'b', 'c', 'ab', 'ac', 'bc', 'abc'].forEach(k => {
        h[k] = regionMap[k] ? regionMap[k].offsetHeight : 76;
      });

      const gapY = 12;
      const centerNeeded = h.ab + h.abc + h.c + gapY * 2 + 86;
      const sideNeeded = Math.max(h.a + h.ac, h.b + h.bc) + gapY + 104;
      const R = Math.min(
        680,
        Math.max(
          184,
          Math.ceil(centerNeeded / 2.38),
          Math.ceil(sideNeeded / 1.92),
          Math.ceil(Math.max(h.ab, h.abc, h.ac, h.bc) * 1.45)
        )
      );

      const pad = 18;
      const dx = 0.56 * R;
      const centerX = pad + R + dx;
      const cyTop = pad + R;
      const cyBot = cyTop + 0.94 * R;
      const stageW = Math.round(centerX + dx + R + pad);
      const stageH = Math.round(cyBot + R + pad);

      const aCenterX = centerX - dx - R * 0.28;
      const bCenterX = centerX + dx + R * 0.28;
      const acCenterX = centerX - dx * 0.96;
      const bcCenterX = centerX + dx * 0.96;

      const abTop = Math.round(cyTop - R * 0.62);
      const abcTop = Math.round(Math.max(abTop + h.ab + gapY, cyTop + R * 0.14));
      const cTop = Math.round(Math.max(abcTop + h.abc + gapY, cyBot + R * 0.10));

      const aTop = Math.round(cyTop - R + 54);
      const bTop = Math.round(cyTop - R + 54);
      const acTop = Math.round(Math.max(aTop + h.a + gapY, cyTop + R * 0.36));
      const bcTop = Math.round(Math.max(bTop + h.b + gapY, cyTop + R * 0.36));

      targetLayout = {
        is3: true, stageW, stageH,
        circles: [
          { cx: centerX - dx, cy: cyTop, r: R, fill: '#528fc7' },
          { cx: centerX + dx, cy: cyTop, r: R, fill: '#cf9938' },
          { cx: centerX,      cy: cyBot, r: R, fill: '#cf6b73' },
        ],
        titles: {
          a: { x: aCenterX, y: cyTop - R + 22 },
          b: { x: bCenterX, y: cyTop - R + 22 },
          c: { x: centerX,  y: cyBot + R - 38 },
        },
        regions: {
          a:   { left: Math.round(aCenterX - wSide / 2),  top: aTop,   x: aCenterX,  y: aTop + 18,   w: wSide },
          b:   { left: Math.round(bCenterX - wSide / 2),  top: bTop,   x: bCenterX,  y: bTop + 18,   w: wSide },
          ab:  { left: Math.round(centerX - wMid / 2),    top: abTop,  x: centerX,   y: abTop + 18,  w: wMid },
          abc: { left: Math.round(centerX - wMid / 2),    top: abcTop, x: centerX,   y: abcTop + 18, w: wMid },
          ac:  { left: Math.round(acCenterX - wSub / 2),  top: acTop,  x: acCenterX, y: acTop + 18,  w: wSub },
          bc:  { left: Math.round(bcCenterX - wSub / 2),  top: bcTop,  x: bcCenterX, y: bcTop + 18,  w: wSub },
          c:   { left: Math.round(centerX - wSide / 2),   top: cTop,   x: centerX,   y: cTop + 18,   w: wSide },
        },
      };
    }

    // Cancel any active tween for this venn
    if (vennTweens.has(item.id)) {
      cancelAnimationFrame(vennTweens.get(item.id));
      vennTweens.delete(item.id);
    }

    const prevLayout = vennLayoutCache.get(item.id);
    const sizeChanged = prevLayout && prevLayout.is3 === targetLayout.is3 &&
      (Math.abs(prevLayout.stageW - targetLayout.stageW) > 1 || Math.abs(prevLayout.stageH - targetLayout.stageH) > 1);

    vennEl._vennLayout = targetLayout;

    if (animate && sizeChanged) {
      const startTime = performance.now();
      const duration = 240;
      const startSnapshot = prevLayout;

      const step = (now) => {
        const p = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - p, 3); // easeOutCubic
        const frame = interpolateVennLayout(startSnapshot, targetLayout, eased);
        applyVennLayoutFrame(stage, svg, regionMap, frame);
        vennLayoutCache.set(item.id, frame);
        if (p < 1) {
          vennTweens.set(item.id, requestAnimationFrame(step));
        } else {
          vennTweens.delete(item.id);
          vennLayoutCache.set(item.id, targetLayout);
        }
      };
      vennTweens.set(item.id, requestAnimationFrame(step));
    } else {
      applyVennLayoutFrame(stage, svg, regionMap, targetLayout);
      vennLayoutCache.set(item.id, targetLayout);
    }
  }

  function drawVennSvgCircles(svg, stageW, stageH, circles) {
    const svgNS = 'http://www.w3.org/2000/svg';
    svg.setAttribute('viewBox', `0 0 ${stageW} ${stageH}`);
    // Reuse existing <circle> nodes to avoid DOM destroy/recreate flicker!
    let existing = svg.querySelectorAll('circle');
    if (existing.length !== circles.length) {
      svg.innerHTML = '';
      for (const c of circles) {
        const circle = document.createElementNS(svgNS, 'circle');
        circle.setAttribute('fill', c.fill);
        circle.setAttribute('fill-opacity', '0.16');
        circle.setAttribute('stroke', c.fill);
        circle.setAttribute('stroke-width', '2.4');
        svg.appendChild(circle);
      }
      existing = svg.querySelectorAll('circle');
    }
    circles.forEach((c, i) => {
      const el = existing[i];
      el.setAttribute('cx', c.cx.toFixed(1));
      el.setAttribute('cy', c.cy.toFixed(1));
      el.setAttribute('r', c.r.toFixed(1));
    });
  }

  function layoutAllVenns(animate = true) {
    for (const item of state.items) {
      if (item.type !== 'venn') continue;
      const el = itemsLayer.querySelector(`[data-id="${item.id}"]`);
      if (el) layoutVennElement(el, item, animate);
    }
  }

  // ==================== 4. SPLIT CHART (2/3/4/5 SECTORS) ====================
  function renderSplit(item) {
    const pal = PALETTE_MAP[item.color] || PALETTE_MAP.green;
    const el = document.createElement('div');
    el.className = 'board-item split-tool';
    el.style.setProperty('--accent-color', pal.accent);

    const names = { 2: '2つ（T）', 3: '3つ（Y）', 4: '4つ（X）', 5: '5つ' };
    const dragBar = document.createElement('div');
    dragBar.className = 'item-drag-bar';
    dragBar.innerHTML = `<span class="item-badge">⊞ わけチャート（${names[item.sectors.length] || item.sectors.length}）</span><span>ドラッグで移動</span>`;

    const grid = document.createElement('div');
    grid.className = `split-grid count-${item.sectors.length}`;

    item.sectors.forEach((sec, sIdx) => {
      const sc = SPLIT_SECTOR_COLORS[sIdx % SPLIT_SECTOR_COLORS.length];
      const secEl = document.createElement('div');
      secEl.className = 'split-sector drop-zone';
      secEl.style.setProperty('--sector-bg', sc.bg);
      secEl.style.setProperty('--sector-border', sc.border);
      secEl.style.setProperty('--sector-accent', sc.accent);
      secEl.dataset.targetId = item.id;
      secEl.dataset.zoneType = 'split-sector';
      secEl.dataset.zoneIndex = String(sIdx);

      const head = document.createElement('input');
      head.type = 'text';
      head.className = 'split-sector-head';
      head.value = sec.title;
      head.placeholder = `視点 ${sIdx + 1}`;
      head.addEventListener('pointerdown', e => e.stopPropagation());
      head.addEventListener('input', () => {
        sec.title = head.value;
        scheduleSave();
      });
      secEl.appendChild(head);

      sec.cards.forEach((cardData, cIdx) => {
        const cardEl = document.createElement('div');
        cardEl.className = 'split-sector-card';

        const delBtn = document.createElement('button');
        delBtn.className = 'mini-circle-btn danger venn-entry-del';
        delBtn.textContent = '×';
        delBtn.addEventListener('pointerdown', e => e.stopPropagation());
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          pushUndo();
          sec.cards.splice(cIdx, 1);
          renderAll();
          scheduleSave();
        });

        const ta = makeEditableTextarea(
          cardData.text,
          '調べたこと・気づき...',
          (val) => { cardData.text = val; }
        );
        cardEl.append(delBtn, ta);
        if (cardData.image) {
          cardEl.appendChild(makeSlotImage(cardData.image, () => { cardData.image = null; }));
        }
        secEl.appendChild(cardEl);
      });

      const addBtn = document.createElement('button');
      addBtn.className = 'venn-add-btn';
      addBtn.textContent = '＋ 書く';
      addBtn.addEventListener('pointerdown', e => e.stopPropagation());
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        pushUndo();
        sec.cards.push({ id: uid('sc'), text: '', image: null });
        renderAll();
        scheduleSave();
      });
      secEl.appendChild(addBtn);

      grid.appendChild(secEl);
    });

    el.append(dragBar, grid);
    attachSelectAndDrag(el, dragBar, item);
    return el;
  }

  // ==================== 5. WEBBING / BUBBLE RENDERER ====================
  function renderBubble(item) {
    const pal = PALETTE_MAP[item.color] || PALETTE_MAP.purple;
    const el = document.createElement('div');
    el.className = `board-item bubble-node drop-zone ${item.isRoot ? 'is-root' : ''}`;
    el.style.setProperty('--theme-bg', pal.bg);
    el.style.setProperty('--accent-color', pal.accent);
    el.dataset.targetId = item.id;
    el.dataset.zoneType = 'bubble';

    const ta = makeEditableTextarea(
      item.text,
      item.isRoot ? '中心のテーマ' : 'つながること',
      (val) => {
        item.text = val;
        renderWebbingConnections();
      }
    );
    el.appendChild(ta);

    if (item.image) {
      el.appendChild(makeSlotImage(item.image, () => { item.image = null; }));
    }

    const sproutBtn = document.createElement('button');
    sproutBtn.className = 'bubble-sprout-btn';
    sproutBtn.textContent = '+';
    sproutBtn.title = 'つなげて新しいバブルをふやす';
    sproutBtn.addEventListener('pointerdown', e => e.stopPropagation());
    sproutBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      pushUndo();
      const existingChildren = state.items.filter(n => n.type === 'bubble' && n.parentId === item.id).length;
      const angle = (-0.55 + existingChildren * 0.45) + (Math.random() - 0.5) * 0.15;
      const dist = 215;
      const newNode = {
        id: uid('bub'),
        type: 'bubble',
        x: Math.round(item.x + Math.cos(angle) * dist),
        y: Math.round(item.y + Math.sin(angle) * dist),
        color: 'paper',
        text: '',
        image: null,
        parentId: item.id,
        isRoot: false,
      };
      state.items.push(newNode);
      selectedId = newNode.id;
      renderAll();
      scheduleSave();
    });
    el.appendChild(sproutBtn);

    attachSelectAndDrag(el, el, item);
    return el;
  }

  function renderWebbingConnections() {
    worldSvgLayer.innerHTML = '';
    const svgNS = 'http://www.w3.org/2000/svg';
    const bubbles = state.items.filter(i => i.type === 'bubble' && i.parentId);

    for (const child of bubbles) {
      const parent = state.items.find(i => i.id === child.parentId);
      if (!parent) continue;
      const pEl = itemsLayer.querySelector(`[data-id="${parent.id}"]`);
      const cEl = itemsLayer.querySelector(`[data-id="${child.id}"]`);
      const pSc = parent.scale || 1;
      const cSc = child.scale || 1;
      const pw = (pEl ? pEl.offsetWidth : 160) * pSc;
      const ph = (pEl ? pEl.offsetHeight : 64) * pSc;
      const cw = (cEl ? cEl.offsetWidth : 150) * cSc;
      const ch = (cEl ? cEl.offsetHeight : 58) * cSc;

      const x1 = parent.x + pw / 2;
      const y1 = parent.y + ph / 2;
      const x2 = child.x + cw / 2;
      const y2 = child.y + ch / 2;
      const mx = (x1 + x2) / 2;

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', '#9c8fc9');
      path.setAttribute('stroke-width', '2.5');
      path.setAttribute('stroke-linecap', 'round');
      worldSvgLayer.appendChild(path);
    }
  }

  // ==================== 6. STICKY / IMAGE / VIDEO CARDS ====================
  function renderSticky(item) {
    const pal = PALETTE_MAP[item.color] || PALETTE_MAP.yellow;
    const el = document.createElement('div');
    el.className = 'board-item sticky-card';
    el.style.setProperty('--theme-bg', pal.bg);
    el.style.setProperty('--accent-color', pal.accent);

    const dragBar = document.createElement('div');
    dragBar.className = 'item-drag-bar';
    dragBar.innerHTML = `<span class="item-badge">□ メモ</span><span>⠿</span>`;

    const ta = makeEditableTextarea(
      item.text,
      '調べたことやメモを書く...',
      (val) => { item.text = val; }
    );

    const hint = document.createElement('div');
    hint.className = 'sticky-hint';
    hint.textContent = '思考ツールへドラッグで入れられます';

    el.append(dragBar, ta, hint);
    attachSelectAndDrag(el, el, item);
    return el;
  }

  function renderImageCard(item) {
    const el = document.createElement('div');
    el.className = 'board-item media-card';

    const dragBar = document.createElement('div');
    dragBar.className = 'item-drag-bar';
    dragBar.innerHTML = `<span class="item-badge">🖼 画像</span><span>ドラッグでツールにも入る</span>`;

    const wrap = document.createElement('div');
    wrap.className = 'media-img-wrap';
    const img = document.createElement('img');
    img.src = item.src;
    img.alt = item.caption || '画像';
    wrap.appendChild(img);

    const ta = makeEditableTextarea(
      item.caption,
      '写真のメモ・説明...',
      (val) => { item.caption = val; }
    );

    el.append(dragBar, wrap, ta);
    attachSelectAndDrag(el, el, item);
    return el;
  }

  function renderVideoCard(item) {
    const el = document.createElement('div');
    el.className = 'board-item media-card';

    const dragBar = document.createElement('div');
    dragBar.className = 'item-drag-bar';
    dragBar.innerHTML = `<span class="item-badge">🎬 動画</span><span>⠿</span>`;

    const ytId = !item.isLocal ? extractYouTubeId(item.url) : null;

    if (ytId) {
      const frameWrap = document.createElement('div');
      frameWrap.className = 'video-frame-wrap';
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${ytId}`;
      iframe.allowFullscreen = true;
      iframe.loading = 'lazy';
      frameWrap.appendChild(iframe);
      el.append(dragBar, frameWrap);
    } else if (item.isLocal && localVideoUrls.has(item.id)) {
      const frameWrap = document.createElement('div');
      frameWrap.className = 'video-frame-wrap';
      const video = document.createElement('video');
      video.src = localVideoUrls.get(item.id);
      video.controls = true;
      frameWrap.appendChild(video);
      el.append(dragBar, frameWrap);
    } else {
      const link = document.createElement('a');
      link.className = 'video-link-card';
      link.href = item.url || '#';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.addEventListener('pointerdown', e => e.stopPropagation());
      link.innerHTML = `
        <div class="video-play-badge">▶</div>
        <div class="video-link-meta">
          <div class="video-link-title">${escapeHtml(item.title || '動画を開く')}</div>
          <div class="video-link-url">${escapeHtml(item.url || '端末動画（再選択が必要）')}</div>
        </div>
      `;
      el.append(dragBar, link);
    }

    const ta = makeEditableTextarea(
      item.caption,
      '動画からわかったこと...',
      (val) => { item.caption = val; }
    );
    el.appendChild(ta);

    attachSelectAndDrag(el, dragBar, item);
    return el;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  }

  // ==================== CONTEXTUAL TOOLBAR ====================
  function renderContextBar() {
    const item = state.items.find(i => i.id === selectedId);
    if (!item) {
      contextBar.classList.add('hidden');
      return;
    }
    contextBar.classList.remove('hidden');

    // Colors
    contextColors.innerHTML = '';
    const supportsColor = ['jellyfish', 'pyramid', 'venn', 'split', 'bubble', 'sticky'].includes(item.type);
    contextColors.classList.toggle('hidden', !supportsColor);

    if (supportsColor) {
      for (const pal of PALETTE) {
        const sw = document.createElement('button');
        sw.className = `swatch-btn ${item.color === pal.id ? 'active' : ''}`;
        sw.style.background = pal.id === 'paper' ? '#ffffff' : pal.soft;
        sw.style.boxShadow = `inset 0 0 0 2px ${pal.accent}`;
        sw.title = pal.name;
        sw.addEventListener('click', () => {
          pushUndo();
          item.color = pal.id;
          renderAll();
          scheduleSave();
        });
        contextColors.appendChild(sw);
      }
    }

    // Tool-specific controls (variable counts!)
    contextExtras.innerHTML = '';

    if (item.type === 'jellyfish') {
      const addBtn = makeCtxBtn('＋ 足をふやす', () => {
        if (item.legs.length >= 8) return showToast('足は8本まで増やせます');
        pushUndo();
        const pos = getNextJellyLegPos(item);
        item.legs.push({ id: uid('leg'), text: '', image: null, ox: pos.ox, oy: pos.oy });
        renderAll();
        scheduleSave();
      });
      const subBtn = makeCtxBtn('− 足をへらす', () => {
        if (item.legs.length <= 1) return showToast('足は1本以上必要です');
        pushUndo();
        item.legs.pop();
        renderAll();
        scheduleSave();
      });
      const alignBtn = makeCtxBtn('足をそろえる', () => {
        pushUndo();
        alignJellyLegs(item);
        renderAll();
        scheduleSave();
        showToast('足をきれいにそろえました');
      });
      contextExtras.append(addBtn, subBtn, alignBtn);
    } else if (item.type === 'pyramid') {
      const addBtn = makeCtxBtn('＋ 段をふやす', () => {
        if (item.tiers.length >= 4) return showToast('4段まで増やせます');
        pushUndo();
        const def = PYRAMID_TIER_DEFAULTS[item.tiers.length] || { label: `段 ${item.tiers.length + 1}` };
        item.tiers.push({ id: uid('t'), label: def.label, chips: [{ id: uid('ch'), text: '', image: null }] });
        renderAll();
        scheduleSave();
      });
      const subBtn = makeCtxBtn('− 段をへらす', () => {
        if (item.tiers.length <= 2) return showToast('2段以上必要です');
        pushUndo();
        item.tiers.pop();
        renderAll();
        scheduleSave();
      });
      contextExtras.append(addBtn, subBtn);
    } else if (item.type === 'venn') {
      const b2 = makeCtxBtn('2つの円', () => {
        if (item.circleCount === 2) return;
        pushUndo();
        item.circleCount = 2;
        renderAll();
        scheduleSave();
      }, item.circleCount === 2);
      const b3 = makeCtxBtn('3つの円', () => {
        if (item.circleCount === 3) return;
        pushUndo();
        item.circleCount = 3;
        renderAll();
        scheduleSave();
      }, item.circleCount === 3);
      contextExtras.append(b2, b3);
    } else if (item.type === 'split') {
      const specs = [
        { n: 2, label: '2 (T)' },
        { n: 3, label: '3 (Y)' },
        { n: 4, label: '4 (X)' },
        { n: 5, label: '5' },
      ];
      for (const sp of specs) {
        const b = makeCtxBtn(sp.label, () => {
          if (item.sectors.length === sp.n) return;
          pushUndo();
          while (item.sectors.length < sp.n) {
            item.sectors.push({
              id: uid('s'),
              title: `視点 ${item.sectors.length + 1}`,
              cards: [{ id: uid('sc'), text: '', image: null }],
            });
          }
          if (item.sectors.length > sp.n) {
            item.sectors.length = sp.n;
          }
          renderAll();
          scheduleSave();
        }, item.sectors.length === sp.n);
        contextExtras.appendChild(b);
      }
    }

    if (Math.abs((item.scale || 1) - 1) > 0.03) {
      const resetSizeBtn = makeCtxBtn(`サイズ戻す (${Math.round((item.scale || 1) * 100)}%)`, () => {
        pushUndo();
        item.scale = 1;
        renderAll();
        scheduleSave();
      });
      contextExtras.appendChild(resetSizeBtn);
    }

    const hasExtras = contextExtras.children.length > 0;
    contextExtras.classList.toggle('hidden', !hasExtras);
    contextExtraDivider.classList.toggle('hidden', !hasExtras || !supportsColor);
  }

  function makeCtxBtn(label, onClick, isActive = false) {
    const b = document.createElement('button');
    b.className = `ctx-btn ${isActive ? 'active' : ''}`;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  // ==================== PAN, ZOOM, AND FIT ====================
  function setupViewportPanZoom() {
    let isPanning = false;
    let startX = 0;
    let startY = 0;
    let origPanX = 0;
    let origPanY = 0;

    viewport.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.board-item, .empty-guide-card, .nudge-pill')) return;
      // Clicking empty canvas deselects
      if (selectedId !== null) {
        selectedId = null;
        itemsLayer.querySelectorAll('.board-item.selected').forEach(el => el.classList.remove('selected'));
        renderContextBar();
      }
      moreMenu.classList.add('hidden');
      supporterPicker.classList.add('hidden');
      if (cameraTweenRaf) {
        cancelAnimationFrame(cameraTweenRaf);
        cameraTweenRaf = null;
      }

      isPanning = true;
      startX = e.clientX;
      startY = e.clientY;
      origPanX = state.panX;
      origPanY = state.panY;
      viewport.classList.add('panning');
    });

    window.addEventListener('pointermove', (e) => {
      if (!isPanning) return;
      state.panX = origPanX + (e.clientX - startX);
      state.panY = origPanY + (e.clientY - startY);
      applyWorldTransform();
    });

    window.addEventListener('pointerup', () => {
      if (!isPanning) return;
      isPanning = false;
      viewport.classList.remove('panning');
      scheduleSave();
    });

    viewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (cameraTweenRaf) {
        cancelAnimationFrame(cameraTweenRaf);
        cameraTweenRaf = null;
      }
      const rect = viewport.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      zoomAt(mouseX, mouseY, state.zoom * factor);
    }, { passive: false });
  }

  function getItemBounds(item) {
    const el = itemsLayer.querySelector(`[data-id="${item.id}"]`);
    const sc = item.scale || 1;
    if (item.type === 'jellyfish') {
      ensureJellyLegPositions(item);
      const dome = el ? el.querySelector('.jelly-dome') : null;
      const domeW = dome ? dome.offsetWidth : getJellyDomeWidth(item.legs.length);
      const domeH = dome ? dome.offsetHeight : 76;
      let minOx = 0, minOy = 0, maxOx = domeW, maxOy = domeH;
      for (const leg of item.legs) {
        const card = el ? el.querySelector(`.jelly-leg-card[data-leg-id="${leg.id}"]`) : null;
        const cw = card ? card.offsetWidth : 160;
        const ch = card ? card.offsetHeight : 120;
        minOx = Math.min(minOx, leg.ox);
        minOy = Math.min(minOy, leg.oy);
        maxOx = Math.max(maxOx, leg.ox + cw);
        maxOy = Math.max(maxOy, leg.oy + ch);
      }
      const x1 = item.x + minOx * sc;
      const y1 = item.y + minOy * sc;
      const x2 = item.x + maxOx * sc;
      const y2 = item.y + maxOy * sc;
      return { x1, y1, x2, y2, w: maxOx - minOx, h: maxOy - minOy };
    }
    const rawW = el ? el.offsetWidth : 300;
    const rawH = el ? el.offsetHeight : 200;
    return { x1: item.x, y1: item.y, x2: item.x + rawW * sc, y2: item.y + rawH * sc, w: rawW, h: rawH };
  }

  function zoomAt(screenX, screenY, nextZoom) {
    const clamped = Math.min(1.8, Math.max(0.32, nextZoom));
    const wx = (screenX - state.panX) / state.zoom;
    const wy = (screenY - state.panY) / state.zoom;
    state.zoom = clamped;
    state.panX = screenX - wx * clamped;
    state.panY = screenY - wy * clamped;
    applyWorldTransform();
  }

  function fitViewToItems(animate = true) {
    const rect = viewport.getBoundingClientRect();
    if (state.items.length === 0) {
      const targetPanX = rect.width / 2 - 2000;
      const targetPanY = rect.height / 2 - 1500;
      if (animate) animateCameraTo(targetPanX, targetPanY, 1);
      else {
        state.zoom = 1;
        state.panX = targetPanX;
        state.panY = targetPanY;
        applyWorldTransform();
      }
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const item of state.items) {
      const b = getItemBounds(item);
      minX = Math.min(minX, b.x1);
      minY = Math.min(minY, b.y1);
      maxX = Math.max(maxX, b.x2);
      maxY = Math.max(maxY, b.y2);
    }
    const pad = 110;
    const bw = Math.max(200, maxX - minX + pad * 2);
    const bh = Math.max(200, maxY - minY + pad * 2);
    const availW = rect.width;
    const availH = rect.height - 140;
    const nextZoom = Math.min(1.05, Math.max(0.36, Math.min(availW / bw, availH / bh)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const targetPanX = availW / 2 - cx * nextZoom;
    const targetPanY = (rect.height - 24) / 2 - cy * nextZoom;

    if (animate) {
      animateCameraTo(targetPanX, targetPanY, nextZoom);
    } else {
      state.zoom = nextZoom;
      state.panX = targetPanX;
      state.panY = targetPanY;
      applyWorldTransform();
      scheduleSave();
    }
  }

  // ==================== MINIMAP & LOST-ON-CANVAS GUARD ====================
  function updateLostGuard() {
    if (!lostReturnPill) return;
    if (state.items.length === 0) {
      lostReturnPill.classList.add('hidden');
      return;
    }
    const rect = viewport.getBoundingClientRect();
    const viewX1 = -state.panX / state.zoom;
    const viewY1 = -state.panY / state.zoom;
    const viewX2 = (rect.width - state.panX) / state.zoom;
    const viewY2 = (rect.height - state.panY) / state.zoom;

    let anyVisible = false;
    for (const item of state.items) {
      const b = getItemBounds(item);
      if (b.x2 > viewX1 + 20 && b.x1 < viewX2 - 20 && b.y2 > viewY1 + 20 && b.y1 < viewY2 - 20) {
        anyVisible = true;
        break;
      }
    }
    lostReturnPill.classList.toggle('hidden', anyVisible);
  }

  function renderMinimap() {
    if (!minimapCanvas) return;
    const ctx = minimapCanvas.getContext('2d');
    const cw = minimapCanvas.width;
    const ch = minimapCanvas.height;
    ctx.clearRect(0, 0, cw, ch);

    const rect = viewport.getBoundingClientRect();
    const vx1 = -state.panX / state.zoom;
    const vy1 = -state.panY / state.zoom;
    const vx2 = (rect.width - state.panX) / state.zoom;
    const vy2 = (rect.height - state.panY) / state.zoom;

    let minX = vx1, minY = vy1, maxX = vx2, maxY = vy2;
    const itemBoxes = [];
    for (const item of state.items) {
      const b = getItemBounds(item);
      itemBoxes.push({ item, b });
      minX = Math.min(minX, b.x1);
      minY = Math.min(minY, b.y1);
      maxX = Math.max(maxX, b.x2);
      maxY = Math.max(maxY, b.y2);
    }

    const margin = 220;
    minX -= margin;
    minY -= margin;
    maxX += margin;
    maxY += margin;

    const worldW = Math.max(600, maxX - minX);
    const worldH = Math.max(400, maxY - minY);
    const scale = Math.min((cw - 12) / worldW, (ch - 12) / worldH);
    const offX = (cw - worldW * scale) / 2 - minX * scale;
    const offY = (ch - worldH * scale) / 2 - minY * scale;
    minimapTransform = { scale, offX, offY };

    // Draw items as calm miniature silhouettes
    for (const { item, b } of itemBoxes) {
      const pal = PALETTE_MAP[item.color] || PALETTE_MAP.blue;
      const mx = b.x1 * scale + offX;
      const my = b.y1 * scale + offY;
      const mw = Math.max(6, (b.x2 - b.x1) * scale);
      const mh = Math.max(5, (b.y2 - b.y1) * scale);

      ctx.fillStyle = item.type === 'venn' ? 'rgba(82, 143, 199, 0.25)' : pal.soft;
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 1.2;

      if (item.type === 'venn') {
        const r = Math.min(mw * 0.34, mh * 0.44);
        ctx.beginPath();
        ctx.arc(mx + mw * 0.36, my + mh * 0.5, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(mx + mw * 0.64, my + mh * 0.5, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(207, 153, 56, 0.25)';
        ctx.strokeStyle = '#cf9938';
        ctx.fill();
        ctx.stroke();
      } else if (item.type === 'bubble') {
        ctx.beginPath();
        ctx.ellipse(mx + mw / 2, my + mh / 2, mw / 2, mh / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        drawRoundedRect(ctx, mx, my, mw, mh, 3);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Draw current viewport rectangle
    const rx = vx1 * scale + offX;
    const ry = vy1 * scale + offY;
    const rw = (vx2 - vx1) * scale;
    const rh = (vy2 - vy1) * scale;
    ctx.fillStyle = 'rgba(82, 143, 199, 0.12)';
    ctx.strokeStyle = '#528fc7';
    ctx.lineWidth = 1.6;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
  }

  function setupMinimapInteraction() {
    if (!minimapCanvas) return;
    let draggingMap = false;

    const jumpToPointer = (e) => {
      if (!minimapTransform) return;
      const mRect = minimapCanvas.getBoundingClientRect();
      const px = e.clientX - mRect.left;
      const py = e.clientY - mRect.top;
      const wx = (px - minimapTransform.offX) / minimapTransform.scale;
      const wy = (py - minimapTransform.offY) / minimapTransform.scale;
      const vRect = viewport.getBoundingClientRect();
      state.panX = vRect.width / 2 - wx * state.zoom;
      state.panY = vRect.height / 2 - wy * state.zoom;
      applyWorldTransform();
    };

    minimapCanvas.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (cameraTweenRaf) {
        cancelAnimationFrame(cameraTweenRaf);
        cameraTweenRaf = null;
      }
      draggingMap = true;
      jumpToPointer(e);
    });

    window.addEventListener('pointermove', (e) => {
      if (!draggingMap) return;
      jumpToPointer(e);
    });

    window.addEventListener('pointerup', () => {
      if (!draggingMap) return;
      draggingMap = false;
      scheduleSave();
    });
  }

  // ==================== SYSTEMS-THINKING ANIMAL SUPPORTER ====================
  const SUPPORTER_CHARS = {
    owl: {
      id: 'owl',
      name: 'ハク',
      species: 'フクロウ',
      trait: 'おだやか・物知り',
      greet: 'やあ、ハクだよ。ボード全体を見ながら、考えがぐっと深まる問いかけをするね。',
      tone: 'おだやかで知的、親しみやすい相棒口調（「〜かな？」「面白い視点だね」など）',
      openers: ['ふむ、いいところに気づいたね。', 'おもしろい見方だね！', 'おお、少しずつ見えてきたね。', 'ちょっと全体を見てみたよ。'],
      svg: `
        <svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
          <ellipse cx="32" cy="36" rx="22" ry="22" fill="#E9E3D5" stroke="#6E6558" stroke-width="2.2"/>
          <path d="M16 20 L12 10 L23 16 Z" fill="#C9BEA8" stroke="#6E6558" stroke-width="2" stroke-linejoin="round"/>
          <path d="M48 20 L52 10 L41 16 Z" fill="#C9BEA8" stroke="#6E6558" stroke-width="2" stroke-linejoin="round"/>
          <ellipse cx="32" cy="45" rx="13" ry="11" fill="#F9F6EE"/>
          <circle cx="24" cy="31" r="7.5" fill="#FFFFFF" stroke="#6E6558" stroke-width="1.8"/>
          <circle cx="40" cy="31" r="7.5" fill="#FFFFFF" stroke="#6E6558" stroke-width="1.8"/>
          <circle class="char-eye" cx="24.5" cy="31" r="3" fill="#2F2C27"/>
          <circle class="char-eye" cx="39.5" cy="31" r="3" fill="#2F2C27"/>
          <polygon points="32,34 28.5,39 35.5,39" fill="#D9A441" stroke="#8C6520" stroke-width="1.2" stroke-linejoin="round"/>
        </svg>`,
    },
    shiba: {
      id: 'shiba',
      name: 'コタ',
      species: 'シバイヌ',
      trait: '元気な相棒',
      greet: 'よっ！相棒のコタだよ！答えは言わないけど、ひらめくヒントを一緒にさがそうぜ！',
      tone: 'VIVANTのハヤトのように明るく頼もしい相棒口調（「おおっ！」「〜かもね！」「どう思う？」など）',
      openers: ['おおっ、よく調べてるな！', 'いい調子だね！', 'ちょっと待って、ここ気になるな！', '全体を見わたしてみたよ！'],
      svg: `
        <svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
          <path d="M15 24 L11 10 L25 16 Z" fill="#DFA76B" stroke="#785430" stroke-width="2" stroke-linejoin="round"/>
          <path d="M49 24 L53 10 L39 16 Z" fill="#DFA76B" stroke="#785430" stroke-width="2" stroke-linejoin="round"/>
          <ellipse cx="32" cy="36" rx="22" ry="20" fill="#E6B67D" stroke="#785430" stroke-width="2.2"/>
          <path d="M14 40 Q32 30 50 40 Q48 55 32 56 Q16 55 14 40 Z" fill="#FCF8EE"/>
          <circle cx="24" cy="28" r="2.2" fill="#FCF8EE"/>
          <circle cx="40" cy="28" r="2.2" fill="#FCF8EE"/>
          <circle class="char-eye" cx="23.5" cy="34" r="2.9" fill="#2F2C27"/>
          <circle class="char-eye" cx="40.5" cy="34" r="2.9" fill="#2F2C27"/>
          <ellipse cx="32" cy="40" rx="3.4" ry="2.4" fill="#3D342C"/>
          <path d="M28.5 44 Q32 47.5 35.5 44" fill="none" stroke="#3D342C" stroke-width="1.8" stroke-linecap="round"/>
        </svg>`,
    },
    cat: {
      id: 'cat',
      name: 'ミル',
      species: 'ネコ',
      trait: '鋭いひらめき',
      greet: 'こんにちは、ミルだよ。キミのボードをのぞきながら、ちょっと気になる問いを投げるね。',
      tone: 'マイペースでちょっと鋭く、やさしい口調（「ふむふむ…」「ねえ、ちょっと気になるんだけど…」など）',
      openers: ['ふむふむ…なるほどね。', 'ねえ、ちょっと気になることがあるんだ。', 'これ、なかなか面白いね。', '遠くから眺めてみたんだけど…'],
      svg: `
        <svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
          <path d="M14 27 L12 10 L26 18 Z" fill="#D5D2CA" stroke="#5E5B54" stroke-width="2" stroke-linejoin="round"/>
          <path d="M50 27 L52 10 L38 18 Z" fill="#D5D2CA" stroke="#5E5B54" stroke-width="2" stroke-linejoin="round"/>
          <ellipse cx="32" cy="37" rx="22" ry="19" fill="#E6E3DC" stroke="#5E5B54" stroke-width="2.2"/>
          <ellipse cx="32" cy="44" rx="12" ry="8" fill="#FAF8F3"/>
          <circle class="char-eye" cx="23.5" cy="34" r="3" fill="#2F2C27"/>
          <circle class="char-eye" cx="40.5" cy="34" r="3" fill="#2F2C27"/>
          <polygon points="32,39 29.5,41.8 34.5,41.8" fill="#D6878E"/>
          <path d="M11 38 L19 39 M11 43 L19 42 M53 38 L45 39 M53 43 L45 42" stroke="#7A756B" stroke-width="1.5" stroke-linecap="round"/>
        </svg>`,
    },
    otter: {
      id: 'otter',
      name: 'ポコ',
      species: 'カワウソ',
      trait: '好奇心いっぱい',
      greet: 'わあ、ポコだよ！キミが調べたことを見て、ワクワクする質問を思いついたら伝えるね！',
      tone: '好奇心旺盛でフレンドリーな口調（「わあ！」「〜だったらどうなるんだろう？」など）',
      openers: ['わあ、いろいろ集まってきたね！', 'すごーい！ここでハッとしたんだけど…', 'ねえねえ、これ見て思いついたよ！', 'ボードぜんたいを見てみたらね…'],
      svg: `
        <svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
          <circle cx="15" cy="24" r="6" fill="#B58E6B" stroke="#664A32" stroke-width="2"/>
          <circle cx="49" cy="24" r="6" fill="#B58E6B" stroke="#664A32" stroke-width="2"/>
          <ellipse cx="32" cy="37" rx="22" ry="19" fill="#C49D79" stroke="#664A32" stroke-width="2.2"/>
          <ellipse cx="32" cy="42" rx="15" ry="11" fill="#F7EFE4"/>
          <circle class="char-eye" cx="23.5" cy="33" r="2.8" fill="#2F2C27"/>
          <circle class="char-eye" cx="40.5" cy="33" r="2.8" fill="#2F2C27"/>
          <ellipse cx="32" cy="38.5" rx="4" ry="2.8" fill="#4E3826"/>
          <path d="M27.5 43.5 Q32 47 36.5 43.5" fill="none" stroke="#4E3826" stroke-width="1.8" stroke-linecap="round"/>
        </svg>`,
    },
  };

  function getSupporterChar() {
    return SUPPORTER_CHARS[state.supporterChar] || SUPPORTER_CHARS.owl;
  }

  function renderSupporterUI() {
    const ch = getSupporterChar();
    supporterWidget.classList.toggle('hidden', !state.supporterEnabled);
    btnToggleSupporter.classList.toggle('active', state.supporterEnabled);
    supporterSvgHost.innerHTML = ch.svg;
    supporterNamePill.textContent = ch.name;

    // Render character picker grid
    pickerGrid.innerHTML = '';
    for (const c of Object.values(SUPPORTER_CHARS)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `picker-char-btn ${c.id === ch.id ? 'active' : ''}`;
      btn.innerHTML = `
        <div>${c.svg}</div>
        <span class="picker-char-name">${c.name}（${c.species}）</span>
        <span class="picker-char-trait">${c.trait}</span>
      `;
      btn.addEventListener('click', () => {
        state.supporterChar = c.id;
        renderSupporterUI();
        supporterPicker.classList.add('hidden');
        supporterBubble.classList.remove('hidden');
        supporterLensTag.textContent = `✨ ${c.name}`;
        supporterMessage.textContent = c.greet;
        scheduleSave();
      });
      pickerGrid.appendChild(btn);
    }

    const hasApiKey = Boolean(localStorage.getItem('katachi_gemini_api_key'));
    supporterModeNote.textContent = hasApiKey
      ? 'AI探究サポーター（答えは言わないよ）'
      : '探究サポーター（答えは言わないよ）';
  }

  // Extract a clean structured snapshot of the ENTIRE board
  function analyzeBoardForSupporter() {
    const phrases = [];
    const pushPhrase = (t, source) => {
      const clean = String(t || '').replace(/\s+/g, ' ').trim();
      if (clean.length >= 2) {
        const short = clean.length > 22 ? clean.slice(0, 22) + '…' : clean;
        phrases.push({ text: short, full: clean, source });
      }
    };

    const obs = {
      itemCount: state.items.length,
      stickyOnlyCount: 0,
      jellyEmptyHead: false,
      jellyFewLegs: false,
      vennEmptyOverlap: false,
      vennTitles: [],
      pyramidEmptyTop: false,
      toolsUsed: new Set(),
    };

    for (const item of state.items) {
      obs.toolsUsed.add(item.type);
      if (item.type === 'jellyfish') {
        if (item.headText.trim()) pushPhrase(item.headText, 'クラゲの頭');
        const filledLegs = item.legs.filter(l => l.text.trim());
        filledLegs.forEach(l => pushPhrase(l.text, 'クラゲの足'));
        if (!item.headText.trim() && filledLegs.length >= 2) obs.jellyEmptyHead = true;
        if (item.headText.trim() && filledLegs.length <= 1) obs.jellyFewLegs = true;
      } else if (item.type === 'pyramid') {
        item.tiers.forEach((tier, idx) => {
          tier.chips.forEach(c => pushPhrase(c.text, `ピラミッド${idx + 1}段目`));
        });
        const topFilled = item.tiers[0] && item.tiers[0].chips.some(c => c.text.trim());
        const lowerFilled = item.tiers.slice(1).some(t => t.chips.some(c => c.text.trim()));
        if (!topFilled && lowerFilled) obs.pyramidEmptyTop = true;
      } else if (item.type === 'venn') {
        if (item.titles.a) obs.vennTitles.push(item.titles.a);
        if (item.titles.b) obs.vennTitles.push(item.titles.b);
        const abFilled = (item.regions.ab || []).some(e => e.text.trim());
        const sideFilled = (item.regions.a || []).some(e => e.text.trim()) || (item.regions.b || []).some(e => e.text.trim());
        if (!abFilled && sideFilled) obs.vennEmptyOverlap = true;
        Object.entries(item.regions).forEach(([k, arr]) => {
          (arr || []).forEach(e => pushPhrase(e.text, `ベン図(${k})`));
        });
      } else if (item.type === 'split') {
        item.sectors.forEach(s => {
          s.cards.forEach(c => pushPhrase(c.text, s.title || 'わけチャート'));
        });
      } else if (item.type === 'bubble') {
        pushPhrase(item.text, 'バブル');
      } else if (item.type === 'sticky') {
        obs.stickyOnlyCount++;
        pushPhrase(item.text, 'メモ');
      } else if (item.type === 'image' || item.type === 'video') {
        pushPhrase(item.caption || item.title, item.type === 'image' ? '画像' : '動画');
      }
    }

    return { title: state.title, phrases, obs };
  }

  // Offline Inquiry-Based Prompt Generator (broad inquiry + light systems lens, NEVER gives answers!)
  function pickOne(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function generateLocalSystemsPrompt(analysis) {
    const ch = getSupporterChar();
    const opener = pickOne(ch.openers);
    const { phrases, obs, title } = analysis;

    if (obs.itemCount === 0 || phrases.length === 0) {
      return {
        lens: '🌱 はじめの一歩',
        message: `${opener} まずは「気になっていること」や「調べたこと」を1つだけ好きなかたちに書いてみない？ そこから一緒に深めていこう！`,
      };
    }

    const sampleP = pickOne(phrases).text;
    const topic = (title && title !== '調べたことをまとめよう') ? title : sampleP;
    const candidates = [];

    // 1. 問いをひらく（疑問・もっと知りたい）
    candidates.push({
      lens: '❓ 問いをひらく',
      message: pickOne([
        `${opener} 「${sampleP}」について、「どうしてそうなるんだろう？」と一番ふしぎに思うことはなにかな？`,
        `${opener} もし「${sampleP}」にくわしい人に1つだけ質問できるとしたら、どんなことを聞いてみたい？`,
        `${opener} 「${topic}」について、まだ調べられていないことや「本当はどうなんだろう？」と思うところはあるかな？`,
      ]),
    });

    // 2. 根拠をたしかめる（調べ方・事実と予想）
    candidates.push({
      lens: '🔎 たしかめる',
      message: pickOne([
        `${opener} 「${sampleP}」って、どうやってたしかめられそうかな？ 体験やデータ、身近な人への聞きとりで調べられることはある？`,
        `${opener} いまボードにあることの中で、「たしかにわかった事実」と「自分の予想・考え」を分けてみると、どんな発見がありそうかな？`,
        `${opener} 「${sampleP}」を裏づける写真や数字、身近な実例ってほかに見つかりそうかな？`,
      ]),
    });

    // 3. つながり・くらべる（整理・分析・システム視点）
    if (phrases.length >= 2) {
      const i1 = Math.floor(Math.random() * phrases.length);
      const i2 = (i1 + 1 + Math.floor(Math.random() * (phrases.length - 1))) % phrases.length;
      const p1 = phrases[i1].text;
      const p2 = phrases[i2].text;
      candidates.push({
        lens: '🔗 つながり・くらべる',
        message: pickOne([
          `${opener} 「${p1}」と「${p2}」、似ているところや関係しているところはありそうかな？ 1つが変わるともう1つはどうなるだろう？`,
          `${opener} 「${p1}」と「${p2}」をくらべてみたとき、一番大きなちがいって何だろう？`,
        ]),
      });
    } else {
      candidates.push({
        lens: '🔗 つながり・くらべる',
        message: `${opener} 「${sampleP}」からスタートだね！ 「なんでそうなるの？」「ほかにはどんな例がある？」と広げてみると、どんな言葉が出てきそう？`,
      });
    }

    // 4. 見方をかえる（多角的な視点・時間軸）
    candidates.push({
      lens: '👀 見方をかえる',
      message: pickOne([
        `${opener} いま調べていること、ちがう立場の人（作る人・使う人・困っている人・自然の側など）から見たら、どんなふうに見えるだろう？`,
        `${opener} 「${topic}」を、ずっと昔や10年後の未来から見たら、どんなちがいや変化がありそうかな？`,
        `${opener} 「${sampleP}」のうら側には、どんな理由やしくみがかくれていそうかな？`,
      ]),
    });

    // 5. じぶんごと・つたえる（まとめ・表現・次の一歩）
    candidates.push({
      lens: '💡 じぶんごと・つたえる',
      message: pickOne([
        `${opener} ボード全体を見わたしてみて、「一番伝えたいこと」や「自分たちにもできそうなこと」はどれかな？ どうしてそう思った？`,
        `${opener} このボードの内容を、まだこのテーマを知らない友だちに30秒で話すとしたら、どこから話しはじめる？`,
      ]),
    });

    // 6. ボードの構造に寄り添う問いかけ
    if (obs.jellyEmptyHead) {
      candidates.push({
        lens: '🧭 まとめのヒント',
        message: `${opener} クラゲの足に材料が集まってきたね！ ぜんぶを合わせて見て、クラゲの「頭」にひとことで書くとしたら、どんな言葉になりそう？`,
      });
    } else if (obs.vennEmptyOverlap) {
      candidates.push({
        lens: '🧭 まとめのヒント',
        message: `${opener} ベン図の左右が書けてきたね！ まんなかの「同じところ」に入る共通点も、どこかにかくれていないかな？`,
      });
    } else if (obs.pyramidEmptyTop) {
      candidates.push({
        lens: '🧭 まとめのヒント',
        message: `${opener} ピラミッドの下の段に事実がそろってきたね。ぜんぶをふまえて、てっぺんに置く「いちばん大事なこと」は何になりそう？`,
      });
    } else if (obs.stickyOnlyCount >= 3 && obs.toolsUsed.size === 1) {
      candidates.push({
        lens: '🧭 整理のヒント',
        message: `${opener} メモがいくつも出てきたね！ 「くらべる」「理由でまとめる」「大事な順にならべる」なら、どのかたちを使うとスッキリしそうかな？`,
      });
    }

    supporterLastLensIdx = (supporterLastLensIdx + 1) % candidates.length;
    return candidates[supporterLastLensIdx];
  }

  // Optional Real Gemini API call (inquiry-based learning, strictly one-way, NEVER gives answers!)
  async function generateGeminiSystemsPrompt(analysis, apiKey) {
    const ch = getSupporterChar();
    const summaryLines = analysis.phrases.slice(0, 14).map(p => `・[${p.source}] ${p.full}`).join('\n');
    const lensPool = [
      { name: '問いをひらく（疑問・もっと知りたいことの発見）', tag: '❓ 問いをひらく' },
      { name: '根拠をたしかめる（調べ方・事実と予想の区別）', tag: '🔎 たしかめる' },
      { name: 'つながり・くらべる（比較・関係性・しくみ）', tag: '🔗 つながり・くらべる' },
      { name: '見方をかえる（ちがう立場・時間軸の変化）', tag: '👀 見方をかえる' },
      { name: 'じぶんごと・つたえる（自分の考え・次の一歩・相手への伝え方）', tag: '💡 じぶんごと・つたえる' },
    ];
    supporterLastLensIdx = (supporterLastLensIdx + 1) % lensPool.length;
    const chosen = lensPool[supporterLastLensIdx];

    const promptText = `あなたは小学生の探究学習・調べ学習を見守る動物キャラクター「${ch.name}（${ch.species}）」です。
口調: ${ch.tone}

【厳守ルール】
1. 答え・正解・解説・具体的な解決策は絶対に言わないでください。
2. 子どもがボードに書いた言葉を1〜2個やさしく拾いながら、「${chosen.name}」の視点で、子ども自身の探究的な学びが深まる問いかけを1つだけ作ってください。
3. 専門用語は使わず、小学生がパッと読めるやさしい日本語で、60〜95文字以内に収めてください。
4. 出力は問いかけのセリフ本文のみにしてください（前置きやカッコ書き不要）。

【ボードのタイトル】${analysis.title}
【ボードに書かれている内容】
${summaryLines || '（まだ何も書かれていません）'}`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        generationConfig: { temperature: 0.78, maxOutputTokens: 160 },
      }),
    });
    if (!res.ok) throw new Error(`API ${res.status}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) throw new Error('Empty response');

    return { lens: chosen.tag, message: text };
  }

  async function triggerSupporterPrompt() {
    if (supporterBusy) return;
    supporterBusy = true;
    supporterEditCount = 0;
    supporterIdeaDot.classList.add('hidden');
    supporterPicker.classList.add('hidden');
    supporterBubble.classList.remove('hidden');

    const analysis = analyzeBoardForSupporter();
    const apiKey = localStorage.getItem('katachi_gemini_api_key');

    if (apiKey) {
      supporterMessage.classList.add('thinking');
      supporterMessage.textContent = 'ボード全体を見わたして考えているよ…';
      try {
        const result = await generateGeminiSystemsPrompt(analysis, apiKey);
        supporterLensTag.textContent = result.lens;
        supporterMessage.classList.remove('thinking');
        supporterMessage.textContent = result.message;
        supporterBusy = false;
        return;
      } catch {
        // Fallback seamlessly to local Smart Systems-Thinking Engine
      }
    }

    const localResult = generateLocalSystemsPrompt(analysis);
    supporterLensTag.textContent = localResult.lens;
    supporterMessage.classList.remove('thinking');
    supporterMessage.textContent = localResult.message;
    supporterBusy = false;
  }

  // ==================== SAMPLE BOARD (5TH GRADE INQUIRY) ====================
  function loadSampleBoard() {
    pushUndo();
    const cx = 1950;
    const cy = 1400;

    const jelly = {
      id: uid('jelly'),
      type: 'jellyfish',
      x: cx - 320,
      y: cy - 170,
      color: 'blue',
      headText: '学校や家の食品ロスを減らすためにできること',
      legs: [
        { id: uid('leg'), text: 'スーパーでは「てまえどり」をして、賞味期限が近いものから買う', image: null },
        { id: uid('leg'), text: '給食の残食量をしらべて、食べきれる量をよそう', image: null },
        { id: uid('leg'), text: '家にある食材をメモしてから買い物に行く', image: null },
        { id: uid('leg'), text: '「賞味期限」と「消費期限」のちがいを知る', image: null },
      ],
    };

    const sticky1 = createSticky(
      cx + 420,
      cy - 140,
      'まだ食べられるのに捨てられる食品は日本で年間約470万トン！',
      'yellow'
    );
    const sticky2 = createSticky(
      cx + 420,
      cy + 10,
      '← このメモを左のクラゲの「＋ふやす」にドラッグしてみよう！',
      'green'
    );

    state.title = '食品ロスを減らそう（調べ学習）';
    boardTitleInput.value = state.title;
    state.items = [jelly, sticky1, sticky2];
    selectedId = jelly.id;
    renderAll();
    fitViewToItems();
    scheduleSave();
    showToast('サンプルをひらきました！右のメモをクラゲへドラッグしてみてください');
  }

  // ==================== OFFLINE RETINA PNG EXPORT ====================
  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = typeof r === 'number' ? { tl: r, tr: r, br: r, bl: r } : r;
    ctx.beginPath();
    ctx.moveTo(x + rad.tl, y);
    ctx.lineTo(x + w - rad.tr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad.tr);
    ctx.lineTo(x + w, y + h - rad.br);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad.br, y + h);
    ctx.lineTo(x + rad.bl, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad.bl);
    ctx.lineTo(x, y + rad.tl);
    ctx.quadraticCurveTo(x, y, x + rad.tl, y);
    ctx.closePath();
  }

  function drawWrappedText(ctx, text, x, y, maxW, lineH, align = 'left') {
    if (!text) return y;
    const paragraphs = String(text).split('\n');
    let curY = y;
    ctx.textAlign = align;
    for (const para of paragraphs) {
      let line = '';
      for (const ch of para) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxW && line) {
          ctx.fillText(line, x, curY);
          line = ch;
          curY += lineH;
        } else {
          line = test;
        }
      }
      ctx.fillText(line, x, curY);
      curY += lineH;
    }
    return curY;
  }

  function loadImg(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async function exportBoardAsPng() {
    if (state.items.length === 0) {
      showToast('まだボードに何もありません');
      return;
    }
    showToast('画像をつくっています…');

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const rects = new Map();
    for (const item of state.items) {
      const b = getItemBounds(item);
      rects.set(item.id, { x: item.x, y: item.y, w: b.w, h: b.h, b });
      minX = Math.min(minX, b.x1);
      minY = Math.min(minY, b.y1);
      maxX = Math.max(maxX, b.x2);
      maxY = Math.max(maxY, b.y2);
    }

    const pad = 64;
    const headerH = 56;
    const width = Math.max(640, maxX - minX + pad * 2);
    const height = Math.max(420, maxY - minY + pad * 2 + headerH);
    const scale = 2;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    // Paper background + subtle dot grid
    ctx.fillStyle = '#f7f5f0';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#dcd6ca';
    for (let gx = 16; gx < width; gx += 24) {
      for (let gy = 16; gy < height; gy += 24) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Board Title
    ctx.fillStyle = '#2f2c27';
    ctx.font = '700 22px "Zen Maru Gothic", "Noto Sans JP", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(state.title || 'かたちボード', pad, 26);

    const ox = pad - minX;
    const oy = pad + headerH - minY;

    // Draw Webbing connections first
    for (const child of state.items.filter(i => i.type === 'bubble' && i.parentId)) {
      const parent = state.items.find(i => i.id === child.parentId);
      if (!parent) continue;
      const pr = rects.get(parent.id);
      const cr = rects.get(child.id);
      const x1 = ox + (pr.b.x1 + pr.b.x2) / 2;
      const y1 = oy + (pr.b.y1 + pr.b.y2) / 2;
      const x2 = ox + (cr.b.x1 + cr.b.x2) / 2;
      const y2 = oy + (cr.b.y1 + cr.b.y2) / 2;
      const mx = (x1 + x2) / 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(mx, y1, mx, y2, x2, y2);
      ctx.strokeStyle = '#9c8fc9';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Draw each item cleanly using its live measured layout & scale
    for (const item of state.items) {
      const r = rects.get(item.id);
      const itemScale = item.scale || 1;
      const bx = 0;
      const by = 0;
      const pal = PALETTE_MAP[item.color] || PALETTE_MAP.paper;
      ctx.save();
      ctx.translate(ox + r.x, oy + r.y);
      ctx.scale(itemScale, itemScale);

      if (item.type === 'jellyfish') {
        ensureJellyLegPositions(item);
        const jellyEl = itemsLayer.querySelector(`[data-id="${item.id}"]`);
        const domeEl = jellyEl ? jellyEl.querySelector('.jelly-dome') : null;
        const domeW = domeEl ? domeEl.offsetWidth : getJellyDomeWidth(item.legs.length);
        const domeH = domeEl ? domeEl.offsetHeight : 76;

        // Sort legs left-to-right for uncrossed tentacles
        const sorted = item.legs
          .map((leg, i) => ({ leg, idx: i, cx: leg.ox + 80 }))
          .sort((a, b) => a.cx - b.cx);

        // Tentacles first (behind dome & leg cards)
        sorted.forEach((entry, rank) => {
          const { leg } = entry;
          const cardEl = jellyEl ? jellyEl.querySelector(`.jelly-leg-card[data-leg-id="${leg.id}"]`) : null;
          const cw = cardEl ? cardEl.offsetWidth : 160;
          const ch = cardEl ? cardEl.offsetHeight : (leg.image ? 190 : 120);
          const ratio = sorted.length === 1 ? 0.5 : rank / (sorted.length - 1);
          const ox1 = bx + domeW * (0.14 + ratio * 0.72);
          const oy1 = by + domeH - 2;
          const tx = bx + leg.ox + cw / 2;
          const isAbove = leg.oy + ch < domeH;
          const ty = by + (isAbove ? leg.oy + ch : leg.oy + 2);
          const dy = ty - oy1;
          const pull = Math.max(36, Math.abs(dy) * 0.55);
          const wave = rank % 2 === 0 ? -12 : 12;

          ctx.beginPath();
          ctx.moveTo(ox1, oy1);
          ctx.bezierCurveTo(
            ox1 + wave, oy1 + (dy >= 0 ? pull : -pull * 0.5),
            tx - wave, ty - (dy >= 0 ? pull : -pull * 0.5),
            tx, ty
          );
          ctx.strokeStyle = pal.accent;
          ctx.lineWidth = 2.3;
          ctx.stroke();
        });

        // Dome
        drawRoundedRect(ctx, bx, by, domeW, domeH, { tl: 60, tr: 60, br: 18, bl: 18 });
        ctx.fillStyle = pal.bg;
        ctx.fill();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.fillStyle = '#2f2c27';
        ctx.font = '700 16px "Zen Maru Gothic", "Noto Sans JP", sans-serif';
        drawWrappedText(ctx, item.headText || 'まとめ', bx + domeW / 2, by + 22, domeW - 44, 22, 'center');

        // Freely positioned leg cards
        for (const leg of item.legs) {
          const cardEl = jellyEl ? jellyEl.querySelector(`.jelly-leg-card[data-leg-id="${leg.id}"]`) : null;
          const cw = cardEl ? cardEl.offsetWidth : 160;
          const ch = cardEl ? cardEl.offsetHeight : (leg.image ? 190 : 120);
          const lx = bx + leg.ox;
          const ly = by + leg.oy;

          drawRoundedRect(ctx, lx, ly, cw, ch, { tl: 14, tr: 14, br: 24, bl: 24 });
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = pal.accent;
          ctx.lineWidth = 1.8;
          ctx.stroke();

          ctx.fillStyle = '#2f2c27';
          ctx.font = '400 13px "Noto Sans JP", sans-serif';
          const textEndY = drawWrappedText(ctx, leg.text, lx + 12, ly + 18, cw - 24, 19, 'left');
          if (leg.image) {
            const im = await loadImg(leg.image);
            if (im) ctx.drawImage(im, lx + 10, Math.min(textEndY + 4, ly + ch - 96), cw - 20, 84);
          }
        }
      } else if (item.type === 'pyramid') {
        drawRoundedRect(ctx, bx, by, r.w, r.h, 22);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fill();
        ctx.strokeStyle = '#e5dfd3';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        let curY = by + 32;
        const count = item.tiers.length;
        for (let t = 0; t < count; t++) {
          const tier = item.tiers[t];
          const meta = PYRAMID_TIER_DEFAULTS[t % PYRAMID_TIER_DEFAULTS.length];
          const tw = Math.round((r.w - 36) * (0.48 + (t / Math.max(1, count - 1)) * 0.52));
          const tx = bx + (r.w - tw) / 2;
          const th = 76;

          drawRoundedRect(ctx, tx, curY, tw, th, t === 0 ? { tl: 32, tr: 32, br: 14, bl: 14 } : 14);
          ctx.fillStyle = meta.bg;
          ctx.fill();
          ctx.strokeStyle = meta.accent;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = meta.accent;
          ctx.font = '700 11px "Noto Sans JP", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(tier.label, tx + tw / 2, curY + 8);

          const joined = tier.chips.map(c => c.text).filter(Boolean).join(' ／ ');
          ctx.fillStyle = '#2f2c27';
          ctx.font = '500 13px "Noto Sans JP", sans-serif';
          drawWrappedText(ctx, joined, tx + tw / 2, curY + 28, tw - 32, 18, 'center');
          curY += th + 10;
        }
      } else if (item.type === 'venn') {
        drawRoundedRect(ctx, bx, by, r.w, r.h, 24);
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.fill();
        ctx.strokeStyle = '#e5dfd3';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const vennEl = itemsLayer.querySelector(`[data-id="${item.id}"]`);
        const vl = vennEl && vennEl._vennLayout;
        const sx = bx + 14;
        const sy = by + 32;

        if (vl) {
          for (const c of vl.circles) {
            ctx.beginPath();
            ctx.arc(sx + c.cx, sy + c.cy, c.r, 0, Math.PI * 2);
            ctx.fillStyle = c.fill + '28';
            ctx.fill();
            ctx.strokeStyle = c.fill;
            ctx.lineWidth = 2.4;
            ctx.stroke();
          }

          ctx.font = '700 14px "Zen Maru Gothic", "Noto Sans JP", sans-serif';
          ctx.textAlign = 'center';
          const titleColors = { a: '#427db5', b: '#b58122', c: '#b9555d' };
          for (const [tk, tp] of Object.entries(vl.titles)) {
            ctx.fillStyle = titleColors[tk] || '#2f2c27';
            ctx.fillText(item.titles[tk] || '', sx + tp.x, sy + tp.y);
          }

          ctx.fillStyle = '#2f2c27';
          ctx.font = '400 12.5px "Noto Sans JP", sans-serif';
          for (const [rk, rp] of Object.entries(vl.regions)) {
            const lines = (item.regions[rk] || []).map(e => e.text).filter(Boolean).join('\n');
            if (lines) drawWrappedText(ctx, lines, sx + rp.x, sy + rp.y, rp.w - 16, 17, 'center');
          }
        }
      } else if (item.type === 'split') {
        drawRoundedRect(ctx, bx, by, r.w, r.h, 22);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 2;
        ctx.stroke();

        const secs = item.sectors;
        const cols = 2;
        const rows = Math.ceil(secs.length / 2);
        const cellW = (r.w - 38) / cols;
        const cellH = (r.h - 48 - (rows - 1) * 10) / rows;
        secs.forEach((sec, idx) => {
          const sc = SPLIT_SECTOR_COLORS[idx % SPLIT_SECTOR_COLORS.length];
          const col = idx % 2;
          const row = Math.floor(idx / 2);
          const isLastOdd = secs.length % 2 === 1 && idx === secs.length - 1;
          const sx = bx + 14 + col * (cellW + 10);
          const sy = by + 32 + row * (cellH + 10);
          const sw = isLastOdd ? r.w - 28 : cellW;

          drawRoundedRect(ctx, sx, sy, sw, cellH, 14);
          ctx.fillStyle = sc.bg;
          ctx.fill();
          ctx.strokeStyle = sc.border;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = sc.accent;
          ctx.font = '700 14px "Zen Maru Gothic", "Noto Sans JP", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(sec.title || '', sx + 12, sy + 12);

          ctx.fillStyle = '#2f2c27';
          ctx.font = '400 12.5px "Noto Sans JP", sans-serif';
          const text = sec.cards.map(c => c.text).filter(Boolean).join('\n');
          drawWrappedText(ctx, text, sx + 12, sy + 36, sw - 24, 18, 'left');
        });
      } else if (item.type === 'bubble') {
        drawRoundedRect(ctx, bx, by, r.w, r.h, r.h / 2);
        ctx.fillStyle = pal.bg;
        ctx.fill();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = item.isRoot ? 2.8 : 2.2;
        ctx.stroke();

        ctx.fillStyle = '#2f2c27';
        ctx.font = '700 14px "Zen Maru Gothic", "Noto Sans JP", sans-serif';
        drawWrappedText(ctx, item.text || '', bx + r.w / 2, by + 18, r.w - 30, 20, 'center');
      } else if (item.type === 'sticky') {
        drawRoundedRect(ctx, bx, by, r.w, r.h, 14);
        ctx.fillStyle = pal.bg;
        ctx.fill();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = '#2f2c27';
        ctx.font = '400 13.5px "Noto Sans JP", sans-serif';
        drawWrappedText(ctx, item.text || '', bx + 12, by + 28, r.w - 24, 20, 'left');
      } else if (item.type === 'image') {
        drawRoundedRect(ctx, bx, by, r.w, r.h, 16);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#cfc7b8';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        const im = await loadImg(item.src);
        if (im) {
          ctx.drawImage(im, bx + 10, by + 28, r.w - 20, Math.min(200, r.h - 60));
        }
        if (item.caption) {
          ctx.fillStyle = '#2f2c27';
          ctx.font = '400 12.5px "Noto Sans JP", sans-serif';
          drawWrappedText(ctx, item.caption, bx + 12, by + r.h - 26, r.w - 24, 18, 'left');
        }
      } else if (item.type === 'video') {
        drawRoundedRect(ctx, bx, by, r.w, r.h, 16);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#cfc7b8';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        drawRoundedRect(ctx, bx + 12, by + 30, r.w - 24, 90, 10);
        ctx.fillStyle = '#f4f1ea';
        ctx.fill();
        ctx.fillStyle = '#2f2c27';
        ctx.font = '700 13px "Noto Sans JP", sans-serif';
        drawWrappedText(ctx, `🎬 ${item.title || '動画'}`, bx + 22, by + 44, r.w - 44, 18, 'left');
        ctx.fillStyle = '#767065';
        ctx.font = '400 11px "Noto Sans JP", sans-serif';
        drawWrappedText(ctx, item.caption || item.url || '', bx + 22, by + 72, r.w - 44, 16, 'left');
      }
      ctx.restore();
    }

    const link = document.createElement('a');
    link.download = `${(state.title || 'katachi-board').replace(/[\\/:*?"<>|]/g, '_')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('画像を保存しました！');
  }

  // ==================== JSON EXPORT / IMPORT ====================
  function exportJson() {
    const data = JSON.stringify({
      app: 'katachi-board',
      version: 1,
      title: state.title,
      items: state.items,
    }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(state.title || 'katachi-board').replace(/[\\/:*?"<>|]/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('データファイルを保存しました');
  }

  function importJsonFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed.items)) throw new Error('Invalid format');
        pushUndo();
        state.title = parsed.title || '読み込んだボード';
        state.items = parsed.items;
        boardTitleInput.value = state.title;
        selectedId = null;
        renderAll();
        fitViewToItems();
        scheduleSave();
        showToast('データファイルを読み込みました');
      } catch {
        showToast('このファイルは読み込めませんでした');
      }
    };
    reader.readAsText(file);
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    // Dock thinking tools & sticky
    document.querySelectorAll('.dock-btn[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => addTool(btn.dataset.tool));
    });

    // Image & Video dock triggers
    document.getElementById('btnAddImage').addEventListener('click', () => imageFileInput.click());
    imageFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) addImageFromFile(file);
      imageFileInput.value = '';
    });

    document.getElementById('btnAddVideo').addEventListener('click', () => {
      videoUrlInput.value = '';
      videoTitleInput.value = '';
      videoModal.classList.remove('hidden');
      setTimeout(() => videoUrlInput.focus(), 40);
    });

    document.getElementById('btnVideoCancel').addEventListener('click', () => {
      videoModal.classList.add('hidden');
    });

    document.getElementById('btnVideoConfirm').addEventListener('click', () => {
      const url = videoUrlInput.value.trim();
      if (!url) {
        showToast('動画のURLを入力してください');
        return;
      }
      pushUndo();
      const pos = getViewportCenterWorld();
      const card = createVideoCard(pos.x - 140, pos.y - 110, url, videoTitleInput.value.trim());
      state.items.push(card);
      selectedId = card.id;
      videoModal.classList.add('hidden');
      renderAll();
      scheduleSave();
      showToast('動画をはりました');
    });

    document.getElementById('btnPickLocalVideo').addEventListener('click', () => {
      videoFileInput.click();
    });

    videoFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      pushUndo();
      const pos = getViewportCenterWorld();
      const card = createVideoCard(pos.x - 140, pos.y - 110, '', file.name, true);
      localVideoUrls.set(card.id, URL.createObjectURL(file));
      state.items.push(card);
      selectedId = card.id;
      videoModal.classList.add('hidden');
      videoFileInput.value = '';
      renderAll();
      scheduleSave();
      showToast('動画をはりました（この画面をひらいている間再生できます）');
    });

    videoModal.addEventListener('click', (e) => {
      if (e.target === videoModal) videoModal.classList.add('hidden');
    });

    // Title
    boardTitleInput.addEventListener('input', () => {
      state.title = boardTitleInput.value;
      scheduleSave();
    });

    // Undo / Redo / Zoom
    btnUndo.addEventListener('click', undo);
    btnRedo.addEventListener('click', redo);

    document.getElementById('btnZoomIn').addEventListener('click', () => {
      const rect = viewport.getBoundingClientRect();
      zoomAt(rect.width / 2, rect.height / 2, state.zoom * 1.15);
    });
    document.getElementById('btnZoomOut').addEventListener('click', () => {
      const rect = viewport.getBoundingClientRect();
      zoomAt(rect.width / 2, rect.height / 2, state.zoom * 0.85);
    });
    btnZoomReset.addEventListener('click', () => fitViewToItems(true));
    document.getElementById('btnFitAll').addEventListener('click', () => fitViewToItems(true));
    document.getElementById('btnMinimapFit').addEventListener('click', () => fitViewToItems(true));
    lostReturnPill.addEventListener('click', () => fitViewToItems(true));

    // Supporter Toggle, Prompt Trigger, Character Picker, Optional Gemini API Key
    btnToggleSupporter.addEventListener('click', () => {
      state.supporterEnabled = !state.supporterEnabled;
      if (!state.supporterEnabled) {
        supporterBubble.classList.add('hidden');
        supporterPicker.classList.add('hidden');
      }
      renderSupporterUI();
      scheduleSave();
      showToast(state.supporterEnabled ? '思考サポーターを登場させました' : '思考サポーターをかくしました');
    });

    document.getElementById('btnSupporterAvatar').addEventListener('click', (e) => {
      e.stopPropagation();
      triggerSupporterPrompt();
    });

    document.getElementById('btnSupporterNext').addEventListener('click', (e) => {
      e.stopPropagation();
      triggerSupporterPrompt();
    });

    document.getElementById('btnSupporterCloseBubble').addEventListener('click', (e) => {
      e.stopPropagation();
      supporterBubble.classList.add('hidden');
    });

    document.getElementById('btnSupporterConfig').addEventListener('click', (e) => {
      e.stopPropagation();
      supporterPicker.classList.toggle('hidden');
      if (!supporterPicker.classList.contains('hidden')) {
        geminiApiKeyInput.value = localStorage.getItem('katachi_gemini_api_key') || '';
      }
    });

    document.getElementById('btnSaveApiKey').addEventListener('click', () => {
      const val = geminiApiKeyInput.value.trim();
      if (val) {
        localStorage.setItem('katachi_gemini_api_key', val);
        showToast('AI連携モード（Gemini）を有効にしました');
      } else {
        localStorage.removeItem('katachi_gemini_api_key');
        showToast('通常モード（API不要）に戻しました');
      }
      renderSupporterUI();
      supporterPicker.classList.add('hidden');
    });

    document.getElementById('btnClearApiKey').addEventListener('click', () => {
      localStorage.removeItem('katachi_gemini_api_key');
      geminiApiKeyInput.value = '';
      renderSupporterUI();
      showToast('AI連携を解除しました');
    });

    window.addEventListener('resize', () => {
      updateLostGuard();
      renderMinimap();
    });

    // Export / More Menu
    document.getElementById('btnExportPng').addEventListener('click', exportBoardAsPng);
    document.getElementById('btnMenuMore').addEventListener('click', (e) => {
      e.stopPropagation();
      moreMenu.classList.toggle('hidden');
    });
    document.getElementById('btnLoadSample').addEventListener('click', () => {
      moreMenu.classList.add('hidden');
      loadSampleBoard();
    });
    document.getElementById('btnEmptySample').addEventListener('click', loadSampleBoard);
    document.getElementById('btnExportJson').addEventListener('click', () => {
      moreMenu.classList.add('hidden');
      exportJson();
    });
    document.getElementById('btnImportJson').addEventListener('click', () => {
      moreMenu.classList.add('hidden');
      jsonFileInput.click();
    });
    jsonFileInput.addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (f) importJsonFile(f);
      jsonFileInput.value = '';
    });
    document.getElementById('btnClearBoard').addEventListener('click', () => {
      moreMenu.classList.add('hidden');
      if (state.items.length === 0) return;
      if (!confirm('ボードの内容をすべて消して、まっさらにしますか？（元に戻すで復活できます）')) return;
      pushUndo();
      state.items = [];
      selectedId = null;
      renderAll();
      scheduleSave();
      showToast('まっさらにしました');
    });

    // Context Duplicate & Delete
    document.getElementById('btnCtxDuplicate').addEventListener('click', () => {
      const orig = state.items.find(i => i.id === selectedId);
      if (!orig) return;
      pushUndo();
      const copy = JSON.parse(JSON.stringify(orig));
      copy.id = uid(copy.type);
      copy.x += 36;
      copy.y += 36;
      if (copy.type === 'bubble') copy.parentId = null;
      state.items.push(copy);
      selectedId = copy.id;
      renderAll();
      scheduleSave();
    });

    document.getElementById('btnCtxDelete').addEventListener('click', () => {
      if (!selectedId) return;
      pushUndo();
      state.items = state.items.filter(i => i.id !== selectedId && i.parentId !== selectedId);
      selectedId = null;
      renderAll();
      scheduleSave();
    });

    // Gentle Nudge
    document.getElementById('btnNudgeJelly').addEventListener('click', () => {
      state.nudgeDismissed = true;
      addTool('jellyfish');
    });
    document.getElementById('btnNudgeClose').addEventListener('click', () => {
      state.nudgeDismissed = true;
      nudgePill.classList.add('hidden');
      scheduleSave();
    });

    // Drag & Drop image files directly onto viewport + Clipboard image paste
    viewport.addEventListener('dragover', (e) => e.preventDefault());
    viewport.addEventListener('drop', (e) => {
      e.preventDefault();
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file && file.type.startsWith('image/')) {
        const rect = viewport.getBoundingClientRect();
        const wx = (e.clientX - rect.left - state.panX) / state.zoom;
        const wy = (e.clientY - rect.top - state.panY) / state.zoom;
        addImageFromFile(file, { x: wx, y: wy });
      }
    });

    window.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const it of items) {
        if (it.type.startsWith('image/')) {
          const file = it.getAsFile();
          if (file) addImageFromFile(file);
          break;
        }
      }
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      const editing = e.target.matches('input, textarea');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !editing) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !editing) {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !editing && selectedId) {
        e.preventDefault();
        pushUndo();
        state.items = state.items.filter(i => i.id !== selectedId && i.parentId !== selectedId);
        selectedId = null;
        renderAll();
        scheduleSave();
      }
    });
  }

  // ==================== INIT ====================
  async function init() {
    setupViewportPanZoom();
    setupMinimapInteraction();
    bindEvents();

    const loaded = await loadBoardFromStorage();
    boardTitleInput.value = state.title;
    if (typeof state.supporterEnabled !== 'boolean') state.supporterEnabled = true;
    if (!state.supporterChar) state.supporterChar = 'owl';

    if (!loaded) {
      const rect = viewport.getBoundingClientRect();
      state.panX = rect.width / 2 - 2000;
      state.panY = rect.height / 2 - 1500;
      state.zoom = 1;
    }

    renderSupporterUI();
    applyWorldTransform();
    renderAll();
    updateHistoryButtons();
  }

  init();
})();
