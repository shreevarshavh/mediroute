// ── State ─────────────────────────────────────────────────────────────────────
const S = {
  hospitals:    [],
  patient:      null,
  nearest:      null,
  trace:        [],
  route:        null,
  routing:      'idle',
  dispatches:   [],
  algoStep:     null,
  algoTimer:    null,
  ambulanceRaf: null,
};

const STEP_SEQ = ['sort','divide','conquer','strip','result'];
const H_COLORS = ['#3b82f6','#10b981','#f59e0b','#8b5cf6','#ec4899','#06b6d4','#84cc16','#f97316','#ef4444','#6366f1'];

const LAT_MIN = 12.840, LAT_MAX = 12.920;
const LNG_MIN = 74.820, LNG_MAX = 74.900;

// ── Boot ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  mapInit();
  await loadHospitals();
  await loadDispatches();
  renderHospitalTable();
  renderLog();
  renderStats();
  setStatus('ready', 'System Ready');
});

// ── Load ──────────────────────────────────────────────────────────────────────
async function loadHospitals() {
  try {
    S.hospitals = await api('/api/hospitals');
    mapSet({ hospitals: S.hospitals });
    const n = S.hospitals.length;
    document.getElementById('h-count').textContent = n;
    document.getElementById('h-count2').textContent = n;
    document.getElementById('h-table-count').textContent = `${n} facilities`;
    document.getElementById('st-hospitals').textContent = n;
  } catch(e) { console.error('Failed to load hospitals', e); }
}

async function loadDispatches() {
  try { S.dispatches = await api('/api/dispatches'); } catch(e) {}
}

// ── Map click ─────────────────────────────────────────────────────────────────
function onCanvasClick(e) {
  if (S.routing === 'dispatched') return;
  const coords = mapGetCoords(e);
  placePatient(coords.x, coords.y);
}

async function placePatient(x, y) {
  S.patient  = { x, y };
  S.nearest  = null;
  S.route    = null;
  S.routing  = 'idle';
  S.trace    = [];
  S.algoStep = null;
  stopAmbulance();
  clearTimeout(S.algoTimer);
  resetAlgoSteps();

  mapSet({ patient: S.patient, nearest: null, route: null,
           ambulancePos: null, divideX: null, stripDelta: null,
           highlightIds: [], showAllLines: false });

  showPanel('searching');
  setStatus('active', 'Processing Emergency');
  updateHint('Running Divide and Conquer algorithm...');

  try {
    const res = await api('/api/emergency/find', 'POST', { x, y });
    S.nearest = res.nearest;
    S.trace   = res.trace;

    // Compute distances to all hospitals for dim lines
    const patLat = LAT_MIN + (1-y)*(LAT_MAX-LAT_MIN);
    const patLng = LNG_MIN + x*(LNG_MAX-LNG_MIN);
    const allDistances = S.hospitals.map(h => ({
      id: h.id,
      distKm: haversine(patLat, patLng, h.lat, h.lng).toFixed(2),
    }));
    mapSet({ nearest: S.nearest, allDistances, showAllLines: true });

    showPanel('result');
    fillResult();
    setStatus('active', 'Emergency Active — Nearest Hospital Found');
    updateHint('Nearest hospital identified. Review and dispatch.');
    animateSteps();
    renderHospitalTable();
    renderStats();
  } catch(err) {
    console.error(err);
    showPanel('error');
    setStatus('ready', 'System Ready');
    updateHint('Click any point on the map to place a patient');
  }
}

// ── Dispatch ──────────────────────────────────────────────────────────────────
async function dispatchAmbulance() {
  if (!S.nearest || !S.patient || S.routing !== 'idle') return;
  S.routing = 'routing';
  setDispatchBtn('routing');
  setStatus('routing', 'Calculating Route...');

  try {
    const [routeRes, dispRes] = await Promise.all([
      api('/api/emergency/route',    'POST', { hospitalId: S.nearest.hospital.id, patient: S.patient }),
      api('/api/emergency/dispatch', 'POST', { hospitalId: S.nearest.hospital.id, patient: S.patient }),
    ]);

    S.route   = routeRes.route;
    S.routing = 'dispatched';
    S.dispatches.unshift(dispRes);

    mapSet({ route: S.route });
    setDispatchBtn('dispatched');
    showCallInfo();
    setStatus('enroute', 'Ambulance En Route');
    updateHint('Ambulance dispatched and en route.');
    renderLog();
    renderStats();
    animateAmbulance(routeRes.route);
  } catch(e) {
    console.error(e);
    S.routing = 'idle';
    setDispatchBtn('idle');
    setStatus('active', 'Dispatch Failed — Retry');
  }
}

function animateAmbulance(route) {
  if (!route || route.length < 2) return;
  let progress = 0;
  const go = () => {
    progress = Math.min(progress + 0.003, 1);
    const segs = route.length - 1;
    const seg  = Math.min(Math.floor(progress * segs), segs - 1);
    const t    = progress * segs - seg;
    const a    = route[seg], b = route[seg+1];
    mapSet({ ambulancePos: { x: a.x+(b.x-a.x)*t, y: a.y+(b.y-a.y)*t } });
    if (progress < 1) S.ambulanceRaf = requestAnimationFrame(go);
    else mapSet({ ambulancePos: null });
  };
  S.ambulanceRaf = requestAnimationFrame(go);
}

function stopAmbulance() {
  if (S.ambulanceRaf) cancelAnimationFrame(S.ambulanceRaf);
  mapSet({ ambulancePos: null });
}

// ── New emergency ─────────────────────────────────────────────────────────────
function newEmergency() {
  S.patient  = null; S.nearest = null; S.route = null;
  S.routing  = 'idle'; S.trace = []; S.algoStep = null;
  stopAmbulance(); clearTimeout(S.algoTimer);
  resetAlgoSteps();
  mapSet({ patient:null, nearest:null, route:null, ambulancePos:null,
           divideX:null, stripDelta:null, highlightIds:[], showAllLines:false });
  showPanel('empty');
  setStatus('ready', 'System Ready');
  updateHint('Click any point on the map to place a patient');
  renderHospitalTable();
  renderStats();
}

// ── Algorithm step animation ──────────────────────────────────────────────────
function animateSteps() {
  resetAlgoSteps();
  let i = 0;
  const tick = () => {
    if (i > 0) markStep(STEP_SEQ[i-1], 'done');
    if (i < STEP_SEQ.length) {
      const id = STEP_SEQ[i];
      markStep(id, 'active');
      S.algoStep = id;
      const ts = S.trace.find(s => s.id === id);
      if (ts) {
        const el = document.getElementById(`detail-${id}`);
        if (el) el.textContent = ts.detail;
        mapSet({
          algoStep:     id,
          divideX:      ts.divideX   ?? null,
          stripDelta:   ts.stripDelta ?? null,
          highlightIds: ts.highlightIds ?? [],
        });
      }
      i++;
      S.algoTimer = setTimeout(tick, 800);
    }
  };
  tick();
}

function markStep(id, state) {
  const el    = document.getElementById(`step-${id}`);
  const iconEl= document.getElementById(`icon-${id}`);
  if (!el) return;

  el.classList.remove('active', 'done');
  if (state) el.classList.add(state);

  if (!iconEl) return;
  if (state === 'done') {
    iconEl.innerHTML = `<svg class="status-icon done" viewBox="0 0 14 14" fill="none">
      <circle cx="7" cy="7" r="6" fill="rgba(16,185,129,0.15)" stroke="#10b981" stroke-width="1.2"/>
      <path d="M4.5 7l2 2 3-3" stroke="#10b981" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  } else if (state === 'active') {
    iconEl.innerHTML = `<svg class="status-icon active" viewBox="0 0 14 14" fill="none">
      <circle cx="7" cy="7" r="6" fill="rgba(59,130,246,0.15)" stroke="#3b82f6" stroke-width="1.2"/>
      <circle cx="7" cy="7" r="2" fill="#3b82f6"/>
    </svg>`;
  } else {
    iconEl.innerHTML = `<svg class="status-icon pending" viewBox="0 0 14 14" fill="none">
      <circle cx="7" cy="7" r="6" stroke="rgba(75,94,122,0.5)" stroke-width="1.2"/>
    </svg>`;
  }
}

function resetAlgoSteps() {
  clearTimeout(S.algoTimer);
  STEP_SEQ.forEach(id => markStep(id, ''));
  mapSet({ divideX:null, stripDelta:null, highlightIds:[], algoStep:null });
}

// ── UI helpers ────────────────────────────────────────────────────────────────
function showPanel(name) {
  ['empty','searching','result','error'].forEach(id => {
    const el = document.getElementById(`panel-${id}`);
    if (el) el.classList.toggle('hidden', id !== name);
  });
}

function fillResult() {
  if (!S.nearest) return;
  const h   = S.nearest.hospital;
  const d   = S.nearest.distanceKm || (S.nearest.distance*100).toFixed(2);
  const eta = S.nearest.etaMin     || Math.ceil(d/40*60);
  document.getElementById('res-name').textContent     = h.name;
  document.getElementById('res-specialty').textContent = h.specialty;
  document.getElementById('res-beds').textContent      = `${h.beds} beds`;
  document.getElementById('res-dist').textContent      = d;
  document.getElementById('res-eta').textContent       = eta;
  document.getElementById('res-phone').textContent     = h.phone;
  document.getElementById('res-phone').href            = `tel:${h.phone}`;
  setDispatchBtn('idle');
  document.getElementById('call-info').classList.add('hidden');
}

function setDispatchBtn(state) {
  const btn = document.getElementById('dispatch-btn');
  if (!btn) return;
  btn.classList.remove('dispatched');
  if (state === 'idle') {
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 15 15" fill="none">
      <path d="M1 10V6.5l2.5-3.5H11l2 2.8V10H1z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
      <circle cx="4" cy="10.5" r="1.5" stroke="currentColor" stroke-width="1.2"/>
      <circle cx="11" cy="10.5" r="1.5" stroke="currentColor" stroke-width="1.2"/>
    </svg> Dispatch Ambulance`;
    btn.disabled = false;
  } else if (state === 'routing') {
    btn.innerHTML = 'Calculating Route...';
    btn.disabled  = true;
  } else if (state === 'dispatched') {
    btn.innerHTML = 'Ambulance Dispatched';
    btn.disabled  = true;
    btn.classList.add('dispatched');
  }
}

function showCallInfo() {
  const h = S.nearest.hospital;
  document.getElementById('call-name').textContent  = h.name;
  document.getElementById('call-phone').textContent = h.phone;
  document.getElementById('call-phone').href        = `tel:${h.phone}`;
  document.getElementById('call-info').classList.remove('hidden');
}

function setStatus(state, text) {
  const dot  = document.getElementById('sys-status').querySelector('.sys-dot');
  const span = document.getElementById('status-text');
  if (dot)  dot.className  = `sys-dot ${state}`;
  if (span) span.textContent = text;
}

function updateHint(text) {
  const el = document.getElementById('map-hint');
  if (el) el.textContent = text;
}

// ── Hospital table ────────────────────────────────────────────────────────────
function renderHospitalTable() {
  const tbody = document.getElementById('hospital-tbody');
  if (!tbody) return;
  tbody.innerHTML = S.hospitals.map((h, i) => {
    const color = H_COLORS[i % H_COLORS.length];
    const isN   = S.nearest?.hospital?.id === h.id;
    return `<tr class="${isN ? 'nearest-row' : ''}">
      <td><span class="h-swatch" style="background:${color}"></span></td>
      <td class="h-fname">${h.name}</td>
      <td>${h.specialty}</td>
      <td>${h.beds}</td>
      <td class="h-coord">${h.lat.toFixed(4)}, ${h.lng.toFixed(4)}</td>
      <td><a class="h-phone" href="tel:${h.phone}">${h.phone}</a></td>
    </tr>`;
  }).join('');
}

// ── Log ───────────────────────────────────────────────────────────────────────
function renderLog() {
  const el = document.getElementById('log-list');
  if (!el) return;
  if (!S.dispatches.length) {
    el.innerHTML = '<div class="empty-state">No dispatches recorded this session.</div>';
    return;
  }
  el.innerHTML = S.dispatches.map((d, i) => {
    const t = new Date(d.timestamp).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
    return `<div class="log-entry">
      <div class="log-index">${String(S.dispatches.length - i).padStart(2,'0')}</div>
      <div class="log-content">
        <div class="log-name">${d.hospitalName}</div>
        <div class="log-meta">${d.distanceKm} km &middot; ETA ${d.etaMin} min</div>
      </div>
      <div class="log-time">${t}</div>
    </div>`;
  }).join('');
}

async function clearHistory() {
  S.dispatches = [];
  renderLog(); renderStats();
  try { await api('/api/dispatches','DELETE'); } catch(e) {}
}

// ── Stats ─────────────────────────────────────────────────────────────────────
function renderStats() {
  document.getElementById('st-total').textContent  = S.dispatches.length;
  document.getElementById('st-active').textContent = S.patient ? '1' : '0';
  const total = S.dispatches.length;
  const avg   = total
    ? (S.dispatches.reduce((s,d)=>s+parseFloat(d.distanceKm),0)/total).toFixed(2)+' km'
    : '—';
  document.getElementById('st-avg').textContent = avg;

  const freq = {};
  S.dispatches.forEach(d => freq[d.hospitalName] = (freq[d.hospitalName]||0)+1);
  const sorted = Object.entries(freq).sort((a,b)=>b[1]-a[1]);
  const max    = sorted[0]?.[1] || 1;
  const bars   = document.getElementById('freq-bars');
  if (!bars) return;
  bars.innerHTML = sorted.length
    ? sorted.map(([name,cnt],i)=>`
        <div class="freq-row">
          <div class="freq-name" title="${name}">${name.split(' ')[0]}</div>
          <div class="freq-track">
            <div class="freq-fill" style="width:${Math.round(cnt/max*100)}%;background:${H_COLORS[i%H_COLORS.length]}"></div>
          </div>
          <span class="freq-count">${cnt}</span>
        </div>`).join('')
    : '<div class="empty-state">No data for this session.</div>';
}

// ── Tabs ──────────────────────────────────────────────────────────────────────
function switchTab(name, el) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tpanel').forEach(p => p.classList.add('hidden'));
  el.classList.add('active');
  const panel = document.getElementById(`tab-${name}`);
  if (panel) { panel.classList.remove('hidden'); panel.classList.add('active'); }
  if (name === 'hospitals') renderHospitalTable();
  if (name === 'log')       renderLog();
  if (name === 'stats')     renderStats();
}

// ── Fetch util ────────────────────────────────────────────────────────────────
async function api(url, method='GET', body=null) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
