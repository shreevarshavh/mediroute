const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── In-memory store ───────────────────────────────────────────────────────────
let hospitals = [
  { id: 'h1', name: 'City General',   x: 0.15, y: 0.20, beds: 320, specialty: 'Trauma'      },
  { id: 'h2', name: "St. Mary's",     x: 0.72, y: 0.14, beds: 210, specialty: 'Cardiology'  },
  { id: 'h3', name: 'Apollo Medical', x: 0.45, y: 0.55, beds: 450, specialty: 'Oncology'    },
  { id: 'h4', name: 'Metro Health',   x: 0.80, y: 0.70, beds: 180, specialty: 'Neurology'   },
  { id: 'h5', name: 'Green Cross',    x: 0.20, y: 0.75, beds: 260, specialty: 'Pediatrics'  },
  { id: 'h6', name: 'Unity Medical',  x: 0.60, y: 0.38, beds: 300, specialty: 'Orthopedics' },
];
let dispatches = [];

// ── Algorithm ─────────────────────────────────────────────────────────────────
function euclidean(a, b) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}
function bruteClosest(pts, target) {
  let best = null, bd = Infinity;
  for (const h of pts) { const d = euclidean(h, target); if (d < bd) { bd = d; best = h; } }
  return { hospital: best, distance: bd };
}
function divideConquer(sorted, target) {
  if (sorted.length <= 3) return bruteClosest(sorted, target);
  const mid = Math.floor(sorted.length / 2);
  const midX = sorted[mid].x;
  const lBest = divideConquer(sorted.slice(0, mid), target);
  const rBest = divideConquer(sorted.slice(mid), target);
  let best = lBest.distance < rBest.distance ? lBest : rBest;
  const delta = best.distance;
  const strip = sorted.filter(h => Math.abs(h.x - midX) < delta).sort((a, b) => a.y - b.y);
  for (let i = 0; i < strip.length; i++) {
    for (let j = i + 1; j < strip.length && (strip[j].y - strip[i].y) < delta; j++) {
      for (const pt of [strip[i], strip[j]]) {
        const d = euclidean(pt, target);
        if (d < best.distance) best = { hospital: pt, distance: d };
      }
    }
  }
  return best;
}
function closestHospital(list, target) {
  if (!list.length) return null;
  return divideConquer([...list].sort((a, b) => a.x - b.x), target);
}
function generateRoute(from, to) {
  const COLS = 20, ROWS = 20;
  const cell = pt => ({ c: Math.max(0, Math.min(COLS - 1, Math.round(pt.x * COLS))), r: Math.max(0, Math.min(ROWS - 1, Math.round(pt.y * ROWS))) });
  const norm = ({ c, r }) => ({ x: c / COLS, y: r / ROWS });
  const key = (c, r) => `${c},${r}`;
  const start = cell(from), end = cell(to);
  const h = (c, r) => Math.abs(c - end.c) + Math.abs(r - end.r);
  const open = [{ ...start, g: 0, f: h(start.c, start.r) }];
  const closed = new Set(), gMap = { [key(start.c, start.r)]: 0 }, parent = {};
  const dirs = [[0,1],[1,0],[0,-1],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]];
  let found = false;
  while (open.length) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift(); const ck = key(cur.c, cur.r);
    if (closed.has(ck)) continue; closed.add(ck);
    if (cur.c === end.c && cur.r === end.r) { found = true; break; }
    for (const [dc, dr] of dirs) {
      const nc = cur.c + dc, nr = cur.r + dr;
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
      const nk = key(nc, nr); if (closed.has(nk)) continue;
      const ng = gMap[ck] + (dc !== 0 && dr !== 0 ? 1.4 : 1);
      if (gMap[nk] === undefined || ng < gMap[nk]) { gMap[nk] = ng; parent[nk] = { c: cur.c, r: cur.r }; open.push({ c: nc, r: nr, g: ng, f: ng + h(nc, nr) }); }
    }
  }
  if (!found) return [from, to];
  const path = []; let cur = { c: end.c, r: end.r };
  while (cur) { path.unshift(norm(cur)); const p = parent[key(cur.c, cur.r)]; if (!p || (p.c === cur.c && p.r === cur.r)) break; cur = p; }
  if (!path.length || path[0].x !== from.x) path.unshift(from);
  path.push(to); return path;
}

// ── API ───────────────────────────────────────────────────────────────────────
app.get('/api/hospitals', (req, res) => res.json(hospitals));

app.post('/api/hospitals', (req, res) => {
  const { name, x, y, specialty, beds } = req.body;
  if (!name || x == null || y == null) return res.status(400).json({ error: 'name, x, y required' });
  const h = { id: `h${Date.now()}`, name, x: +x, y: +y, specialty: specialty || 'General', beds: +(beds || 100) };
  hospitals.push(h);
  res.status(201).json(h);
});

app.put('/api/hospitals/:id', (req, res) => {
  const i = hospitals.findIndex(h => h.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  hospitals[i] = { ...hospitals[i], ...req.body, id: req.params.id };
  res.json(hospitals[i]);
});

app.delete('/api/hospitals/:id', (req, res) => {
  hospitals = hospitals.filter(h => h.id !== req.params.id);
  res.json({ ok: true });
});

app.post('/api/emergency/find', (req, res) => {
  const { x, y } = req.body;
  if (x == null || y == null) return res.status(400).json({ error: 'x, y required' });
  if (!hospitals.length) return res.status(422).json({ error: 'No hospitals' });
  const result = closestHospital(hospitals, { x: +x, y: +y });
  res.json({ nearest: result, distance_km: (result.distance * 100).toFixed(2), eta_min: Math.ceil(result.distance * 100 / 60 * 60) });
});

app.post('/api/emergency/route', (req, res) => {
  const { fromId, to } = req.body;
  const hospital = hospitals.find(h => h.id === fromId);
  if (!hospital) return res.status(404).json({ error: 'Hospital not found' });
  const route = generateRoute({ x: hospital.x, y: hospital.y }, { x: +to.x, y: +to.y });
  res.json({ route });
});

app.post('/api/emergency/dispatch', (req, res) => {
  const { hospitalId, patient } = req.body;
  const hospital = hospitals.find(h => h.id === hospitalId);
  if (!hospital) return res.status(404).json({ error: 'Hospital not found' });
  const d = euclidean(hospital, patient);
  const record = { id: `d${Date.now()}`, hospitalId, hospitalName: hospital.name, patient, distance_km: (d * 100).toFixed(2), eta_min: Math.ceil(d * 100 / 60 * 60), timestamp: new Date().toISOString() };
  dispatches.push(record);
  res.status(201).json(record);
});

app.get('/api/dispatches', (req, res) => res.json([...dispatches].reverse()));
app.delete('/api/dispatches', (req, res) => { dispatches = []; res.json({ ok: true }); });

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => console.log(`\n🏥  MediRoute → http://localhost:${PORT}\n`));
