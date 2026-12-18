// The parser stores only changes. Find the last value at or before a tick.
export function indexAt(events, time) {
  let lo = 0, hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (events[mid][0] <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export function format(raw, width, radix = 'hex', short = false) {
  if (!raw) return '—';
  if (/^[rs]/.test(raw)) return raw.slice(1);
  if (width === 1) return raw.toUpperCase();
  const bits = raw.padStart(width, /^[xz]/.test(raw) ? raw[0] : '0');
  if (radix === 'bin') return bits.toUpperCase();
  if (/^[xz]+$/.test(bits) && new Set(bits).size === 1) return bits[0].toUpperCase();
  if (/[xz]/.test(bits)) return bits.toUpperCase();
  const n = BigInt('0b' + bits);
  if (radix === 'dec') return n.toString();
  if (radix === 'signed') return BigInt.asIntN(width, n).toString();
  const hex = n.toString(16).toUpperCase();
  return short ? hex : '0x' + hex.padStart(Math.ceil(width / 4), '0');
}

function surface(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return null;
  const ratio = Math.max(1, devicePixelRatio * canvas.getBoundingClientRect().width / w);
  const px = Math.round(w * ratio), py = Math.round(h * ratio);
  if (canvas.width !== px || canvas.height !== py) {
    canvas.width = px;
    canvas.height = py;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(px / w, 0, 0, py / h, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = 'round';
  return {ctx, w, h};
}

function line(ctx, x, y, x2, y2, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function marker(ctx, x, h) {
  line(ctx, x, 0, x, h, '#ffc368', 1.5);
}

// Limit work for dense signals to a small number of samples per display pixel.
function* segments(events, left, right, w) {
  const unit = (right - left) / w;
  for (let i = indexAt(events, left); ; ) {
    const t = i < 0 ? left : Math.max(left, events[i][0]);
    const end = Math.min(right, events[i + 1]?.[0] ?? right);
    yield [(t - left) / unit, (end - left) / unit, events[i]?.[1]];
    if (end >= right) break;
    i = end - t < unit / 2 ? Math.max(i + 1, indexAt(events, t + unit / 2)) : i + 1;
  }
}

function magnitude(raw, signed, width) {
  if (!raw || raw.startsWith('s') || /[xz]/.test(raw)) return NaN;
  if (raw.startsWith('r')) return Number(raw.slice(1));
  const n = BigInt('0b' + raw);
  return Number(signed ? BigInt.asIntN(width, n) : n);
}

export function mini(canvas, events, s, p, end, tick, factor, unit) {
  const surfaceInfo = surface(canvas);
  if (!surfaceInfo) return;
  const {ctx, w, h} = surfaceInfo;
  const axis = p.mode === 'expanded';
  const height = h - (axis ? 20 : 0);
  const points = Array.from(segments(events, 0, end, w), ([a,b,v]) =>
    [a,b,magnitude(v, p.radix === 'signed', s.width)]);
  let min = Infinity, max = -Infinity;
  for (const [,,v] of points) {
    if (Number.isFinite(v)) { min = Math.min(min,v); max = Math.max(max,v); }
  }
  if (!Number.isFinite(min)) { min = 0; max = 1; }
  if (min === max) { min = Math.min(min, 0); max = Math.max(max, 1); }
  let offset = 0;
  if (axis) {
    ctx.font = '12px monospace';
    ctx.fillStyle = '#a9bbd3';
    const labels = [max,min].map(v => String(v).length > 6 ? v.toExponential(1) : String(v));
    offset = Math.min(w*.37, Math.max(...labels.map(v=>ctx.measureText(v).width))+7);
    ctx.fillText(labels[0], 0, 11, offset-4);
    ctx.fillText(labels[1], 0, height-2, offset-4);
    ctx.fillText('0', offset, h - 3);
    ctx.textAlign = 'right';
    ctx.fillText(end*factor+' '+unit, w, h - 3,w-offset-14);
    line(ctx, offset, 0, offset, height, '#586981');
    for (let j = 1; j <= 4; j++) {
      const x = offset+(w-offset)*j/4;
      line(ctx, x, 0, x, height, '#334156');
    }
    line(ctx, offset, height, w, height, '#586981');
  }
  const project = x => offset+x*(w-offset)/w;
  canvas.dataset.axisOffset = offset/w;
  let last;
  for (const [a,b,v] of points) {
    const x=project(a), x2=project(b);
    if (!Number.isFinite(v)) { last = undefined; continue; }
    const y = height - 3 - (v - min) / (max - min) * (height - 7);
    ctx.fillStyle = p.color + '20';
    ctx.fillRect(x,y,x2-x,height-y);
    if (last !== undefined) line(ctx,x,last,x,y,p.color,1.7);
    line(ctx,x,y,x2,y,p.color,1.7);
    last = y;
  }
  marker(ctx, project(tick / end * w), height);
}

export function wave(canvas, range, tick, factor, signal, events, probe) {
  const info = surface(canvas);
  if (!info) return;
  const {ctx,w,h} = info;
  const [left,right] = range, span = right - left;
  const pos = t => (t - left) / span * w;
  const cursor = pos(tick);
  const optimal = span / Math.max(1, w/86);
  const power = 10 ** Math.floor(Math.log10(optimal));
  const step = Math.max(1, [1,2,5,10].find(n => n * power >= optimal) * power);
  ctx.font = '12px Consolas, monospace';
  const first = Math.ceil(left / step);
  for (let i=0; i <= w/30+2; i++) {
    const t = (first+i)*step, x = Math.round(pos(t))+.5;
    if (x > w+1) break;
    line(ctx,x,probe ? 0 : h-7,x,h,'#2b384d');
    if (!probe) {
      ctx.fillStyle = '#a1b1c9';
      ctx.textAlign = x < 10 ? 'left' : x > w-15 ? 'right' : 'center';
      if (Math.abs(x-cursor)>30) ctx.fillText(String(t*factor),Math.min(w-5,Math.max(5,x)),h/2+2);
    }
  }
  if (!probe) {
    const label = String(tick*factor), width = ctx.measureText(label).width + 17;
    const x = Math.max(0, Math.min(w-width, cursor-width/2));
    ctx.fillStyle = '#ffc368';
    ctx.beginPath();
    ctx.roundRect(x,3,width,h-10,4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cursor-6,h-8);ctx.lineTo(cursor,h);ctx.lineTo(cursor+6,h-8);
    ctx.fill();
    ctx.fillStyle = '#272115';ctx.textAlign = 'center';
    ctx.fillText(label,x+width/2,h/2+2);
    return;
  }
  const top = Math.round(h*.21)+.5, bottom = h-top;
  ctx.textAlign = 'center';
  for (const [x,x2,raw] of segments(events,left,right,w)) {
    const col = raw && !/^[xz]/.test(raw) ? probe.color : '#78879c';
    if (signal.width === 1 && !/^[rs]/.test(raw)) {
      const y = raw === '0' ? bottom : raw === '1' ? top : h/2;
      line(ctx,x,y,x2,y,col,1.6);
      if (x>0) line(ctx,x,top,x,bottom,col,1.5);
    } else {
      const dx = Math.min((x2-x)/2,4);
      ctx.beginPath();
      ctx.moveTo(x,h/2);ctx.lineTo(x+dx,top);ctx.lineTo(x2-dx,top);
      ctx.lineTo(x2,h/2);ctx.lineTo(x2-dx,bottom);ctx.lineTo(x+dx,bottom);
      ctx.closePath();ctx.fillStyle = col+'10';ctx.fill();ctx.lineWidth = 1.2;
      ctx.strokeStyle = col;ctx.stroke();
      if (x2-x > 15) {
        const label = format(raw,signal.width,probe.radix,true);
        if (ctx.measureText(label).width < x2-x-7) {
          ctx.fillStyle = col;ctx.fillText(label,(x+x2)/2,h/2+4);
        }
      }
    }
  }
  marker(ctx,cursor,h);
}
