// ===== User Color =====
const USER_COLORS = ['#3b82f6','#6366f1','#8b5cf6','#ec4899','#f59e0b','#10b981','#06b6d4','#f97316'];
function getUserColor(userName) {
  let hash = 0;
  for (let i = 0; i < userName.length; i++) {
    hash = userName.charCodeAt(i) + ((hash << 5) - hash);
  }
  return USER_COLORS[Math.abs(hash) % USER_COLORS.length];
}

// ===== Sample Data Generator =====
function generateSampleData(dateStr) {
  const terminals = [];
  const users = ['田中', '佐藤', '鈴木', '高橋', '伊藤', '渡辺', '山本', '中村', '小林', '加藤',
                 '吉田', '山田', '佐々木', '松本', '井上', '木村', '林', '斎藤', '清水', '山口'];
  const groups = ['1F 受付', '2F 営業', '3F 開発', '4F 総務'];

  for (let i = 1; i <= 40; i++) {
    const name = `端末-${String(i).padStart(3, '0')}`;
    const group = groups[Math.floor((i - 1) / 10)];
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

      const user = users[Math.floor(Math.random() * users.length)];
      slots.push({
        start: `${String(startH).padStart(2,'0')}:${String(startM).padStart(2,'0')}`,
        end:   `${String(endH).padStart(2,'0')}:${String(endM).padStart(2,'0')}`,
        user,
        color: getUserColor(user),
      });
    }
    slots.sort((a, b) => a.start.localeCompare(b.start));
    terminals.push({ name, group, slots });
  }
  return terminals;
}

// ===== Globals =====
let allTerminals = [];
let filteredTerminals = [];

let hourH = 60; // px per hour — dynamically calculated
const HEADER_H = 44;

function calcHourHeight() {
  const main = document.getElementById('main');
  const available = main.clientHeight - HEADER_H;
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

// ===== Init =====
function init() {
  const today = new Date().toISOString().slice(0, 10);
  datePicker.value = today;

  calcHourHeight();
  buildGutter();
  loadData(today);

  datePicker.addEventListener('change', () => loadData(datePicker.value));
  document.getElementById('prev-day').addEventListener('click', () => {
    const d = new Date(datePicker.value);
    d.setDate(d.getDate() - 1);
    datePicker.value = d.toISOString().slice(0, 10);
    loadData(datePicker.value);
  });
  document.getElementById('next-day').addEventListener('click', () => {
    const d = new Date(datePicker.value);
    d.setDate(d.getDate() + 1);
    datePicker.value = d.toISOString().slice(0, 10);
    loadData(datePicker.value);
  });
  searchInput.addEventListener('input', applyFilter);

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        { const d = new Date(datePicker.value); d.setDate(d.getDate() - 1);
          datePicker.value = d.toISOString().slice(0, 10); loadData(datePicker.value); }
        break;
      case 'ArrowRight':
        e.preventDefault();
        { const d = new Date(datePicker.value); d.setDate(d.getDate() + 1);
          datePicker.value = d.toISOString().slice(0, 10); loadData(datePicker.value); }
        break;
      case 'Home':
        e.preventDefault(); columnsWrapper.scrollLeft = 0; break;
      case 'End':
        e.preventDefault(); columnsWrapper.scrollLeft = columnsWrapper.scrollWidth; break;
    }
  });

  // Scroll indicator
  columnsWrapper.addEventListener('scroll', updateScrollIndicator, { passive: true });

  // Dark mode toggle
  const themeToggle = document.getElementById('theme-toggle');
  themeToggle.addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? '' : 'dark');
    themeToggle.textContent = isDark ? 'ダークモード' : 'ライトモード';
  });

  window.addEventListener('resize', () => {
    calcHourHeight();
    buildGutter();
    render();
  });

  // Tooltip handlers (delegated)
  columnsScroll.addEventListener('mouseover', onBlockHover);
  columnsScroll.addEventListener('mousemove', onBlockMove);
  columnsScroll.addEventListener('mouseout',  onBlockOut);

  // Update "now" line every minute
  updateNowLines();
  setInterval(updateNowLines, 60_000);
}

// ===== Gutter (hour labels) =====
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
  filteredTerminals = q
    ? allTerminals.filter(t => t.name.toLowerCase().includes(q))
    : allTerminals;
  render();
}

function render() {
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

  // Calculate usage rate
  const totalMin = terminal.slots.reduce((sum, s) => {
    const [sh,sm] = s.start.split(':').map(Number);
    const [eh,em] = s.end.split(':').map(Number);
    return sum + (eh*60+em) - (sh*60+sm);
  }, 0);
  const rate = Math.round(totalMin / 1440 * 100);

  // Header
  const header = document.createElement('div');
  header.className = 'col-header';
  if (rate >= 70) {
    header.style.background = 'rgba(239,68,68,0.1)';
  } else if (rate >= 40) {
    header.style.background = 'rgba(245,158,11,0.1)';
  } else {
    header.style.background = 'rgba(16,185,129,0.1)';
  }

  const nameDiv = document.createElement('div');
  nameDiv.className = 'col-header-name';
  nameDiv.textContent = terminal.name;
  header.appendChild(nameDiv);

  const rateDiv = document.createElement('div');
  rateDiv.className = 'col-header-rate';
  rateDiv.textContent = `稼働率: ${rate}%`;
  header.appendChild(rateDiv);

  header.addEventListener('click', () => showDetail(terminal));
  col.appendChild(header);

  // Body wrapper
  const bodyWrap = document.createElement('div');
  bodyWrap.className = 'col-body-wrap';

  const body = document.createElement('div');
  body.className = 'col-body';

  // Hour grid lines
  for (let h = 0; h <= 24; h++) {
    const line = document.createElement('div');
    line.className = 'hour-line';
    line.style.top = `${h * hourH}px`;
    body.appendChild(line);
  }

  // Usage blocks
  for (const slot of terminal.slots) {
    body.appendChild(buildBlock(slot));
  }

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

  // Show text only if block is tall enough
  if (heightPx >= 20) {
    const timeEl = document.createElement('div');
    timeEl.className = 'block-time';
    timeEl.textContent = `${slot.start} - ${slot.end}`;
    block.appendChild(timeEl);
  }
  if (heightPx >= 34) {
    const userEl = document.createElement('div');
    userEl.className = 'block-user';
    userEl.textContent = slot.user;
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
  html += `<div style="font-size:11px;margin-bottom:8px;color:#94a3b8;">稼働率: ${rate}% (${Math.floor(totalMin/60)}h${totalMin%60}m)</div>`;

  if (terminal.slots.length === 0) {
    html += '<div style="font-size:11px;color:#64748b;">使用予定なし</div>';
  } else {
    for (const s of terminal.slots) {
      html += `<div class="detail-slot"><span class="slot-time">${s.start} 〜 ${s.end}</span><br><span class="slot-user">${s.user}</span></div>`;
    }
  }
  content.innerHTML = html;
}

// ===== Now Line =====
function updateNowLines() {
  // Remove old
  columnsScroll.querySelectorAll('.now-line').forEach(el => el.remove());

  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const topPx = (mins / 60) * hourH;

  for (const body of columnsScroll.querySelectorAll('.col-body')) {
    const line = document.createElement('div');
    line.className = 'now-line';
    line.style.top = `${topPx}px`;
    body.appendChild(line);
  }
}

// ===== Tooltip =====
function onBlockHover(e) {
  const block = e.target.closest('.usage-block');
  if (!block) return;
  tooltip.innerHTML = `<strong>${block.dataset.user}</strong><br>${block.dataset.start} 〜 ${block.dataset.end}`;
  tooltip.style.display = 'block';
}
function onBlockMove(e) {
  if (tooltip.style.display === 'block') {
    tooltip.style.left = `${e.clientX + 12}px`;
    tooltip.style.top  = `${e.clientY + 12}px`;
  }
}
function onBlockOut(e) {
  const block = e.target.closest('.usage-block');
  if (!block) return;
  tooltip.style.display = 'none';
}

// ===== Start =====
init();
