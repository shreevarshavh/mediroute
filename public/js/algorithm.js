// ── Closest Pair of Points — Divide & Conquer (client side) ──────────────────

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
  const rBest = divideConquer(sorted.slice(mid), target);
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
  if (!list || !list.length) return null;
  return divideConquer([...list].sort((a,b) => a.x - b.x), target);
}

// Haversine real-world distance in km
function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
