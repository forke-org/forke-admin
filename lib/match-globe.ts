/**
 * @fileoverview Forke Platform
 * @copyright (c) 2026 Forke Inc. (https://www.forke.space/)
 *
 * Source-Available License (Non-Commercial / Fair Source).
 * This source code is open for inspection, learning, and personal development.
 * Commercial use, hosting, or resale as a paid service without an explicit
 * commercial license from Forke Inc. is strictly prohibited.
 */

type Vec = [number, number, number];
type Pin = { v: Vec; role: 'founder' | 'developer'; phase: number; lit: number; busy: boolean };
type Match = { f: Pin; d: Pin; start: number; draw: number; hold: number; fade: number; height: number };

export function mountMatchGlobe(canvas: HTMLCanvasElement, landB64: string): () => void {
  const raw = atob(landB64);
  const land = new Uint8Array(360 * 180);
  for (let i = 0; i < raw.length; i++) {
    const byte = raw.charCodeAt(i);
    for (let b = 0; b < 8; b++) land[i * 8 + b] = (byte >> (7 - b)) & 1;
  }
  const isLand = (lat: number, lon: number) => {
    let x = Math.floor(((lon + 180) % 360 + 360) % 360);
    let y = Math.floor(90 - lat);
    if (y < 0) y = 0; if (y > 179) y = 179;
    return land[y * 360 + x] === 1;
  };

  const CITIES: [number, number][] = [
    [19.08, 72.88], [28.61, 77.21], [12.97, 77.59], [1.35, 103.82], [35.68, 139.69], [37.57, 126.98],
    [22.32, 114.17], [-33.87, 151.21], [25.2, 55.27], [30.04, 31.24], [-1.29, 36.82], [6.52, 3.38],
    [-26.2, 28.05], [51.51, -0.13], [48.86, 2.35], [52.52, 13.4], [59.33, 18.07], [40.42, -3.7],
    [41.01, 28.98], [55.76, 37.62], [40.71, -74.01], [37.77, -122.42], [43.65, -79.38], [19.43, -99.13],
    [-23.55, -46.63], [-34.6, -58.38], [4.71, -74.07], [64.15, -21.94], [-36.85, 174.76], [14.6, 120.98],
  ];

  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  let W = 0, H = 0, dpr = 1, R = 0, CX = 0, CY = 0, CW = 8, CH = 13;
  const FONT = '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  const RAMP = ' .,:;-=+*#%@';
  const TILT = -0.32;

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    R = Math.min(H * 0.49, W * 0.95);
    CX = 0; CY = H * 0.5;
    CW = Math.max(6, Math.round(R / 48));
    CH = Math.round(CW * 1.6);
  }

  const toVec = (lat: number, lon: number): Vec => {
    const a = (lat * Math.PI) / 180, b = (lon * Math.PI) / 180;
    return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
  };
  function view(v: Vec, spin: number): Vec {
    const cs = Math.cos(spin), sn = Math.sin(spin);
    const x1 = v[0] * cs + v[2] * sn, z1 = -v[0] * sn + v[2] * cs, y1 = v[1];
    const ct = Math.cos(TILT), st = Math.sin(TILT);
    return [x1, y1 * ct - z1 * st, y1 * st + z1 * ct];
  }
  const project = (p: Vec, lift = 1): [number, number] => [CX + p[0] * R * lift, CY - p[1] * R * lift];

  function slerp(a: Vec, b: Vec, t: number): Vec {
    const d = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    const w = Math.acos(d);
    if (w < 1e-4) return [a[0], a[1], a[2]];
    const s = Math.sin(w), k1 = Math.sin((1 - t) * w) / s, k2 = Math.sin(t * w) / s;
    return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
  }

  const pins: Pin[] = CITIES.map((c, i) => ({ v: toVec(c[0], c[1]), role: i % 2 === 0 ? 'founder' : 'developer', phase: Math.random() * Math.PI * 2, lit: 0, busy: false }));
  const matches: Match[] = [];
  let spin = 0.9;
  const facing = (v: Vec) => { const p = view(v, spin); return p[2] > 0.2 && p[0] > -0.02; };

  function spawn(now: number) {
    const founders = pins.filter((p) => p.role === 'founder' && !p.busy && facing(p.v));
    const developers = pins.filter((p) => p.role === 'developer' && !p.busy && facing(p.v));
    for (let tries = 0; tries < 30 && founders.length && developers.length; tries++) {
      const f = founders[Math.floor(Math.random() * founders.length)];
      const d = developers[Math.floor(Math.random() * developers.length)];
      const dist = Math.acos(Math.min(1, f.v[0] * d.v[0] + f.v[1] * d.v[1] + f.v[2] * d.v[2]));
      if (dist < 0.3 || dist > 1.7) continue;
      f.busy = true; d.busy = true;
      matches.push({ f, d, start: now, draw: 1100 + dist * 700, hold: 1700, fade: 700, height: 0.1 + dist * 0.14 });
      return;
    }
  }

  function arcPoint(m: Match, u: number) {
    const p = view(slerp(m.f.v, m.d.v, u), spin);
    const lift = 1 + Math.sin(Math.PI * u) * m.height;
    const [x, y] = project(p, lift);
    return { x, y, hidden: p[2] < 0 && Math.hypot(p[0] * lift, p[1] * lift) < 1 };
  }

  function drawPins(now: number) {
    for (const pin of pins) {
      const p = view(pin.v, spin);
      if (p[2] < 0.05) continue;
      const [x, y] = project(p);
      const depth = Math.min(1, p[2] * 1.4);
      const breathe = 0.5 + 0.5 * Math.sin(now / 1400 + pin.phase);
      pin.lit = Math.max(0, pin.lit - 0.012);
      const glow = Math.max(pin.lit, 0);
      const size = Math.max(6, R / 38) * (1 + glow * 0.3);
      ctx.fillStyle = `rgba(13,9,8,${(0.88 * depth).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, size * 1.15, 0, Math.PI * 2); ctx.fill();
      if (breathe > 0.7 || glow > 0) {
        const k = glow > 0 ? glow : (breathe - 0.7) / 0.3;
        ctx.strokeStyle = pin.role === 'founder' ? `rgba(255,122,0,${(k * 0.45 * depth).toFixed(3)})` : `rgba(240,227,222,${(k * 0.35 * depth).toFixed(3)})`;
        ctx.lineWidth = 1;
        const ring = size * (1.8 + (1 - k) * 0.8);
        ctx.beginPath(); ctx.ellipse(x, y, ring, ring * Math.max(0.4, p[2]), 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (pin.role === 'founder') {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
        const d = size * 0.62;
        ctx.fillStyle = `rgba(255,122,0,${(0.7 + 0.3 * Math.max(glow, breathe * 0.4)) * depth})`;
        ctx.fillRect(-d / 2, -d / 2, d, d);
        ctx.strokeStyle = `rgba(255,214,170,${(0.35 + 0.5 * glow) * depth})`;
        ctx.lineWidth = 1;
        ctx.strokeRect(-d / 2, -d / 2, d, d);
        ctx.restore();
      } else {
        ctx.strokeStyle = `rgba(240,227,222,${(0.55 + 0.45 * Math.max(glow, breathe * 0.4)) * depth})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(x, y, size * 0.5, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = `rgba(240,227,222,${(0.35 + 0.65 * glow) * depth})`;
        ctx.beginPath(); ctx.arc(x, y, size * 0.2, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function chip(x: number, y: number, text: string, alpha: number) {
    ctx.save();
    ctx.font = `500 ${Math.max(11, Math.round(R / 34))}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 18, h = Math.max(20, Math.round(R / 19));
    ctx.fillStyle = `rgba(21,14,10,${(alpha * 0.96).toFixed(3)})`;
    ctx.strokeStyle = `rgba(255,122,0,${(alpha * 0.9).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = `rgba(255,163,71,${alpha.toFixed(3)})`;
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function drawMatches(now: number) {
    for (let i = matches.length - 1; i >= 0; i--) {
      const m = matches[i];
      const age = now - m.start;
      const total = m.draw + m.hold + m.fade;
      if (age >= total) { m.f.busy = false; m.d.busy = false; matches.splice(i, 1); continue; }
      const drawn = Math.min(1, age / m.draw);
      const ease = 1 - Math.pow(1 - drawn, 3);
      const alpha = age > m.draw + m.hold ? 1 - (age - m.draw - m.hold) / m.fade : 1;
      if (age < 60) m.f.lit = 1;
      const STEPS = 56;
      let prev = arcPoint(m, 0);
      for (let s = 1; s <= STEPS; s++) {
        const u = (ease * s) / STEPS;
        const pt = arcPoint(m, u);
        if (!pt.hidden && !prev.hidden) {
          const k = u;
          const r = Math.round(255 + (240 - 255) * k), g = Math.round(122 + (227 - 122) * k), b = Math.round(0 + 222 * k);
          ctx.strokeStyle = `rgba(${r},${g},${b},${(0.25 + 0.6 * (s / STEPS)) * alpha})`;
          ctx.lineWidth = 1.2 + 1.3 * (s / STEPS);
          ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(pt.x, pt.y); ctx.stroke();
        }
        prev = pt;
      }
      if (drawn < 1) {
        const head = arcPoint(m, ease);
        if (!head.hidden) {
          ctx.fillStyle = `rgba(255,163,71,${alpha})`;
          ctx.beginPath(); ctx.arc(head.x, head.y, 3.2, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        m.d.lit = Math.max(m.d.lit, alpha);
        m.f.lit = Math.max(m.f.lit, alpha);
        const top = arcPoint(m, 0.5);
        const pop = Math.min(1, (age - m.draw) / 220);
        if (!top.hidden) chip(top.x, top.y - 16 - (1 - pop) * 5, 'matched', alpha * pop);
      }
    }
  }

  function drawGlobe() {
    ctx.font = `${Math.round(CH * 0.82)}px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const L = [0.55, 0.45, 0.7];
    const ll = Math.hypot(L[0], L[1], L[2]); L[0] /= ll; L[1] /= ll; L[2] /= ll;
    const ct = Math.cos(-TILT), st = Math.sin(-TILT), cs = Math.cos(-spin), sn = Math.sin(-spin);
    const cols = Math.ceil((R + CW) / CW), rows = Math.ceil((2 * R) / CH) + 1;
    for (let j = 0; j < rows; j++) {
      const y = CY - R + j * CH + CH / 2;
      const ny = (CY - y) / R;
      for (let i = 0; i < cols; i++) {
        const x = CX + i * CW + CW / 2;
        const nx = (x - CX) / R;
        const r2 = nx * nx + ny * ny;
        if (r2 > 1) continue;
        const nz = Math.sqrt(1 - r2);
        const y1 = ny * ct - nz * st, z1 = ny * st + nz * ct;
        const x0 = nx * cs + z1 * sn, z0 = -nx * sn + z1 * cs;
        const lat = (Math.asin(Math.max(-1, Math.min(1, y1))) * 180) / Math.PI;
        const lon = (Math.atan2(x0, z0) * 180) / Math.PI;
        const light = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
        const rim = Math.pow(1 - nz, 2.2);
        if (isLand(lat, lon)) {
          const coast = !isLand(lat + 1.6, lon) || !isLand(lat - 1.6, lon) || !isLand(lat, lon + 1.6) || !isLand(lat, lon - 1.6);
          const grain = (Math.sin(lat * 12.9898 + lon * 78.233) * 43758.5453) % 1;
          const v = Math.min(1, 0.15 + light * 0.85 + Math.abs(grain) * 0.12);
          const ch = RAMP[Math.min(RAMP.length - 1, 3 + Math.floor(v * (RAMP.length - 4)))];
          ctx.fillStyle = coast ? `rgba(255,163,71,${(0.35 + v * 0.6).toFixed(3)})` : `rgba(240,227,222,${(0.2 + v * 0.72).toFixed(3)})`;
          ctx.fillText(coast ? '*' : ch, x, y);
        } else if ((i + j) % 2 === 0) {
          const wave = 0.5 + 0.5 * Math.sin(lon * 0.18 + lat * 0.12 + spin * 40);
          const a = 0.04 + light * 0.1 + wave * 0.05 + rim * 0.32;
          ctx.fillStyle = rim > 0.25 ? `rgba(255,122,0,${(a * 0.9).toFixed(3)})` : `rgba(240,227,222,${a.toFixed(3)})`;
          ctx.fillText(rim > 0.5 ? ':' : wave > 0.8 ? '-' : '.', x, y);
        }
        if (Math.abs(lat % 30) < 0.9 || Math.abs(lon % 30) < 0.9) {
          ctx.fillStyle = `rgba(255,122,0,${(0.05 + light * 0.08).toFixed(3)})`;
          ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
        }
      }
    }
  }

  function drawAtmosphere() {
    const g = ctx.createRadialGradient(CX, CY, R * 0.92, CX, CY, R * 1.22);
    g.addColorStop(0, 'rgba(255,122,0,0)');
    g.addColorStop(0.35, 'rgba(255,122,0,0.10)');
    g.addColorStop(1, 'rgba(255,122,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(CX, CY, R * 1.22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,163,71,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(CX, CY, R + 0.5, -Math.PI / 2, Math.PI / 2); ctx.stroke();
  }


  function drawStars(now: number) {
    for (let i = 0; i < 70; i++) {
      const x = ((i * 9301 + 49297) % 233280) / 233280 * W;
      const y = ((i * 49297 + 9301) % 233280) / 233280 * H;
      if (Math.hypot(x - CX, y - CY) < R * 1.25) continue;
      const tw = 0.08 + 0.12 * (0.5 + 0.5 * Math.sin(now / 900 + i));
      ctx.fillStyle = `rgba(240,227,222,${tw.toFixed(3)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, nextSpawn = 600;
  function frame(now: number) {
    if (!reduce) spin = 0.9 + now * 0.00006;
    if (!reduce && now >= nextSpawn && matches.length < 4) { spawn(now); nextSpawn = now + 1500 + Math.random() * 1100; }
    ctx.clearRect(0, 0, W, H);
    drawStars(now);
    drawAtmosphere();
    drawGlobe();
    drawMatches(now);
    drawPins(now);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
}
