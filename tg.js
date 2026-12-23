// Draws a staged chat for a joke the way it looks on an iPhone in Telegram: bubbles, tails, times, ticks, wallpaper.
// No header, names or avatars on purpose: it is a scene, not somebody's correspondence. The doodles are drawn for this app.

const W = 390; // points, like an iPhone
const FONT = '-apple-system, "SF Pro Text", Inter, Roboto, "Segoe UI", sans-serif';
const LINE = 21.5;
const SIDE = 10; // from the edge of the screen to a bubble
const PAD = 10.5; // from a bubble to its text
const MAX_TEXT = 296;

const THEMES = {
  dark: {
    text: '#fff', textMe: '#fff', time: 'rgba(255,255,255,0.48)', timeMe: 'rgba(255,255,255,0.62)', tick: '#fff', bar: '#1f1b2a', barText: '#fff',
    wall: (c, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, W, h); },
    line: (c, h) => blend(c, 0, 0, W, h, ['#3b2c4c', '#2b2654', '#292d4a']),
    them: (c, h) => blend(c, 0, 0, W, h, ['#30242f', '#28222f', '#222434']),
    me: (c, h) => blend(c, 0, 0, 0, h, ['#7d4ef3', '#6f55f6']),
  },
  light: {
    text: '#000', textMe: '#000', time: 'rgba(82,82,82,0.62)', timeMe: 'rgba(0,140,9,0.85)', tick: '#19b700', bar: 'rgba(255,255,255,0.88)', barText: '#5f6b5f',
    wall: (c, h) => {
      c.fillStyle = blend(c, 0, 0, 0, h, ['#cfd9a3', '#a9c79a']); c.fillRect(0, 0, W, h);
      for (const [x, y, r, color] of [[0.05, 0.1, 0.7, '#dbddbb'], [1, 0.15, 0.75, '#88b884'], [0.95, 0.95, 0.7, '#d5d88d'], [0, 0.9, 0.75, '#6ba587']]) {
        const R = Math.max(W, h) * r; const g = c.createRadialGradient(W * x, h * y, 0, W * x, h * y, R);
        g.addColorStop(0, color); g.addColorStop(1, `${color}00`); c.fillStyle = g; c.fillRect(0, 0, W, h);
      }
    },
    line: () => 'rgba(38,78,40,0.17)', them: () => '#fff', me: () => '#e1ffc7',
  },
};
function blend(c, x0, y0, x1, y1, colors) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  colors.forEach((k, i) => g.addColorStop(i / (colors.length - 1), k));
  return g;
}

// ---------- wallpaper ----------
// every doodle lives in a 64×64 box
const DOODLES = [
  'M19 32a13 13 0 1 0 26 0a13 13 0 1 0-26 0M17 40c-7 5-11 9-9 11 3 3 17-3 30-14S58 15 55 12c-2-2-7 0-12 4M27 26c2-2 5-3 8-2',
  'M32 8c8 7 11 18 9 31H23C21 26 24 15 32 8zM23 27l-8 9v9l8-6M41 27l8 9v9l-8-6M27 39l-1 6h12l-1-6M29 48l3 9 3-9M27.500 24a4.500 4.500 0 1 0 9 0a4.500 4.500 0 1 0-9 0',
  'M9 19c14-10 32-10 46 0L33 57zM13 25c12-8 26-8 38 0M24 33a3.200 3.200 0 1 0 6.400 0a3.200 3.200 0 1 0-6.400 0M35 36a3.200 3.200 0 1 0 6.400 0a3.200 3.200 0 1 0-6.400 0M30 45a2.400 2.400 0 1 0 4.800 0a2.400 2.400 0 1 0-4.800 0',
  'M24 15a8 8 0 1 0 16 0a8 8 0 1 0-16 0M26 22c-6-1-15 1-15 6s7 5 12 4c0 7-8 13-8 19s9 7 11 1l6-10 6 10c2 6 11 5 11-1s-8-12-8-19c5 1 12 1 12-4s-9-7-15-6M29 14v1M35 14v1M29 18c2 1.600 4 1.600 6 0M32 28v.5M32 34v.5',
  'M24 41c-7-5-10-11-9-18 1-9 8-14 17-14s16 5 17 14c1 7-2 13-9 18l-1 7H25zM26 52h12M28 56h8M26 27l3 5 3-5 3 5 3-5M29 32l1 16M35 32l-1 16',
  'M11 32a21 21 0 1 0 42 0a21 21 0 1 0-42 0M23 29a10 10 0 1 0 20 0a10 10 0 1 0-20 0M30 26a3 3 0 1 0 6 0a3 3 0 1 0-6 0M29.500 32.500a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0',
  'M9 19h46v29H9zM9 19l23 19 23-19M27 13c-3-5-9-1-6 4 1 3 5 5 7 6',
  'M19 30l13 28 13-28zM18 30c-5-2-4-9 2-10-1-7 5-12 12-12s13 5 12 12c6 1 7 8 2 10M24 40l15-10M28 48l14-13',
  'M13 28l2-17 12 8c3-1 7-1 10 0l12-8 2 17c2 4 2 8 1 12-3 9-10 14-20 14s-17-5-20-14c-1-4-1-8 1-12zM24 31v3M40 31v3M32 39c-1 3-4 4-6 2M32 39c1 3 4 4 6 2M9 35l-8-2M9 41l-8 2M55 35l8-2M55 41l8 2',
  'M12 52c-8-1-9-11-1-12-1-8 9-11 13-5 3-7 14-7 17 0 4-5 13-2 12 5 8 1 7 12-1 12zM20 34V14l4-5 4 5v7h8v-7l4-5 4 5v20M20 14h8M36 14h8M29 34v-6a3 3 0 0 1 6 0v6',
  'M26 44V18c0-9 12-9 12 0v26M26 34h-4c-6 0-7-4-6-11 1-4 5-3 5 0 0 4 1 5 5 5M38 30h4c6 0 7-5 6-11-1-4-5-3-5 0 0 4-1 5-5 5M19 44h26l-3 14H22zM30 20v3M34 27v3',
  'M9 33c0-13 10-21 23-21s23 8 23 21c0 4-46 4-46 0zM25 36c2 7 1 12-3 17 6 4 14 4 20 0-4-5-5-10-3-17M18 24a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0M31 19a4 4 0 1 0 8 0a4 4 0 1 0-8 0M43 28a2.600 2.600 0 1 0 5.200 0a2.600 2.600 0 1 0-5.200 0',
  'M8 33c9-14 27-16 37-3l11-9c-3 8-3 14 0 22l-11-9c-10 14-28 13-37-1zM19 29v1M28 24c4 5 4 12 0 17M34 29c2 2 2 5 0 7',
  'M18 21h28c8 0 13 9 13 18 0 9-8 11-12 5l-4-5H21l-4 5c-4 6-12 4-12-5 0-9 5-18 13-18zM19 26v9M14.500 30.500h9M42 28v.5M48 33v.5',
  'M7 34C7 18 18 9 32 9s25 9 25 25c-4-6-9-6-12 0-4-6-9-6-13 0-4-6-9-6-13 0-3-6-8-6-12 0zM32 34v18c0 7 10 7 10 0M32 9V5',
  'M10 32a22 22 0 1 0 44 0a22 22 0 1 0-44 0M25 32a7 7 0 1 0 14 0a7 7 0 1 0-14 0M13 38c5 6 8 1 12 6s8 1 12 4 9-1 14-9M21 19l3 3M43 18l-3 3M47 30l-4 1M32 14v4',
  'M14 55V28C14 15 22 8 32 8s18 7 18 20v27l-6-6-6 6-6-6-6 6-6-6zM25 26v5M39 26v5M27 39c3 4 7 4 10 0',
  'M10 25h44v10H10zM14 35h36v21H14zM29 25v31M35 25v31M32 25c-13 0-16-12-8-13 5 0 8 7 8 13 0-6 3-13 8-13 8 1 5 13-8 13',
  'M7 31L57 9 45 55 28 39zM28 39l29-30M28 39l-2 15 9-9',
  'M38 9C23 10 14 21 16 34s14 21 27 17c-10-2-17-9-17-20 0-9 5-17 12-22zM46 17h7l-7 8h7M55 6h5l-5 6h5M36 33v2',
  'M20 14c-4 0-6 4-5 8 3 14 11 25 17 34 6-9 14-20 17-34 1-4-1-8-5-8-5 0-5 5-12 5s-7-5-12-5zM24 27v1M32 25v1M40 27v1M27 35v1M37 35v1M32 43v1M26 13c-2-5 2-7 6-3 4-4 8-2 6 3',
  'M12 44c-4-10 0-20 9-24 3-9 16-11 22-3 9 0 14 9 10 17 4 7-1 15-9 14-7 7-18 6-22-1-4 1-8 0-10-3zM22 44c2 6 1 10-2 14M44 48c0 4 2 8 5 10M26 28c2-2 5-2 7 0M39 28c2-2 4-2 6 0M30 37c3 3 8 3 11 0',
];
const SMALL = ['M32 20l3.800 8 8.700 1.100-6.400 6 1.700 8.600L32 39.500l-7.800 4.200 1.700-8.600-6.400-6 8.700-1.100z', 'M26 32a6 6 0 1 0 12 0a6 6 0 1 0-12 0', 'M32 32c0-4 6-4 6 1 0 7-12 8-13-1-1-10 16-12 19 0', 'M18 28c4-4 7 4 11 0s7 4 11 0M18 36c4-4 7 4 11 0s7 4 11 0', 'M32 24v16M24 32h16'];

let paths = null;
function doodles(c, h, color) {
  paths ||= { big: DOODLES.map((d) => new Path2D(d)), small: SMALL.map((d) => new Path2D(d)) };
  let seed = 20261223;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const put = (path, x, y, size, turn) => {
    const k = size / 64;
    c.save(); c.translate(x, y); c.rotate(turn); c.scale(k, k); c.translate(-32, -32);
    c.lineWidth = 1.05 / k; c.stroke(path); c.restore();
  };
  c.strokeStyle = color; c.lineCap = 'round'; c.lineJoin = 'round';
  const step = 61, wide = 74;
  let i = 0;
  for (let row = 0; row * step < h + step; row++) {
    for (let col = -1; col < 7; col++) {
      const x = col * wide + (row % 2 ? wide / 2 : 0) + 10 + (rnd() - 0.5) * 12;
      const y = row * step + 14 + (rnd() - 0.5) * 12;
      put(paths.big[(i++ * 5 + row * 3) % paths.big.length], x, y, 46 + rnd() * 14, (rnd() - 0.5) * 0.9);
      put(paths.small[Math.floor(rnd() * paths.small.length)], x + wide / 2 + (rnd() - 0.5) * 6, y - step / 2 + 8 + (rnd() - 0.5) * 8, 13 + rnd() * 9, rnd() - 0.5);
    }
  }
}

// ---------- bubbles ----------
/** Outline of an outgoing bubble (an incoming one is its mirror). r: corners on the outer side; `tail`: the last one of a group. */
function outline(c, x, y, w, h, { me, tail, top }) {
  c.save();
  if (!me) { c.translate(2 * x + w, 0); c.scale(-1, 1); }
  const R = x + w, B = y + h, r = 16.5, near = top ? r : 8;
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(R - near, y); c.arcTo(R, y, R, y + near, near);
  if (tail) {
    c.lineTo(R, B - 7.6);
    c.quadraticCurveTo(R, B - 3, R + 4.4, B);
    c.quadraticCurveTo(R - 2.5, B, R - 6.65, B - 2.9);
    c.quadraticCurveTo(R - 10.5, B, R - 15.2, B);
  } else { c.lineTo(R, B - 8); c.arcTo(R, B, R - 8, B, 8); }
  c.lineTo(x + r, B); c.arcTo(x, B, x, B - r, r);
  c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r);
  c.closePath();
  c.restore();
}
function ticks(c, x, y, both, color) {
  c.strokeStyle = color; c.lineWidth = 1.15; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(x, y - 3.5); c.lineTo(x + 3.1, y); c.lineTo(x + 9.7, y - 7.3);
  if (both) { c.moveTo(x + 6.4, y - 0.1); c.lineTo(x + 12.9, y - 7.3); }
  c.stroke();
}
function wrap(c, text) {
  const lines = [];
  for (const row of String(text).split('\n')) {
    let line = '';
    for (const word of row.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (c.measureText(next).width <= MAX_TEXT) { line = next; continue; }
      if (line) lines.push(line);
      line = word;
      while (c.measureText(line).width > MAX_TEXT) { // a word longer than a bubble
        let k = line.length - 1;
        while (k > 1 && c.measureText(line.slice(0, k)).width > MAX_TEXT) k--;
        lines.push(line.slice(0, k)); line = line.slice(k);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Every message gets a time: the written one, or a plausible one that goes on from the previous. */
function withTimes(items) {
  const seed = [...items.map((m) => m.text || m.image || '').join('|')].reduce((n, ch) => (n * 31 + ch.codePointAt(0)) % 9973, 7);
  let now = null;
  return items.map((m, i) => {
    const t = String(m.time || '').match(/^(\d{1,2}):(\d{2})$/);
    if (t) now = Number(t[1]) * 60 + Number(t[2]);
    else if (now == null) now = (11 + (seed % 10)) * 60 + (seed % 57);
    else if (!m.unread) now += (seed >> i) % 2;
    now %= 1440;
    return { ...m, time: `${String(Math.floor(now / 60)).padStart(2, '0')}:${String(now % 60).padStart(2, '0')}` };
  });
}

/**
 * @param {object[]} chat  [{ me, text, time? } | { me, image, time? } | { unread: true }]
 * @param {{ dark?:boolean, picture?:CanvasImageSource & {width:number,height:number}, unreadText?:string, scale?:number }} o  picture: the reaction the person picked; without it picture messages are left out
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function drawChat(chat, { dark = true, picture = null, unreadText = 'Непрочитані повідомлення', scale = 3 } = {}) {
  const T = THEMES[dark ? 'dark' : 'light'];
  try { await Promise.all([document.fonts.load('17px Inter', 'Їж'), document.fonts.load('11px Inter', '1')]); } catch { /* the system font will do */ }
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  const items = withTimes(chat.filter((m) => m.unread || m.text || (m.image && picture)));
  const big = `17px ${FONT}`, small = `11px ${FONT}`;
  // the iPhone has the real font; elsewhere Inter is set a little tighter, so the lines break in the same places
  const spacing = /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? '0px' : '-0.45px';
  c.letterSpacing = spacing;

  // 1. sizes
  let y = 11;
  const boxes = items.map((m, i) => {
    const prev = items[i - 1], next = items[i + 1];
    if (m.unread) { y += i ? 9 : 0; const b = { m, y, h: 24 }; y += 24 + 9; return b; }
    const joined = prev && !prev.unread && prev.me === m.me;
    if (i && !prev.unread) y += joined ? 2.5 : 6.7;
    const b = { m, y, top: !joined, tail: !(next && !next.unread && next.me === m.me) };
    // read by the other side as soon as they answer
    b.read = items.slice(i + 1).some((x) => !x.unread && !x.me);
    c.font = small;
    b.timeW = c.measureText(m.time).width;
    const foot = b.timeW + (m.me ? (b.read ? 15.7 : 12.5) : 0);
    if (m.text) {
      c.font = big;
      b.lines = wrap(c, m.text);
      const widths = b.lines.map((l) => c.measureText(l).width);
      const last = widths[widths.length - 1];
      const fits = last + 6.5 + foot <= Math.max(MAX_TEXT, ...widths);
      const inner = Math.max(...widths, fits ? last + 6.5 + foot - (m.me ? 3.1 : 0) : foot);
      b.w = inner + PAD * 2; b.h = 32 + LINE * (b.lines.length - 1) + (fits ? 0 : 14);
    } else {
      const ratio = Math.min(1.5, Math.max(0.6, picture.height / picture.width));
      b.w = ratio > 1 ? 210 : 240; b.h = b.w * ratio;
    }
    b.x = m.me ? W - SIDE - b.w : SIDE; b.foot = foot;
    y += b.h;
    return b;
  });
  const H = Math.ceil(y + 11);

  // 2. paint
  canvas.width = W * scale; canvas.height = H * scale; // this also resets every setting of the context
  c.scale(scale, scale);
  c.letterSpacing = spacing;
  T.wall(c, H);
  doodles(c, H, T.line(c, H));
  c.textBaseline = 'alphabetic';
  for (const b of boxes) {
    const { m } = b;
    if (m.unread) {
      c.fillStyle = T.bar; c.fillRect(0, b.y, W, b.h);
      c.fillStyle = T.barText; c.font = `13px ${FONT}`; c.textAlign = 'center'; c.fillText(unreadText, W / 2, b.y + 16.6); c.textAlign = 'left';
      continue;
    }
    outline(c, b.x, b.y, b.w, b.h, { me: m.me, tail: b.tail && !!m.text, top: b.top });
    const right = b.x + b.w - (m.me ? 7.4 : PAD);
    const bottom = b.y + b.h - 7.4;
    const tickX = right - (b.read ? 12.9 : 9.7);
    const timeX = (m.me ? tickX - 2.8 : right) - b.timeW;
    if (m.text) {
      c.fillStyle = (m.me ? T.me : T.them)(c, H); c.fill();
      c.fillStyle = m.me ? T.textMe : T.text; c.font = big;
      b.lines.forEach((l, i) => c.fillText(l, b.x + PAD, b.y + 21.4 + LINE * i));
      c.fillStyle = m.me ? T.timeMe : T.time; c.font = small; c.fillText(m.time, timeX, bottom);
      if (m.me) ticks(c, tickX, bottom, b.read, T.tick);
    } else {
      c.save(); c.clip();
      const k = Math.max(b.w / picture.width, b.h / picture.height), pw = picture.width * k, ph = picture.height * k;
      c.drawImage(picture, b.x + (b.w - pw) / 2, b.y + (b.h - ph) / 2, pw, ph);
      c.restore();
      const px = timeX - 6, pw2 = right - timeX + 12;
      c.fillStyle = 'rgba(0,0,0,0.42)'; c.beginPath(); c.roundRect(px, bottom - 12.6, pw2, 18, 9); c.fill();
      c.fillStyle = '#fff'; c.font = small; c.fillText(m.time, timeX, bottom);
      if (m.me) ticks(c, tickX, bottom, b.read, '#fff');
    }
  }
  return canvas;
}
