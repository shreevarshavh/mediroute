// ── Canvas Map Renderer — Mangalore Region ────────────────────────────────────

const H_COLORS = [
  '#3b82f6','#10b981','#f59e0b','#8b5cf6',
  '#ec4899','#06b6d4','#84cc16','#f97316',
  '#ef4444','#6366f1'
];

let MAP = {
  hospitals:    [],
  patient:      null,
  nearest:      null,
  allDistances: [],
  route:        null,
  ambulancePos: null,
  divideX:      null,
  stripDelta:   null,
  highlightIds: [],
  algoStep:     null,
  showAllLines: false,
  _hoverPos:    null,
};

let _raf = null;

// ── Init ──────────────────────────────────────────────────────────────────────
function mapInit() {
  const canvas = document.getElementById('map');

  const resize = () => {
    const shell  = canvas.parentElement;
    canvas.width  = shell.clientWidth;
    canvas.height = shell.clientHeight;
  };
  resize();
  window.addEventListener('resize', resize);

  canvas.addEventListener('click', onCanvasClick);
  canvas.addEventListener('mousemove', e => {
    const r = canvas.getBoundingClientRect();
    MAP._hoverPos = {
      x: (e.clientX - r.left) / r.width,
      y: (e.clientY - r.top)  / r.height,
    };
  });
  canvas.addEventListener('mouseleave', () => { MAP._hoverPos = null; });

  (function loop() { drawMap(); _raf = requestAnimationFrame(loop); })();
}

function mapSet(u) { Object.assign(MAP, u); }

function mapGetCoords(e) {
  const canvas = document.getElementById('map');
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) / r.width,
    y: (e.clientY - r.top)  / r.height,
  };
}

// ── Draw ──────────────────────────────────────────────────────────────────────
function drawMap() {
  const canvas = document.getElementById('map');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  if (!W || !H) return;

  ctx.clearRect(0, 0, W, H);

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#070d1a');
  bg.addColorStop(1, '#090f1e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  drawGrid(ctx, W, H);
  drawRoads(ctx, W, H);
  drawWater(ctx, W, H);
  drawDivide(ctx, W, H);
  drawStrip(ctx, W, H);
  drawAllLines(ctx, W, H);
  drawNearestLine(ctx, W, H);
  drawRoute(ctx, W, H);
  drawHospitals(ctx, W, H);
  drawPatient(ctx, W, H);
  drawAmbulance(ctx, W, H);
}

function drawGrid(ctx, W, H) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.028)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 16; i++) {
    ctx.beginPath(); ctx.moveTo(i*W/16, 0); ctx.lineTo(i*W/16, H); ctx.stroke();
  }
  for (let j = 1; j < 12; j++) {
    ctx.beginPath(); ctx.moveTo(0, j*H/12); ctx.lineTo(W, j*H/12); ctx.stroke();
  }
  ctx.restore();
}

function drawWater(ctx, W, H) {
  // Arabian Sea hint — left edge
  const g = ctx.createLinearGradient(0, 0, W*0.1, 0);
  g.addColorStop(0, 'rgba(6,182,212,0.08)');
  g.addColorStop(1, 'rgba(6,182,212,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W*0.1, H);
}

function drawRoads(ctx, W, H) {
  const roads = [
    // NH 66 — main N-S artery
    [[0.42,0.02],[0.43,0.25],[0.44,0.50],[0.44,0.75],[0.45,1.0]],
    // Hampankatta-Kankanady
    [[0.0,0.44],[0.20,0.44],[0.42,0.43],[0.65,0.42]],
    // Mangalore-Udupi road (NE)
    [[0.44,0.10],[0.60,0.14],[0.78,0.08],[0.95,0.04]],
    // Bejai main road
    [[0.44,0.54],[0.55,0.59],[0.70,0.64],[0.85,0.68]],
    // Light House Hill
    [[0.18,0.28],[0.30,0.36],[0.42,0.43]],
    // KS Rao road
    [[0.36,0.57],[0.42,0.50],[0.44,0.42]],
    // Pandeshwar-Kodialbail
    [[0.44,0.43],[0.55,0.38],[0.68,0.34]],
    // Falnir road
    [[0.44,0.30],[0.52,0.26],[0.64,0.22]],
  ];

  roads.forEach((pts, i) => {
    ctx.save();
    // Glow
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(pts[0][0]*W, pts[0][1]*H);
    pts.slice(1).forEach(([x,y]) => ctx.lineTo(x*W, y*H)); ctx.stroke();
    // Road
    ctx.strokeStyle = 'rgba(148,163,184,0.1)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(pts[0][0]*W, pts[0][1]*H);
    pts.slice(1).forEach(([x,y]) => ctx.lineTo(x*W, y*H)); ctx.stroke();
    ctx.restore();
  });
}

function drawDivide(ctx, W, H) {
  if (MAP.divideX === null) return;
  const dx = MAP.divideX * W;
  ctx.save();
  ctx.strokeStyle = 'rgba(139,92,246,0.5)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6,4]);
  ctx.beginPath(); ctx.moveTo(dx,0); ctx.lineTo(dx,H); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '500 9px JetBrains Mono';
  ctx.fillStyle = 'rgba(139,92,246,0.6)';
  ctx.textAlign = 'right';
  ctx.fillText('LEFT', dx - 6, 16);
  ctx.textAlign = 'left';
  ctx.fillText('RIGHT', dx + 6, 16);
  ctx.restore();
}

function drawStrip(ctx, W, H) {
  if (MAP.divideX === null || MAP.stripDelta === null) return;
  const dx = MAP.divideX * W;
  const sw = MAP.stripDelta * W;
  ctx.save();
  ctx.fillStyle = 'rgba(59,130,246,0.05)';
  ctx.fillRect(dx-sw, 0, sw*2, H);
  ctx.strokeStyle = 'rgba(59,130,246,0.2)';
  ctx.lineWidth = 1; ctx.setLineDash([3,4]);
  ctx.strokeRect(dx-sw, 0, sw*2, H);
  ctx.setLineDash([]);
  ctx.font = '500 8px JetBrains Mono';
  ctx.fillStyle = 'rgba(59,130,246,0.35)';
  ctx.textAlign = 'center';
  ctx.fillText('STRIP', dx - sw*0.5, H - 8);
  ctx.fillText('STRIP', dx + sw*0.5, H - 8);
  ctx.restore();
}

function drawAllLines(ctx, W, H) {
  if (!MAP.patient || !MAP.showAllLines) return;
  MAP.hospitals.forEach(h => {
    if (MAP.nearest?.hospital?.id === h.id) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2,5]);
    ctx.beginPath();
    ctx.moveTo(MAP.patient.x*W, MAP.patient.y*H);
    ctx.lineTo(h.x*W, h.y*H);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  });
}

function drawNearestLine(ctx, W, H) {
  if (!MAP.nearest || !MAP.patient || MAP.route) return;
  const px = MAP.patient.x*W, py = MAP.patient.y*H;
  const nx = MAP.nearest.hospital.x*W, ny = MAP.nearest.hospital.y*H;

  ctx.save();
  // Glow
  ctx.strokeStyle = 'rgba(16,185,129,0.12)';
  ctx.lineWidth = 12; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(nx,ny); ctx.stroke();
  // Line
  ctx.strokeStyle = '#10b981'; ctx.lineWidth = 1.5;
  ctx.setLineDash([8,4]);
  ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(nx,ny); ctx.stroke();
  ctx.setLineDash([]);
  // Distance label
  const mx=(px+nx)/2, my=(py+ny)/2;
  const dist = MAP.nearest.distanceKm || (MAP.nearest.distance*100).toFixed(1);
  const lbl  = `${dist} km`;
  ctx.font = '500 10px JetBrains Mono';
  const tw = ctx.measureText(lbl).width;
  ctx.fillStyle = 'rgba(7,13,26,0.92)';
  ctx.beginPath(); ctx.roundRect(mx-tw/2-7, my-10, tw+14, 20, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(16,185,129,0.3)'; ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#6ee7b7';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(lbl, mx, my);
  ctx.restore();
}

function drawRoute(ctx, W, H) {
  if (!MAP.route || MAP.route.length < 2) return;
  ctx.save();
  // Glow
  ctx.strokeStyle = 'rgba(245,158,11,0.12)';
  ctx.lineWidth = 14; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(MAP.route[0].x*W, MAP.route[0].y*H);
  MAP.route.slice(1).forEach(p => ctx.lineTo(p.x*W, p.y*H)); ctx.stroke();
  // Road
  ctx.strokeStyle = 'rgba(245,158,11,0.3)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(MAP.route[0].x*W, MAP.route[0].y*H);
  MAP.route.slice(1).forEach(p => ctx.lineTo(p.x*W, p.y*H)); ctx.stroke();
  // Dashes
  ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2;
  ctx.setLineDash([10,8]); ctx.lineDashOffset = -((Date.now()/50)%18);
  ctx.beginPath(); ctx.moveTo(MAP.route[0].x*W, MAP.route[0].y*H);
  MAP.route.slice(1).forEach(p => ctx.lineTo(p.x*W, p.y*H)); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawHospitals(ctx, W, H) {
  MAP.hospitals.forEach((h, i) => {
    const cx = h.x*W, cy = h.y*H;
    const color      = H_COLORS[i % H_COLORS.length];
    const isNearest  = MAP.nearest?.hospital?.id === h.id;
    const isHighlit  = MAP.highlightIds.includes(h.id);
    const isDimmed   = MAP.highlightIds.length > 0 && !isHighlit && !isNearest;

    ctx.save();
    ctx.globalAlpha = isDimmed ? 0.2 : 1;

    // Nearest glow
    if (isNearest && MAP.algoStep === 'result') {
      const pulse = (Math.sin(Date.now()/500) + 1) / 2;
      const g = ctx.createRadialGradient(cx,cy,4,cx,cy,36);
      g.addColorStop(0, `rgba(16,185,129,${0.2 + pulse*0.1})`);
      g.addColorStop(1, 'rgba(16,185,129,0)');
      ctx.globalAlpha = isDimmed ? 0 : 1;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx,cy,36,0,Math.PI*2); ctx.fill();
    }

    ctx.globalAlpha = isDimmed ? 0.2 : 1;

    // Ring
    if (isHighlit || isNearest) {
      ctx.strokeStyle = isNearest ? '#10b981' : color;
      ctx.lineWidth   = isNearest ? 2 : 1.2;
      ctx.globalAlpha = isDimmed ? 0 : (isNearest ? 1 : 0.7);
      if (!isNearest) ctx.setLineDash([3,3]);
      ctx.beginPath(); ctx.arc(cx,cy,20,0,Math.PI*2); ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.globalAlpha = isDimmed ? 0.2 : 1;

    // Hospital icon
    const sz = isNearest ? 18 : 14;
    ctx.shadowColor = isNearest ? '#10b981' : color;
    ctx.shadowBlur  = isNearest ? 16 : isHighlit ? 10 : 4;
    ctx.fillStyle   = isNearest ? '#10b981' : color;
    ctx.beginPath(); ctx.roundRect(cx-sz/2, cy-sz/2, sz, sz, 3); ctx.fill();

    // Cross
    ctx.shadowBlur  = 0;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = isNearest ? 2.5 : 2; ctx.lineCap = 'round';
    const arm = sz * 0.27;
    ctx.beginPath(); ctx.moveTo(cx-arm,cy); ctx.lineTo(cx+arm,cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx,cy-arm); ctx.lineTo(cx,cy+arm); ctx.stroke();

    // Label
    ctx.globalAlpha = isDimmed ? 0.15 : (isNearest||isHighlit ? 1 : 0.65);
    ctx.shadowBlur  = 0;
    const words = h.name.split(' ');
    const lbl   = words.length > 1 ? `${words[0]} ${words[1]}` : words[0];
    ctx.font = `${isNearest?'600':'500'} 9px Instrument Sans, sans-serif`;
    const tw = ctx.measureText(lbl).width;
    ctx.fillStyle = 'rgba(7,13,26,0.85)';
    ctx.beginPath(); ctx.roundRect(cx-tw/2-4, cy+sz/2+2, tw+8, 13, 3); ctx.fill();
    ctx.fillStyle = isNearest ? '#6ee7b7' : color;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(lbl, cx, cy+sz/2+9);

    ctx.restore();
  });
}

function drawPatient(ctx, W, H) {
  if (!MAP.patient) return;
  const px = MAP.patient.x*W, py = MAP.patient.y*H;
  const now = Date.now();

  // Pulse rings
  for (let r = 0; r < 3; r++) {
    const ph = ((now/1600 + r*0.33) % 1);
    ctx.save();
    ctx.beginPath(); ctx.arc(px,py, 8+ph*24, 0, Math.PI*2);
    ctx.strokeStyle = `rgba(239,68,68,${0.4*(1-ph)})`;
    ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
  }

  // Core
  ctx.save();
  ctx.fillStyle = '#ef4444'; ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 18;
  ctx.beginPath(); ctx.arc(px,py,9,0,Math.PI*2); ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(px,py,3.5,0,Math.PI*2); ctx.fill();
  ctx.restore();

  // Label
  ctx.save();
  const lbl = 'PATIENT';
  ctx.font = '500 8px JetBrains Mono';
  const tw = ctx.measureText(lbl).width;
  ctx.fillStyle = 'rgba(7,13,26,0.9)';
  ctx.beginPath(); ctx.roundRect(px-tw/2-5, py+13, tw+10, 14, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(239,68,68,0.3)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#fca5a5';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(lbl, px, py+20);
  ctx.restore();
}

function drawAmbulance(ctx, W, H) {
  if (!MAP.ambulancePos) return;
  const ax = MAP.ambulancePos.x*W, ay = MAP.ambulancePos.y*H;

  ctx.save();
  // Glow
  ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 20;
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath(); ctx.roundRect(ax-14, ay-9, 28, 18, 4); ctx.fill();
  ctx.restore();

  // Icon — simple ambulance silhouette
  ctx.save();
  ctx.fillStyle = '#0d1320';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('AMB', ax, ay);
  ctx.restore();
}
