/* ============ Carty — live night-stadium scene ============
   Two canvases around the CSS turf:
   - #standsCv (behind the turf): roof, stands, crowd, light spill on the crowd
   - #fxCv (in front of the turf): floodlights, beams, LED boards, fog, dust, camera flashes */
const Stadium = (() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T0 = performance.now();
  let back, fx, bctx, fctx, W, H, d, horizon, standTop, boardH;
  let crowd, beams, ledStrip;
  let flashes = [], fog = [], dust = [], burstLeft = 0;
  const par = { x: 0, y: 0 }, parT = { x: 0, y: 0 };
  const turfWrap = () => document.querySelector('.turf-wrap');

  // floodlight banks: position (fraction of screen) + switch-on delay (s)
  const LIGHTS = [
    { x: 0.13, y: 0.075, on: 0.35 }, { x: 0.87, y: 0.075, on: 0.75 },
    { x: -0.06, y: 0.12, on: 0.55 }, { x: 1.06, y: 0.12, on: 0.95 },
  ];

  const rand = (a, b) => a + Math.random() * (b - a);

  function lightLevel(t, delay) {
    if (reduce) return 1;
    const k = t - delay;
    if (k < 0) return 0;
    if (k < 0.08) return 1;
    if (k < 0.15) return 0.08;
    if (k < 0.26) return 0.9;
    if (k < 0.32) return 0.3;
    return Math.min(1, 0.75 + (k - 0.32) * 1.5);
  }

  function resize() {
    d = Math.min(1.5, window.devicePixelRatio || 1);
    W = Math.round(innerWidth * d); H = Math.round(innerHeight * d);
    back.width = fx.width = W; back.height = fx.height = H;
    horizon = H * 0.36;
    standTop = H * 0.155;
    boardH = Math.max(7 * d, H * 0.016);
    buildCrowd(); buildBeams(); buildLed();
    fog = Array.from({ length: 6 }, () => ({ x: rand(-0.2, 1.2) * W, y: rand(horizon - H * 0.04, H * 0.85), r: rand(0.22, 0.42) * H, v: rand(0.006, 0.018) * d * (Math.random() < 0.5 ? -1 : 1), a: rand(0.025, 0.055) }));
    dust = Array.from({ length: 80 }, () => ({ x: Math.random() * W, y: Math.random() * H * 0.8, r: rand(0.3, 1.6) * d, vx: rand(-0.08, 0.08) * d, vy: rand(0.02, 0.12) * d, a: rand(0.15, 0.6), p: Math.random() * 6 }));
  }

  function buildCrowd() {
    const pad = 30 * d;
    crowd = document.createElement('canvas');
    crowd.width = W + pad * 2; crowd.height = Math.ceil(horizon);
    const c = crowd.getContext('2d');
    const cw = crowd.width;
    // roof underside
    const roof = c.createLinearGradient(0, standTop - H * 0.05, 0, standTop);
    roof.addColorStop(0, 'rgba(0,0,0,0)'); roof.addColorStop(1, '#07090c');
    c.fillStyle = roof; c.fillRect(0, standTop - H * 0.05, cw, H * 0.05);
    // stands body
    const g = c.createLinearGradient(0, standTop, 0, horizon);
    g.addColorStop(0, '#0d1117'); g.addColorStop(0.55, '#07090b'); g.addColorStop(1, '#020303');
    c.fillStyle = g; c.fillRect(0, standTop, cw, horizon - standTop);
    // roof edge light strip
    c.fillStyle = 'rgba(190,210,240,.22)'; c.fillRect(0, standTop, cw, 1.2 * d);
    c.fillStyle = 'rgba(190,210,240,.06)'; c.fillRect(0, standTop + 1.2 * d, cw, 4 * d);
    // tiers
    const band = horizon - boardH - standTop;
    for (let i = 1; i <= 3; i++) {
      const y = standTop + band * (i / 4);
      c.fillStyle = 'rgba(255,255,255,.035)'; c.fillRect(0, y, cw, 1 * d);
      c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, y + d, cw, 2 * d);
    }
    // aisles
    for (let x = rand(0, 60) * d; x < cw; x += rand(70, 110) * d) {
      c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(x, standTop + 4 * d, 3 * d, band);
    }
    // crowd: thousands of tiny people catching the light
    const n = Math.round(cw * band / (26 * d * d));
    const palette = ['255,255,255', '255,255,255', '210,220,235', '160,120,255', '90,210,130', '255,214,170', '255,90,90'];
    for (let i = 0; i < n; i++) {
      const y = standTop + 6 * d + Math.random() * (band - 8 * d);
      const depth = (y - standTop) / band;
      const x = Math.random() * cw;
      c.globalAlpha = rand(0.05, 0.22) * (1.1 - depth * 0.5);
      c.fillStyle = `rgb(${palette[(Math.random() * palette.length) | 0]})`;
      const r = rand(0.5, 1.2) * d * (0.8 + depth * 0.6);
      c.fillRect(x, y, r * 1.3, r * 1.9);
    }
    c.globalAlpha = 1;
  }

  function buildBeams() {
    beams = document.createElement('canvas');
    beams.width = W; beams.height = H;
    const c = beams.getContext('2d');
    if ('filter' in c) c.filter = `blur(${Math.round(26 * d)}px)`;
    c.globalCompositeOperation = 'lighter';
    LIGHTS.forEach(L => {
      const lx = L.x * W, ly = L.y * H;
      const tx = W * (0.5 + (0.5 - L.x) * 0.15), ty = H * 0.92;
      const spread = W * 0.42;
      const gr = c.createLinearGradient(lx, ly, tx, ty);
      gr.addColorStop(0, 'rgba(225,235,255,.34)');
      gr.addColorStop(0.5, 'rgba(210,225,255,.12)');
      gr.addColorStop(1, 'rgba(210,225,255,0)');
      c.fillStyle = gr;
      c.beginPath(); c.moveTo(lx - 10 * d, ly); c.lineTo(lx + 10 * d, ly); c.lineTo(tx + spread / 2, ty); c.lineTo(tx - spread / 2, ty); c.closePath(); c.fill();
    });
  }

  function buildLed() {
    const h = Math.ceil(boardH);
    const text = '  CARTY   ✦   MADE BY ADÃO   ✦   THE FOOTBALL CARD COLLECTION   ✦ ';
    const font = `800 ${Math.round(h * 0.62)}px Archivo, Inter Tight, system-ui, sans-serif`;
    const m = document.createElement('canvas').getContext('2d');
    m.font = font;
    const tw = Math.ceil(m.measureText(text).width);
    ledStrip = document.createElement('canvas');
    ledStrip.width = tw; ledStrip.height = h;
    const c = ledStrip.getContext('2d');
    const bg = c.createLinearGradient(0, 0, tw, 0);
    bg.addColorStop(0, '#1a0b3d'); bg.addColorStop(0.5, '#08210f'); bg.addColorStop(1, '#1a0b3d');
    c.fillStyle = bg; c.fillRect(0, 0, tw, h);
    c.font = font; c.textBaseline = 'middle';
    const tg = c.createLinearGradient(0, 0, tw, 0);
    tg.addColorStop(0, '#c9b3ff'); tg.addColorStop(0.33, '#ffffff'); tg.addColorStop(0.66, '#7cf0a3'); tg.addColorStop(1, '#c9b3ff');
    c.shadowColor = 'rgba(170,140,255,.9)'; c.shadowBlur = h * 0.4;
    c.fillStyle = tg; c.fillText(text, 0, h * 0.54);
    // LED pixel grid
    c.shadowBlur = 0; c.fillStyle = 'rgba(0,0,0,.35)';
    for (let y = 0; y < h; y += Math.max(2, Math.round(d * 1.5))) c.fillRect(0, y, tw, 1);
  }

  function spawnFlash() {
    const band = horizon - boardH - standTop;
    flashes.push({ x: Math.random() * W, y: standTop + band * rand(0.1, 0.95), born: performance.now(), life: rand(160, 320), s: rand(0.7, 1.4) });
  }

  function drawBack(t, levels) {
    bctx.clearRect(0, 0, W, H);
    bctx.drawImage(crowd, -30 * d + par.x * 10 * d, par.y * 4 * d);
    // light spilling onto the crowd under each tower
    bctx.globalCompositeOperation = 'lighter';
    LIGHTS.forEach((L, i) => {
      const lv = levels[i]; if (!lv) return;
      const x = L.x * W + par.x * 10 * d;
      const g = bctx.createRadialGradient(x, horizon * 0.7, 0, x, horizon * 0.7, W * 0.45);
      g.addColorStop(0, `rgba(170,190,230,${0.10 * lv})`); g.addColorStop(1, 'rgba(170,190,230,0)');
      bctx.fillStyle = g; bctx.fillRect(0, standTop, W, horizon - standTop);
    });
    bctx.globalCompositeOperation = 'source-over';
  }

  function drawFx(t, levels, now) {
    const c = fctx;
    c.clearRect(0, 0, W, H);
    const avg = levels.reduce((a, b) => a + b, 0) / levels.length;
    c.globalCompositeOperation = 'lighter';

    // volumetric beams (gently breathing)
    if (avg > 0) {
      c.globalAlpha = avg * (0.85 + 0.15 * Math.sin(t * 0.6));
      c.drawImage(beams, par.x * 14 * d, par.y * 8 * d);
      c.globalAlpha = 1;
    }

    // floodlight banks + anamorphic lens flares
    LIGHTS.forEach((L, i) => {
      const lv = levels[i]; if (!lv) return;
      const x = L.x * W + par.x * 16 * d, y = L.y * H + par.y * 10 * d;
      const flick = lv * (0.97 + 0.03 * Math.sin(t * 7 + i * 2));
      let g = c.createRadialGradient(x, y, 0, x, y, H * 0.2);
      g.addColorStop(0, `rgba(235,242,255,${0.42 * flick})`); g.addColorStop(0.25, `rgba(200,215,255,${0.12 * flick})`); g.addColorStop(1, 'rgba(200,215,255,0)');
      c.fillStyle = g; c.fillRect(x - H * 0.2, y - H * 0.2, H * 0.4, H * 0.4);
      // horizontal streak
      c.save(); c.translate(x, y); c.scale(1, 0.022);
      g = c.createRadialGradient(0, 0, 0, 0, 0, W * 0.6);
      g.addColorStop(0, `rgba(150,180,255,${0.5 * flick})`); g.addColorStop(1, 'rgba(150,180,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, W * 0.6, 0, Math.PI * 2); c.fill();
      c.restore();
      // LED panel (4 x 3 lamps)
      const pw = Math.min(W * 0.09, 70 * d), ph = pw * 0.55, gap = pw / 4;
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) {
        const lx = x - pw / 2 + k * gap + gap / 2, ly = y - ph / 2 + r * (ph / 3) + ph / 6;
        const lg = c.createRadialGradient(lx, ly, 0, lx, ly, gap * 0.7);
        lg.addColorStop(0, `rgba(255,255,255,${flick})`); lg.addColorStop(0.35, `rgba(230,240,255,${0.5 * flick})`); lg.addColorStop(1, 'rgba(230,240,255,0)');
        c.fillStyle = lg; c.fillRect(lx - gap, ly - gap, gap * 2, gap * 2);
      }
      // little lens ghosts toward screen centre
      for (let k = 1; k <= 3; k++) {
        const gx = x + (W / 2 - x) * k * 0.45, gy = y + (H * 0.55 - y) * k * 0.45, gr = (6 + k * 7) * d;
        const hg = c.createRadialGradient(gx, gy, 0, gx, gy, gr);
        hg.addColorStop(0, `rgba(170,140,255,${0.05 * flick})`); hg.addColorStop(0.7, `rgba(120,230,170,${0.035 * flick})`); hg.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = hg; c.beginPath(); c.arc(gx, gy, gr, 0, Math.PI * 2); c.fill();
      }
    });

    // drifting fog over the pitch
    fog.forEach(f => {
      if (!reduce) { f.x += f.v; if (f.x > W + f.r) f.x = -f.r; if (f.x < -f.r) f.x = W + f.r; }
      const g = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      g.addColorStop(0, `rgba(190,205,230,${f.a * avg})`); g.addColorStop(1, 'rgba(190,205,230,0)');
      c.fillStyle = g; c.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    });

    // camera flashes in the crowd
    if (!reduce && avg > 0.5) {
      if (Math.random() < 0.035) spawnFlash();
      if (burstLeft > 0) { const n = Math.min(burstLeft, 3); for (let i = 0; i < n; i++) spawnFlash(); burstLeft -= n; }
    }
    flashes = flashes.filter(f => now - f.born < f.life);
    flashes.forEach(f => {
      const k = (now - f.born) / f.life, a = 1 - k;
      const x = f.x + par.x * 10 * d, r = 12 * d * f.s;
      const g = c.createRadialGradient(x, f.y, 0, x, f.y, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.2, `rgba(230,240,255,${0.5 * a})`); g.addColorStop(1, 'rgba(230,240,255,0)');
      c.fillStyle = g; c.fillRect(x - r, f.y - r, r * 2, r * 2);
      c.fillStyle = `rgba(255,255,255,${0.35 * a})`;
      c.fillRect(x - r * 1.4, f.y - 0.5 * d, r * 2.8, d);
    });

    c.globalCompositeOperation = 'source-over';

    // LED advertising boards at the edge of the pitch + glow on the grass
    if (avg > 0) {
      const y = horizon - boardH + par.y * 4 * d;
      c.fillStyle = '#020302'; c.fillRect(0, y - 2 * d, W, boardH + 3 * d);
      const off = reduce ? 0 : (t * 60 * d) % ledStrip.width;
      c.globalAlpha = Math.min(1, avg * 1.1);
      for (let x = -off; x < W; x += ledStrip.width) c.drawImage(ledStrip, x, y);
      // soft reflection on the turf
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = 0.14 * avg;
      c.save(); c.translate(0, y + boardH * 2 + 2 * d); c.scale(1, -1.6);
      for (let x = -off; x < W; x += ledStrip.width) c.drawImage(ledStrip, x, 0);
      c.restore();
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    }

    // dust in the light
    if (!reduce) {
      c.globalCompositeOperation = 'lighter';
      dust.forEach(p => {
        p.x += p.vx; p.y += p.vy;
        if (p.y > H * 0.8) { p.y = -4; p.x = Math.random() * W; }
        c.globalAlpha = p.a * avg * (0.55 + 0.45 * Math.sin(t * 1.2 + p.p));
        c.fillStyle = '#eef4ff';
        c.beginPath(); c.arc(p.x + par.x * 20 * d, p.y, p.r, 0, Math.PI * 2); c.fill();
      });
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    }
  }

  function frame(now) {
    const t = (now - T0) / 1000;
    par.x += (parT.x - par.x) * 0.05; par.y += (parT.y - par.y) * 0.05;
    const levels = LIGHTS.map(L => lightLevel(t, L.on));
    drawBack(t, levels);
    drawFx(t, levels, now);
    const tw = turfWrap();
    if (tw) tw.style.transform = `translate3d(${(-par.x * 8).toFixed(2)}px, ${(par.y * 3).toFixed(2)}px, 0)`;
    if (reduce && t > 0.1) return; // one static frame is enough
    if (document.hidden) setTimeout(() => requestAnimationFrame(frame), 400);
    else requestAnimationFrame(frame);
  }

  function init() {
    back = document.getElementById('standsCv');
    fx = document.getElementById('fxCv');
    if (!back || !fx) return;
    bctx = back.getContext('2d'); fctx = fx.getContext('2d');
    resize();
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 150); });
    addEventListener('pointermove', e => { parT.x = (e.clientX / innerWidth - 0.5) * 2; parT.y = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });
    addEventListener('deviceorientation', e => {
      if (e.gamma == null) return;
      parT.x = Math.max(-1, Math.min(1, e.gamma / 25));
      parT.y = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
    }, { passive: true });
    // the LED font may arrive after first paint
    document.fonts?.ready.then(() => buildLed());
    requestAnimationFrame(frame);
  }

  return { init, burst: (n = 40) => { burstLeft += n; } };
})();
