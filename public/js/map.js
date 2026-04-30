// ── Canvas Map Renderer ────────────────────────────────────────────────────────

const COLORS = ['#34d399','#38bdf8','#fbbf24','#a78bfa','#f472b6','#fb923c','#4ade80','#e879f9'];

let _hospitals    = [];
let _patient      = null;
let _nearest      = null;
let _route        = null;
let _ambulancePos = null;
let _divideX      = null;
let _stripDelta   = null;
let _highlightIds = [];
let _algoStep     = null;
let _animFrame    = null;

function mapInit() {
  const canvas = document.getElementById('map');
  if (!canvas) return;

  const resize = () => {
    canvas.width  = canvas.parentElement.clientWidth;
    canvas.height = Math.round(canvas.parentElement.clientWidth * 0.58);
  };
  resize();
  window.addEventListener('resize', resize);

  // start draw loop
  (function loop() {
    mapDraw();
    _animFrame = requestAnimationFrame(loop);
  })();
}

function mapSetState(state) {
  if (state.hospitals    !== undefined) _hospitals    = state.hospitals;
  if (state.patient      !== undefined) _patient      = state.patient;
  if (state.nearest      !== undefined) _nearest      = state.nearest;
  if (state.route        !== undefined) _route        = state.route;
  if (state.ambulancePos !== undefined) _ambulancePos = state.ambulancePos;
  if (state.divideX      !== undefined) _divideX      = state.divideX;
  if (state.stripDelta   !== undefined) _stripDelta   = state.stripDelta;
  if (state.highlightIds !== undefined) _highlightIds = state.highlightIds;
  if (state.algoStep     !== undefined) _algoStep     = state.algoStep;
}

function mapGetClickCoords(e) {
  const canvas = document.getElementById('map');
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width  / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: ((e.clientX - rect.left) * scaleX) / canvas.width,
    y: ((e.clientY - rect.top)  * scaleY) / canvas.height,
  };
}

function mapDraw() {
  const canvas = document.getElementById('map');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  // background
  ctx.fillStyle = '#0a1628';
  ctx.fillRect(0, 0, W, H);

  // grid
  ctx.strokeStyle = 'rgba(148,163,184,0.06)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 12; i++) { ctx.beginPath(); ctx.moveTo(i*W/12,0); ctx.lineTo(i*W/12,H); ctx.stroke(); }
  for (let j = 1; j < 10; j++) { ctx.beginPath(); ctx.moveTo(0,j*H/10); ctx.lineTo(W,j*H/10); ctx.stroke(); }

  // city blocks
  [[1,1,2,1],[4,0,3,2],[8,1,2,2],[0,3,1,3],[3,3,2,2],[6,3,3,2],[9,3,2,3],[1,5,2,2],[4,6,3,2],[8,5,2,3],[0,7,3,2],[5,7,2,2]].forEach(([cx,cy,bw,bh]) => {
    ctx.fillStyle = 'rgba(30,41,59,0.45)';
    ctx.fillRect(cx/12*W+2, cy/10*H+2, bw/12*W-4, bh/10*H-4);
  });

  // divide line
  if (_divideX !== null) {
    const dx = _divideX * W;
    ctx.save();
    ctx.strokeStyle = 'rgba(167,139,250,0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6,4]);
    ctx.beginPath(); ctx.moveTo(dx,0); ctx.lineTo(dx,H); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(167,139,250,0.5)';
    ctx.font = '10px Space Mono';
    ctx.fillText('LEFT',  dx - 38, 16);
    ctx.fillText('RIGHT', dx + 6,  16);
    ctx.restore();
  }

  // strip highlight
  if (_divideX !== null && _stripDelta !== null) {
    const dx = _divideX * W, sw = _stripDelta * W;
    ctx.save();
    ctx.fillStyle   = 'rgba(56,189,248,0.06)';
    ctx.fillRect(dx - sw, 0, sw * 2, H);
    ctx.strokeStyle = 'rgba(56,189,248,0.2)';
    ctx.lineWidth = 1; ctx.setLineDash([4,4]);
    ctx.strokeRect(dx - sw, 0, sw * 2, H);
    ctx.setLineDash([]);
    ctx.restore();
  }

  // route path
  if (_route && _route.length >= 2) {
    ctx.save();
    ctx.strokeStyle = 'rgba(251,191,36,0.2)';
    ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(_route[0].x*W, _route[0].y*H);
    _route.slice(1).forEach(p => ctx.lineTo(p.x*W, p.y*H)); ctx.stroke();
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2;
    ctx.setLineDash([8,6]); ctx.lineDashOffset = -((Date.now()/50) % 14);
    ctx.beginPath(); ctx.moveTo(_route[0].x*W, _route[0].y*H);
    _route.slice(1).forEach(p => ctx.lineTo(p.x*W, p.y*H)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // nearest line
  if (_nearest && _patient && !_route) {
    const px=_patient.x*W, py=_patient.y*H;
    const nx=_nearest.hospital.x*W, ny=_nearest.hospital.y*H;
    ctx.save();
    ctx.strokeStyle = 'rgba(52,211,153,0.25)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(nx,ny); ctx.stroke();
    ctx.strokeStyle = '#34d399'; ctx.lineWidth = 1.5;
    ctx.setLineDash([6,4]);
    ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(nx,ny); ctx.stroke();
    ctx.setLineDash([]);
    // distance label
    const mx=(px+nx)/2, my=(py+ny)/2;
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.beginPath(); ctx.roundRect(mx-30,my-11,60,20,4); ctx.fill();
    ctx.fillStyle = '#34d399'; ctx.font = '10px Space Mono'; ctx.textAlign = 'center';
    ctx.fillText(`${(_nearest.distance*100).toFixed(1)} km`, mx, my+3);
    ctx.restore();
  }

  // hospitals
  _hospitals.forEach((h, i) => {
    const cx = h.x * W, cy = h.y * H;
    const color = COLORS[i % COLORS.length];
    const isNearest = _nearest?.hospital?.id === h.id;
    const isHighlit = _highlightIds.includes(h.id);
    const active    = isNearest || isHighlit;

    // glow for nearest
    if (isNearest && _algoStep === 'result') {
      ctx.save();
      const g = ctx.createRadialGradient(cx,cy,8,cx,cy,36);
      g.addColorStop(0, color + '44'); g.addColorStop(1, color + '00');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx,cy,36,0,Math.PI*2); ctx.fill();
      ctx.restore();
    }

    // ring
    if (active) {
      ctx.save();
      ctx.strokeStyle = isNearest ? '#34d399' : color;
      ctx.lineWidth   = isNearest ? 2.5 : 1.5;
      if (!isNearest) ctx.setLineDash([4,3]);
      ctx.beginPath(); ctx.arc(cx,cy,22,0,Math.PI*2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // icon box
    const sz = isNearest ? 20 : 16;
    ctx.save();
    ctx.fillStyle   = isNearest ? '#34d399' : color;
    ctx.shadowColor = isNearest ? '#34d399' : color;
    ctx.shadowBlur  = active ? 12 : 5;
    ctx.beginPath(); ctx.roundRect(cx-sz/2, cy-sz/2, sz, sz, 4); ctx.fill();
    ctx.restore();

    // cross symbol
    ctx.save();
    ctx.strokeStyle = '#0a1628'; ctx.lineWidth = isNearest ? 2.5 : 2; ctx.lineCap = 'round';
    const arm = sz * 0.28;
    ctx.beginPath(); ctx.moveTo(cx-arm,cy); ctx.lineTo(cx+arm,cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx,cy-arm); ctx.lineTo(cx,cy+arm); ctx.stroke();
    ctx.restore();

    // name label
    ctx.save();
    ctx.fillStyle  = active ? '#f1f5f9' : 'rgba(148,163,184,0.8)';
    ctx.font       = `${active?'500':'400'} 10px DM Sans`;
    ctx.textAlign  = 'center';
    ctx.shadowBlur = 0;
    ctx.fillText(h.name, cx, cy + sz/2 + 13);
    ctx.restore();
  });

  // patient marker
  if (_patient) {
    const px = _patient.x * W, py = _patient.y * H, now = Date.now();
    for (let r = 0; r < 2; r++) {
      const ph = ((now/1200 + r*0.5) % 1);
      ctx.save();
      ctx.beginPath(); ctx.arc(px, py, 12 + ph*24, 0, Math.PI*2);
      ctx.strokeStyle = `rgba(248,113,113,${0.55*(1-ph)})`; ctx.lineWidth = 1.5;
      ctx.stroke(); ctx.restore();
    }
    ctx.save();
    ctx.fillStyle = '#f87171'; ctx.shadowColor = '#f87171'; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI*2); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI*2); ctx.fill();
    ctx.restore();
    // label
    ctx.save();
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.beginPath(); ctx.roundRect(px-26, py+14, 52,16, 4); ctx.fill();
    ctx.fillStyle = '#f87171'; ctx.font = '500 9px Space Mono'; ctx.textAlign = 'center';
    ctx.fillText('PATIENT', px, py+25);
    ctx.restore();
  }

  // ambulance
  if (_ambulancePos) {
    const ax = _ambulancePos.x * W, ay = _ambulancePos.y * H;
    ctx.save();
    ctx.fillStyle = '#fbbf24'; ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 20;
    ctx.beginPath(); ctx.roundRect(ax-14, ay-10, 28, 20, 5); ctx.fill();
    ctx.fillStyle = '#0a1628'; ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowBlur = 0;
    ctx.fillText('🚑', ax, ay);
    ctx.restore();
  }
}
