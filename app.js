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

// ===== Sample Data Generator =====
function generateSampleData(dateStr) {
  const terminals = [];
  let globalIdx = 0;

  for (const site of SITES) {
    for (let i = 1; i <= site.count; i++) {
      globalIdx++;
      const name = `${site.name}-${String(i).padStart(2,'0')}`;
      const slots = [];
      const slotCount = 1 + Math.floor(Math.random() * 5);
      const occupied = [];

      for (let s = 0; s < slotCount; s++) {
        const startH = Math.floor(Math.random() * 22);
        const startM = Math.floor(Math.random() * 4) * 15;
        const durMin = 30 + Math.floor(Math.random() * 180);
        const endH = Math.min(23, startH + Math.floor((startM + durMin) / 60));
        const endM = (startM + durMin) % 60;

        const startTotal = startH * 60 + startM;
        const endTotal = endH * 60 + endM;
        if (endTotal <= startTotal) continue;
        const overlaps = occupied.some(([a, b]) => startTotal < b && endTotal > a);
        if (overlaps) continue;
        occupied.push([startTotal, endTotal]);

        const user = USERS[Math.floor(Math.random() * USERS.length)];
        const dest = ALL_DESTS[Math.floor(Math.random() * ALL_DESTS.length)];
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

function calcHourHeight() {
  const main = document.getElementById('main');
  const available = main.clientHeight - HEADER_H - 64 - 28;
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
  document.getElementById('prev-day').addEventListener('click', () => {
    const d = new Date(datePicker.value); d.setDate(d.getDate() - 1);
    datePicker.value = d.toISOString().slice(0, 10); transitionAndLoad(datePicker.value);
  });
  document.getElementById('next-day').addEventListener('click', () => {
    const d = new Date(datePicker.value); d.setDate(d.getDate() + 1);
    datePicker.value = d.toISOString().slice(0, 10); transitionAndLoad(datePicker.value);
  });
  searchInput.addEventListener('input', applyFilter);

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    switch (e.key) {
      case 'ArrowLeft': e.preventDefault();
        { const d = new Date(datePicker.value); d.setDate(d.getDate() - 1);
          datePicker.value = d.toISOString().slice(0, 10); transitionAndLoad(datePicker.value); } break;
      case 'ArrowRight': e.preventDefault();
        { const d = new Date(datePicker.value); d.setDate(d.getDate() + 1);
          datePicker.value = d.toISOString().slice(0, 10); transitionAndLoad(datePicker.value); } break;
      case 'Home': e.preventDefault(); columnsWrapper.scrollLeft = 0; break;
      case 'End':  e.preventDefault(); columnsWrapper.scrollLeft = columnsWrapper.scrollWidth; break;
    }
  });

  columnsWrapper.addEventListener('scroll', () => {
    updateScrollIndicator();
    updateMinimapViewport();
  }, { passive: true });

  const themeToggle = document.getElementById('theme-toggle');
  themeToggle.addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? '' : 'dark');
    themeToggle.textContent = isDark ? 'ダークモード' : 'ライトモード';
    renderMinimap();
  });

  window.addEventListener('resize', () => { calcHourHeight(); buildGutter(); render(); });

  columnsScroll.addEventListener('mouseover', onBlockHover);
  columnsScroll.addEventListener('mousemove', onBlockMove);
  columnsScroll.addEventListener('mouseout',  onBlockOut);

  updateNowLines();
  setInterval(updateNowLines, 60_000);
}

function transitionAndLoad(dateStr) {
  columnsWrapper.classList.add('fade-out');
  setTimeout(() => { loadData(dateStr); columnsWrapper.classList.remove('fade-out'); }, 200);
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
function loadData(dateStr) { allTerminals = generateSampleData(dateStr); applyFilter(); }
function applyFilter() {
  const q = searchInput.value.trim().toLowerCase();
  filteredTerminals = q ? allTerminals.filter(t => t.name.toLowerCase().includes(q)) : allTerminals;
  render();
}

function render() {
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

  const totalMin = terminal.slots.reduce((sum, s) => {
    const [sh,sm] = s.start.split(':').map(Number);
    const [eh,em] = s.end.split(':').map(Number);
    return sum + (eh*60+em) - (sh*60+sm);
  }, 0);
  const rate = Math.round(totalMin / 1440 * 100);

  const header = document.createElement('div');
  header.className = 'col-header';
  // Subtle utilization indicator via border-top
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
    block.style.background = '#6366f1'; // accent for active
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

// ===== Detail Panel =====
function showDetail(terminal) {
  const panel = document.getElementById('detail-panel');
  const content = document.getElementById('detail-content');
  panel.style.display = '';
  const totalMin = terminal.slots.reduce((sum, s) => {
    const [sh,sm] = s.start.split(':').map(Number);
    const [eh,em] = s.end.split(':').map(Number);
    return sum + (eh*60+em) - (sh*60+sm);
  }, 0);
  const rate = Math.round(totalMin / 1440 * 100);
  let html = `<div class="detail-name">${terminal.name}</div>`;
  html += `<div style="font-size:10px;margin-bottom:8px;color:#71717a;">${rate}% (${Math.floor(totalMin/60)}h${totalMin%60}m)</div>`;
  if (terminal.slots.length === 0) {
    html += '<div style="font-size:11px;color:#52525b;">使用予定なし</div>';
  } else {
    for (const s of terminal.slots) {
      html += `<div class="detail-slot"><span class="slot-time">${s.start}\u301C${s.end}</span> <span class="slot-user">${s.user} \u2192 ${shortDest(s.dest)}</span></div>`;
    }
  }
  content.innerHTML = html;
}

// ===== Now Line =====
function updateNowLines() {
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
  let minimap = document.querySelector('.minimap');
  if (!minimap) {
    minimap = document.createElement('div');
    minimap.className = 'minimap';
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
  const terminals = allTerminals;
  if (terminals.length === 0) { panel.innerHTML = ''; return; }

  const hourlyUsage = new Array(24).fill(0);
  const siteUsage = {};
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  for (const t of terminals) {
    if (!siteUsage[t.group]) siteUsage[t.group] = { totalMin: 0, count: 0, activeNow: 0, terminals: [] };
    siteUsage[t.group].count++;
    let termMin = 0;
    let isActiveNow = false;
    for (const s of t.slots) {
      const [sh, sm] = s.start.split(':').map(Number);
      const [eh, em] = s.end.split(':').map(Number);
      const sMin = sh * 60 + sm, eMin = eh * 60 + em;
      termMin += eMin - sMin;
      for (let h = sh; h <= Math.min(eh, 23); h++) hourlyUsage[h]++;
      if (nowMin >= sMin && nowMin <= eMin) isActiveNow = true;
    }
    if (isActiveNow) siteUsage[t.group].activeNow++;
    siteUsage[t.group].totalMin += termMin;
    siteUsage[t.group].terminals.push({ name: t.name, rate: Math.round(termMin / 1440 * 100) });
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

  // 2. Site utilization
  html += `<div class="insight-card"><div class="insight-title">拠点別稼働率</div>`;
  const sites = Object.entries(siteUsage);
  let maxRate = 0;
  for (const [, d] of sites) { const r = d.totalMin / (d.count * 1440) * 100; if (r > maxRate) maxRate = r; }
  for (const [name, d] of sites) {
    const r = Math.round(d.totalMin / (d.count * 1440) * 100);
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

  for (const t of allTerminals) {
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

  const total = allTerminals.length;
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

// ===== Prediction Engine =====
let predictionEnabled = false;
function initPredictionToggle() {
  const btn = document.getElementById('predict-toggle');
  btn.addEventListener('click', () => {
    predictionEnabled = !predictionEnabled;
    btn.textContent = predictionEnabled ? '予測 ON' : '予測 OFF';
    btn.style.background = predictionEnabled ? '#6366f1' : '';
    btn.style.borderColor = predictionEnabled ? '#6366f1' : '';
    predictionEnabled ? renderGhostBlocks() : clearGhostBlocks();
  });
}

function renderGhostBlocks() {
  clearGhostBlocks();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const futureStart = nowMin + 15;

  for (const t of allTerminals) {
    const col = columnsScroll.querySelector(`[data-terminal-name="${t.name}"]`);
    if (!col) continue;
    const body = col.querySelector('.col-body');
    if (!body) continue;

    const occupied = t.slots.map(s => {
      const [sh,sm] = s.start.split(':').map(Number);
      const [eh,em] = s.end.split(':').map(Number);
      return [sh*60+sm, eh*60+em];
    });

    const idx = parseInt(t.name.replace(/\D+/g,'')) || 1;
    const seed = idx * 7 + 3;
    const pCount = (seed % 3) + 1;

    for (let p = 0; p < pCount; p++) {
      const pStartH = Math.floor(futureStart / 60) + ((seed + p * 37) % 5);
      if (pStartH > 22) continue;
      const pStart = pStartH * 60 + ((seed + p * 13) % 4) * 15;
      const pEnd = Math.min(pStart + 30 + ((seed + p * 17) % 120), 23 * 60 + 59);
      if (pStart < futureStart || pEnd <= pStart) continue;
      if (occupied.some(([a,b]) => pStart < b && pEnd > a)) continue;

      const conf = 0.3 + ((seed + p * 23) % 50) / 100;
      const dest = ALL_DESTS[(seed + p * 11) % 100];
      const topPx = (pStart / 60) * hourH;
      const hPx = ((pEnd - pStart) / 60) * hourH;

      const ghost = document.createElement('div');
      ghost.className = 'ghost-block';
      ghost.style.top = `${topPx}px`;
      ghost.style.height = `${Math.max(hPx, 4)}px`;
      ghost.style.background = `rgba(99,102,241,${conf * 0.15})`;
      ghost.style.setProperty('--ghost-opacity', String(conf * 0.4));

      if (hPx >= 16) {
        const lbl = document.createElement('div');
        lbl.className = 'ghost-label';
        lbl.textContent = `${shortDest(dest)} (予測)`;
        ghost.appendChild(lbl);
      }
      if (hPx >= 28) {
        const c = document.createElement('div');
        c.className = 'ghost-confidence';
        c.textContent = `${Math.round(conf * 100)}%`;
        ghost.appendChild(c);
      }
      body.appendChild(ghost);
    }
  }
}

function clearGhostBlocks() { columnsScroll.querySelectorAll('.ghost-block').forEach(el => el.remove()); }

// ===== Proactive Suggestions =====
const suggestionsContainer = document.createElement('div');
suggestionsContainer.className = 'suggestions-container';
document.body.appendChild(suggestionsContainer);

function renderSuggestions() {
  const suggestions = [];
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  // Congestion forecast
  const futureH = Math.floor(nowMin / 60) + 2;
  if (futureH <= 22) {
    const siteFuture = {};
    for (const t of allTerminals) {
      if (!siteFuture[t.group]) siteFuture[t.group] = { a: 0, t: 0 };
      siteFuture[t.group].t++;
      if (t.slots.some(s => {
        const [sh,sm] = s.start.split(':').map(Number);
        const [eh,em] = s.end.split(':').map(Number);
        return futureH*60 >= sh*60+sm && futureH*60 <= eh*60+em;
      })) siteFuture[t.group].a++;
    }
    let busySite = null, busyRate = 0, freeSite = null, freeRate = 1;
    for (const [n, d] of Object.entries(siteFuture)) {
      const r = d.a / d.t;
      if (r > busyRate) { busyRate = r; busySite = n; }
      if (r < freeRate) { freeRate = r; freeSite = n; }
    }
    if (busyRate >= 0.4 && freeSite && busyRate - freeRate > 0.2) {
      suggestions.push({
        type: 'warn', title: '混雑予測',
        body: `${futureH}:00頃 ${busySite}拠点が混雑見込み (${Math.round(busyRate*100)}%)。${freeSite}拠点に空きあり。`,
        action: { label: `${freeSite}を表示`, handler: () => scrollToGroup(freeSite) },
      });
    }
  }

  // Maintenance
  const rates = allTerminals.map(t => {
    const m = t.slots.reduce((s, sl) => {
      const [sh,sm] = sl.start.split(':').map(Number);
      const [eh,em] = sl.end.split(':').map(Number);
      return s + eh*60+em - sh*60-sm;
    }, 0);
    return { name: t.name, rate: m / 1440 };
  }).sort((a,b) => b.rate - a.rate);
  if (rates[0] && rates[0].rate >= 0.4) {
    suggestions.push({ type: 'info', title: 'メンテナンス推奨',
      body: `${rates[0].name} は本日 ${Math.round(rates[0].rate*100)}% 稼働。高負荷が続いています。` });
  }

  // Quiet period
  const ha = new Array(24).fill(0);
  for (const t of allTerminals) for (const s of t.slots) {
    const [sh] = s.start.split(':').map(Number);
    const [eh] = s.end.split(':').map(Number);
    for (let h = sh; h <= Math.min(eh, 23); h++) ha[h]++;
  }
  let qH = -1, qC = Infinity;
  for (let h = Math.floor(nowMin/60)+1; h < 22; h++) { if (ha[h] < qC) { qC = ha[h]; qH = h; } }
  if (qH > 0 && qC < allTerminals.length * 0.3) {
    suggestions.push({ type: 'good', title: '空き時間帯',
      body: `${qH}:00\u301C${qH+1}:00 が最も空いています (${qC}台のみ稼働)。` });
  }

  suggestionsContainer.innerHTML = '';
  suggestions.slice(0, 3).forEach((s, i) => {
    setTimeout(() => {
      const card = document.createElement('div');
      card.className = `suggestion-card suggestion-${s.type}`;
      let h = `<button class="suggestion-dismiss">&times;</button>`;
      h += `<div class="suggestion-title">${s.title}</div>`;
      h += `<div class="suggestion-body">${s.body}</div>`;
      if (s.action) h += `<button class="suggestion-action">${s.action.label}</button>`;
      card.innerHTML = h;
      card.querySelector('.suggestion-dismiss').addEventListener('click', () => {
        card.classList.add('suggestion-exit'); setTimeout(() => card.remove(), 300);
      });
      if (s.action) card.querySelector('.suggestion-action').addEventListener('click', () => {
        s.action.handler(); card.classList.add('suggestion-exit'); setTimeout(() => card.remove(), 300);
      });
      setTimeout(() => { if (card.parentNode) { card.classList.add('suggestion-exit'); setTimeout(() => card.remove(), 300); } }, 15000);
      suggestionsContainer.appendChild(card);
    }, i * 800);
  });
}

function scrollToGroup(name) {
  for (const sep of columnsScroll.querySelectorAll('.group-separator')) {
    if (sep.textContent === name) {
      columnsWrapper.scrollTo({ left: sep.offsetLeft - 20, behavior: 'smooth' });
      sep.style.background = '#6366f1'; sep.style.color = '#fff';
      setTimeout(() => { sep.style.background = ''; sep.style.color = ''; }, 1500);
      break;
    }
  }
}

// ===== Start =====
init();
initTimeRangeSelection();
initPredictionToggle();
setTimeout(renderSuggestions, 2000);
