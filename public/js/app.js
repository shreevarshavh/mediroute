// ── State ─────────────────────────────────────────────────────────────────────
let state = {
  hospitals:    [],
  patient:      null,
  nearest:      null,
  route:        null,
  routing:      'idle',   // 'idle' | 'routing' | 'dispatched'
  dispatches:   [],
  mode:         'hospital',
  algoTrace:    [],
  algoStep:     null,
  algoTimer:    null,
  ambulancePos: null,
  ambulanceRaf: null,
  pendingMeta:  null,     // { name, specialty } waiting for map click
};

const STEP_SEQ = ['sort','divide','conquer','strip','result'];

// ── Boot ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  mapInit();

  // Attach map click
  document.getElementById('map').addEventListener('click', onMapClick);

  // Load hospitals from server
  await loadHospitals();
  await loadDispatches();

  renderHospitalList();
  renderStats();
  updateStatusBar();
});

// ── Mode switcher ──────────────────────────────────────────────────────────────
function setMode(m) {
  state.mode = m;
  document.getElementById('btn-hospital').classList.toggle('active', m === 'hospital');
  document.getElementById('btn-hospital').classList.toggle('hospital', m === 'hospital');
  document.getElementById('btn-patient').classList.toggle('active',  m === 'patient');
  document.getElementById('btn-patient').classList.toggle('patient',  m === 'patient');

  const badge = document.getElementById('map-badge');
  if (m === 'hospital') {
    badge.textContent = '+ HOSPITAL · CLICK TO PLACE';
    badge.style.background = 'rgba(52,211,153,.1)';
    badge.style.color       = '#34d399';
    badge.style.borderColor = 'rgba(52,211,153,.25)';
  } else {
    badge.textContent = '+ PATIENT · CLICK TO PLACE';
    badge.style.background = 'rgba(248,113,113,.1)';
    badge.style.color       = '#f87171';
    badge.style.borderColor = 'rgba(248,113,113,.25)';
  }
  document.getElementById('map').style.cursor = m === 'patient' ? 'cell' : 'crosshair';
}

// ── Map click ─────────────────────────────────────────────────────────────────
async function onMapClick(e) {
  const { x, y } = mapGetClickCoords(e);

  if (state.mode === 'hospital') {
    const meta = state.pendingMeta || { name: `Hospital ${state.hospitals.length + 1}`, specialty: 'General' };
    state.pendingMeta = null;

    // Optimistic: add locally first so it shows on map immediately
    const tmpId = `tmp-${Date.now()}`;
    const tmpH  = { id: tmpId, name: meta.name, specialty: meta.specialty, x, y, beds: 100 };
    state.hospitals.push(tmpH);
    syncMapState();
    renderHospitalList();
    renderStats();

    // Persist to server
    try {
      const saved = await apiFetch('/api/hospitals', 'POST', { name: meta.name, specialty: meta.specialty, x, y, beds: 100 });
      // Replace tmp with real one
      state.hospitals = state.hospitals.map(h => h.id === tmpId ? saved : h);
    } catch (err) {
      console.error('Save hospital failed', err);
      state.hospitals = state.hospitals.filter(h => h.id !== tmpId);
    }

    syncMapState();
    renderHospitalList();
    renderStats();
    updateStatusBar();

    // Close add form if open
    document.getElementById('add-form').classList.add('hidden');

  } else if (state.mode === 'patient') {
    state.patient  = { x, y };
    state.nearest  = null;
    state.route    = null;
    state.routing  = 'idle';
    stopAmbulance();

    syncMapState();
    showDispatchEmpty(false);

    // Call server to find nearest
    try {
      const res = await apiFetch('/api/emergency/find', 'POST', { x, y });
      state.nearest    = res.nearest;
      state.algoTrace  = getAlgoTrace(state.hospitals, state.patient); // client-side trace for animation
      syncMapState();
      renderDispatchResult();
      animateAlgoSteps();
    } catch (err) {
      console.error('Find nearest failed', err);
    }
    updateStatusBar();
  }
}

// ── API helpers ───────────────────────────────────────────────────────────────
async function apiFetch(url, method = 'GET', body = null) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadHospitals() {
  try {
    state.hospitals = await apiFetch('/api/hospitals');
    syncMapState();
  } catch (e) { console.error('Load hospitals failed', e); }
}

async function loadDispatches() {
  try {
    state.dispatches = await apiFetch('/api/dispatches');
    renderLog();
  } catch (e) { console.error('Load dispatches failed', e); }
}

// ── Dispatch ──────────────────────────────────────────────────────────────────
async function dispatchAmbulance() {
  if (!state.nearest || !state.patient || state.routing !== 'idle') return;
  state.routing = 'routing';
  renderDispatchResult();

  try {
    const [routeRes, dispatchRes] = await Promise.all([
      apiFetch('/api/emergency/route',    'POST', { fromId: state.nearest.hospital.id, to: state.patient }),
      apiFetch('/api/emergency/dispatch', 'POST', { hospitalId: state.nearest.hospital.id, patient: state.patient }),
    ]);

    state.route    = routeRes.route;
    state.routing  = 'dispatched';
    state.dispatches.unshift(dispatchRes);

    syncMapState();
    renderDispatchResult();
    renderLog();
    renderStats();
    updateStatusBar();
    startAmbulance(routeRes.route);
  } catch (e) {
    console.error('Dispatch failed', e);
    state.routing = 'idle';
    renderDispatchResult();
  }
}

function startAmbulance(route) {
  if (!route || route.length < 2) return;
  let progress = 0;
  const animate = () => {
    progress = Math.min(progress + 0.004, 1);
    const segs = route.length - 1;
    const seg  = Math.min(Math.floor(progress * segs), segs - 1);
    const st   = progress * segs - seg;
    const a = route[seg], b = route[seg + 1];
    state.ambulancePos = { x: a.x + (b.x - a.x) * st, y: a.y + (b.y - a.y) * st };
    mapSetState({ ambulancePos: state.ambulancePos });
    if (progress < 1) state.ambulanceRaf = requestAnimationFrame(animate);
    else state.ambulancePos = null;
  };
  state.ambulanceRaf = requestAnimationFrame(animate);
}

function stopAmbulance() {
  if (state.ambulanceRaf) cancelAnimationFrame(state.ambulanceRaf);
  state.ambulancePos = null;
  mapSetState({ ambulancePos: null });
}

function clearEmergency() {
  state.patient      = null;
  state.nearest      = null;
  state.route        = null;
  state.routing      = 'idle';
  state.algoTrace    = [];
  state.algoStep     = null;
  stopAmbulance();
  clearTimeout(state.algoTimer);
  syncMapState();
  resetAlgoSteps();
  showDispatchEmpty(true);
  updateStatusBar();
}

// ── Hospital management ────────────────────────────────────────────────────────
function toggleAddForm() {
  const form = document.getElementById('add-form');
  form.classList.toggle('hidden');
  if (!form.classList.contains('hidden')) {
    document.getElementById('new-name').focus();
  }
}

function addHospital() {
  const name      = document.getElementById('new-name').value.trim();
  const specialty = document.getElementById('new-specialty').value;
  if (!name) { document.getElementById('new-name').focus(); return; }
  state.pendingMeta = { name, specialty };
  document.getElementById('new-name').value = '';
  setMode('hospital');
  // Close form — click on map will place
  document.getElementById('add-form').classList.add('hidden');
  // Give user a hint
  document.getElementById('map-badge').textContent = `📍 Click map to place "${name}"`;
}

async function deleteHospital(id) {
  state.hospitals = state.hospitals.filter(h => h.id !== id);
  if (state.nearest?.hospital?.id === id) state.nearest = null;
  syncMapState();
  renderHospitalList();
  renderDispatchResult();
  renderStats();
  updateStatusBar();
  try { await apiFetch(`/api/hospitals/${id}`, 'DELETE'); } catch (e) { console.error(e); }
}

// ── History log ────────────────────────────────────────────────────────────────
async function clearHistory() {
  state.dispatches = [];
  renderLog();
  renderStats();
  try { await apiFetch('/api/dispatches', 'DELETE'); } catch (e) { console.error(e); }
}

// ── Tab switcher ───────────────────────────────────────────────────────────────
function switchTab(name, el) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  el.classList.add('active');
  document.getElementById(`tab-${name}`).classList.remove('hidden');
}

// ── Algo step animation ────────────────────────────────────────────────────────
function animateAlgoSteps() {
  resetAlgoSteps();
  let i = 0;
  const tick = () => {
    if (i > 0) markStep(STEP_SEQ[i-1], 'done');
    if (i < STEP_SEQ.length) {
      const stepId = STEP_SEQ[i];
      markStep(stepId, 'active');
      state.algoStep = stepId;

      // update trace detail text
      const traceStep = state.algoTrace.find(s => s.id === stepId);
      if (traceStep) {
        const el = document.getElementById(`d-${stepId}`);
        if (el) el.textContent = traceStep.detail;
      }

      // update map overlays
      const ts = state.algoTrace.find(s => s.id === stepId);
      mapSetState({
        algoStep:     stepId,
        divideX:      ts?.divideX   ?? null,
        stripDelta:   ts?.stripDelta ?? null,
        highlightIds: ts?.highlightIds ?? [],
      });

      i++;
      state.algoTimer = setTimeout(tick, 700);
    }
  };
  tick();
}

function markStep(id, cls) {
  const el = document.getElementById(`s-${id}`);
  if (!el) return;
  el.classList.remove('active','done');
  if (cls) el.classList.add(cls);
  const icon = el.querySelector('.step-icon');
  if (icon) {
    icon.textContent = cls === 'done' ? '✓' : cls === 'active' ? '►' : '○';
  }
}

function resetAlgoSteps() {
  clearTimeout(state.algoTimer);
  STEP_SEQ.forEach(id => markStep(id, ''));
  mapSetState({ algoStep: null, divideX: null, stripDelta: null, highlightIds: [] });
}

// ── Sync map state ─────────────────────────────────────────────────────────────
function syncMapState() {
  mapSetState({
    hospitals:    state.hospitals,
    patient:      state.patient,
    nearest:      state.nearest,
    route:        state.route,
    ambulancePos: state.ambulancePos,
  });
}

// ── Render: dispatch panel ─────────────────────────────────────────────────────
function showDispatchEmpty(show) {
  document.getElementById('dispatch-empty').classList.toggle('hidden', !show);
  document.getElementById('dispatch-result').classList.toggle('hidden', show);
}

function renderDispatchResult() {
  if (!state.patient) { showDispatchEmpty(true); return; }
  showDispatchEmpty(false);

  const { nearest, routing } = state;
  if (!nearest) return;

  document.getElementById('result-name').textContent = nearest.hospital.name;
  document.getElementById('result-spec').textContent  = `${nearest.hospital.specialty} · ${nearest.hospital.beds} beds`;
  document.getElementById('result-dist').textContent  = `${(nearest.distance * 100).toFixed(2)} km`;
  document.getElementById('result-eta').textContent   = `${Math.ceil(nearest.distance * 100 / 60 * 60)} min`;

  const dispBtn  = document.getElementById('dispatch-btn');
  const clearBtn = document.getElementById('clear-btn');

  if (routing === 'idle') {
    dispBtn.textContent  = '🚑 Dispatch Ambulance';
    dispBtn.disabled     = false;
    dispBtn.classList.remove('hidden');
    clearBtn.classList.add('hidden');
  } else if (routing === 'routing') {
    dispBtn.textContent = '⏳ Computing route…';
    dispBtn.disabled    = true;
  } else if (routing === 'dispatched') {
    dispBtn.textContent  = '🚑 Ambulance En Route';
    dispBtn.disabled     = true;
    clearBtn.classList.remove('hidden');
  }
}

// ── Render: hospital list ──────────────────────────────────────────────────────
const H_COLORS = ['#34d399','#38bdf8','#fbbf24','#a78bfa','#f472b6','#fb923c','#4ade80','#e879f9'];

function renderHospitalList() {
  const list = document.getElementById('hospital-list');
  document.getElementById('h-count').textContent = state.hospitals.length;

  if (!state.hospitals.length) {
    list.innerHTML = '<p style="font-size:11px;color:#475569;font-family:Space Mono;text-align:center;padding:16px 0">No hospitals yet.</p>';
    return;
  }

  list.innerHTML = state.hospitals.map((h, i) => {
    const color     = H_COLORS[i % H_COLORS.length];
    const isNearest = state.nearest?.hospital?.id === h.id;
    return `
      <div class="h-row ${isNearest ? 'nearest' : ''}">
        <div class="h-dot" style="background:${color}"></div>
        <div style="flex:1;min-width:0">
          <div class="h-name">${h.name}${isNearest ? ' ★' : ''}</div>
          <div class="h-info">(${(h.x*100).toFixed(0)}, ${(h.y*100).toFixed(0)}) · ${h.specialty}</div>
        </div>
        <button class="h-del" onclick="deleteHospital('${h.id}')" title="Remove">✕</button>
      </div>`;
  }).join('');
}

// ── Render: log ────────────────────────────────────────────────────────────────
function renderLog() {
  const list = document.getElementById('log-list');
  if (!state.dispatches.length) {
    list.innerHTML = '<p class="empty-msg">No dispatches yet.</p>';
    return;
  }
  list.innerHTML = state.dispatches.map(d => {
    const time = new Date(d.timestamp).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
    return `
      <div class="log-row">
        <div class="log-icon">🚑</div>
        <div>
          <div class="log-name">${d.hospitalName}</div>
          <div class="log-meta">${d.distance_km} km · ${d.eta_min} min</div>
        </div>
        <div class="log-time">${time}</div>
      </div>`;
  }).join('');
}

// ── Render: stats ──────────────────────────────────────────────────────────────
function renderStats() {
  document.getElementById('st-dispatches').textContent = state.dispatches.length;
  document.getElementById('st-hospitals').textContent  = state.hospitals.length;
  document.getElementById('st-active').textContent     = state.patient ? '1' : '0';

  const total = state.dispatches.length;
  if (total) {
    const sum = state.dispatches.reduce((s, d) => s + parseFloat(d.distance_km), 0);
    document.getElementById('st-avg').textContent = `${(sum/total).toFixed(1)} km`;
  } else {
    document.getElementById('st-avg').textContent = '—';
  }

  // frequency bars
  const freq = {};
  state.dispatches.forEach(d => freq[d.hospitalName] = (freq[d.hospitalName]||0) + 1);
  const sorted = Object.entries(freq).sort((a,b)=>b[1]-a[1]);
  const max    = sorted[0]?.[1] || 1;

  const bars = document.getElementById('freq-bars');
  if (!sorted.length) { bars.innerHTML = '<p class="empty-msg" style="text-align:center">Stats appear after dispatches.</p>'; return; }

  bars.innerHTML = sorted.map(([name, count], i) => {
    const pct   = Math.round(count/max*100);
    const color = H_COLORS[i % H_COLORS.length];
    return `
      <div class="freq-row">
        <div class="freq-name" title="${name}">${name}</div>
        <div class="freq-track"><div class="freq-fill" style="width:${pct}%;background:${color}"></div></div>
        <div class="freq-count">${count}x</div>
      </div>`;
  }).join('');
}

// ── Status bar ─────────────────────────────────────────────────────────────────
function updateStatusBar() {
  const dot  = document.getElementById('status-dot');
  const text = document.getElementById('status-text');
  const cnt  = document.getElementById('status-count');

  cnt.textContent = `${state.hospitals.length} hospital${state.hospitals.length !== 1 ? 's' : ''}`;

  if (state.routing === 'dispatched') {
    dot.className  = 'status-dot enroute';
    text.textContent = '🚑 En route';
  } else if (state.patient) {
    dot.className  = 'status-dot active';
    text.textContent = 'Emergency active';
  } else {
    dot.className  = 'status-dot';
    text.textContent = 'Standby';
  }
}
