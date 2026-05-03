const express = require('express');
const path    = require('path');
const app     = express();
const PORT    = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Mangalore bounding box ────────────────────────────────────────────────────
const LAT_MIN = 12.840, LAT_MAX = 12.920;
const LNG_MIN = 74.820, LNG_MAX = 74.900;

function toXY(lat, lng) {
  return {
    x: (lng - LNG_MIN) / (LNG_MAX - LNG_MIN),
    y: 1 - (lat - LAT_MIN) / (LAT_MAX - LAT_MIN),
  };
}

function toLatlng(x, y) {
  return {
    lat: LAT_MIN + (1 - y) * (LAT_MAX - LAT_MIN),
    lng: LNG_MIN + x       * (LNG_MAX - LNG_MIN),
  };
}

// Haversine distance in km
function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

// ── Real Mangalore hospitals ──────────────────────────────────────────────────
const RAW_HOSPITALS = [
  { id:'h1',  name:'KMC Hospital Attavar',          lat:12.8698, lng:74.8425, beds:800, specialty:'Multi-Specialty',  phone:'0824-2445858' },
  { id:'h2',  name:'AJ Hospital & Research',        lat:12.8868, lng:74.8429, beds:650, specialty:'Super-Specialty',  phone:'0824-2225533' },
  { id:'h3',  name:'Unity Health Complex',           lat:12.8602, lng:74.8441, beds:300, specialty:'General',          phone:'0824-2224747' },
  { id:'h4',  name:'Wenlock District Hospital',     lat:12.8712, lng:74.8478, beds:900, specialty:'Government',       phone:'0824-2440305' },
  { id:'h5',  name:'Father Muller Hospital',        lat:12.9001, lng:74.8399, beds:700, specialty:'Multi-Specialty',  phone:'0824-2238000' },
  { id:'h6',  name:'Kasturba Medical College Hosp', lat:12.9071, lng:74.8526, beds:1000,specialty:'Teaching',         phone:'0824-2922222' },
  { id:'h7',  name:'Highland Hospital',              lat:12.8742, lng:74.8398, beds:200, specialty:'General',          phone:'0824-2220101' },
  { id:'h8',  name:'Justice K S Hegde Hospital',    lat:12.9065, lng:74.8522, beds:750, specialty:'Multi-Specialty',  phone:'0824-2204471' },
  { id:'h9',  name:'Srinivas Institute Hospital',   lat:12.8441, lng:74.8612, beds:350, specialty:'General',          phone:'0824-2477777' },
  { id:'h10', name:'Yenepoya Medical College',       lat:12.8958, lng:74.8571, beds:500, specialty:'Teaching',         phone:'0824-2468200' },
];

const HOSPITALS = RAW_HOSPITALS.map(h => ({
  ...h,
  ...toXY(h.lat, h.lng),
}));

// ── Algorithm ─────────────────────────────────────────────────────────────────
function euclidean(a, b) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

function bruteClosest(pts, target) {
  let best = null, bd = Infinity;
  for (const h of pts) {
    const d = euclidean(h, target);
    if (d < bd) { bd = d; best = h; }
  }
  return { hospital: best, distance: bd };
}

function divideConquer(sorted, target) {
  if (sorted.length <= 3) return bruteClosest(sorted, target);
  const mid  = Math.floor(sorted.length / 2);
  const midX = sorted[mid].x;
  const lBest = divideConquer(sorted.slice(0, mid), target);
  const rBest = divideConquer(sorted.slice(mid),    target);
  let best    = lBest.distance < rBest.distance ? lBest : rBest;
  const delta = best.distance;
  const strip = sorted.filter(h => Math.abs(h.x - midX) < delta).sort((a,b) => a.y - b.y);
  for (let i = 0; i < strip.length; i++) {
    for (let j = i+1; j < strip.length && (strip[j].y - strip[i].y) < delta; j++) {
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
  return divideConquer([...list].sort((a,b) => a.x - b.x), target);
}

// full step trace for frontend animation
function getAlgoTrace(list, target) {
  const sorted = [...list].sort((a,b) => a.x - b.x);
  const mid    = Math.floor(sorted.length / 2);
  const divX   = sorted[mid].x;
  const lBest  = bruteClosest(sorted.slice(0, mid), target);
  const rBest  = bruteClosest(sorted.slice(mid),    target);
  const cb     = lBest.distance < rBest.distance ? lBest : rBest;
  const strip  = sorted.filter(h => Math.abs(h.x - divX) < cb.distance);
  const final  = closestHospital(list, target);
  const ll     = toLatlng(target.x, target.y);
  const distKm = haversine(ll.lat, ll.lng, final.hospital.lat, final.hospital.lng).toFixed(2);

  return [
    { id:'sort',    detail:`Sorted ${sorted.length} hospitals by longitude (x-axis)`,           divideX:null,  stripDelta:null,        highlightIds: sorted.map(h=>h.id) },
    { id:'divide',  detail:`Divided at x=${(divX*100).toFixed(1)} — left ${mid}, right ${sorted.length-mid}`, divideX:divX, stripDelta:null, highlightIds:[] },
    { id:'conquer', detail:`Left nearest: ${lBest.hospital.name.split(' ')[0]}  ·  Right: ${rBest.hospital.name.split(' ')[0]}`, divideX:null, stripDelta:null, highlightIds:[lBest.hospital.id,rBest.hospital.id] },
    { id:'strip',   detail:`${strip.length} hospitals in strip zone (δ=${(cb.distance*100).toFixed(1)} units)`, divideX:divX, stripDelta:cb.distance, highlightIds:strip.map(h=>h.id) },
    { id:'result',  detail:`✔ ${final.hospital.name} — ${distKm} km away`, divideX:null, stripDelta:null, highlightIds:[final.hospital.id], final:true },
  ];
}

// A* route on 30×30 grid
function generateRoute(from, to) {
  const G = 30;
  const cell = p => ({ c:Math.max(0,Math.min(G-1,Math.round(p.x*G))), r:Math.max(0,Math.min(G-1,Math.round(p.y*G))) });
  const norm = ({c,r}) => ({ x:c/G, y:r/G });
  const key  = (c,r) => `${c},${r}`;
  const s=cell(from), e=cell(to);
  const h=(c,r)=>Math.abs(c-e.c)+Math.abs(r-e.r);
  const open=[{...s,g:0,f:h(s.c,s.r)}], closed=new Set(), gMap={[key(s.c,s.r)]:0}, par={};
  const dirs=[[0,1],[1,0],[0,-1],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]];
  let found=false;
  while(open.length){
    open.sort((a,b)=>a.f-b.f);
    const cur=open.shift(), ck=key(cur.c,cur.r);
    if(closed.has(ck)) continue; closed.add(ck);
    if(cur.c===e.c&&cur.r===e.r){found=true;break;}
    for(const[dc,dr]of dirs){
      const nc=cur.c+dc,nr=cur.r+dr;
      if(nc<0||nc>=G||nr<0||nr>=G) continue;
      const nk=key(nc,nr); if(closed.has(nk)) continue;
      const ng=gMap[ck]+(dc&&dr?1.4:1);
      if(gMap[nk]===undefined||ng<gMap[nk]){gMap[nk]=ng;par[nk]={c:cur.c,r:cur.r};open.push({c:nc,r:nr,g:ng,f:ng+h(nc,nr)});}
    }
  }
  if(!found) return [from,to];
  const path=[]; let cur={c:e.c,r:e.r};
  while(cur){path.unshift(norm(cur));const p=par[key(cur.c,cur.r)];if(!p||(p.c===cur.c&&p.r===cur.r))break;cur=p;}
  if(!path.length||path[0].x!==from.x) path.unshift(from);
  path.push(to); return path;
}

// ── API ───────────────────────────────────────────────────────────────────────
let dispatches = [];

app.get('/api/hospitals', (req, res) => {
  res.json(HOSPITALS);
});

app.post('/api/emergency/find', (req, res) => {
  const { x, y } = req.body;
  if (x == null || y == null) return res.status(400).json({ error:'x,y required' });
  const target = { x:+x, y:+y };
  const result = closestHospital(HOSPITALS, target);
  const ll     = toLatlng(x, y);
  const distKm = haversine(ll.lat, ll.lng, result.hospital.lat, result.hospital.lng).toFixed(2);
  const etaMin = Math.ceil(distKm / 40 * 60);  // avg 40 km/h in city
  const trace  = getAlgoTrace(HOSPITALS, target);
  res.json({ nearest: { ...result, distanceKm: distKm, etaMin }, trace });
});

app.post('/api/emergency/route', (req, res) => {
  const { hospitalId, patient } = req.body;
  const hospital = HOSPITALS.find(h => h.id === hospitalId);
  if (!hospital) return res.status(404).json({ error:'Hospital not found' });
  const route = generateRoute({ x:hospital.x, y:hospital.y }, { x:+patient.x, y:+patient.y });
  res.json({ route });
});

app.post('/api/emergency/dispatch', (req, res) => {
  const { hospitalId, patient } = req.body;
  const hospital = HOSPITALS.find(h => h.id === hospitalId);
  if (!hospital) return res.status(404).json({ error:'Not found' });
  const ll     = toLatlng(patient.x, patient.y);
  const distKm = haversine(ll.lat, ll.lng, hospital.lat, hospital.lng).toFixed(2);
  const etaMin = Math.ceil(distKm / 40 * 60);
  const record = {
    id: `d${Date.now()}`,
    hospitalId, hospitalName: hospital.name,
    phone: hospital.phone,
    patient, distanceKm: distKm, etaMin,
    timestamp: new Date().toISOString(),
    status: 'dispatched',
  };
  dispatches.push(record);
  res.status(201).json(record);
});

app.get('/api/dispatches', (req, res) => res.json([...dispatches].reverse()));
app.delete('/api/dispatches', (req, res) => { dispatches=[]; res.json({ok:true}); });

app.get('*', (req, res) => res.sendFile(path.join(__dirname,'public','index.html')));

app.listen(PORT, () => {
  console.log(`\n🏥  MediRoute Mangalore → http://localhost:${PORT}\n`);
  console.log(`   ${HOSPITALS.length} real Mangalore hospitals loaded\n`);
});
