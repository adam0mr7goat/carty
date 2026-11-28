/* Card scanner: finds the card's 4 corners (OpenCV.js) and flattens it
   into a clean, straight image (own perspective warp — works even offline). */
const CardScanner = (() => {
  const CV_URL = 'https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js';
  let loading = null;
  let ok = false;

  function load() {
    if (loading) return loading;
    loading = new Promise(resolve => {
      let settled = false;
      const done = v => { if (settled) return; settled = true; ok = v; resolve(v); };
      const timer = setTimeout(() => done(false), 60000);
      const s = document.createElement('script');
      s.src = CV_URL; s.async = true;
      s.onerror = () => { clearTimeout(timer); done(false); };
      s.onload = () => {
        const c = window.cv;
        if (!c) { clearTimeout(timer); return done(false); }
        const finish = m => {
          clearTimeout(timer);
          if (m && m.Mat) window.cv = m;
          done(!!(window.cv && window.cv.Mat));
        };
        if (c.Mat && c.imread) return finish(c);
        // Never `await` this object: the Emscripten module is a thenable that resolves to itself.
        if (typeof c.then === 'function') c.then(m => finish(m));
        else c.onRuntimeInitialized = () => finish(window.cv);
      };
      document.head.appendChild(s);
    });
    return loading;
  }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  /* Order 4 points as top-left, top-right, bottom-right, bottom-left. */
  function order(pts) {
    const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
    const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
    const sorted = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    // sorted clockwise starting roughly at left/top; rotate so the first is the top-left (min x+y)
    let start = 0, best = Infinity;
    sorted.forEach((p, i) => { if (p.x + p.y < best) { best = p.x + p.y; start = i; } });
    return [0, 1, 2, 3].map(i => sorted[(start + i) % 4]);
  }

  function polyArea(q) {
    let a = 0;
    for (let i = 0; i < 4; i++) { const p = q[i], n = q[(i + 1) % 4]; a += p.x * n.y - n.x * p.y; }
    return Math.abs(a / 2);
  }

  /* Look for the biggest card-shaped quadrilateral in a (small) canvas. */
  function detect(canvas) {
    if (!ok) return null;
    const cv = window.cv;
    const W = canvas.width, H = canvas.height;
    const mats = [];
    const keep = m => (mats.push(m), m);
    try {
      const src = keep(cv.imread(canvas));
      const gray = keep(new cv.Mat());
      cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
      const edges = keep(new cv.Mat());
      cv.Canny(gray, edges, 30, 110);
      const kernel = keep(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5)));
      cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel);
      const contours = keep(new cv.MatVector());
      const hier = keep(new cv.Mat());
      cv.findContours(edges, contours, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

      let best = null, bestArea = 0;
      const minA = W * H * 0.08, maxA = W * H * 0.97;
      for (let i = 0; i < contours.size(); i++) {
        const c = contours.get(i);
        const area = cv.contourArea(c);
        if (area < minA || area > maxA) { c.delete(); continue; }
        const peri = cv.arcLength(c, true);
        const ap = new cv.Mat();
        cv.approxPolyDP(c, ap, 0.02 * peri, true);
        let pts = null;
        if (ap.rows === 4 && cv.isContourConvex(ap)) {
          pts = [];
          for (let j = 0; j < 4; j++) pts.push({ x: ap.data32S[j * 2], y: ap.data32S[j * 2 + 1] });
        } else {
          const r = cv.minAreaRect(c);
          const rArea = r.size.width * r.size.height;
          if (rArea > 0 && area / rArea > 0.86) pts = cv.RotatedRect.points(r).map(p => ({ x: p.x, y: p.y }));
        }
        ap.delete(); c.delete();
        if (!pts) continue;
        const q = order(pts);
        const a = polyArea(q);
        const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
        const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
        const ratio = Math.min(w, h) / Math.max(w, h);
        if (ratio < 0.45 || ratio > 0.95) continue; // cards are ~0.71
        if (a > bestArea) { bestArea = a; best = q; }
      }
      return best;
    } catch (e) {
      console.warn('detect failed', e);
      return null;
    } finally {
      mats.forEach(m => { try { m.delete(); } catch {} });
    }
  }

  /* Solve the 8 unknowns of a homography mapping dst rect -> src quad. */
  function homography(from, to) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const { x, y } = from[i], { x: u, y: v } = to[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    const n = 8;
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      [A[c], A[piv]] = [A[piv], A[c]]; [b[c], b[piv]] = [b[piv], b[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    return b.map((v, i) => v / A[i][i]);
  }

  /* Flatten quad (in source canvas pixels, ordered tl,tr,br,bl) into an outW x outH canvas. */
  function warp(srcCanvas, quad, outW, outH) {
    const sw = srcCanvas.width, sh = srcCanvas.height;
    const sdata = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
    const [a, b, c, d, e, f, g, h] = homography(
      [{ x: 0, y: 0 }, { x: outW, y: 0 }, { x: outW, y: outH }, { x: 0, y: outH }], quad);
    const out = document.createElement('canvas');
    out.width = outW; out.height = outH;
    const octx = out.getContext('2d');
    const img = octx.createImageData(outW, outH);
    const o = img.data;
    let p = 0;
    for (let y = 0; y < outH; y++) {
      const yy = y + 0.5;
      for (let x = 0; x < outW; x++, p += 4) {
        const xx = x + 0.5;
        const den = g * xx + h * yy + 1;
        let sx = (a * xx + b * yy + c) / den - 0.5;
        let sy = (d * xx + e * yy + f) / den - 0.5;
        if (sx < 0) sx = 0; if (sy < 0) sy = 0;
        if (sx > sw - 1.001) sx = sw - 1.001; if (sy > sh - 1.001) sy = sh - 1.001;
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0;
        const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        o[p] = sdata[i00] * w00 + sdata[i10] * w10 + sdata[i01] * w01 + sdata[i11] * w11;
        o[p + 1] = sdata[i00 + 1] * w00 + sdata[i10 + 1] * w10 + sdata[i01 + 1] * w01 + sdata[i11 + 1] * w11;
        o[p + 2] = sdata[i00 + 2] * w00 + sdata[i10 + 2] * w10 + sdata[i01 + 2] * w01 + sdata[i11 + 2] * w11;
        o[p + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    // gentle "scan" clean-up: a touch more contrast & colour
    const final = document.createElement('canvas');
    final.width = outW; final.height = outH;
    const fctx = final.getContext('2d');
    if ('filter' in fctx) fctx.filter = 'contrast(1.06) saturate(1.08) brightness(1.02)';
    fctx.drawImage(out, 0, 0);
    return final;
  }

  return { load, detect, warp, order, ready: () => ok, dist };
})();
