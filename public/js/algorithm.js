// ── Closest Pair of Points — Divide & Conquer ─────────────────────────────────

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

  // strip check
  const strip = sorted
    .filter(h => Math.abs(h.x - midX) < delta)
    .sort((a, b) => a.y - b.y);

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
  if (!list || !list.length) return null;
  const sorted = [...list].sort((a, b) => a.x - b.x);
  return divideConquer(sorted, target);
}

// build step-by-step trace for UI animation
function getAlgoTrace(list, target) {
  if (!list.length || !target) return [];
  const sorted = [...list].sort((a, b) => a.x - b.x);
  const mid    = Math.floor(sorted.length / 2);
  const divX   = sorted[mid] ? sorted[mid].x : 0;

  const lBest = bruteClosest(sorted.slice(0, mid), target);
  const rBest = bruteClosest(sorted.slice(mid),    target);
  const cb    = lBest.distance < rBest.distance ? lBest : rBest;
  const strip = sorted.filter(h => Math.abs(h.x - divX) < cb.distance);
  const final = closestHospital(list, target);

  return [
    { id:'sort',    detail:`Sorted ${sorted.length} hospitals by x-coordinate`,          divideX: null,  stripDelta: null, highlightIds: sorted.map(h=>h.id) },
    { id:'divide',  detail:`Divided at x = ${(divX*100).toFixed(1)}`,                   divideX: divX,  stripDelta: null, highlightIds: [] },
    { id:'conquer', detail:`Left best: ${lBest.hospital?.name}  |  Right: ${rBest.hospital?.name}`, divideX: null, stripDelta: null, highlightIds: [lBest.hospital?.id, rBest.hospital?.id].filter(Boolean) },
    { id:'strip',   detail:`${strip.length} candidates in strip (δ = ${(cb.distance*100).toFixed(1)} km)`, divideX: divX, stripDelta: cb.distance, highlightIds: strip.map(h=>h.id) },
    { id:'result',  detail:`✔ ${final?.hospital?.name} — ${(final?.distance*100).toFixed(2)} km`, divideX: null, stripDelta: null, highlightIds: [final?.hospital?.id], final: true },
  ];
}

// A* route from hospital to patient on a 20×20 grid
function generateRoute(from, to) {
  const COLS = 20, ROWS = 20;
  const cell = pt => ({ c: Math.max(0,Math.min(COLS-1,Math.round(pt.x*COLS))), r: Math.max(0,Math.min(ROWS-1,Math.round(pt.y*ROWS))) });
  const norm = ({c,r}) => ({ x: c/COLS, y: r/ROWS });
  const key  = (c,r) => `${c},${r}`;
  const s = cell(from), e = cell(to);
  const h = (c,r) => Math.abs(c-e.c)+Math.abs(r-e.r);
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
      if(nc<0||nc>=COLS||nr<0||nr>=ROWS) continue;
      const nk=key(nc,nr); if(closed.has(nk)) continue;
      const ng=gMap[ck]+(dc!==0&&dr!==0?1.4:1);
      if(gMap[nk]===undefined||ng<gMap[nk]){gMap[nk]=ng;par[nk]={c:cur.c,r:cur.r};open.push({c:nc,r:nr,g:ng,f:ng+h(nc,nr)});}
    }
  }
  if(!found) return [from,to];
  const path=[]; let cur={c:e.c,r:e.r};
  while(cur){path.unshift(norm(cur));const p=par[key(cur.c,cur.r)];if(!p||(p.c===cur.c&&p.r===cur.r))break;cur=p;}
  if(!path.length||path[0].x!==from.x) path.unshift(from);
  path.push(to); return path;
}
