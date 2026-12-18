// Visuel du mois : top 10 des artistes, en affiche (1080 × 1350, format portrait des réseaux).
// N°1 en grand image pleine largeur, n°2 à 10 en grille 3 × 3. Toutes les images sont pixelisées puis
// passées en bichromie (nuit → corail → crème) pour que des photos disparates forment un ensemble.

const W = 1080, H = 1350;
const C = { bg: '#141416', card: '#1b1b1e', text: '#f4f1ea', dim: '#a6a6af', corail: '#ff8fa3', line: '#303036' };
// Dégradé de la bichromie : ombres → tons moyens → lumières
const RAMP = [[20, 20, 22], [74, 34, 52], [255, 143, 163], [255, 236, 214]];

function loadImage(url) {
  return new Promise(resolve => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous'; // Navidrome autorise : le PNG reste exportable
    const t = setTimeout(() => resolve(null), 6000);
    img.onload = () => { clearTimeout(t); resolve(img); };
    img.onerror = () => { clearTimeout(t); resolve(null); };
    img.src = url;
  });
}

// Image recadrée (cover), réduite à grain × grainH pixels puis teintée ; null si pas d'image
function duotone(img, grain, grainH = grain) {
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = grain; c.height = grainH;
  const g = c.getContext('2d');
  const r = grain / grainH, ir = img.width / img.height;
  const sw = ir > r ? img.height * r : img.width, sh = ir > r ? img.height : img.width / r;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 3, sw, sh, 0, 0, grain, grainH); // un peu vers le haut : les visages
  const d = g.getImageData(0, 0, grain, grainH), px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const l = (px[i] * .299 + px[i + 1] * .587 + px[i + 2] * .114) / 255 * (RAMP.length - 1);
    const k = Math.min(RAMP.length - 2, Math.floor(l)), f = l - k;
    for (let ch = 0; ch < 3; ch++) px[i + ch] = RAMP[k][ch] + (RAMP[k + 1][ch] - RAMP[k][ch]) * f;
  }
  g.putImageData(d, 0, 0);
  return c;
}

export async function drawRecap({ month, artists, footer }) {
  await Promise.all(['88px Aldrich', '20px Aldrich'].map(f => document.fonts.load(f).catch(() => {})));
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  const font = (size, spacing = 0) => { g.font = `${size}px Aldrich, sans-serif`; if ('letterSpacing' in g) g.letterSpacing = `${spacing}px`; };
  const text = (s, x, y, size, color, { align = 'left', spacing = 0 } = {}) => {
    font(size, spacing); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y);
  };
  // Plus grande taille (≤ max) qui tient dans la largeur ; en dessous de min, on coupe avec « … »
  const fitSize = (s, width, max, min) => {
    for (let size = max; size >= min; size -= 2) { font(size); if (g.measureText(s).width <= width) return [s, size]; }
    font(min);
    while (s.length > 1 && g.measureText(`${s}…`).width > width) s = s.slice(0, -1);
    return [`${s.trimEnd()}…`, min];
  };
  const initial = (a, x, y, w, h, size) => {
    g.fillStyle = '#2b2026'; g.fillRect(x, y, w, h);
    text((a.name[0] ?? '?').toUpperCase(), x + w / 2, y + h / 2 + size * .36, size, C.corail, { align: 'center' });
  };

  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  const imgs = await Promise.all(artists.map(a => loadImage(a.image)));

  // N°1 : image pleine largeur, fondue vers le fond en bas
  const heroH = 640, top1 = artists[0];
  const hero = duotone(imgs[0], 96, Math.round(96 * heroH / W));
  if (hero) g.drawImage(hero, 0, 0, W, heroH);
  else if (top1) initial(top1, 0, 0, W, heroH, 360);
  const fade = g.createLinearGradient(0, heroH * .35, 0, heroH);
  fade.addColorStop(0, '#14141600'); fade.addColorStop(1, C.bg);
  g.fillStyle = fade; g.fillRect(0, 0, W, heroH);
  const shade = g.createLinearGradient(0, 0, 0, 160);
  shade.addColorStop(0, '#141416cc'); shade.addColorStop(1, '#14141600');
  g.fillStyle = shade; g.fillRect(0, 0, W, 160);

  // En-tête
  text('ZAZA', 60, 84, 26, C.corail, { spacing: 10 });
  text(month.toUpperCase(), W - 60, 84, 26, C.text, { align: 'right', spacing: 6 });
  text('TOP 10 ARTISTES', 60, 122, 18, C.dim, { spacing: 6 });

  if (top1) {
    text('N°1', 60, heroH - 140, 30, C.corail, { spacing: 4 });
    const [name, size] = fitSize(top1.name, W - 120, 104, 56);
    text(name, 60, heroH - 30, size, C.text);
    text(top1.stat, 60, heroH + 18, 26, C.dim);
  }

  // N°2 à 10 : grille 3 × 3
  const gx = 60, gy = heroH + 70, gap = 18, cw = (W - 2 * gx - 2 * gap) / 3, ch = 170, ph = ch - 36;
  artists.slice(1, 10).forEach((a, k) => {
    const i = k + 1, x = gx + (k % 3) * (cw + gap), y = gy + Math.floor(k / 3) * (ch + gap);
    g.fillStyle = C.card; g.fillRect(x, y, cw, ch);
    const p = duotone(imgs[i], 24);
    if (p) g.drawImage(p, x + 18, y + 18, ph, ph); else initial(a, x + 18, y + 18, ph, ph, 64);
    const tx = x + 18 + ph + 18, tw = cw - ph - 54;
    text(String(i + 1).padStart(2, '0'), tx, y + 58, 40, C.corail);
    const [name, size] = fitSize(a.name, tw, 24, 20);
    text(name, tx, y + 104, size, C.text);
    text(a.stat, tx, y + 136, 18, C.dim);
  });

  // Pied
  g.fillStyle = C.line; g.fillRect(60, H - 86, W - 120, 2);
  text(footer, 60, H - 42, 22, C.dim, { spacing: 1 });
  text('zaza', W - 60, H - 42, 22, C.corail, { align: 'right', spacing: 4 });
  return canvas;
}
