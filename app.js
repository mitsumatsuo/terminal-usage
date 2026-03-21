// ===== Connection Destination Colors (muted, business-grade) =====
const DEST_COLORS = {
  A: '#475569', // slate
  B: '#374151', // gray
  C: '#3f3f46', // zinc
  D: '#44403c', // stone
};
function getDestColor(dest) {
  const cat = dest.charAt(0);
  return DEST_COLORS[cat] || '#475569';
}

// Generate 100 connection destinations: SV-A01..A25, B01..B25, C01..C25, D01..D25
const ALL_DESTS = [];
for (const cat of ['A','B','C','D']) {
  for (let i = 1; i <= 25; i++) {
    ALL_DESTS.push(`SV-${cat}${String(i).padStart(2,'0')}`);
  }
}
function shortDest(dest) { return dest.replace('SV-',''); }

// ===== Site (Branch) Config =====
const SITES = [
  { name: '松山', count: 20 },
  { name: '東京', count: 20 },
  { name: '大阪', count: 3 },
  { name: '札幌', count: 2 },
  { name: '新潟', count: 1 },
  { name: '京都', count: 2 },
  { name: '福岡', count: 3 },
  { name: '鹿児島', count: 1 },
  { name: '那覇', count: 2 },
];

const USERS = ['田中','佐藤','鈴木','高橋','伊藤','渡辺','山本','中村','小林','加藤',
               '吉田','山田','佐々木','松本','井上','木村','林','斎藤','清水','山口'];

// ===== Core Time (configurable) =====
let BIZ_START_H = 8, BIZ_START_M = 30;
let BIZ_END_H = 19, BIZ_END_M = 0;
function getBizMinutes() {
  return (BIZ_END_H * 60 + BIZ_END_M) - (BIZ_START_H * 60 + BIZ_START_M);
}
function calcBizMinutes(slots) {
  const bizStart = BIZ_START_H * 60 + BIZ_START_M;
  const bizEnd = BIZ_END_H * 60 + BIZ_END_M;
  return slots.reduce((sum, s) => {
    const [sh, sm] = s.start.split(':').map(Number);
    const [eh, em] = s.end.split(':').map(Number);
    const sMin = Math.max(sh * 60 + sm, bizStart);
    const eMin = Math.min(eh * 60 + em, bizEnd);
    return sum + Math.max(0, eMin - sMin);
  }, 0);
}
function bizTimeLabel() {
  return `${BIZ_START_H}:${String(BIZ_START_M).padStart(2,'0')}-${BIZ_END_H}:${String(BIZ_END_M).padStart(2,'0')}`;
}

// ===== Seeded PRNG =====
function seededRandom(seed) {
  let s = Math.abs(seed) || 1;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}
function dateToSeed(dateStr) {
  return parseInt(dateStr.replace(/-/g, ''), 10);
}

// ===== Sample Data Generator (deterministic per date) =====
function generateSampleData(dateStr) {
  const rng = seededRandom(dateToSeed(dateStr));
  const terminals = [];

  for (const site of SITES) {
    for (let i = 1; i <= site.count; i++) {
      const name = `${site.name}-${String(i).padStart(2,'0')}`;
      const slots = [];
      const slotCount = 1 + Math.floor(rng() * 5);
      const occupied = [];

      for (let s = 0; s < slotCount; s++) {
        const startH = Math.floor(rng() * 22);
        const startM = Math.floor(rng() * 4) * 15;
        const durMin = 30 + Math.floor(rng() * 180);
        const endH = Math.min(23, startH + Math.floor((startM + durMin) / 60));
        const endM = (startM + durMin) % 60;

        const startTotal = startH * 60 + startM;
        const endTotal = endH * 60 + endM;
        if (endTotal <= startTotal) continue;
        const overlaps = occupied.some(([a, b]) => startTotal < b && endTotal > a);
        if (overlaps) continue;
        occupied.push([startTotal, endTotal]);

        const user = USERS[Math.floor(rng() * USERS.length)];
        const dest = ALL_DESTS[Math.floor(rng() * ALL_DESTS.length)];
        slots.push({
          start: `${String(startH).padStart(2,'0')}:${String(startM).padStart(2,'0')}`,
          end:   `${String(endH).padStart(2,'0')}:${String(endM).padStart(2,'0')}`,
          user,
          dest,
          color: getDestColor(shortDest(dest)),
        });
      }
      slots.sort((a, b) => a.start.localeCompare(b.start));
      terminals.push({ name, group: site.name, slots });
    }
  }
  return terminals;
}

// ===== Globals =====
let allTerminals = [];
let filteredTerminals = [];
let hourH = 60;
const HEADER_H = 44;
let blockCounter = 0;
let viewMode = 'day'; // 'day' | 'week' | 'month'
let enabledSites = new Set(SITES.map(s => s.name));

function calcHourHeight() {
  const main = document.getElementById('main');
  const mm = document.querySelector('.minimap');
  const si = document.getElementById('scroll-indicator');
  const mmH = (mm && !mm.classList.contains('hidden')) ? 64 : 0;
  const siH = (si && !si.classList.contains('hidden')) ? 28 : 0;
  const available = main.clientHeight - HEADER_H - mmH - siH;
  hourH = available / 24;
  document.documentElement.style.setProperty('--hour-h', hourH + 'px');
}

// ===== DOM refs =====
const datePicker     = document.getElementById('date-picker');
const searchInput    = document.getElementById('search-input');
const timeGutter     = document.getElementById('time-gutter');
const columnsScroll  = document.getElementById('columns-scroll');
const columnsWrapper = document.getElementById('columns-wrapper');

// ===== Tooltip =====
const tooltip = document.createElement('div');
tooltip.className = 'usage-tooltip';
document.body.appendChild(tooltip);

const minimapTooltip = document.createElement('div');
minimapTooltip.className = 'minimap-tooltip';
document.body.appendChild(minimapTooltip);

// ===== Init =====
function init() {
  const today = new Date().toISOString().slice(0, 10);
  datePicker.value = today;

  calcHourHeight();
  buildGutter();
  loadData(today);

  datePicker.addEventListener('change', () => transitionAndLoad(datePicker.value));
  document.getElementById('prev-day').addEventListener('click', () => navigatePrev());
  document.getElementById('next-day').addEventListener('click', () => navigateNext());
  searchInput.addEventListener('input', applyFilter);

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    switch (e.key) {
      case 'ArrowLeft': e.preventDefault(); navigatePrev(); break;
      case 'ArrowRight': e.preventDefault(); navigateNext(); break;
      case 'Home': e.preventDefault(); columnsWrapper.scrollLeft = 0; break;
      case 'End':  e.preventDefault(); columnsWrapper.scrollLeft = columnsWrapper.scrollWidth; break;
    }
  });

  columnsWrapper.addEventListener('scroll', () => {
    updateScrollIndicator();
    updateMinimapViewport();
  }, { passive: true });

  // Theme toggle
  const themeToggle = document.getElementById('theme-toggle');
  themeToggle.addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? '' : 'dark');
    themeToggle.textContent = isDark ? '\u2600' : '\u263E';
    renderMinimap();
  });

  // Sidebar collapse
  const sidebarToggle = document.getElementById('sidebar-toggle');
  sidebarToggle.addEventListener('click', () => {
    const app = document.getElementById('app');
    const collapsed = app.classList.toggle('sidebar-collapsed');
    sidebarToggle.textContent = collapsed ? '\u25B6' : '\u25C0';
    setTimeout(() => { calcHourHeight(); buildGutter(); renderCurrentView(); }, 260);
  });

  // Right panel close
  document.getElementById('right-panel-close').addEventListener('click', () => {
    document.getElementById('right-panel').classList.remove('open');
    setTimeout(() => { calcHourHeight(); renderCurrentView(); }, 310);
  });

  // Core time inputs
  document.getElementById('biz-start').addEventListener('change', (e) => {
    const [h, m] = e.target.value.split(':').map(Number);
    BIZ_START_H = h; BIZ_START_M = m;
    renderCurrentView();
  });
  document.getElementById('biz-end').addEventListener('change', (e) => {
    const [h, m] = e.target.value.split(':').map(Number);
    BIZ_END_H = h; BIZ_END_M = m;
    renderCurrentView();
  });

  // View mode selector
  initViewModeSelector();

  // Branch filter
  buildBranchFilter();

  // View options
  document.getElementById('show-minimap').addEventListener('change', (e) => {
    const mm = document.querySelector('.minimap');
    if (mm) mm.classList.toggle('hidden', !e.target.checked);
    calcHourHeight(); buildGutter(); renderCurrentView();
  });
  document.getElementById('show-scroll-indicator').addEventListener('change', (e) => {
    document.getElementById('scroll-indicator').classList.toggle('hidden', !e.target.checked);
    calcHourHeight(); buildGutter(); renderCurrentView();
  });

  window.addEventListener('resize', () => { calcHourHeight(); buildGutter(); renderCurrentView(); });

  columnsScroll.addEventListener('mouseover', onBlockHover);
  columnsScroll.addEventListener('mousemove', onBlockMove);
  columnsScroll.addEventListener('mouseout',  onBlockOut);

  updateNowLines();
  setInterval(updateNowLines, 60_000);
}

// ===== Navigation =====
function navigatePrev() {
  const d = new Date(datePicker.value);
  if (viewMode === 'month') d.setMonth(d.getMonth() - 1);
  else if (viewMode === 'week') d.setDate(d.getDate() - 7);
  else d.setDate(d.getDate() - 1);
  datePicker.value = d.toISOString().slice(0, 10);
  transitionAndLoad(datePicker.value);
}
function navigateNext() {
  const d = new Date(datePicker.value);
  if (viewMode === 'month') d.setMonth(d.getMonth() + 1);
  else if (viewMode === 'week') d.setDate(d.getDate() + 7);
  else d.setDate(d.getDate() + 1);
  datePicker.value = d.toISOString().slice(0, 10);
  transitionAndLoad(datePicker.value);
}

function transitionAndLoad(dateStr) {
  columnsWrapper.classList.add('fade-out');
  setTimeout(() => { loadData(dateStr); columnsWrapper.classList.remove('fade-out'); }, 200);
}

// ===== View Mode =====
function initViewModeSelector() {
  const btns = document.querySelectorAll('.view-mode-btn');
  btns.forEach(btn => {
    btn.addEventListener('click', () => {
      btns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      viewMode = btn.dataset.mode;
      renderCurrentView();
      updateDateRangeLabel();
    });
  });
}

function renderCurrentView() {
  if (viewMode === 'day') renderDayView();
  else if (viewMode === 'week') renderWeekView();
  else if (viewMode === 'month') renderMonthView();
  updateDateRangeLabel();
}

function updateDateRangeLabel() {
  const label = document.getElementById('date-range-label');
  const d = new Date(datePicker.value);
  if (viewMode === 'week') {
    const mon = getMonday(d);
    const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    label.textContent = `${fmtShortDate(mon)} 〜 ${fmtShortDate(sun)}`;
  } else if (viewMode === 'month') {
    label.textContent = `${d.getFullYear()}年${d.getMonth() + 1}月`;
  } else {
    label.textContent = '';
  }
}

function fmtShortDate(d) {
  return `${d.getMonth()+1}/${d.getDate()}`;
}

function getMonday(d) {
  const dt = new Date(d);
  const day = dt.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  return dt;
}

const DAY_NAMES = ['日','月','火','水','木','金','土'];

// ===== Branch Filter =====
function buildBranchFilter() {
  const container = document.getElementById('branch-filter');
  container.innerHTML = '';
  for (const site of SITES) {
    const label = document.createElement('label');
    label.className = 'branch-filter-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = true;
    cb.dataset.site = site.name;
    cb.addEventListener('change', () => {
      if (cb.checked) enabledSites.add(site.name);
      else enabledSites.delete(site.name);
      applyFilter();
    });
    label.appendChild(cb);
    label.appendChild(document.createTextNode(`${site.name} (${site.count})`));
    container.appendChild(label);
  }
}

// ===== Gutter =====
function buildGutter() {
  timeGutter.innerHTML = '';
  const inner = document.createElement('div');
  inner.className = 'gutter-inner';
  for (let h = 0; h <= 24; h++) {
    const lbl = document.createElement('div');
    lbl.className = 'gutter-label';
    lbl.style.top = `${h * hourH}px`;
    lbl.textContent = `${String(h).padStart(2, '0')}:00`;
    inner.appendChild(lbl);
  }
  timeGutter.appendChild(inner);
}

// ===== Load & Render =====
function loadData(dateStr) {
  allTerminals = generateSampleData(dateStr);
  applyFilter();
}

function applyFilter() {
  const q = searchInput.value.trim().toLowerCase();
  filteredTerminals = allTerminals.filter(t => {
    if (!enabledSites.has(t.group)) return false;
    if (q && !t.name.toLowerCase().includes(q)) return false;
    return true;
  });
  renderCurrentView();
}

// ===== Day View =====
function renderDayView() {
  // Show day-specific elements
  timeGutter.style.display = '';
  const mm = document.querySelector('.minimap');
  if (mm && document.getElementById('show-minimap').checked) mm.classList.remove('hidden');
  const si = document.getElementById('scroll-indicator');
  if (si && document.getElementById('show-scroll-indicator').checked) si.classList.remove('hidden');

  blockCounter = 0;
  columnsScroll.innerHTML = '';
  const fragment = document.createDocumentFragment();
  let currentGroup = null;
  for (const terminal of filteredTerminals) {
    if (terminal.group !== currentGroup) {
      currentGroup = terminal.group;
      const sep = document.createElement('div');
      sep.className = 'group-separator';
      sep.textContent = currentGroup;
      fragment.appendChild(sep);
    }
    fragment.appendChild(buildColumn(terminal));
  }
  columnsScroll.appendChild(fragment);
  updateNowLines();
  updateScrollIndicator();
  renderMinimap();
  computeInsights();
}

function updateScrollIndicator() {
  const indicator = document.getElementById('scroll-indicator');
  if (!indicator) return;
  const totalCols = filteredTerminals.length;
  const colW = 180;
  const visibleCols = Math.max(1, Math.floor(columnsWrapper.clientWidth / colW));
  const firstVisible = Math.floor(columnsWrapper.scrollLeft / colW) + 1;
  const lastVisible = Math.min(firstVisible + visibleCols - 1, totalCols);
  indicator.innerHTML = `<span class="scroll-pos">${firstVisible}\u301C${lastVisible}</span> / ${totalCols} 台`;
}

function buildColumn(terminal) {
  const col = document.createElement('div');
  col.className = 'terminal-col';
  col.dataset.terminalName = terminal.name;

  const bizMin = calcBizMinutes(terminal.slots);
  const rate = Math.round(bizMin / getBizMinutes() * 100);

  const header = document.createElement('div');
  header.className = 'col-header';
  if (rate >= 70) header.style.borderTop = '2px solid #3f3f46';
  else if (rate >= 40) header.style.borderTop = '2px solid #52525b';

  const nameDiv = document.createElement('div');
  nameDiv.className = 'col-header-name';
  nameDiv.textContent = terminal.name;
  header.appendChild(nameDiv);

  const rateDiv = document.createElement('div');
  rateDiv.className = 'col-header-rate';
  rateDiv.textContent = `${rate}%`;
  header.appendChild(rateDiv);

  header.addEventListener('click', () => showDetail(terminal));
  col.appendChild(header);

  const bodyWrap = document.createElement('div');
  bodyWrap.className = 'col-body-wrap';
  const body = document.createElement('div');
  body.className = 'col-body';

  for (let h = 0; h <= 24; h++) {
    const line = document.createElement('div');
    line.className = 'hour-line';
    line.style.top = `${h * hourH}px`;
    body.appendChild(line);
  }
  for (const slot of terminal.slots) body.appendChild(buildBlock(slot));

  bodyWrap.appendChild(body);
  col.appendChild(bodyWrap);
  return col;
}

function buildBlock(slot) {
  const [sh, sm] = slot.start.split(':').map(Number);
  const [eh, em] = slot.end.split(':').map(Number);
  const topPx    = (sh + sm / 60) * hourH;
  const heightPx = ((eh + em / 60) - (sh + sm / 60)) * hourH;

  const block = document.createElement('div');
  block.className = 'usage-block';
  block.style.top = `${topPx}px`;
  block.style.height = `${Math.max(heightPx, 4)}px`;
  block.style.background = slot.color;
  block.dataset.start = slot.start;
  block.dataset.end   = slot.end;
  block.dataset.user  = slot.user;
  block.dataset.dest  = slot.dest;

  block.style.animationDelay = `${blockCounter * 0.012}s`;
  blockCounter++;

  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (nowMin >= sh * 60 + sm && nowMin <= eh * 60 + em) {
    block.classList.add('session-active');
    block.style.background = '#6366f1';
  }

  if (heightPx >= 18) {
    const timeEl = document.createElement('div');
    timeEl.className = 'block-time';
    timeEl.textContent = `${slot.start} - ${slot.end}`;
    block.appendChild(timeEl);
  }
  if (heightPx >= 30) {
    const userEl = document.createElement('div');
    userEl.className = 'block-user';
    userEl.textContent = `${slot.user} \u2192 ${shortDest(slot.dest)}`;
    block.appendChild(userEl);
  }

  return block;
}

// ===== Detail Panel (Right Panel) =====
function showDetail(terminal) {
  const rightPanel = document.getElementById('right-panel');
  const content = document.getElementById('detail-content');
  rightPanel.classList.add('open');

  const bizMin = calcBizMinutes(terminal.slots);
  const rate = Math.round(bizMin / getBizMinutes() * 100);
  const totalMin = terminal.slots.reduce((sum, s) => {
    const [sh,sm] = s.start.split(':').map(Number);
    const [eh,em] = s.end.split(':').map(Number);
    return sum + (eh*60+em) - (sh*60+sm);
  }, 0);

  let html = `<div class="detail-name">${terminal.name}</div>`;
  html += `<div class="detail-rate">${rate}% (${bizTimeLabel()}基準) / 総${Math.floor(totalMin/60)}h${totalMin%60}m</div>`;
  if (terminal.slots.length === 0) {
    html += '<div style="font-size:11px;color:#52525b;">使用予定なし</div>';
  } else {
    for (const s of terminal.slots) {
      html += `<div class="detail-slot"><span class="slot-time">${s.start}\u301C${s.end}</span> <span class="slot-user">${s.user} \u2192 ${shortDest(s.dest)}</span></div>`;
    }
  }
  content.innerHTML = html;

  setTimeout(() => { calcHourHeight(); }, 310);
}

// ===== Now Line =====
function updateNowLines() {
  if (viewMode !== 'day') return;
  columnsScroll.querySelectorAll('.now-line').forEach(el => el.remove());
  const now = new Date();
  const topPx = ((now.getHours() * 60 + now.getMinutes()) / 60) * hourH;
  for (const body of columnsScroll.querySelectorAll('.col-body')) {
    const line = document.createElement('div');
    line.className = 'now-line';
    line.style.top = `${topPx}px`;
    body.appendChild(line);
  }
}

// ===== Tooltip & Cross-Highlight (by destination) =====
function onBlockHover(e) {
  const block = e.target.closest('.usage-block');
  if (!block) return;
  tooltip.innerHTML = `<strong>${block.dataset.user}</strong> | ${block.dataset.dest}<br>${block.dataset.start} \u301C ${block.dataset.end}`;
  tooltip.style.display = 'block';
  applyCrossHighlight(block.dataset.dest);
}
function onBlockMove(e) {
  if (tooltip.style.display === 'block') {
    tooltip.style.left = `${e.clientX + 12}px`;
    tooltip.style.top  = `${e.clientY + 12}px`;
  }
}
function onBlockOut(e) {
  if (!e.target.closest('.usage-block')) return;
  tooltip.style.display = 'none';
  clearCrossHighlight();
}

function applyCrossHighlight(dest) {
  const matchingCols = new Set();
  for (const b of columnsScroll.querySelectorAll('.usage-block')) {
    if (b.dataset.dest === dest) {
      b.classList.add('cross-glow'); b.classList.remove('cross-dim');
      matchingCols.add(b.closest('.terminal-col'));
    } else {
      b.classList.add('cross-dim'); b.classList.remove('cross-glow');
    }
  }
  for (const c of columnsScroll.querySelectorAll('.terminal-col')) {
    c.classList.toggle('cross-dimmed', !matchingCols.has(c));
  }
  for (const s of columnsScroll.querySelectorAll('.group-separator')) s.classList.add('cross-dimmed');
}

function clearCrossHighlight() {
  columnsScroll.querySelectorAll('.cross-glow,.cross-dim').forEach(el => el.classList.remove('cross-glow','cross-dim'));
  columnsScroll.querySelectorAll('.cross-dimmed').forEach(el => el.classList.remove('cross-dimmed'));
}

// ===== Minimap =====
function renderMinimap() {
  if (viewMode !== 'day') return;
  let minimap = document.querySelector('.minimap');
  if (!minimap) {
    minimap = document.createElement('div');
    minimap.className = 'minimap';
    if (!document.getElementById('show-minimap').checked) minimap.classList.add('hidden');
    const gutter = document.createElement('div');
    gutter.className = 'minimap-gutter';
    const label = document.createElement('span');
    label.className = 'minimap-label';
    label.textContent = 'MAP';
    gutter.appendChild(label);
    minimap.appendChild(gutter);
    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'minimap-canvas-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'minimap-canvas';
    canvasWrap.appendChild(canvas);
    const viewport = document.createElement('div');
    viewport.className = 'minimap-viewport';
    canvasWrap.appendChild(viewport);
    minimap.appendChild(canvasWrap);
    const main = document.getElementById('main');
    main.insertBefore(minimap, document.getElementById('timeline-container'));
    canvasWrap.addEventListener('click', onMinimapClick);
    canvasWrap.addEventListener('mousemove', onMinimapMouseMove);
    canvasWrap.addEventListener('mouseleave', () => { minimapTooltip.style.display = 'none'; });
  }
  drawMinimapCanvas();
  updateMinimapViewport();
}

function drawMinimapCanvas() {
  const canvas = document.querySelector('.minimap-canvas');
  if (!canvas) return;
  const wrap = canvas.parentElement;
  const dpr = window.devicePixelRatio || 1;
  const w = wrap.clientWidth, h = wrap.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  ctx.fillStyle = isDark ? '#111118' : '#fff';
  ctx.fillRect(0, 0, w, h);

  const tc = filteredTerminals.length;
  if (tc === 0) return;
  const colW = w / tc, pad = 2;

  ctx.strokeStyle = isDark ? '#1e1e2a' : '#e8e8ec';
  ctx.lineWidth = 0.5;
  for (const hr of [6, 12, 18]) {
    const y = (hr / 24) * (h - pad * 2) + pad;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }

  for (let i = 0; i < tc; i++) {
    const t = filteredTerminals[i], x = i * colW;
    ctx.fillStyle = isDark ? '#09090b' : '#f4f4f5';
    ctx.fillRect(x + 0.5, pad, colW - 1, h - pad * 2);
    for (const slot of t.slots) {
      const [sh, sm] = slot.start.split(':').map(Number);
      const [eh, em] = slot.end.split(':').map(Number);
      const y1 = ((sh * 60 + sm) / 1440) * (h - pad * 2) + pad;
      const y2 = ((eh * 60 + em) / 1440) * (h - pad * 2) + pad;
      ctx.fillStyle = slot.color;
      ctx.fillRect(x + 0.5, y1, colW - 1, Math.max(y2 - y1, 1));
    }
    if (i > 0 && filteredTerminals[i].group !== filteredTerminals[i - 1].group) {
      ctx.strokeStyle = isDark ? '#3f3f46' : '#a1a1aa';
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
  }
  const now = new Date();
  const nowY = ((now.getHours() * 60 + now.getMinutes()) / 1440) * (h - pad * 2) + pad;
  ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, nowY); ctx.lineTo(w, nowY); ctx.stroke();
}

function updateMinimapViewport() {
  const vp = document.querySelector('.minimap-viewport');
  const cw = document.querySelector('.minimap-canvas-wrap');
  if (!vp || !cw) return;
  const wW = cw.clientWidth, tsw = columnsScroll.scrollWidth;
  if (tsw <= 0) return;
  vp.style.left = `${(columnsWrapper.scrollLeft / tsw) * wW}px`;
  vp.style.width = `${Math.min(columnsWrapper.clientWidth / tsw, 1) * wW}px`;
}

function onMinimapClick(e) {
  const rect = e.currentTarget.getBoundingClientRect();
  const frac = (e.clientX - rect.left) / rect.width;
  const target = frac * columnsScroll.scrollWidth - columnsWrapper.clientWidth / 2;
  columnsWrapper.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
}

function onMinimapMouseMove(e) {
  const rect = e.currentTarget.getBoundingClientRect();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top;
  const tc = filteredTerminals.length;
  if (tc === 0) return;
  const idx = Math.min(Math.floor(mx / (rect.width / tc)), tc - 1);
  const hr = Math.floor((my / rect.height) * 24);
  const t = filteredTerminals[idx];
  if (!t) return;
  const minOfDay = (my / rect.height) * 1440;
  let info = '';
  for (const s of t.slots) {
    const [sh, sm] = s.start.split(':').map(Number);
    const [eh, em] = s.end.split(':').map(Number);
    if (minOfDay >= sh * 60 + sm && minOfDay <= eh * 60 + em) {
      info = `<br>${s.user} \u2192 ${shortDest(s.dest)}`;
      break;
    }
  }
  minimapTooltip.innerHTML = `<strong>${t.name}</strong> ${String(hr).padStart(2,'0')}:00${info}`;
  minimapTooltip.style.display = 'block';
  minimapTooltip.style.left = `${e.clientX + 12}px`;
  minimapTooltip.style.top = `${e.clientY + 12}px`;
}

// ===== Insights Engine =====
function computeInsights() {
  const panel = document.getElementById('insights-content');
  if (!panel) return;
  const terminals = filteredTerminals;
  if (terminals.length === 0) { panel.innerHTML = ''; return; }

  const hourlyUsage = new Array(24).fill(0);
  const siteUsage = {};
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  for (const t of terminals) {
    if (!siteUsage[t.group]) siteUsage[t.group] = { bizMin: 0, count: 0, activeNow: 0, terminals: [] };
    siteUsage[t.group].count++;
    let isActiveNow = false;
    for (const s of t.slots) {
      const [sh, sm] = s.start.split(':').map(Number);
      const [eh, em] = s.end.split(':').map(Number);
      const sMin = sh * 60 + sm, eMin = eh * 60 + em;
      for (let h = sh; h <= Math.min(eh, 23); h++) hourlyUsage[h]++;
      if (nowMin >= sMin && nowMin <= eMin) isActiveNow = true;
    }
    if (isActiveNow) siteUsage[t.group].activeNow++;
    const termBiz = calcBizMinutes(t.slots);
    siteUsage[t.group].bizMin += termBiz;
    siteUsage[t.group].terminals.push({ name: t.name, rate: Math.round(termBiz / getBizMinutes() * 100) });
  }

  let html = '';

  // 1. Hourly sparkline
  const maxH = Math.max(...hourlyUsage, 1);
  const peakHr = hourlyUsage.indexOf(maxH);
  html += `<div class="insight-card"><div class="insight-title">時間帯別稼働</div>`;
  html += `<div class="insight-body">ピーク <span class="insight-value">${peakHr}:00</span> (${maxH}台)</div>`;
  html += `<div class="insight-sparkline">`;
  for (let h = 0; h < 24; h++) {
    const pct = (hourlyUsage[h] / maxH) * 100;
    html += `<div class="spark-bar${h === peakHr ? ' spark-peak' : ''}" style="height:${Math.max(pct, 4)}%"></div>`;
  }
  html += `</div></div>`;

  // 2. Site utilization (business hours)
  html += `<div class="insight-card"><div class="insight-title">拠点別稼働率 (${bizTimeLabel()})</div>`;
  const sites = Object.entries(siteUsage);
  let maxRate = 0;
  for (const [, d] of sites) { const r = d.bizMin / (d.count * getBizMinutes()) * 100; if (r > maxRate) maxRate = r; }
  for (const [name, d] of sites) {
    const r = Math.round(d.bizMin / (d.count * getBizMinutes()) * 100);
    const bw = maxRate > 0 ? (r / maxRate * 100) : 0;
    html += `<div style="display:flex;align-items:center;gap:5px;margin-top:3px;">`;
    html += `<span style="width:40px;font-size:9px;text-align:right;color:#71717a;">${name}</span>`;
    html += `<div style="flex:1;height:6px;background:#18181b;border-radius:2px;overflow:hidden;">`;
    html += `<div style="height:100%;width:${bw}%;background:${r >= 50 ? '#fbbf24' : '#475569'};border-radius:2px;"></div>`;
    html += `</div><span style="font-size:9px;width:24px;color:${r >= 50 ? '#fbbf24' : '#a1a1aa'};font-weight:600;">${r}%</span></div>`;
  }
  html += `</div>`;

  // 3. Per-site terminal ranking (top terminal per site)
  html += `<div class="insight-card"><div class="insight-title">拠点別端末ランキング</div>`;
  for (const [name, d] of sites) {
    d.terminals.sort((a, b) => b.rate - a.rate);
    const top = d.terminals[0];
    if (top) {
      html += `<div style="display:flex;align-items:center;gap:5px;margin-top:2px;">`;
      html += `<span style="width:40px;font-size:9px;text-align:right;color:#71717a;">${name}</span>`;
      html += `<span style="font-size:10px;color:#d4d4d8;">${top.name}</span>`;
      html += `<span style="font-size:9px;color:#71717a;margin-left:auto;">${top.rate}%</span>`;
      html += `</div>`;
    }
  }
  html += `</div>`;

  // 4. Per-site current status
  html += `<div class="insight-card"><div class="insight-title">現在の状況 (拠点別)</div>`;
  for (const [name, d] of sites) {
    const free = d.count - d.activeNow;
    html += `<div style="display:flex;align-items:center;gap:5px;margin-top:2px;">`;
    html += `<span style="width:40px;font-size:9px;text-align:right;color:#71717a;">${name}</span>`;
    html += `<span style="font-size:10px;color:${d.activeNow > 0 ? '#fbbf24' : '#52525b'};">${d.activeNow}</span>`;
    html += `<span style="font-size:9px;color:#52525b;">/</span>`;
    html += `<span style="font-size:10px;color:#71717a;">${d.count}台</span>`;
    if (free > 0) html += `<span style="font-size:9px;color:#34d399;margin-left:auto;">空${free}</span>`;
    else html += `<span style="font-size:9px;color:#ef4444;margin-left:auto;">満</span>`;
    html += `</div>`;
  }
  html += `</div>`;

  panel.innerHTML = html;
}

// ===== Time Range Selection =====
let rangeState = { dragging: false, startY: 0, endY: 0 };
const rangePanel = document.createElement('div');
rangePanel.className = 'range-analysis-panel';
document.body.appendChild(rangePanel);

function initTimeRangeSelection() {
  const gutter = document.getElementById('time-gutter');
  gutter.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const rect = gutter.querySelector('.gutter-inner').getBoundingClientRect();
    rangeState = { dragging: true, startY: e.clientY - rect.top, endY: e.clientY - rect.top };
    clearRangeOverlays();
  });
  document.addEventListener('mousemove', (e) => {
    if (!rangeState.dragging) return;
    const rect = timeGutter.querySelector('.gutter-inner').getBoundingClientRect();
    rangeState.endY = Math.max(0, Math.min(e.clientY - rect.top, rect.height));
    drawRangeOverlays();
  });
  document.addEventListener('mouseup', () => {
    if (!rangeState.dragging) return;
    rangeState.dragging = false;
    const minY = Math.min(rangeState.startY, rangeState.endY);
    const maxY = Math.max(rangeState.startY, rangeState.endY);
    if (maxY - minY < hourH * 0.25) { clearRangeOverlays(); return; }
    showRangeAnalysis(minY, maxY);
  });
  document.addEventListener('click', (e) => {
    if (!rangePanel.contains(e.target) && !e.target.closest('#time-gutter')) {
      rangePanel.style.display = 'none'; clearRangeOverlays();
    }
  });
}

function drawRangeOverlays() {
  clearRangeOverlays();
  const minY = Math.min(rangeState.startY, rangeState.endY);
  const maxY = Math.max(rangeState.startY, rangeState.endY);
  for (const body of columnsScroll.querySelectorAll('.col-body')) {
    const ov = document.createElement('div');
    ov.className = 'time-range-overlay';
    ov.style.top = `${minY}px`; ov.style.height = `${maxY - minY}px`;
    body.appendChild(ov);
  }
  const gi = timeGutter.querySelector('.gutter-inner');
  if (gi) {
    const ov = document.createElement('div');
    ov.className = 'time-range-overlay';
    ov.style.cssText = `position:absolute;top:${minY}px;height:${maxY-minY}px;left:0;right:0;`;
    gi.appendChild(ov);
  }
}

function clearRangeOverlays() { document.querySelectorAll('.time-range-overlay').forEach(el => el.remove()); }

function showRangeAnalysis(minY, maxY) {
  const startMin = Math.round((minY / hourH) * 60);
  const endMin = Math.round((maxY / hourH) * 60);
  const fmt = (m) => `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
  const dur = endMin - startMin;

  let activeCount = 0;
  const siteStats = {};
  const usersInRange = {};

  for (const t of filteredTerminals) {
    if (!siteStats[t.group]) siteStats[t.group] = { active: 0, total: 0 };
    siteStats[t.group].total++;
    let active = false;
    for (const s of t.slots) {
      const [sh,sm] = s.start.split(':').map(Number);
      const [eh,em] = s.end.split(':').map(Number);
      if (sh*60+sm < endMin && eh*60+em > startMin) {
        active = true;
        usersInRange[s.user] = (usersInRange[s.user] || 0) + 1;
      }
    }
    if (active) { activeCount++; siteStats[t.group].active++; }
  }

  const total = filteredTerminals.length;
  const pct = Math.round(activeCount / total * 100);

  let html = `<div class="range-title">${fmt(startMin)} \u301C ${fmt(endMin)} <span style="font-size:10px;color:#71717a;font-weight:400;">(${Math.floor(dur/60)}h${dur%60}m)</span>`;
  html += `<button class="range-close">&times;</button></div>`;
  html += `<div class="range-stat"><span class="range-stat-label">稼働端末</span><span class="range-stat-value${pct>=70?' high':''}">${activeCount}/${total}台 (${pct}%)</span></div>`;

  html += `<div style="font-size:10px;font-weight:600;margin-top:8px;color:#71717a;text-transform:uppercase;letter-spacing:.04em;">拠点別</div>`;
  html += `<div class="range-floor-bars">`;
  for (const [name, d] of Object.entries(siteStats)) {
    const p = Math.round(d.active / d.total * 100);
    html += `<div class="range-floor-bar"><span class="floor-name">${name}</span>`;
    html += `<div class="floor-bar-bg"><div class="floor-bar-fill" style="width:${p}%"></div></div>`;
    html += `<span class="floor-pct">${p}%</span></div>`;
  }
  html += `</div>`;

  const sorted = Object.entries(usersInRange).sort((a,b) => b[1]-a[1]).slice(0,8);
  if (sorted.length) {
    html += `<div style="font-size:10px;font-weight:600;margin-top:8px;color:#71717a;">利用者</div><div class="range-users">`;
    for (const [u] of sorted) html += `<span class="range-user-tag">${u}</span>`;
    html += `</div>`;
  }

  rangePanel.innerHTML = html;
  rangePanel.style.display = 'block';
  const gr = timeGutter.getBoundingClientRect();
  rangePanel.style.left = `${gr.right + 8}px`;
  rangePanel.style.top = `${Math.max(8, Math.min(gr.top + minY, innerHeight - 320))}px`;
  rangePanel.querySelector('.range-close').addEventListener('click', () => {
    rangePanel.style.display = 'none'; clearRangeOverlays();
  });
}

// ===== Week View =====
function renderWeekView() {
  // Hide day-specific elements
  timeGutter.style.display = 'none';
  const mm = document.querySelector('.minimap');
  if (mm) mm.classList.add('hidden');
  const si = document.getElementById('scroll-indicator');
  if (si) si.classList.add('hidden');

  columnsScroll.innerHTML = '';
  const container = document.createElement('div');
  container.className = 'week-view';

  const monday = getMonday(new Date(datePicker.value));
  const today = new Date().toISOString().slice(0, 10);

  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + dayOffset);
    const dateStr = dt.toISOString().slice(0, 10);
    const dayData = generateSampleData(dateStr);

    // Compute site-level utilization
    const siteStats = {};
    let totalBiz = 0, totalCapacity = 0;
    for (const t of dayData) {
      if (!enabledSites.has(t.group)) continue;
      if (!siteStats[t.group]) siteStats[t.group] = { bizMin: 0, count: 0 };
      siteStats[t.group].count++;
      siteStats[t.group].bizMin += calcBizMinutes(t.slots);
      totalBiz += calcBizMinutes(t.slots);
      totalCapacity += getBizMinutes();
    }

    const col = document.createElement('div');
    col.className = 'week-day-col';
    if (dateStr === today) col.classList.add('is-today');

    // Header
    const header = document.createElement('div');
    header.className = 'week-day-header';
    const dayName = document.createElement('div');
    dayName.className = 'week-day-name';
    dayName.textContent = DAY_NAMES[dt.getDay()];
    header.appendChild(dayName);
    const dateLabel = document.createElement('div');
    dateLabel.textContent = `${dt.getMonth()+1}/${dt.getDate()}`;
    header.appendChild(dateLabel);
    col.appendChild(header);

    // Body
    const body = document.createElement('div');
    body.className = 'week-day-body';

    // Total rate
    const totalRate = totalCapacity > 0 ? Math.round(totalBiz / totalCapacity * 100) : 0;
    const totalEl = document.createElement('div');
    totalEl.className = 'week-total-rate';
    totalEl.style.color = totalRate >= 50 ? '#fbbf24' : '';
    totalEl.textContent = `${totalRate}%`;
    body.appendChild(totalEl);

    // Per-site bars
    for (const [name, d] of Object.entries(siteStats)) {
      const r = Math.round(d.bizMin / (d.count * getBizMinutes()) * 100);
      const row = document.createElement('div');
      row.className = 'week-site-row';
      row.innerHTML = `<span class="week-site-name">${name}</span>`
        + `<div class="week-site-bar-bg"><div class="week-site-bar-fill${r >= 50 ? ' high' : ''}" style="width:${r}%"></div></div>`
        + `<span class="week-site-pct">${r}%</span>`;
      body.appendChild(row);
    }

    col.appendChild(body);

    // Click to drill down
    col.addEventListener('click', () => {
      datePicker.value = dateStr;
      viewMode = 'day';
      document.querySelectorAll('.view-mode-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === 'day');
      });
      loadData(dateStr);
    });

    container.appendChild(col);
  }

  columnsScroll.appendChild(container);
  computeWeekInsights(monday);
}

function computeWeekInsights(monday) {
  const panel = document.getElementById('insights-content');
  if (!panel) return;

  let html = '';
  const dailyRates = [];

  for (let d = 0; d < 7; d++) {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + d);
    const dateStr = dt.toISOString().slice(0, 10);
    const dayData = generateSampleData(dateStr);
    let totalBiz = 0, totalCap = 0;
    for (const t of dayData) {
      if (!enabledSites.has(t.group)) continue;
      totalBiz += calcBizMinutes(t.slots);
      totalCap += getBizMinutes();
    }
    dailyRates.push({ day: DAY_NAMES[dt.getDay()], date: `${dt.getMonth()+1}/${dt.getDate()}`, rate: totalCap > 0 ? Math.round(totalBiz / totalCap * 100) : 0 });
  }

  // Weekly summary sparkline
  const maxRate = Math.max(...dailyRates.map(d => d.rate), 1);
  html += `<div class="insight-card"><div class="insight-title">週間稼働率推移</div>`;
  html += `<div class="insight-sparkline" style="height:28px;">`;
  for (const d of dailyRates) {
    const pct = (d.rate / maxRate) * 100;
    html += `<div class="spark-bar" style="height:${Math.max(pct, 4)}%" title="${d.day} ${d.date}: ${d.rate}%"></div>`;
  }
  html += `</div>`;
  html += `<div style="display:flex;justify-content:space-between;margin-top:2px;">`;
  for (const d of dailyRates) {
    html += `<span style="font-size:8px;color:#52525b;flex:1;text-align:center;">${d.day}</span>`;
  }
  html += `</div></div>`;

  // Average
  const avg = Math.round(dailyRates.reduce((s, d) => s + d.rate, 0) / 7);
  const peakDay = dailyRates.reduce((a, b) => a.rate > b.rate ? a : b);
  html += `<div class="insight-card"><div class="insight-title">週間サマリー</div>`;
  html += `<div class="insight-body">平均稼働率 <span class="insight-value">${avg}%</span></div>`;
  html += `<div class="insight-body">ピーク <span class="insight-value">${peakDay.day} ${peakDay.date}</span> (${peakDay.rate}%)</div>`;
  html += `</div>`;

  panel.innerHTML = html;
}

// ===== Month View =====
function renderMonthView() {
  // Hide day-specific elements
  timeGutter.style.display = 'none';
  const mm = document.querySelector('.minimap');
  if (mm) mm.classList.add('hidden');
  const si = document.getElementById('scroll-indicator');
  if (si) si.classList.add('hidden');

  columnsScroll.innerHTML = '';
  const container = document.createElement('div');
  container.className = 'month-view';

  const current = new Date(datePicker.value);
  const year = current.getFullYear();
  const month = current.getMonth();
  const today = new Date().toISOString().slice(0, 10);

  // Header row
  const headerRow = document.createElement('div');
  headerRow.className = 'month-header-row';
  for (const dn of DAY_NAMES) {
    const cell = document.createElement('div');
    cell.className = 'month-header-cell';
    cell.textContent = dn;
    headerRow.appendChild(cell);
  }
  container.appendChild(headerRow);

  // Grid
  const grid = document.createElement('div');
  grid.className = 'month-grid';

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDow = firstDay.getDay(); // 0=Sun

  // Fill leading empty cells
  for (let i = 0; i < startDow; i++) {
    const prevDate = new Date(year, month, -(startDow - 1 - i));
    grid.appendChild(createMonthCell(prevDate, today, true));
  }

  // Fill month days
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const dt = new Date(year, month, d);
    grid.appendChild(createMonthCell(dt, today, false));
  }

  // Fill trailing empty cells
  const endDow = lastDay.getDay();
  for (let i = 1; i <= 6 - endDow; i++) {
    const nextDate = new Date(year, month + 1, i);
    grid.appendChild(createMonthCell(nextDate, today, true));
  }

  container.appendChild(grid);
  columnsScroll.appendChild(container);
  computeMonthInsights(year, month);
}

function createMonthCell(dt, today, isOutside) {
  const dateStr = dt.toISOString().slice(0, 10);
  const cell = document.createElement('div');
  cell.className = 'month-cell';
  if (dateStr === today) cell.classList.add('is-today');
  if (isOutside) cell.classList.add('outside');

  const dayLabel = document.createElement('div');
  dayLabel.className = 'month-cell-day';
  dayLabel.textContent = dt.getDate();
  cell.appendChild(dayLabel);

  // Calculate utilization for this day
  const dayData = generateSampleData(dateStr);
  let totalBiz = 0, totalCap = 0;
  for (const t of dayData) {
    if (!enabledSites.has(t.group)) continue;
    totalBiz += calcBizMinutes(t.slots);
    totalCap += getBizMinutes();
  }
  const rate = totalCap > 0 ? Math.round(totalBiz / totalCap * 100) : 0;

  const rateLabel = document.createElement('div');
  rateLabel.className = 'month-cell-rate';
  rateLabel.textContent = `${rate}%`;
  // Color based on rate intensity
  if (rate >= 50) rateLabel.style.color = '#fbbf24';
  else if (rate >= 30) rateLabel.style.color = 'var(--accent-light)';
  else rateLabel.style.color = 'var(--text-secondary)';
  cell.appendChild(rateLabel);

  // Bar
  const bar = document.createElement('div');
  bar.className = 'month-cell-bar';
  const fill = document.createElement('div');
  fill.className = 'month-cell-bar-fill';
  fill.style.width = `${rate}%`;
  if (rate >= 50) fill.style.background = '#fbbf24';
  bar.appendChild(fill);
  cell.appendChild(bar);

  // Click to drill down
  cell.addEventListener('click', () => {
    datePicker.value = dateStr;
    viewMode = 'day';
    document.querySelectorAll('.view-mode-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.mode === 'day');
    });
    loadData(dateStr);
  });

  return cell;
}

function computeMonthInsights(year, month) {
  const panel = document.getElementById('insights-content');
  if (!panel) return;

  const lastDay = new Date(year, month + 1, 0).getDate();
  const dailyRates = [];

  for (let d = 1; d <= lastDay; d++) {
    const dt = new Date(year, month, d);
    const dateStr = dt.toISOString().slice(0, 10);
    const dayData = generateSampleData(dateStr);
    let totalBiz = 0, totalCap = 0;
    for (const t of dayData) {
      if (!enabledSites.has(t.group)) continue;
      totalBiz += calcBizMinutes(t.slots);
      totalCap += getBizMinutes();
    }
    dailyRates.push({ day: d, dow: DAY_NAMES[dt.getDay()], rate: totalCap > 0 ? Math.round(totalBiz / totalCap * 100) : 0 });
  }

  let html = '';

  // Monthly summary
  const avg = Math.round(dailyRates.reduce((s, d) => s + d.rate, 0) / lastDay);
  const peak = dailyRates.reduce((a, b) => a.rate > b.rate ? a : b);
  const low = dailyRates.reduce((a, b) => a.rate < b.rate ? a : b);

  html += `<div class="insight-card"><div class="insight-title">月間サマリー</div>`;
  html += `<div class="insight-body">平均稼働率 <span class="insight-value">${avg}%</span></div>`;
  html += `<div class="insight-body">最高 <span class="insight-value">${month+1}/${peak.day} (${peak.dow})</span> ${peak.rate}%</div>`;
  html += `<div class="insight-body">最低 <span class="insight-value">${month+1}/${low.day} (${low.dow})</span> ${low.rate}%</div>`;
  html += `</div>`;

  // Day-of-week averages
  const dowTotals = new Array(7).fill(0);
  const dowCounts = new Array(7).fill(0);
  for (let d = 0; d < lastDay; d++) {
    const dt = new Date(year, month, d + 1);
    const dow = dt.getDay();
    dowTotals[dow] += dailyRates[d].rate;
    dowCounts[dow]++;
  }
  html += `<div class="insight-card"><div class="insight-title">曜日別平均稼働率</div>`;
  const maxDow = Math.max(...dowTotals.map((t, i) => dowCounts[i] > 0 ? t / dowCounts[i] : 0), 1);
  html += `<div class="insight-sparkline" style="height:24px;">`;
  for (let i = 0; i < 7; i++) {
    const avg = dowCounts[i] > 0 ? Math.round(dowTotals[i] / dowCounts[i]) : 0;
    const pct = (avg / maxDow) * 100;
    html += `<div class="spark-bar" style="height:${Math.max(pct, 4)}%" title="${DAY_NAMES[i]}: ${avg}%"></div>`;
  }
  html += `</div>`;
  html += `<div style="display:flex;justify-content:space-between;margin-top:2px;">`;
  for (let i = 0; i < 7; i++) {
    html += `<span style="font-size:8px;color:#52525b;flex:1;text-align:center;">${DAY_NAMES[i]}</span>`;
  }
  html += `</div></div>`;

  panel.innerHTML = html;
}

// ===== Start =====
init();
initTimeRangeSelection();
