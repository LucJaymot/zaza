// Scènes pixel art du fond de la page, selon la météo (code WMO d'Open-Meteo) et le jour / la nuit.
// Chaque scène est un SVG de 192×108 « pixels » (16:9), rendu net (crispEdges) puis étiré sur la carte.
// Pour ajouter une scène : écrire sa fonction et la déclarer dans SCENES.

// W : largeur de la scène en cours de dessin. 192 en 16:9 ; plus large sur écran ultra-large (sceneByKey),
// où le ciel, le sol, la météo et les fonds se prolongent à droite du décor, qui garde sa place.
let W = 192;
const H = 108;

// Aléatoire déterministe : la scène est la même à chaque affichage (pas de « saut » au rechargement)
function rng(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra}/>`;

// Relief en colonnes de 2 px : une ligne de crête « en escalier », typique du pixel art
function ridge(base, amp, freqs, fill, seed) {
  const r = rng(seed), phase = freqs.map(() => r() * 6.28);
  let out = '';
  for (let x = 0; x < W; x += 2) {
    const y = Math.round(base - amp * freqs.reduce((s, f, i) => s + Math.sin(x * f + phase[i]), 0) / freqs.length);
    out += rect(x, y, 2, H - y, fill);
  }
  return out;
}

// Lueur ronde en pixels : 3 disques superposés, de plus en plus petits → dégradé doux
function halo(cx, cy, rad, color, op) {
  let out = '';
  [1, .66, .36].forEach(k => {
    const R = Math.round(rad * k);
    for (let y = -R; y <= R; y++) { const w = Math.round(Math.sqrt(R * R - y * y)); out += rect(cx - w, cy + y, 2 * w + 1, 1, color, ` opacity="${op}"`); }
  });
  return out;
}

// Sapin : étages de largeur décroissante
function pine(x, baseY, h, fill) {
  let out = rect(x - 0.5, baseY - 2, 1, 2, fill);
  for (let i = 0; i < h; i++) {
    const w = Math.max(1, Math.round((h - i) * 0.7)) * 2 - 1;
    out += rect(x - (w - 1) / 2 - 0.5, baseY - 2 - i, w, 1, fill);
  }
  return out;
}

// Pluie : deux copies empilées qui descendent en boucle (la 2e prend le relais de la 1re, sans couture)
function rain(n, len, color, cls, seed) {
  const r = rng(seed);
  let drops = '';
  for (let i = 0; i < n; i++) drops += rect(Math.floor(r() * (W + 24)), Math.floor(r() * H), 1, len, color);
  return `<g class="${cls}"><g>${drops}</g><g transform="translate(12 ${-H})">${drops}</g></g>`;
}

// ---------- Averse de nuit ----------
function rainNight() {
  const sky = ['#0a0c18', '#0d1022', '#11152c', '#151a35', '#1a203e', '#1f2647'];
  let s = '';
  // Ciel en bandes, avec une rangée tramée entre chaque bande (dithering)
  const band = 9;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  s += rect(0, sky.length * band, W, H, sky.at(-1));

  // Lune voilée, à peine visible derrière les nuages
  [[3, 0, 4], [1, 1, 8], [0, 2, 10], [0, 3, 10], [0, 4, 10], [0, 5, 10], [1, 6, 8], [3, 7, 4]]
    .forEach(([x, y, w]) => { s += rect(150 + x, 10 + y, w, 1, '#3b4270'); });
  s += rect(153, 12, 2, 1, '#4a5285') + rect(152, 13, 1, 1, '#4a5285');

  // Nuages bas et lourds, en blocs
  const cloud = (x, y, rows, c) => rows.forEach(([dx, w], i) => { s += rect(x + dx, y + i * 2, w, 2, c); }); // rangées de 2 px : nuages épais
  cloud(-6, 4, [[10, 20], [6, 30], [2, 42], [0, 50], [0, 54], [4, 44]], '#262b42');
  cloud(40, 2, [[8, 26], [4, 36], [0, 48], [2, 46], [8, 30]], '#2c3250');
  cloud(96, 8, [[6, 22], [2, 34], [0, 44], [4, 38]], '#232840');
  cloud(138, 3, [[12, 24], [6, 38], [0, 52], [0, 58], [8, 40]], '#2a2f4c');
  cloud(34, 6, [[10, 14], [6, 20]], '#363d5e');  // reflets sur le haut des nuages
  cloud(146, 5, [[10, 16], [6, 22]], '#343b5a');

  // Montagnes lointaines (avec un liseré clair côté lune), collines
  s += ridge(58, 10, [0.031, 0.071, 0.013], '#181d36', 3);
  s += ridge(57, 10, [0.031, 0.071, 0.013], '#1f2545', 3).replace(/height="\d+"/g, 'height="1"'); // crête éclairée
  s += ridge(70, 6, [0.05, 0.11, 0.023], '#131730', 7);

  // Village lointain : quelques fenêtres allumées sur les collines
  [[18, 72], [23, 73], [27, 71], [61, 74], [66, 73], [88, 72], [170, 73], [175, 74]]
    .forEach(([x, y], i) => { s += rect(x, y, 1, 1, i % 3 ? '#e8b55c' : '#f3d08a', ' opacity=".75"'); });

  // Forêt : sapins avec un pixel de lumière sur le côté droit
  const r = rng(11);
  for (let x = 2; x < W; x += 5 + Math.floor(r() * 4)) {
    const base = 80 + Math.floor(r() * 3), hgt = 6 + Math.floor(r() * 7);
    if (x > 98 && x < 114) continue; // place pour le lampadaire (la maison et la clôture passent devant les sapins)
    s += pine(x, base, hgt, '#0c0f20') + rect(x + 1, base - hgt + 1, 1, 2, '#161b34');
  }
  // Brume basse entre les collines et la forêt
  s += rect(0, 73, W, 2, '#3a4470', ' opacity=".14"') + rect(0, 76, W, 3, '#3a4470', ' opacity=".08"');

  // Sol, herbes, chemin de pierres vers la porte
  s += rect(0, 80, W, H - 80, '#0b0d1b');
  s += rect(0, 80, W, 1, '#151931');
  const g = rng(21);
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(g() * W), y = 81 + Math.floor(g() * 26);
    s += rect(x, y, 1, 1 + Math.floor(g() * 2), g() < .5 ? '#121729' : '#172038');
  }
  [[138, 82, 3], [136, 85, 4], [137, 89, 3], [134, 93, 4], [135, 98, 3], [132, 103, 4]]
    .forEach(([x, y, w]) => { s += rect(x, y, w, 2, '#161a2e') + rect(x, y, w, 1, '#1e2340'); });

  // Lampadaire : sa lumière éclaire la pluie qui passe dans son cône
  s += rect(104, 61, 1, 19, '#262a42') + rect(104, 61, 5, 1, '#262a42') + rect(103, 79, 3, 1, '#262a42');
  s += rect(107, 62, 3, 2, '#ffd98a') + rect(106, 62, 5, 1, '#2a2c3e');
  s += `<clipPath id="sc-cone"><path d="M107 64 L98 80 L119 80 L110 64 Z"/></clipPath>`;
  s += `<path d="M107 64 L98 80 L119 80 L110 64 Z" fill="#ffc861" opacity=".045"/>`;
  s += rect(98, 80, 21, 2, '#ffd98a', ' opacity=".1"');

  // Maison : murs, toit avec arête claire, cheminée qui fume, fenêtres
  s += rect(124, 68, 18, 12, '#191726');
  s += rect(124, 72, 18, 1, '#1d1b2c') + rect(124, 76, 18, 1, '#1d1b2c'); // planches
  for (let i = 0; i < 6; i++) s += rect(122 + i, 67 - i, 22 - 2 * i, 1, '#26192a') + rect(122 + i, 67 - i, 1, 1, '#3a2638');
  s += rect(137, 59, 3, 6, '#26192a') + rect(136, 58, 5, 1, '#2f2033');
  [0, 2.7, 5.4].forEach(d => { s += `<g class="sc-smoke" style="animation-delay:${d}s">${rect(138, 56, 2, 1, '#4a4e6a')}${rect(137, 55, 1, 1, '#4a4e6a')}</g>`; });
  s += rect(132, 63, 2, 2, '#ffcf6e', ' opacity=".8"');               // lucarne
  s += `<g class="sc-glow">${halo(131, 73, 7, '#ffcf6e', '.05')}</g>`;
  s += rect(128, 71, 6, 5, '#ffcf6e') + rect(130, 71, 1, 5, '#b8873c') + rect(128, 73, 6, 1, '#b8873c');
  // Chat assis sur le rebord, en ombre chinoise
  s += rect(131, 72, 1, 1, '#2a1c22') + rect(133, 72, 1, 1, '#2a1c22') + rect(131, 73, 3, 1, '#2a1c22') + rect(131, 74, 3, 2, '#2a1c22') + rect(134, 75, 1, 1, '#2a1c22');
  s += rect(127, 76, 8, 1, '#2a2338');                                 // rebord
  s += rect(138, 73, 3, 7, '#100e1a') + rect(140, 76, 1, 1, '#b8873c'); // porte et poignée
  s += rect(127, 80, 8, 2, '#ffcf6e', ' opacity=".16"');               // lumière sur le sol mouillé

  // Boîte aux lettres et clôture
  s += rect(146, 74, 4, 2, '#2a2040') + rect(147, 76, 1, 4, '#1b1e30');
  for (let x = 152; x <= 170; x += 4) s += rect(x, 75, 1, 5, '#171a2c');
  s += rect(152, 76, 19, 1, '#171a2c') + rect(152, 78, 19, 1, '#171a2c');

  // Flaques qui reflètent le ciel (et la fenêtre), avec des ronds de pluie qui clignotent
  [[14, 88, 16], [52, 95, 22], [96, 90, 12], [126, 85, 10], [150, 97, 26], [176, 86, 10]].forEach(([x, y, w], i) => {
    s += rect(x, y, w, 2, '#1d2444') + rect(x + 2, y, w - 6, 1, '#2b355f');
    s += `<g class="sc-ripple" style="animation-delay:${(i * 0.6).toFixed(2)}s">${rect(x + Math.floor(w / 3), y - 1, 3, 1, '#5a6aa8')}</g>`;
  });
  s += rect(128, 85, 5, 1, '#ffcf6e', ' opacity=".3"');               // reflet de la fenêtre

  // Éclaboussures au sol : petits « ^ » qui apparaissent au hasard
  const e = rng(31);
  for (let i = 0; i < 22; i++) {
    const x = 2 + Math.floor(e() * (W - 4)), y = 83 + Math.floor(e() * 23);
    s += `<g class="sc-splash" style="animation-delay:${(e() * 5).toFixed(2)}s">${rect(x, y, 1, 1, '#6c7bb8')}${rect(x - 1, y + 1, 1, 1, '#4c5a94')}${rect(x + 1, y + 1, 1, 1, '#4c5a94')}</g>`;
  }

  // Pluie : un plan lointain fin et lent, un plan proche plus marqué, et des gouttes dorées dans le cône du lampadaire
  // (moins de gouttes et des couleurs plus sourdes : une pluie qui berce, pas une tempête)
  s += rain(70, 2, '#4c5888', 'sc-rain-far', 5);
  s += rain(45, 3, '#7280b8', 'sc-rain-near', 9);
  s += `<g clip-path="url(#sc-cone)">${rain(40, 3, '#e8cf94', 'sc-rain-near', 13)}</g>`;

  return s;
}

// ---------- Ciel clair de nuit : lac de montagne, campement ----------
function clearNight() {
  const sky = ['#060814', '#090c1c', '#0d1126', '#121732', '#171e3e', '#1d2549', '#232c55'];
  let s = '';
  const band = 9;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });

  // Voie lactée : une bande diagonale de poussière d'étoiles
  const m = rng(41);
  for (let i = 0; i < 160; i++) {
    const t = m(), x = Math.floor(60 + t * 140 + (m() - .5) * 26), y = Math.floor(2 + t * 46 + (m() - .5) * 14);
    s += rect(x, y, 1, 1, m() < .5 ? '#2a3364' : '#343e74', ' opacity=".7"');
  }
  // Étoiles qui scintillent doucement ; les plus brillantes en croix
  const st = rng(43);
  for (let i = 0; i < 85; i++) {
    const x = Math.floor(st() * W), y = Math.floor(st() * 60);
    if (Math.hypot(x - 36, y - 16) < 16) continue; // pas d'étoile collée à la lune
    const bright = st() < .12, c = st() < .3 ? '#ffe9c4' : '#cdd6ff';
    const star = bright ? rect(x - 1, y, 3, 1, c) + rect(x, y - 1, 1, 3, c) : rect(x, y, 1, 1, c, ' opacity=".8"');
    s += `<g class="sc-twinkle" style="animation-delay:${(st() * 7).toFixed(2)}s">${star}</g>`;
  }
  // Étoile filante, de temps en temps
  s += `<g class="sc-shoot">${rect(150, 8, 2, 1, '#ffffff')}${rect(152, 7, 2, 1, '#cdd6ff', ' opacity=".7"')}${rect(154, 6, 3, 1, '#9fb0f0', ' opacity=".4"')}</g>`;

  // Pleine lune et son halo
  [[14, 4], [11, 7], [9, 9]].forEach(([r, o]) => {
    for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(r * r - y * y)); s += rect(36 - w, 16 + y, 2 * w, 1, '#9fb0f0', ` opacity=".0${o > 6 ? 3 : 5}"`); }
  });
  for (let y = -6; y <= 6; y++) { const w = Math.round(Math.sqrt(36.5 - y * y)); s += rect(36 - w, 16 + y, 2 * w, 1, '#e9ecff'); }
  s += rect(33, 13, 3, 2, '#c7cdec') + rect(38, 17, 2, 2, '#c7cdec') + rect(34, 19, 2, 1, '#c7cdec') + rect(39, 12, 1, 1, '#c7cdec');

  // Montagnes aux sommets enneigés, éclairés par la lune
  const ph = rng(47), p1 = ph() * 6, p2 = ph() * 6;
  const peak = x => Math.round(60 - 13 * Math.abs(Math.sin(x * 0.024 + p1)) - 5 * Math.sin(x * 0.07 + p2));
  for (let x = 0; x < W; x += 2) {
    const y = peak(x);
    s += rect(x, y, 2, 70 - y, '#141a33');
    if (y < 54) { // neige : plus épaisse sur les plus hauts sommets, bord inférieur tramé
      const d = Math.min(7, Math.round((54 - y) * .9));
      s += rect(x, y, 2, d, '#aab4dc', ' opacity=".5"') + rect(x + (x % 4 ? 1 : 0), y + d, 1, 1, '#aab4dc', ' opacity=".35"');
    }
  }
  // Lisière de sapins sur l'autre rive
  const tr = rng(53);
  for (let x = 0; x < W; x += 2 + Math.floor(tr() * 3)) { const hh = 2 + Math.floor(tr() * 4); s += rect(x, 70 - hh, 1, hh, '#0b0e1c') + rect(x - 1, 70 - Math.ceil(hh / 2), 3, Math.ceil(hh / 2), '#0b0e1c'); }

  // Lac : reflet sombre des montagnes, rides, et colonne de lune qui ondule
  s += rect(0, 70, W, 23, '#0b1027');
  for (let x = 0; x < W; x += 2) { const y = peak(x); s += rect(x, 70, 2, Math.min(22, Math.round((70 - y) * .55)), '#10162f'); }
  const wv = rng(59);
  for (let i = 0; i < 40; i++) s += rect(Math.floor(wv() * W), 72 + Math.floor(wv() * 20), 3 + Math.floor(wv() * 6), 1, '#1a2349', ' opacity=".8"');
  for (let y = 72, i = 0; y < 93; y += 2, i++) {
    const w = 3 + Math.floor(wv() * 7), x = 36 - Math.floor(w / 2) + Math.floor((wv() - .5) * 4);
    s += `<g class="sc-shimmer" style="animation-delay:${(i * 0.45).toFixed(2)}s">${rect(x, y, w, 1, '#dfe4ff', ` opacity="${(0.85 - i * 0.06).toFixed(2)}"`)}</g>`;
  }

  // Barque qui se balance doucement
  s += `<g class="sc-bob">${rect(112, 80, 14, 1, '#3a2a26')}${rect(113, 81, 12, 1, '#2a1e1c')}${rect(115, 82, 8, 1, '#22181a')}${rect(118, 77, 1, 3, '#4a3a30')}${rect(116, 77, 5, 1, '#4a3a30')}</g>`;
  s += rect(111, 83, 16, 1, '#1a2349', ' opacity=".9"');

  // Ponton et lanterne (lumière chaude reflétée dans l'eau)
  s += rect(146, 86, 46, 2, '#2a2230') + rect(146, 86, 46, 1, '#3a2f3e');
  for (let x = 148; x < W; x += 8) s += rect(x, 88, 1, 5, '#1a1520');
  s += rect(150, 79, 1, 7, '#2a2230') + rect(149, 77, 3, 2, '#ffcf6e');
  s += `<g class="sc-glow">${halo(150, 78, 8, '#ffcf6e', '.05')}</g>`;
  [89, 91, 93].forEach((y, i) => { s += `<g class="sc-shimmer" style="animation-delay:${i * 0.7}s">${rect(149 - i, y, 3 + i * 2, 1, '#ffcf6e', ' opacity=".35"')}</g>`; });

  // Rive : herbe, roseaux
  s += rect(0, 92, W, H - 92, '#0a0c18') + rect(0, 92, 146, 1, '#141a30');
  const rd = rng(61);
  for (let x = 2; x < 50; x += 2 + Math.floor(rd() * 3)) {
    const hh = 3 + Math.floor(rd() * 6);
    s += rect(x, 92 - hh, 1, hh, '#10162a') + (rd() < .4 ? rect(x, 92 - hh, 1, 2, '#2a2030') : '');
  }
  for (let i = 0; i < 60; i++) s += rect(Math.floor(rd() * W), 94 + Math.floor(rd() * 14), 1, 1 + Math.floor(rd() * 2), rd() < .5 ? '#10142a' : '#151b33');

  // Tente, éclairée côté feu
  for (let i = 0; i < 9; i++) s += rect(68 - i, 88 + i, 2 * i + 2, 1, i < 2 ? '#4a3640' : '#3a2a38') + rect(69 + i, 88 + i, 1, 1, '#6a4a48');
  s += rect(67, 92, 3, 5, '#140f18');                                // ouverture

  // Feu de camp : flammes qui dansent, étincelles qui montent, lueur au sol
  s += `<g class="sc-glow">${halo(86, 97, 14, '#ff9a4a', '.05')}</g>`;
  s += rect(82, 100, 9, 2, '#3a2620') + rect(84, 99, 5, 1, '#4a3024');
  s += `<g class="sc-flame">${rect(85, 96, 3, 3, '#ff9a4a')}${rect(86, 94, 1, 2, '#ffcf6e')}${rect(84, 98, 5, 1, '#e8603a')}</g>`;
  s += `<g class="sc-flame sc-flame-b">${rect(84, 96, 4, 3, '#ff9a4a')}${rect(85, 95, 1, 1, '#ffcf6e')}${rect(87, 94, 1, 2, '#ffcf6e')}${rect(84, 98, 5, 1, '#e8603a')}</g>`;
  [0, 1.6, 3.1, 4.4].forEach((d, i) => { s += `<g class="sc-spark" style="animation-delay:${d}s">${rect(86 + (i % 2), 93, 1, 1, '#ffcf6e')}</g>`; });
  // Chat assis près du feu, de dos, en ombre chinoise
  s += rect(95, 96, 1, 1, '#06070f') + rect(97, 96, 1, 1, '#06070f') + rect(95, 97, 3, 2, '#06070f') + rect(94, 99, 5, 3, '#06070f') + rect(99, 101, 2, 1, '#06070f');

  return s;
}

// ---------- Nuageux de nuit : côte et phare ----------
function cloudyNight() {
  const sky = ['#0c0e17', '#10131f', '#141827', '#191d2f', '#1e2337', '#23283f', '#272d45'];
  let s = '';
  const band = 10;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  // Lune cachée : on ne devine que sa lueur à travers les nuages
  s += halo(48, 14, 16, '#9fb0f0', '.035') + halo(48, 14, 5, '#c9d2f0', '.12');

  // Nuages en 3 couches qui défilent sans fin (chaque couche est dessinée deux fois, côte à côte)
  const layer = (seed, y0, y1, count, body, top, cls) => {
    const r = rng(seed);
    let c = '';
    for (let i = 0; i < count; i++) {
      const x = Math.floor(r() * W), y = y0 + Math.floor(r() * (y1 - y0)), w = 18 + Math.floor(r() * 34);
      for (let k = 0; k < 4; k++) {
        const ww = w - Math.abs(k - 1.5) * 8 - Math.floor(r() * 4), xx = x + Math.floor((w - ww) / 2);
        c += rect(xx, y + k * 2, ww, 2, k === 0 ? top : body);
      }
    }
    return `<g class="${cls}"><g>${c}</g><g transform="translate(${W} 0)">${c}</g><g transform="translate(${-W} 0)">${c}</g></g>`;
  };
  s += layer(71, 2, 30, 9, '#1b2031', '#232940', 'sc-drift-far');
  s += layer(73, 6, 40, 7, '#242a3f', '#323a55', 'sc-drift-mid');   // bord du haut éclairé par la lune
  s += layer(79, 0, 22, 5, '#2b3149', '#3a4262', 'sc-drift-near');

  // Mer : horizon, rides qui scintillent, bateau au loin dont le feu clignote
  s += rect(0, 66, W, H - 66, '#0d1224') + rect(0, 66, W, 1, '#1d2440');
  const wv = rng(83);
  for (let i = 0; i < 55; i++) {
    const y = 68 + Math.floor(wv() * 40), w = 2 + Math.floor(wv() * (y - 60) / 5);
    s += `<g class="sc-shimmer" style="animation-delay:${(wv() * 4.5).toFixed(2)}s">${rect(Math.floor(wv() * 120), y, w, 1, '#1e2747')}</g>`;
  }
  // Écran large : la mer reprend à droite de la falaise, avec ses rides
  for (let i = 0; i < (W - 196) / 2; i++) {
    const y = 68 + Math.floor(wv() * 40), w = 2 + Math.floor(wv() * (y - 60) / 5);
    s += `<g class="sc-shimmer" style="animation-delay:${(wv() * 4.5).toFixed(2)}s">${rect(200 + Math.floor(wv() * (W - 200)), y, w, 1, '#1e2747')}</g>`;
  }
  s += rect(40, 65, 4, 1, '#151a2e') + `<g class="sc-twinkle">${rect(42, 64, 1, 1, '#ff8a6a')}</g>`;
  // Rochers dans l'eau, avec de l'écume
  [[96, 92, 6], [108, 100, 9], [86, 102, 4]].forEach(([x, y, w], i) => {
    s += rect(x, y, w, 3, '#0a0d1a') + rect(x + 1, y - 1, w - 2, 1, '#0a0d1a');
    s += `<g class="sc-shimmer" style="animation-delay:${i * 1.1}s">${rect(x - 2, y + 2, w + 4, 1, '#5a6890')}</g>`;
  });

  // Falaise à droite, en escalier, herbe sur le dessus
  const cl = rng(89);
  for (let x = 118; x < Math.min(W, 236); x += 2) {
    const top = Math.round(58 + Math.max(0, (130 - x)) * 1.2 + Math.max(0, x - 196) * 1.1 + (cl() - .5) * 2); // au-delà de 196 : pente vers la mer
    s += rect(x, top, 2, H - top, '#0e1020') + rect(x, top, 2, 1, '#171c30');
    if (cl() < .3) s += rect(x, top + 4 + Math.floor(cl() * 30), 2, 1, '#131628'); // strates de roche
  }
  // Écume au pied de la falaise
  const fm = rng(97);
  for (let i = 0; i < 9; i++) {
    const y = 70 + Math.floor(fm() * 36);
    s += `<g class="sc-shimmer" style="animation-delay:${(fm() * 4.5).toFixed(2)}s">${rect(110 + Math.floor(fm() * 6), y, 2 + Math.floor(fm() * 4), 1, '#5a6890', ' opacity=".6"')}</g>`;
  }

  // Maison du gardien, fenêtre allumée
  s += rect(140, 51, 12, 7, '#171526') + rect(139, 50, 14, 1, '#24192a') + rect(141, 49, 10, 1, '#24192a');
  s += `<g class="sc-glow">${halo(146, 54, 6, '#ffcf6e', '.05')}</g>` + rect(144, 53, 4, 3, '#ffcf6e') + rect(146, 53, 1, 3, '#b8873c');
  // Chat assis sur le rebord de la falaise, face à la mer
  s += rect(128, 56, 1, 1, '#06070f') + rect(130, 56, 1, 1, '#06070f') + rect(128, 57, 3, 2, '#06070f') + rect(127, 59, 5, 2, '#06070f') + rect(126, 60, 1, 1, '#06070f');

  // Phare : tour rayée qui s'affine, galerie, salle de la lanterne
  for (let y = 31; y < 58; y++) {
    const w = 6 + Math.floor((y - 31) / 9) * 2, x = 166 - w / 2;
    s += rect(x, y, w, 1, Math.floor((y - 31) / 5) % 2 ? '#5e3040' : '#8a90ab') + rect(x + w - 1, y, 1, 1, '#0e1020', ' opacity=".45"');
  }
  s += rect(161, 30, 10, 1, '#2a2c3e') + rect(160, 29, 12, 1, '#3a3d52');                  // galerie
  s += rect(163, 25, 6, 4, '#ffe3a3') + rect(165, 25, 1, 4, '#c9a05a');                    // lanterne
  s += rect(162, 24, 8, 1, '#2a2c3e') + rect(164, 22, 4, 2, '#2a2c3e') + rect(165, 21, 2, 1, '#2a2c3e'); // toit
  s += halo(166, 27, 9, '#ffe3a3', '.06');
  // Faisceau qui balaie : il s'étire vers la gauche puis vers la droite, en passant par « face à nous »
  s += `<g class="sc-beam"><path d="M166 26 L36 12 L36 40 L166 28 Z" fill="#ffe9b0" opacity=".035"/><path d="M166 26.5 L60 20 L60 32 L166 27.5 Z" fill="#ffe9b0" opacity=".035"/></g>`;
  // Reflet du faisceau sur la mer
  s += `<g class="sc-beam-sea">${rect(60, 74, 50, 1, '#ffe9b0', ' opacity=".08"')}${rect(76, 80, 34, 1, '#ffe9b0', ' opacity=".06"')}</g>`;

  return s;
}

// Neige : deux copies empilées qui descendent en ondulant (même principe que la pluie)
function snow(n, seed, cls, big) {
  const r = rng(seed);
  let f = '';
  for (let i = 0; i < n; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * H), c = r() < .3 ? '#ffffff' : '#c9d2ea';
    f += big && r() < .35 ? rect(x - 1, y, 3, 1, c) + rect(x, y - 1, 1, 3, c) : rect(x, y, big ? 2 : 1, big ? 2 : 1, c, big ? '' : ' opacity=".7"');
  }
  return `<g class="${cls}"><g>${f}</g><g transform="translate(0 ${-H})">${f}</g></g>`;
}

// ---------- Neige de nuit : village et sapin de Noël ----------
function snowNight() {
  const sky = ['#0b0d18', '#0f1222', '#13172b', '#181d35', '#1d233e', '#222946', '#272f4f'];
  let s = '';
  const band = 9;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  s += rect(0, 0, W, 6, '#1a1e30', ' opacity=".6"') + rect(0, 6, W, 3, '#1a1e30', ' opacity=".3"'); // ciel de neige, bas et voilé

  // Montagnes enneigées au loin
  s += ridge(58, 9, [0.028, 0.065, 0.017], '#1b2140', 101);
  s += ridge(57, 9, [0.028, 0.065, 0.017], '#5a6488', 101).replace(/height="\d+"/g, 'height="2"');

  // Sol enneigé : bleuté la nuit, avec des ondulations plus claires et des traces de pas
  s += rect(0, 78, W, H - 78, '#3a4262') + rect(0, 78, W, 1, '#4a5378');
  const sn = rng(103);
  for (let i = 0; i < 40; i++) s += rect(Math.floor(sn() * W), 80 + Math.floor(sn() * 28), 4 + Math.floor(sn() * 10), 1, sn() < .5 ? '#454e72' : '#333a58');
  for (let i = 0; i < 14; i++) s += rect(60 + i * 5 + (i % 2) * 2, 104 - i * 1.5 + (i % 2), 2, 1, '#2a3150'); // traces de pas vers la place

  // Maisons : murs, toits chargés de neige (avec quelques coulures), fenêtres allumées, cheminées qui fument
  const houses = [[4, 62, 22, '#2a2236'], [28, 66, 18, '#22263a'], [52, 60, 20, '#2e2430'], [132, 64, 20, '#262236'], [156, 60, 24, '#2a2438'], [182, 66, 14, '#22263a']];
  const hw = rng(107);
  houses.forEach(([x, top, w, wall], i) => {
    s += rect(x, top, w, 78 - top, wall);
    for (let k = 0; k < 5; k++) s += rect(x - 2 + k, top - 1 - k, w + 4 - 2 * k, 1, k < 2 ? '#c9d2ea' : '#3a2a3a'); // toit (2 rangs de neige au bord)
    s += rect(x + 1, top - 6, w - 2, 2, '#c9d2ea', ' opacity=".85"');                  // neige sur le faîte
    for (let k = 0; k < 3; k++) s += rect(x + 2 + Math.floor(hw() * (w - 4)), top, 1, 1 + Math.floor(hw() * 2), '#c9d2ea', ' opacity=".8"'); // coulures
    const cx = x + w - 5;
    s += rect(cx, top - 9, 3, 5, '#2a2030') + rect(cx - 1, top - 10, 5, 1, '#c9d2ea');
    if (i % 2 === 0) [0, 2.7, 5.4].forEach(d => { s += `<g class="sc-smoke" style="animation-delay:${(d + i).toFixed(1)}s">${rect(cx + 1, top - 13, 2, 1, '#5a5e7a')}</g>`; });
    for (let wx = x + 3; wx < x + w - 4; wx += 6) {
      const lit = hw() < .7;
      s += rect(wx, top + 5, 3, 4, lit ? '#ffcf6e' : '#151827') + rect(wx, top + 9, 3, 1, '#c9d2ea', ' opacity=".7"');
      if (lit) s += rect(wx - 1, 79, 5, 2, '#ffcf6e', ' opacity=".07"'); // lumière sur la neige
    }
  });

  // Sapin de Noël sur la place : étages enneigés, guirlande qui scintille, étoile au sommet
  for (let i = 0; i < 24; i++) {
    const w = 2 + Math.floor(i * 0.75) * 2, y = 54 + i;
    s += rect(96 - w / 2, y, w, 1, '#0f1d22');
    if (i % 6 === 0 && i) s += rect(96 - w / 2, y, Math.ceil(w * .4), 1, '#9aa6c8', ' opacity=".8"') + rect(96 + w / 2 - Math.ceil(w * .25), y, Math.ceil(w * .25), 1, '#9aa6c8', ' opacity=".6"'); // neige sur les branches
  }
  s += rect(95, 78, 2, 2, '#2a1e1c');
  s += halo(96, 66, 16, '#ffcf6e', '.025');
  const gl = rng(109), colors = ['#ff7a6a', '#ffcf6e', '#7ad7c8', '#c9a0ff'];
  for (let i = 0; i < 26; i++) {
    const y = 56 + Math.floor(gl() * 21), half = 1 + Math.floor((y - 54) * 0.375);
    s += `<g class="sc-twinkle" style="animation-delay:${(gl() * 7).toFixed(2)}s">${rect(96 - half + Math.floor(gl() * 2 * half), y, 1, 1, colors[i % 4])}</g>`;
  }
  s += `<g class="sc-glow">${halo(96, 52, 4, '#ffcf6e', '.12')}</g>` + rect(95, 51, 3, 3, '#ffcf6e') + rect(96, 50, 1, 5, '#ffcf6e') + rect(94, 52, 5, 1, '#ffcf6e');

  // Lampadaire et sa flaque de lumière sur la neige
  s += rect(120, 60, 1, 18, '#262a42') + rect(118, 59, 5, 1, '#262a42') + rect(119, 60, 3, 2, '#ffd98a');
  s += halo(120, 64, 10, '#ffd98a', '.035') + rect(112, 78, 17, 2, '#ffd98a', ' opacity=".09"');

  // Bonhomme de neige (écharpe rouge, nez carotte) et le chat noir assis à côté
  const ball = (cx, cy, rr) => { for (let y = -rr; y <= rr; y++) { const w = Math.round(Math.sqrt(rr * rr - y * y)); s += rect(cx - w, cy + y, 2 * w + 1, 1, '#b9c3e0'); } };
  ball(30, 92, 5); ball(30, 84, 4); ball(30, 78, 3);
  s += rect(27, 77, 1, 1, '#1a1c2a') + rect(31, 77, 1, 1, '#1a1c2a') + rect(33, 78, 2, 1, '#e8803a');
  s += rect(26, 81, 9, 1, '#a8404a') + rect(32, 82, 2, 3, '#a8404a');
  s += rect(26, 84, 1, 1, '#1a1c2a') + rect(26, 87, 1, 1, '#1a1c2a') + rect(22, 82, 4, 1, '#3a2a22') + rect(35, 82, 4, 1, '#3a2a22');
  s += rect(39, 92, 1, 1, '#06070f') + rect(41, 92, 1, 1, '#06070f') + rect(39, 93, 3, 2, '#06070f') + rect(38, 95, 5, 3, '#06070f') + rect(43, 97, 2, 1, '#06070f');

  // Neige qui tombe : un plan lointain fin, un plan proche aux flocons plus gros
  s += snow(110, 113, 'sc-snow-far', false);
  s += `<g opacity=".85">${snow(32, 127, 'sc-snow-near', true)}</g>`;
  return s;
}

// ---------- Orage de nuit : toits de la ville ----------
// Police pixel 3×5 pour l'enseigne néon
const GLYPHS = {
  Z: ['111', '001', '010', '100', '111'], A: ['010', '101', '111', '101', '101'], G: ['111', '100', '101', '101', '111'],
  R: ['110', '101', '110', '101', '101'], E: ['111', '100', '110', '100', '111'],
};
const word = (text, x, y, c) => [...text].map((ch, i) => GLYPHS[ch].map((row, ry) =>
  [...row].map((b, rx) => b === '1' ? rect(x + i * 4 + rx, y + ry, 1, 1, c) : '').join('')).join('')).join('');

function stormNight() {
  const sky = ['#06070d', '#090a13', '#0c0e19', '#10121f', '#141726', '#181b2d', '#1c2034'];
  let s = '';
  const band = 9;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  s += rect(0, sky.length * band, W, H, sky.at(-1)); // fond sous la bande de ciel : rien ne doit rester transparent
  // Nuages d'orage lourds ; leur dessous s'éclaire pendant les éclairs
  const cl = rng(131);
  let under = '';
  for (let i = 0; i < 12; i++) {
    const x = Math.floor(cl() * W) - 20, y = Math.floor(cl() * 14), w = 30 + Math.floor(cl() * 40);
    s += rect(x, y, w, 4, '#14172a') + rect(x + 4, y + 4, w - 8, 2, '#181c30');
    under += rect(x + 4, y + 5, w - 8, 1, '#8a96c8');
  }
  // Éclair : lueur sur tout le ciel + dessous des nuages + zigzag de l'éclair, très bref et rare
  s += `<g class="sc-flash">${rect(0, 0, W, 70, '#9fb0f0', ' opacity=".12"')}${under}</g>`;
  const bolt = [[62, 10], [60, 18], [64, 19], [58, 30], [61, 31], [55, 44], [57, 45], [53, 54]];
  let b = '';
  for (let i = 0; i < bolt.length - 1; i++) {
    const [x0, y0] = bolt[i], [x1, y1] = bolt[i + 1];
    for (let y = y0; y <= y1; y++) b += rect(Math.round(x0 + (x1 - x0) * (y - y0) / Math.max(1, y1 - y0)), y, 1, 1, '#eef1ff');
  }
  s += `<g class="sc-bolt">${b}${rect(60, 24, 1, 6, '#c9d2ff', ' opacity=".6"')}</g>`;

  // Ville au loin : silhouettes, quelques fenêtres
  const far = rng(137);
  for (let x = 0; x < W; ) {
    const w = 6 + Math.floor(far() * 10), top = 46 + Math.floor(far() * 16);
    s += rect(x, top, w, 90 - top, '#0f111c');
    for (let wy = top + 2; wy < 86; wy += 3) for (let wx = x + 1; wx < x + w - 1; wx += 2) if (far() < .12) s += rect(wx, wy, 1, 1, far() < .7 ? '#c9a05a' : '#7aa0c8', ' opacity=".6"');
    x += w + Math.floor(far() * 2);
  }
  // Immeubles proches : grilles de fenêtres (chaudes ou froides), antenne au feu rouge
  const near = [[0, 52, 26], [30, 60, 22], [100, 44, 30], [134, 56, 24], [162, 48, 30]];
  const nw = rng(139);
  near.forEach(([x, top, w]) => {
    s += rect(x, top, w, 92 - top, '#141626') + rect(x, top, w, 1, '#1c1f33');
    for (let wy = top + 3; wy < 88; wy += 4) for (let wx = x + 2; wx < x + w - 2; wx += 4) {
      const v = nw();
      s += rect(wx, wy, 2, 2, v < .3 ? '#e8b55c' : v < .4 ? '#7aa0c8' : '#0c0e18', v < .4 ? ' opacity=".85"' : '');
    }
  });
  s += rect(114, 30, 1, 14, '#22253a') + rect(112, 36, 5, 1, '#22253a') + `<g class="sc-twinkle">${rect(114, 29, 1, 1, '#ff5a4a')}</g>`;

  // Enseigne néon « ZAZA » (couleur de l'app), qui grésille de temps en temps
  s += rect(38, 64, 19, 9, '#0a0b12') + `<g class="sc-neon">${halo(47, 68, 9, '#ff8fa3', '.05')}${word('ZAZA', 40, 66, '#ff8fa3')}</g>`;

  // Toit au premier plan : parapet, château d'eau, climatiseur, flaques qui reflètent le néon
  s += rect(0, 90, W, H - 90, '#0c0e18') + rect(0, 90, W, 2, '#171a2a') + rect(0, 92, W, 1, '#0a0b14');
  s += rect(140, 76, 18, 12, '#1a1620') + rect(139, 75, 20, 1, '#241e2a');                  // château d'eau
  for (let k = 0; k < 4; k++) s += rect(140, 78 + k * 3, 18, 1, '#211b27');
  s += rect(138, 72, 22, 3, '#1e1824') + rect(141, 70, 16, 2, '#1e1824') + rect(145, 68, 8, 2, '#1e1824');
  [141, 147, 152, 157].forEach(x => { s += rect(x, 88, 1, 6, '#1a1620'); });
  s += rect(140, 91, 18, 1, '#1a1620');
  s += rect(150, 96, 1, 1, '#06070f') + rect(152, 96, 1, 1, '#06070f') + rect(150, 97, 3, 2, '#06070f') + rect(149, 99, 5, 3, '#06070f') + rect(154, 101, 2, 1, '#06070f'); // chat à l'abri
  s += rect(20, 95, 14, 7, '#151826') + rect(21, 96, 12, 1, '#1d2032') + rect(24, 98, 6, 3, '#10121e'); // climatiseur
  [[44, 100, 20], [88, 97, 26], [168, 103, 18]].forEach(([x, y, w], i) => {
    s += rect(x, y, w, 2, '#151a30') + rect(x + 2, y, w - 6, 1, '#1e2440');
    if (i === 0) s += `<g class="sc-neon">${rect(x + 4, y, 8, 1, '#ff8fa3', ' opacity=".35"')}</g>`;
    s += `<g class="sc-ripple" style="animation-delay:${i * 0.9}s">${rect(x + Math.floor(w / 2), y - 1, 3, 1, '#5a6aa8')}</g>`;
  });

  // Pluie battante, plus inclinée que l'averse
  s += rain(110, 2, '#4c5888', 'sc-storm-far', 141);
  s += `<g opacity=".9">${rain(70, 4, '#7a88c0', 'sc-storm-near', 149)}</g>`;
  return s;
}

// ---------- Brouillard de nuit : petite gare ----------
function fogNight() {
  const sky = ['#12141d', '#151822', '#191c27', '#1d202c', '#212431', '#252836', '#292c3a'];
  let s = '';
  const band = 9;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  s += rect(0, sky.length * band, W, H, sky.at(-1));

  // Arbres et poteaux télégraphiques qui s'effacent dans la brume
  s += ridge(70, 4, [0.09, 0.21], '#1f2230', 151);
  const tr = rng(157);
  for (let x = 4; x < W; x += 9 + Math.floor(tr() * 8)) s += pine(x, 72, 8 + Math.floor(tr() * 8), '#1c1f2c');
  [12, 52, 92].forEach((x, i) => {
    s += rect(x, 50 + i * 2, 1, 26 - i * 2, '#262a38') + rect(x - 2, 52 + i * 2, 5, 1, '#262a38');
  });
  s += rect(0, 53, 104, 1, '#262a38', ' opacity=".7"') + rect(0, 55, 104, 1, '#262a38', ' opacity=".5"'); // fils
  s += rect(0, 60, W, 14, '#8a93b0', ' opacity=".06"');                                                  // brume de fond

  // Gare : bâtiment, auvent, enseigne, horloge, fenêtres chaudes
  s += rect(124, 56, 52, 26, '#1f1c2a') + rect(122, 54, 56, 2, '#2a2433') + rect(126, 52, 48, 2, '#2a2433');
  s += rect(140, 58, 19, 7, '#14121c') + word('GARE', 142, 59, '#d9c9a0');
  s += halo(166, 61, 3, '#d9d4c0', '.5') + rect(166, 59, 1, 2, '#1f1c2a') + rect(166, 61, 2, 1, '#1f1c2a');            // horloge
  [[128, 67], [136, 67], [160, 67], [168, 67]].forEach(([x, y]) => { s += rect(x, y, 4, 6, '#ffcf6e', ' opacity=".85"') + rect(x + 2, y, 1, 6, '#b8873c'); });
  s += rect(148, 68, 6, 14, '#14121c') + rect(152, 75, 1, 1, '#b8873c');
  s += halo(150, 72, 18, '#ffcf6e', '.025');
  s += rect(110, 76, 82, 1, '#2a2433') + rect(110, 77, 82, 1, '#1b1824');  // auvent du quai
  for (let x = 112; x < W; x += 16) s += rect(x, 77, 1, 5, '#2a2433');

  // Quai : bordure à bande jaune, lampadaires aux grands halos (la brume diffuse la lumière)
  s += rect(0, 82, W, 8, '#232533') + rect(0, 82, W, 1, '#2e3142') + rect(0, 88, W, 1, '#8a7a40', ' opacity=".6"') + rect(0, 89, W, 1, '#15161f');
  [[20, 1], [64, .8], [104, .65]].forEach(([x, k]) => {
    s += rect(x, 66, 1, 16, '#30344a') + rect(x - 1, 65, 3, 2, '#ffd98a', ` opacity="${k}"`);
    s += `<g class="sc-glow">${halo(x, 66, 16, '#ffd98a', '.03')}</g>` + rect(x - 8, 82, 17, 2, '#ffd98a', ` opacity="${(0.1 * k).toFixed(2)}"`);
  });
  // Banc, et le chat qui attend le train
  s += rect(78, 78, 14, 1, '#3a2e2a') + rect(78, 80, 14, 1, '#3a2e2a') + rect(79, 81, 1, 1, '#2a2220') + rect(90, 81, 1, 1, '#2a2220');
  s += rect(84, 72, 1, 1, '#06070f') + rect(86, 72, 1, 1, '#06070f') + rect(84, 73, 3, 2, '#06070f') + rect(83, 75, 5, 3, '#06070f') + rect(88, 77, 2, 1, '#06070f');
  // Feu de signalisation
  s += rect(8, 84, 1, 10, '#30344a') + rect(7, 81, 3, 4, '#15161f') + `<g class="sc-twinkle">${rect(8, 82, 1, 1, '#6ad7a0')}</g>`;

  // Voies : ballast, traverses, rails
  s += rect(0, 90, W, H - 90, '#17181f');
  for (let x = 0; x < W; x += 4) s += rect(x, 96, 2, 3, '#2a2220');
  s += rect(0, 95, W, 1, '#4a4e62') + rect(0, 99, W, 1, '#4a4e62');
  const bl = rng(163);
  for (let i = 0; i < 50; i++) s += rect(Math.floor(bl() * W), 100 + Math.floor(bl() * 8), 1, 1, '#22232c');

  // Train qui passe de temps en temps : locomotive à phare, voitures aux fenêtres allumées
  let t = rect(0, 82, 26, 14, '#2a2e40') + rect(2, 80, 18, 2, '#2a2e40') + rect(0, 86, 3, 4, '#ffe9b0') + rect(-30, 85, 30, 6, '#ffe9b0', ' opacity=".08"');
  t += rect(16, 84, 6, 4, '#ffcf6e', ' opacity=".8"') + rect(0, 93, 26, 1, '#1a1c28');
  for (let c = 0; c < 4; c++) {
    const x = 28 + c * 40;
    t += rect(x, 82, 38, 14, '#262a3a') + rect(x, 82, 38, 1, '#323750') + rect(x, 93, 38, 1, '#1a1c28');
    for (let wx = x + 3; wx < x + 35; wx += 6) t += rect(wx, 85, 4, 4, '#ffcf6e', ' opacity=".85"');
  }
  s += `<g class="sc-train">${t}</g>`;

  // Nappes de brouillard qui dérivent devant tout (dessinées 3 fois côte à côte pour boucler)
  const fog = (seed, y0, y1, n, op, cls) => {
    const f = rng(seed);
    let c = '';
    for (let i = 0; i < n; i++) {
      const x = Math.floor(f() * W), y = y0 + Math.floor(f() * (y1 - y0)), w = 30 + Math.floor(f() * 60);
      c += rect(x, y, w, 2, '#9aa3c0', ` opacity="${op}"`) + rect(x + 6, y - 1, w - 12, 1, '#9aa3c0', ` opacity="${op / 2}"`) + rect(x + 6, y + 2, w - 12, 1, '#9aa3c0', ` opacity="${op / 2}"`);
    }
    return `<g class="${cls}"><g>${c}</g><g transform="translate(${W} 0)">${c}</g><g transform="translate(${-W} 0)">${c}</g></g>`;
  };
  s += fog(167, 56, 80, 10, .07, 'sc-drift-far');
  s += fog(173, 78, 104, 8, .09, 'sc-drift-mid');
  s += rect(0, 0, W, H, '#9aa3c0', ' opacity=".04"'); // voile général
  return s;
}

// ---------- Ciel clair de jour : terrasse au-dessus d'un village méditerranéen ----------
// Palette désaturée et brume de chaleur : lumière de midi, pas de couleurs « dessin animé »
function clearDay() {
  const sky = ['#7d9db8', '#86a5be', '#90adc3', '#9bb5c8', '#a7bdcc', '#b3c5d0', '#bfccd3'];
  let s = '';
  const band = 8;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  s += rect(0, sky.length * band, W, H, sky.at(-1));
  // Soleil haut, simple disque dans une grande brume claire
  s += halo(34, 12, 26, '#f4efe2', '.05') + halo(34, 12, 9, '#f8f4ea', '.18');
  for (let y = -4; y <= 4; y++) { const w = Math.round(Math.sqrt(20 - y * y)); s += rect(34 - w, 12 + y, 2 * w + 1, 1, '#faf6ec'); }
  // Cirrus : longues traînées très pâles
  [[60, 10, 40], [110, 18, 56], [20, 30, 34], [140, 8, 30]].forEach(([x, y, w]) => { s += rect(x, y, w, 1, '#d8e0e6', ' opacity=".45"') + rect(x + 6, y + 1, w - 14, 1, '#d8e0e6', ' opacity=".25"'); });

  // Îles au loin, dans la brume
  s += rect(8, 54, 26, 2, '#97a8b4') + rect(12, 53, 14, 1, '#97a8b4') + rect(52, 55, 18, 1, '#9caeb9');

  // Mer : bandes qui foncent vers le bas, chemin de lumière sous le soleil
  ['#7a9cb0', '#6e93a9', '#6489a0', '#5a8098', '#517790'].forEach((c, i) => { s += rect(0, 56 + i * 5, W, 5, c); });
  const gl = rng(251);
  for (let i = 0; i < 26; i++) {
    const y = 57 + Math.floor(gl() * 24), x = 22 + Math.floor((gl() - .5) * (8 + (y - 56) * 1.4)) + 12;
    s += `<g class="sc-shimmer" style="animation-delay:${(gl() * 4.5).toFixed(2)}s">${rect(x, y, 2 + Math.floor(gl() * 3), 1, '#e8eef0', ' opacity=".7"')}</g>`;
  }
  for (let i = 0; i < 30; i++) s += rect(Math.floor(gl() * 110), 58 + Math.floor(gl() * 24), 3 + Math.floor(gl() * 5), 1, '#86a6b8', ' opacity=".5"');
  // Voilier au loin qui dérive, deux goélands qui planent
  s += `<g class="sc-sail">${rect(78, 61, 6, 1, '#3e4a52')}${rect(80, 55, 1, 6, '#3e4a52')}${[0, 1, 2, 3, 4].map(k => rect(81, 56 + k, k + 1, 1, '#eeeae0')).join('')}</g>`;
  const gull = (x, y) => rect(x, y + 1, 2, 1, '#eef0f0') + rect(x + 2, y, 1, 1, '#eef0f0') + rect(x + 3, y + 1, 2, 1, '#eef0f0');
  s += `<g class="sc-birds">${gull(0, 30)}${gull(14, 26)}</g>`;

  // Colline du village : maquis sec
  for (let x = 96; x < W; x += 2) { const y = Math.round(40 + Math.max(0, 150 - x) * .45 + Math.sin(x * .15) * 1.5); s += rect(x, y, 2, H - y, '#8c8a6e'); }
  const sc = rng(257);
  for (let i = 0; i < 60; i++) s += rect(100 + Math.floor(sc() * 92), 46 + Math.floor(sc() * 40), 2, 1, sc() < .5 ? '#7a7c5e' : '#9a9878');

  // Maisons blanches en escalier : face au soleil claire, côté ombre plus froid, toits de tuiles
  const hs = rng(263);
  [[150, 42, 14, 9], [166, 40, 16, 10], [182, 43, 12, 9], [132, 52, 16, 10], [150, 54, 14, 9], [168, 51, 18, 11], [116, 62, 14, 9], [134, 64, 18, 10], [156, 63, 14, 10], [174, 62, 18, 10]]
    .forEach(([x, y, w, h]) => {
      s += rect(x, y, w, h, '#e2dccf') + rect(x + w - 3, y, 3, h, '#bdb6aa');          // façade, ombre portée
      if (hs() < .55) s += rect(x - 1, y - 2, w + 2, 2, '#b07a5e') + rect(x - 1, y - 2, w + 2, 1, '#c08a6c'); // toit de tuiles
      else s += rect(x, y - 1, w, 1, '#ccc5b8');                                      // toit plat
      for (let wx = x + 2; wx < x + w - 4; wx += 4) s += rect(wx, y + 3, 2, 3, hs() < .3 ? '#5b6f7c' : '#3a3e44');
      if (hs() < .4) s += rect(x + 2, y + h - 4, 2, 4, '#6a5a4c');                     // porte
    });
  // Campanile et cyprès
  s += rect(184, 24, 7, 18, '#d8d1c3') + rect(189, 24, 2, 18, '#b4ad9f') + rect(185, 27, 2, 3, '#3a3e44') + rect(183, 22, 9, 2, '#b07a5e') + rect(186, 19, 3, 3, '#b07a5e');
  const cyp = (x, y, h) => { let c = ''; for (let k = 0; k < h; k++) { const w = k < 2 ? 1 : k > h - 3 ? 2 : 3; c += rect(x - Math.floor(w / 2), y + k, w, 1, k % 3 ? '#3e5644' : '#475f4c'); } return c; };
  s += cyp(128, 40, 13) + cyp(146, 30, 13) + cyp(112, 50, 13) + cyp(164, 28, 13);
  // Linge qui sèche entre deux maisons, qui bouge à peine
  s += rect(134, 58, 16, 1, '#8a8478', ' opacity=".8"');
  s += `<g class="sc-sway">${rect(136, 59, 3, 3, '#e8e4dc')}${rect(141, 59, 2, 4, '#9fb4c2')}${rect(145, 59, 3, 2, '#d4b8a8')}</g>`;

  // Terrasse au premier plan : sol de tomettes, muret de pierre chaulé, bougainvillier, citronnier en pot
  s += rect(0, 92, W, H - 92, '#a8735a');
  for (let y = 93; y < H; y += 3) s += rect(0, y, W, 1, '#9a6852');
  for (let x = 0; x < W; x += 6) s += rect(x + ((x / 6) % 2) * 3, 92, 1, H - 92, '#9a6852', ' opacity=".6"');
  s += rect(0, 82, 150, 10, '#d9d0bf') + rect(0, 82, 150, 1, '#e8e1d3') + rect(0, 90, 150, 2, '#b9ae9a');
  for (let x = 4; x < 150; x += 12) s += rect(x, 85, 8, 1, '#cbc1ae');
  const bg = rng(269);
  for (let i = 0; i < 46; i++) s += rect(100 + Math.floor(bg() * 50), 74 + Math.floor(bg() * 14), 2, 1, bg() < .6 ? '#b56a7e' : '#5a7050'); // bougainvillier qui déborde
  s += rect(168, 86, 10, 8, '#a8603e') + rect(167, 85, 12, 1, '#b8704e');
  for (let y = -6; y <= 6; y++) { const w = Math.round(Math.sqrt(40 - y * y)); s += rect(173 - w, 76 + y, 2 * w + 1, 1, y < -1 ? '#5e7a52' : '#4e6a46'); }
  [[170, 74], [176, 78], [172, 80], [177, 73]].forEach(([x, y]) => { s += rect(x, y, 1, 1, '#e0c860'); }); // citrons
  s += rect(172, 82, 2, 4, '#6a5444');
  // Table de café : une tasse, une ombre courte (soleil de midi)
  s += rect(14, 100, 16, 1, '#7a5a48', ' opacity=".5"') + rect(14, 96, 16, 2, '#e8e2d6') + rect(21, 98, 2, 6, '#6a6058') + rect(17, 94, 3, 2, '#f4f0e8') + rect(20, 95, 1, 1, '#f4f0e8');
  // Le chat qui dort sur le muret, au soleil ; sa queue bouge de temps en temps
  s += rect(56, 79, 9, 3, '#2a2428') + rect(54, 78, 3, 3, '#2a2428') + rect(54, 77, 1, 1, '#2a2428') + rect(56, 77, 1, 1, '#2a2428');
  s += `<g class="sc-tail">${rect(65, 80, 3, 1, '#2a2428')}${rect(67, 79, 1, 1, '#2a2428')}</g>`;
  return s;
}

// ---------- Nuageux de jour : fjord nordique, temps couvert ----------
function cloudyDay() {
  const sky = ['#8b959f', '#9099a3', '#969fa8', '#9ca4ac', '#a3aab1', '#aab0b6', '#b0b6bb'];
  let s = '';
  const band = 8;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  s += rect(0, sky.length * band, W, H, sky.at(-1));

  // Couche de stratus qui glisse lentement
  const strat = (seed, y0, y1, n, c, op, cls) => {
    const r = rng(seed);
    let k = '';
    for (let i = 0; i < n; i++) {
      const x = Math.floor(r() * W), y = y0 + Math.floor(r() * (y1 - y0)), w = 40 + Math.floor(r() * 60);
      k += rect(x, y, w, 2, c, ` opacity="${op}"`) + rect(x + 8, y - 1, w - 16, 1, c, ` opacity="${op * .6}"`) + rect(x + 6, y + 2, w - 12, 1, c, ` opacity="${op * .6}"`);
    }
    return `<g class="${cls}"><g>${k}</g><g transform="translate(${W} 0)">${k}</g><g transform="translate(${-W} 0)">${k}</g></g>`;
  };
  s += strat(281, 4, 24, 8, '#c2c7cc', .55, 'sc-drift-far');

  // Montagnes : fond du fjord dans la brume, puis les deux parois
  const wall = (x0, x1, f, fill) => { let w = ''; for (let x = x0; x < x1; x += 2) { const y = Math.round(f(x)); w += rect(x, y, 2, 70 - y, fill); } return w; };
  s += wall(60, 140, x => 44 - 6 * Math.sin((x - 60) / 80 * Math.PI) + Math.sin(x * .3), '#8c959c');
  s += wall(0, 92, x => 18 + Math.max(0, x - 40) * .9 + Math.sin(x * .25) * 1.5, '#66716f');
  s += wall(110, W, x => 24 + Math.max(0, 150 - x) * .8 + Math.sin(x * .3) * 1.5, '#6d7774');
  // Forêt sombre au pied des parois, éboulis clairs
  const fr = rng(283);
  for (let x = 0; x < W; x += 2) { if (x > 92 && x < 110) continue; const h = 4 + Math.floor(fr() * 5); s += rect(x, 66 - h, 2, h + 4, '#4c5752'); }
  for (let i = 0; i < 30; i++) { const x = Math.floor(fr() * 80); s += rect(x, 30 + Math.floor(fr() * 28), 2, 1, '#7c8582'); }
  // Cascade sur la paroi gauche
  s += rect(40, 22, 1, 40, '#d4d8dc', ' opacity=".75"') + rect(41, 30, 1, 26, '#d4d8dc', ' opacity=".4"');
  s += `<g class="sc-shimmer">${rect(39, 60, 4, 1, '#e4e8ea')}${rect(40, 40, 1, 3, '#f0f2f4')}</g>`;
  // Nuages bas accrochés aux flancs, qui dérivent
  s += strat(287, 30, 52, 7, '#c8cdd1', .5, 'sc-drift-mid');

  // Eau calme : reflets inversés et estompés des montagnes, rides
  s += rect(0, 70, W, 22, '#7d8990');
  s += rect(0, 70, 92, 10, '#5e6a69', ' opacity=".55"') + rect(110, 70, 82, 8, '#646e6c', ' opacity=".5"') + rect(0, 70, W, 1, '#4c5752', ' opacity=".7"');
  s += rect(40, 71, 1, 9, '#d4d8dc', ' opacity=".25"'); // reflet de la cascade
  const wv = rng(293);
  for (let i = 0; i < 34; i++) s += `<g class="sc-shimmer" style="animation-delay:${(wv() * 4.5).toFixed(2)}s">${rect(Math.floor(wv() * W), 72 + Math.floor(wv() * 19), 3 + Math.floor(wv() * 6), 1, '#97a3aa', ' opacity=".8"')}</g>`;
  const gull = (x, y) => rect(x, y + 1, 2, 1, '#e6e8ea') + rect(x + 2, y, 1, 1, '#e6e8ea') + rect(x + 3, y + 1, 2, 1, '#e6e8ea');
  s += `<g class="sc-birds">${gull(0, 34)}</g>`;

  // Rive au premier plan : herbe rase et rochers
  for (let x = 96; x < W; x += 2) { const y = Math.round(84 - Math.min(10, (x - 96) * .4) + Math.sin(x * .2)); s += rect(x, y, 2, H - y, '#6b7058'); }
  s += rect(0, 92, W, H - 92, '#5f654e');
  const gr = rng(307);
  for (let i = 0; i < 70; i++) s += rect(96 + Math.floor(gr() * 96), 76 + Math.floor(gr() * 32), 2, 1, gr() < .5 ? '#5a604a' : '#7a7f64');
  [[8, 94, 10], [30, 98, 7], [70, 96, 12]].forEach(([x, y, w]) => { s += rect(x, y, w, 3, '#6e7273') + rect(x + 1, y, w - 3, 1, '#8a8e8e'); });

  // Hangar à bateaux rouge au bord de l'eau, ponton, barque amarrée
  s += rect(100, 74, 16, 10, '#7e4339') + rect(100, 74, 16, 1, '#8e5045') + rect(98, 72, 20, 2, '#3e4440') + rect(101, 71, 14, 1, '#3e4440');
  s += rect(104, 77, 8, 7, '#4a2a26');
  s += rect(60, 84, 42, 2, '#5e5448') + rect(60, 84, 42, 1, '#74695a');
  for (let x = 62; x < 100; x += 7) s += rect(x, 86, 1, 4, '#3e3830');
  s += `<g class="sc-bob">${rect(66, 87, 12, 1, '#7e4339')}${rect(67, 88, 10, 1, '#5e322b')}${rect(69, 89, 6, 1, '#4a2824')}</g>` + rect(64, 90, 16, 1, '#97a3aa', ' opacity=".6"');
  // Le chat assis au bout du ponton, face au fjord
  s += rect(63, 80, 1, 1, '#262224') + rect(65, 80, 1, 1, '#262224') + rect(63, 81, 3, 2, '#262224') + rect(62, 83, 5, 1, '#262224') + rect(67, 83, 2, 1, '#262224');

  // Cabane rouge (rouge de Falun éteint), encadrements blancs, toit végétal, fumée
  s += rect(140, 62, 30, 16, '#7a4038') + rect(140, 62, 30, 1, '#8a4c42');
  for (let x = 142; x < 170; x += 3) s += rect(x, 63, 1, 15, '#6e3a33', ' opacity=".7"'); // planches verticales
  for (let i = 0; i < 6; i++) s += rect(137 + i * 2, 61 - i, 36 - i * 4, 1, i < 1 ? '#5a6248' : '#6a7254');
  s += rect(162, 50, 3, 6, '#5a5450');
  [0, 2.7, 5.4].forEach(d => { s += `<g class="sc-smoke" style="animation-delay:${d}s">${rect(163, 47, 2, 1, '#c4c8cc')}${rect(162, 46, 1, 1, '#c4c8cc')}</g>`; });
  [[144, 66], [160, 66]].forEach(([x, y]) => { s += rect(x - 1, y - 1, 7, 7, '#e4e0d6') + rect(x, y, 5, 5, '#3c4246') + rect(x + 2, y, 1, 5, '#e4e0d6') + rect(x, y + 2, 5, 1, '#e4e0d6'); });
  s += rect(152, 68, 5, 10, '#e4e0d6') + rect(153, 69, 3, 9, '#5a4a40');
  // Bouleaux : troncs blancs tachés, feuillage jaune-vert éteint
  [[128, 58, 20], [180, 54, 24], [188, 60, 18]].forEach(([x, y, h]) => {
    s += rect(x, y, 2, h, '#d8d6cc');
    for (let k = 3; k < h; k += 4) s += rect(x + (k % 8 ? 0 : 1), y + k, 1, 1, '#3a3a38');
    for (let k = 0; k < 10; k++) { const w = 8 - Math.abs(k - 5); s += rect(x + 1 - w, y - 6 + k, 2 * w, 1, k < 4 ? '#a3a670' : '#8c9060'); }
  });
  return s;
}

// ---------- Brouillard de jour : vieux pont de pierre sur une rivière ----------
// Perspective atmosphérique : chaque plan d'arbres est plus contrasté que le précédent
function fogDay() {
  const sky = ['#b9bcbb', '#bdc0be', '#c1c3c1', '#c5c7c4', '#c8c9c6', '#cbcbc8', '#cdccc9'];
  let s = '';
  const band = 8;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  s += rect(0, sky.length * band, W, H, sky.at(-1));
  s += halo(150, 18, 10, '#eeece6', '.12'); // soleil pâle à travers la brume

  // Trois plans d'arbres de plus en plus nets
  const trees = (seed, base, hmin, hmax, fill, step) => {
    const t = rng(seed);
    let k = '';
    for (let x = -4; x < W + 4; x += step + Math.floor(t() * step)) {
      const h = hmin + Math.floor(t() * (hmax - hmin));
      if (t() < .55) k += pine(x, base, h, fill);
      else { const r = Math.floor(h / 3); for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(r * r - y * y)); k += rect(x - w, base - h + r + y, 2 * w + 1, 1, fill); } k += rect(x, base - h + 2 * r, 1, h - 2 * r, fill); }
    }
    return k + rect(0, base, W, 2, fill);
  };
  s += trees(311, 62, 8, 16, '#b0b3b1', 6);
  s += trees(313, 66, 10, 20, '#9ea29f', 7);
  s += trees(317, 70, 12, 24, '#878c88', 9);

  // Rivière : eau laiteuse, reflets flous
  s += rect(0, 72, W, 22, '#b4b8b6') + rect(0, 72, W, 2, '#a3a8a5', ' opacity=".7"');
  const wv = rng(331);
  for (let i = 0; i < 30; i++) s += `<g class="sc-shimmer" style="animation-delay:${(wv() * 4.5).toFixed(2)}s">${rect(Math.floor(wv() * W), 75 + Math.floor(wv() * 18), 3 + Math.floor(wv() * 7), 1, '#c8cbc9')}</g>`;

  // Pont de pierre en dos d'âne à trois arches, et son reflet
  const bx = 40, bw = 104;
  for (let x = 0; x < bw; x++) {
    const top = Math.round(56 + Math.pow((x - bw / 2) / (bw / 2), 2) * 8);
    s += rect(bx + x, top, 1, 74 - top, '#7e7c76');
    if (x % 3 === 0) s += rect(bx + x, top + 3, 1, 1, '#727069');
  }
  [[56, 14], [92, 18], [128, 14]].forEach(([cx, rw]) => {
    for (let y = 0; y < 12; y++) { const w = Math.round(rw / 2 * Math.sqrt(Math.max(0, 1 - ((11 - y) / 11) ** 2))); s += rect(cx - w, 62 + y, 2 * w, 1, '#b4b8b6'); }
  });
  for (let x = 0; x < bw; x++) { const top = Math.round(56 + Math.pow((x - bw / 2) / (bw / 2), 2) * 8); s += rect(bx + x, top - 3, 1, 3, '#8a8881'); }
  for (let y = 74; y < 86; y += 2) { const i = (y - 74) / 2, inset = i * 3 + (i % 2) * 2; s += rect(bx + inset, y, bw - 2 * inset, 1, '#8a8a84', ` opacity="${(.45 - i * .07).toFixed(2)}"`); } // reflet strié qui s'efface
  // Lanterne éteinte au milieu du pont
  s += rect(92, 47, 1, 6, '#5a5852') + rect(91, 45, 3, 2, '#5a5852') + rect(92, 44, 1, 1, '#5a5852');
  // Le chat assis sur le parapet, de profil
  s += rect(110, 51, 1, 1, '#2a2628') + rect(112, 51, 1, 1, '#2a2628') + rect(110, 52, 3, 2, '#2a2628') + rect(109, 54, 5, 3, '#2a2628') + rect(114, 56, 2, 1, '#2a2628');

  // Héron immobile dans l'eau peu profonde, qui baisse parfois la tête
  s += rect(162, 78, 3, 4, '#6e7270') + rect(161, 79, 1, 2, '#6e7270') + rect(163, 82, 1, 6, '#4e5250') + rect(164, 82, 1, 6, '#4e5250');
  s += `<g class="sc-heron">${rect(164, 74, 1, 4, '#6e7270')}${rect(164, 73, 3, 1, '#6e7270')}${rect(167, 73, 2, 1, '#8a7a50')}${rect(164, 72, 2, 1, '#3e4240')}</g>`;
  s += rect(158, 88, 12, 1, '#a3a8a5');

  // Berge au premier plan : roseaux, herbes hautes, pierres, barque échouée
  s += rect(0, 94, W, H - 94, '#7a7e6e') + rect(0, 94, W, 1, '#8a8e7e');
  const gr = rng(337);
  for (let i = 0; i < 60; i++) s += rect(Math.floor(gr() * W), 95 + Math.floor(gr() * 13), 1, 1 + Math.floor(gr() * 2), gr() < .5 ? '#6a6e60' : '#8a8e78');
  let reeds = '';
  for (let i = 0; i < 26; i++) { const x = (i < 13 ? 2 : 150) + Math.floor(gr() * 38), h = 6 + Math.floor(gr() * 8); reeds += rect(x, 95 - h, 1, h, '#5e6252') + (gr() < .4 ? rect(x, 95 - h - 2, 1, 2, '#6e5a44') : ''); }
  s += `<g class="sc-sway">${reeds}</g>`;
  s += rect(60, 96, 22, 2, '#5a4e42') + rect(62, 98, 18, 1, '#4a4038') + rect(58, 95, 4, 1, '#5a4e42');
  [[100, 100, 8], [120, 103, 5], [30, 104, 6]].forEach(([x, y, w]) => { s += rect(x, y, w, 2, '#8c8e88') + rect(x + 1, y, w - 2, 1, '#a0a29c'); });

  // Nappes de brume qui dérivent, devant tout
  const fog = (seed, y0, y1, n, op, cls) => {
    const f = rng(seed);
    let c = '';
    for (let i = 0; i < n; i++) {
      const x = Math.floor(f() * W), y = y0 + Math.floor(f() * (y1 - y0)), w = 40 + Math.floor(f() * 70);
      c += rect(x, y, w, 3, '#e4e4e0', ` opacity="${op}"`) + rect(x + 8, y - 1, w - 16, 1, '#e4e4e0', ` opacity="${op / 2}"`) + rect(x + 8, y + 3, w - 16, 1, '#e4e4e0', ` opacity="${op / 2}"`);
    }
    return `<g class="${cls}"><g>${c}</g><g transform="translate(${W} 0)">${c}</g><g transform="translate(${-W} 0)">${c}</g></g>`;
  };
  s += fog(347, 50, 72, 9, .35, 'sc-drift-far');
  s += fog(349, 70, 96, 7, .3, 'sc-drift-mid');
  return s;
}

// ---------- Pluie de jour : rue pavée de vieille ville ----------
function rainDay() {
  const sky = ['#7f878e', '#848c93', '#899198', '#8e959c', '#9399a0', '#979da3', '#9ba0a6'];
  let s = '';
  const band = 8;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  s += rect(0, sky.length * band, W, H, sky.at(-1));

  // Façades : immeubles anciens, fenêtres hautes, corniches, toits de zinc, quelques fenêtres allumées
  const fc = rng(353);
  const fronts = [[0, 14, 30, '#8a8078'], [30, 8, 34, '#94897c'], [64, 18, 26, '#7e7872'], [90, 10, 36, '#8e857a'], [126, 16, 30, '#868078'], [156, 6, 36, '#928a80']];
  const tones = ['#8a8078', '#94897c', '#7e7872', '#8e857a', '#868078', '#928a80'];
  for (let x = 192; x < W; ) { const w = 26 + Math.floor(fc() * 12); fronts.push([x, 6 + Math.floor(fc() * 14), w, tones[Math.floor(fc() * tones.length)]]); x += w; } // écran large : la rue continue
  fronts.forEach(([x, top, w, c]) => {
    s += rect(x, top, w, 78 - top, c) + rect(x, top - 3, w, 3, '#5e646a') + rect(x + 2, top - 5, w - 4, 2, '#565c62');  // zinc
    s += rect(x, top, w, 1, '#a49a8e') + rect(x + w - 1, top, 1, 78 - top, '#6e6862');
    for (let wy = top + 4; wy < 62; wy += 10) {
      s += rect(x, wy + 7, w, 1, '#a49a8e', ' opacity=".6"');                                          // corniche d'étage
      for (let wx = x + 3; wx < x + w - 4; wx += 7) s += rect(wx, wy, 4, 6, fc() < .2 ? '#d8b878' : '#4e545a') + rect(wx, wy + 6, 4, 1, '#5a544e');
    }
    if (fc() < .5) s += rect(x + w - 8, top - 9, 3, 4, '#6e6058');                                     // cheminée
  });
  // Café au rez-de-chaussée : vitrine chaude, auvent rayé sourd
  s += rect(96, 62, 30, 16, '#3e3a36') + rect(98, 64, 18, 12, '#c8a870', ' opacity=".75"') + rect(118, 64, 6, 14, '#2e2a28');
  for (let x = 98; x < 116; x += 4) s += rect(x, 64, 1, 12, '#3e3a36');
  s += halo(107, 70, 14, '#e0c080', '.04');
  for (let x = 92; x < 130; x += 2) s += rect(x, 58, 2, 4, (x / 2) % 2 ? '#6e4a44' : '#8c7e70');
  s += rect(92, 62, 38, 1, '#5a3c38');
  // Le chat à l'abri sous l'auvent, assis contre la vitrine
  s += rect(128, 73, 1, 1, '#262224') + rect(130, 73, 1, 1, '#262224') + rect(128, 74, 3, 2, '#262224') + rect(127, 76, 5, 2, '#262224') + rect(132, 77, 2, 1, '#262224');
  // Réverbère éteint, panneau de tram
  s += rect(60, 50, 1, 28, '#3e4246') + rect(58, 48, 5, 2, '#3e4246') + rect(59, 47, 3, 1, '#3e4246');
  s += rect(150, 64, 1, 14, '#3e4246') + rect(147, 60, 7, 4, '#4e6a6e') + rect(149, 61, 3, 2, '#d8dcd8');

  // Trottoir, rails, pavés mouillés qui reflètent façades et vitrine
  s += rect(0, 78, W, 3, '#6e7276') + rect(0, 78, W, 1, '#82868a');
  s += rect(0, 81, W, H - 81, '#5a6066');
  for (let y = 82; y < H; y += 3) for (let x = (y % 2) * 3; x < W; x += 6) s += rect(x, y, 5, 2, '#62686e');
  fronts.forEach(([x, , w, c]) => { s += rect(x + 2, 82, w - 4, 10, c, ' opacity=".12"'); });
  s += rect(98, 82, 18, 14, '#c8a870', ' opacity=".18"');                                              // reflet de la vitrine
  s += rect(0, 94, W, 1, '#8e9296') + rect(0, 99, W, 1, '#8e9296');                                  // rails
  const pd = rng(359);
  for (let i = 0; i < 6; i++) { const x = Math.floor(pd() * 180), y = 84 + Math.floor(pd() * 20); s += rect(x, y, 8, 1, '#7a8086'); s += `<g class="sc-ripple" style="animation-delay:${(i * .7).toFixed(1)}s">${rect(x + 3, y, 2, 1, '#a0a6ac')}</g>`; }

  // Passants sur le trottoir, derrière le tram : deux poses de jambes qui alternent, parapluie qui oscille à peine
  const walker = (umb, coat, cls) => `<g class="sc-walk ${cls}"><g class="sc-bob-step">`
    + rect(0, 0, 9, 1, umb) + rect(1, -1, 7, 1, umb) + rect(3, -2, 3, 1, umb) + rect(4, 1, 1, 2, '#2e2e30')
    + rect(3, 3, 3, 5, coat) + rect(3, 2, 3, 1, '#c4a890')
    + `</g><g class="sc-step">${rect(3, 8, 1, 3, '#2e2e30')}${rect(5, 8, 1, 3, '#2e2e30')}</g>`
    + `<g class="sc-step sc-step-b">${rect(2, 8, 1, 2, '#2e2e30')}${rect(1, 10, 1, 1, '#2e2e30')}${rect(6, 8, 1, 2, '#2e2e30')}${rect(7, 10, 1, 1, '#2e2e30')}</g></g>`;
  s += walker('#3e4e5a', '#4a4440', 'sc-walk-a') + walker('#6e3e3a', '#3e4448', 'sc-walk-l') + walker('#2e3236', '#5a5048', 'sc-walk-c');

  // Tram qui passe de temps en temps (même rythme que le train de la gare)
  let t = '';
  for (let c = 0; c < 2; c++) {
    const x = c * 44;
    t += rect(x, 70, 42, 24, '#8a4a3e') + rect(x, 70, 42, 2, '#9a5a4c') + rect(x, 86, 42, 2, '#d8d0c0') + rect(x, 92, 42, 2, '#3a3a3a');
    for (let wx = x + 3; wx < x + 39; wx += 7) t += rect(wx, 74, 5, 8, '#b8c0c4', ' opacity=".85"') + rect(wx, 74, 5, 1, '#e4e8ea', ' opacity=".6"');
  }
  t += rect(20, 64, 1, 6, '#3e4246') + rect(14, 63, 14, 1, '#3e4246') + rect(0, 89, 2, 2, '#f0e0a0');
  s += `<g class="sc-train">${t}</g>`;

  // Pluie régulière, fine, grise
  s += rain(90, 2, '#a4acb4', 'sc-rain-far', 361);
  s += `<g opacity=".8">${rain(50, 4, '#c4cad0', 'sc-rain-near', 367)}</g>`;
  s += rect(0, 0, W, H, '#9ba0a6', ' opacity=".06"'); // voile de pluie
  return s;
}

// ---------- Neige de jour : chalet d'altitude et télécabine ----------
function snowDay() {
  const sky = ['#a9b1b9', '#afb6bd', '#b5bbc1', '#bbc0c5', '#c0c4c8', '#c5c8cb', '#c9cbcd'];
  let s = '';
  const band = 8;
  sky.forEach((c, i) => {
    s += rect(0, i * band, W, band, c);
    if (sky[i + 1]) for (let x = (i % 2) * 2; x < W; x += 4) s += rect(x, i * band + band - 1, 2, 1, sky[i + 1]);
  });
  s += rect(0, sky.length * band, W, H, sky.at(-1));

  // Sommets dans la neige qui tombe, versants en ombre bleutée
  const peakLine = (x0, x1, top, base, fill, shade) => {
    let k = ''; const mid = (x0 + x1) / 2;
    for (let x = x0; x < x1; x += 2) { const y = Math.round(top + Math.abs(x - mid) / ((x1 - x0) / 2) * (base - top) + Math.sin(x * .41) * 1.5 + Math.sin(x * .13 + x0) * 2.5); k += rect(x, y, 2, 70 - y, x < mid + Math.sin(x * .3) * 3 ? fill : shade); }
    return k;
  };
  s += peakLine(-20, 90, 22, 58, '#d2d5d8', '#b4bac2') + peakLine(60, 170, 14, 60, '#d6d9db', '#b8bec5') + peakLine(130, 230, 26, 58, '#cfd2d5', '#b2b8c0');
  const rk = rng(373);
  for (let i = 0; i < 24; i++) s += rect(20 + Math.floor(rk() * 150), 30 + Math.floor(rk() * 24), 2, 1, '#9aa2aa', ' opacity=".6"');

  // Télécabine : pylônes, câble en diagonale, cabine qui monte lentement
  const cy = x => Math.round(78 - x * .3);
  for (let x = 0; x < W; x++) s += rect(x, cy(x), 1, 1, '#4e545a');
  [[30, 22], [120, 16]].forEach(([x, h]) => { s += rect(x, cy(x), 2, h + 6, '#5a6066') + rect(x - 3, cy(x), 8, 1, '#5a6066'); });
  s += `<g class="sc-gondola">${rect(2, 1, 1, 4, '#3e4246')}${rect(-2, 5, 9, 7, '#8a4a3e')}${rect(-1, 6, 7, 3, '#b8c0c4', ' opacity=".85"')}${rect(-2, 11, 9, 1, '#6a3a30')}</g>`;

  // Forêt de sapins enneigés sur les pentes
  const snowyPine = (x, base, h) => {
    let k = '';
    for (let i = 0; i < h; i++) {
      const w = Math.max(1, Math.round((i / h) * h * .4)), y = base - h + i;
      k += rect(x - w, y, 2 * w + 1, 1, i % 3 === 0 ? '#e8eaec' : '#3e4e48');
    }
    return k + rect(x, base, 1, 2, '#4a3a30');
  };
  const pt = rng(379);
  for (let x = -2; x < W; x += 5 + Math.floor(pt() * 6)) s += snowyPine(x, 72 + Math.floor(pt() * 4), 10 + Math.floor(pt() * 8));

  // Champ de neige au premier plan, ombres douces, traces de skis
  s += rect(0, 76, W, H - 76, '#e2e4e6') + rect(0, 76, W, 1, '#eef0f1');
  for (let y = 80; y < H; y += 5) for (let x = (y % 2) * 8; x < W; x += 16) s += rect(x, y, 10, 1, '#d4d8dc');
  for (let y = 84; y < H; y++) { const x = 20 + Math.round((y - 84) * 1.8); s += rect(x, y, 1, 1, '#c4cad0') + rect(x + 3, y, 1, 1, '#c4cad0'); }

  // Chalet : bois sombre, gros toit de neige, balcon, fenêtres chaudes, cheminée qui fume
  const hx = 120, hy = 66;
  s += rect(hx, hy, 46, 22, '#6a4a38');
  for (let y = hy + 2; y < hy + 22; y += 3) s += rect(hx, y, 46, 1, '#5a3e30');
  for (let i = 0; i < 9; i++) s += rect(hx - 4 + i * 3, hy - 1 - i, 54 - i * 6, 1, i < 2 ? '#c8ccd0' : '#eef0f2');
  s += rect(hx - 5, hy - 1, 56, 2, '#f4f6f7');
  s += rect(hx + 34, hy - 16, 4, 8, '#5a5450') + rect(hx + 33, hy - 17, 6, 1, '#f4f6f7');
  [0, 2.7, 5.4].forEach(d => { s += `<g class="sc-smoke" style="animation-delay:${d}s">${rect(hx + 35, hy - 20, 2, 1, '#d8dcde')}${rect(hx + 34, hy - 21, 1, 1, '#d8dcde')}</g>`; });
  [[hx + 4, hy + 4], [hx + 36, hy + 4], [hx + 4, hy + 14]].forEach(([x, y]) => { s += rect(x, y, 6, 5, '#d8b070', ' opacity=".9"') + rect(x + 3, y, 1, 5, '#4a3428') + rect(x, y - 1, 6, 1, '#f4f6f7'); });
  s += rect(hx + 20, hy + 10, 7, 12, '#4a3428') + rect(hx + 25, hy + 16, 1, 1, '#d8b070');
  s += halo(hx + 7, hy + 7, 10, '#e0b870', '.04');
  // Balcon : planche, barreaux, neige sur la rambarde ; le chat sur la rambarde
  s += rect(hx + 30, hy + 12, 16, 1, '#4a3428') + rect(hx + 30, hy + 11, 16, 1, '#f4f6f7');
  for (let x = hx + 31; x < hx + 46; x += 2) s += rect(x, hy + 13, 1, 5, '#4a3428');
  s += rect(hx + 30, hy + 18, 16, 1, '#4a3428');
  s += rect(hx + 37, hy + 6, 1, 1, '#262224') + rect(hx + 39, hy + 6, 1, 1, '#262224') + rect(hx + 37, hy + 7, 3, 2, '#262224') + rect(hx + 36, hy + 9, 5, 2, '#262224') + rect(hx + 41, hy + 10, 2, 1, '#262224');
  // Tas de bois, skis plantés dans la neige, luge
  for (let i = 0; i < 3; i++) s += rect(hx + 48, hy + 15 + i * 2, 8, 2, i % 2 ? '#7a5a40' : '#8a6a4c') + rect(hx + 48, hy + 15 + i * 2, 1, 2, '#b0906c');
  s += rect(hx + 48, hy + 14, 8, 1, '#f4f6f7');
  s += rect(108, 74, 1, 14, '#5e6e7a') + rect(110, 75, 1, 13, '#5e6e7a') + rect(107, 73, 2, 1, '#5e6e7a') + rect(110, 74, 2, 1, '#5e6e7a');
  s += rect(72, 94, 12, 1, '#7a4a3a') + rect(73, 95, 1, 1, '#4a3428') + rect(82, 95, 1, 1, '#4a3428') + rect(71, 93, 1, 1, '#7a4a3a');

  // Neige qui tombe, plus fine et plus lente que la nuit
  s += snow(70, 383, 'sc-snow-far', false);
  s += `<g opacity=".7">${snow(24, 389, 'sc-snow-near', true)}</g>`;
  return s;
}

// ---------- Orage de jour : plaine agricole, cellule orageuse au loin ----------
function stormDay() {
  // Ciel coupé en deux : masse sombre à gauche, trouée encore claire à droite
  let s = '';
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 4) {
    const t = Math.min(1, Math.max(0, (x - 70 + y * .8) / 110));
    const c = t < .25 ? '#4a5058' : t < .5 ? '#5e646a' : t < .75 ? '#7a7e80' : '#9a9a94';
    s += rect(x, y, 4, 2, c);
  }
  // Base de l'enclume : bourrelets sombres
  const cl = rng(401);
  for (let i = 0; i < 16; i++) { const x = Math.floor(cl() * 130) - 20, y = 8 + Math.floor(cl() * 26), w = 20 + Math.floor(cl() * 30); s += rect(x, y, w, 3, '#3e444c') + rect(x + 3, y + 3, w - 6, 1, '#555b62'); }
  // Éclair lointain dans le rideau, lueur sur la base des nuages (mêmes classes que l'orage de nuit)
  s += `<g class="sc-flash">${rect(0, 0, W, 62, '#e8ecf4', ' opacity=".1"')}${rect(10, 34, 90, 1, '#c8d0e0', ' opacity=".6"')}</g>`;
  const bolt = [[46, 34], [44, 40], [47, 41], [43, 50], [45, 51], [42, 60]];
  let b = '';
  for (let i = 0; i < bolt.length - 1; i++) { const [x0, y0] = bolt[i], [x1, y1] = bolt[i + 1]; for (let y = y0; y <= y1; y++) b += rect(Math.round(x0 + (x1 - x0) * (y - y0) / Math.max(1, y1 - y0)), y, 1, 1, '#f0f2f8'); }
  s += `<g class="sc-bolt">${b}</g>`;
  // Rideau de pluie sous la cellule
  for (let x = 4; x < 96; x += 2) s += rect(x, 36 + (x % 6), 1, 26 - (x % 6), '#4a5058', ' opacity=".45"');

  // Horizon : bosquets, collines plates
  s += rect(0, 62, W, 4, '#5a6058') + rect(0, 62, W, 1, '#6a7068');
  const bt = rng(409);
  for (let x = 0; x < W; x += 8 + Math.floor(bt() * 14)) { const r = 2 + Math.floor(bt() * 3); for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(r * r - y * y)); s += rect(x - w, 61 - r + y, 2 * w + 1, 1, '#4e5650'); } }

  // Grange, silo, éolienne de pompage
  s += rect(126, 48, 30, 20, '#6e3e34') + rect(126, 48, 30, 1, '#7e4a3e');
  for (let i = 0; i < 8; i++) s += rect(124 + i * 2, 47 - i, 34 - i * 4, 1, i % 2 ? '#4a4e52' : '#54585c');
  s += rect(136, 54, 10, 14, '#2a2220') + rect(140, 54, 1, 14, '#5a3a30');
  s += rect(137, 64, 1, 1, '#1e1a1a') + rect(139, 64, 1, 1, '#1e1a1a') + rect(137, 65, 3, 1, '#1e1a1a') + rect(136, 66, 5, 2, '#1e1a1a'); // le chat dans l'embrasure
  s += rect(158, 36, 10, 32, '#8a8e90') + rect(158, 36, 2, 32, '#9ea2a4') + rect(166, 36, 2, 32, '#74787a');
  for (let i = 0; i < 4; i++) s += rect(159 - (i ? 0 : 1) + i, 35 - i, 10 - 2 * i + (i ? 0 : 2), 1, '#7a7e80');
  for (let y = 40; y < 68; y += 6) s += rect(158, y, 10, 1, '#7a7e80');
  s += rect(110, 40, 1, 28, '#5a5e60') + rect(106, 60, 9, 1, '#5a5e60') + rect(108, 50, 5, 1, '#5a5e60');
  s += `<g class="sc-spin" style="transform-origin:110.5px 40.5px">${[0, 1, 2, 3, 4, 5].map(i => `<g transform="rotate(${i * 60} 110.5 40.5)">${rect(110, 34, 1, 6, '#6a6e70')}</g>`).join('')}</g>`;

  // Route qui file vers l'horizon, poteaux électriques et leurs fils
  for (let y = 66; y < H; y++) { const half = 1 + (y - 66) * .9; s += rect(Math.round(70 - half), y, Math.round(2 * half), 1, '#4e5256'); if (y % 4 < 2 && y > 72) s += rect(70, y, 1, 1, '#b8b49c'); }
  [[86, 58, 1], [98, 52, 1], [118, 40, 2]].forEach(([x, top, w]) => { s += rect(x, top, w, 70 - top + (x - 80) * .6, '#3e3a36') + rect(x - 3, top + 1, 7, 1, '#3e3a36'); });
  s += rect(86, 59, 32, 1, '#3e3a36', ' opacity=".7"') + rect(0, 60, 86, 1, '#3e3a36', ' opacity=".5"');

  // Champ de blé : bandes dorées éteintes, épis qui ondulent sous le vent (deux vagues décalées)
  s += rect(0, 66, W, H - 66, '#9a8a5a');
  for (let y = 68; y < H; y += 3) s += rect(0, y, W, 1, '#8a7a4e');
  for (let y = 66; y < H; y++) { const half = 1 + (y - 66) * .9; s += rect(Math.round(70 - half), y, Math.round(2 * half), 1, '#4e5256'); if (y % 4 < 2 && y > 72) s += rect(70, y, 1, 1, '#b8b49c'); }
  const wh = rng(419);
  let w1 = '', w2 = '';
  for (let i = 0; i < 140; i++) {
    const y = 70 + Math.floor(wh() * 38), half = 1 + (y - 66) * .9;
    let x = Math.floor(wh() * W); if (Math.abs(x - 70) < half + 1) continue;
    const ear = rect(x, y, 1, 2, wh() < .5 ? '#b4a26a' : '#a89660');
    if (i % 2) w1 += ear; else w2 += ear;
  }
  s += `<g class="sc-wind">${w1}</g><g class="sc-wind" style="animation-delay:-1.8s">${w2}</g>`;
  // Vieux pick-up arrêté au bord de la route
  s += rect(34, 92, 24, 6, '#5e6e72') + rect(40, 87, 10, 5, '#5e6e72') + rect(42, 88, 6, 3, '#9aa4a8', ' opacity=".8"') + rect(34, 92, 24, 1, '#6e7e82');
  s += rect(37, 97, 4, 3, '#1e1e20') + rect(51, 97, 4, 3, '#1e1e20') + rect(56, 94, 2, 1, '#e0d4a0');

  // Pluie qui commence ici : quelques grosses gouttes, rares et obliques
  s += `<g opacity=".7">${rain(26, 3, '#8a9096', 'sc-storm-near', 421)}</g>`;
  // Oiseaux qui fuient l'orage
  const bird = (x, y) => rect(x, y, 1, 1, '#2e3236') + rect(x + 1, y + 1, 1, 1, '#2e3236') + rect(x + 2, y, 1, 1, '#2e3236');
  s += `<g class="sc-birds">${bird(0, 26)}${bird(5, 23)}${bird(9, 28)}${bird(14, 25)}</g>`;
  return s;
}

// Groupes de codes WMO
const kind = code =>
  code <= 1 ? 'clear' : code <= 3 ? 'cloudy' : code <= 48 ? 'fog' : code <= 67 || (code >= 80 && code <= 82) ? 'rain'
  : code <= 86 ? 'snow' : 'storm';

const SCENES = { 'rain-night': rainNight, 'clear-night': clearNight, 'cloudy-night': cloudyNight, 'snow-night': snowNight, 'storm-night': stormNight, 'fog-night': fogNight, 'clear-day': clearDay, 'cloudy-day': cloudyDay, 'fog-day': fogDay, 'rain-day': rainDay, 'snow-day': snowDay, 'storm-day': stormDay };
// Noms affichés dans le sélecteur « forcer la scène » des Réglages
export const SCENE_NAMES = { 'rain-night': 'Averse de nuit', 'clear-night': 'Ciel clair de nuit', 'cloudy-night': 'Nuageux de nuit', 'snow-night': 'Neige de nuit', 'storm-night': 'Orage de nuit', 'fog-night': 'Brouillard de nuit', 'clear-day': 'Ciel clair de jour', 'cloudy-day': 'Nuageux de jour', 'fog-day': 'Brouillard de jour', 'rain-day': 'Pluie de jour', 'snow-day': 'Neige de jour', 'storm-day': 'Orage de jour' };

// SVG complet d'une scène par sa clé (« rain-night »…), ou null si elle n'existe pas encore
export function sceneByKey(key, width = 192) {
  const make = SCENES[key];
  if (!make) return null;
  W = Math.max(192, Math.round(width));
  try { return svgFor(key, make); } finally { W = 192; }
}
function svgFor(key, make) {
  // Plus large que 16:9 : on cale le décor à gauche (xMin) pour montrer toute la largeur prolongée
  // data-day : l'app renforce le voile sombre sur les scènes de jour (plus claires)
  // --sw : largeur de la scène, pour les animations qui la traversent (nuages, train, oiseaux…)
  return `<svg viewBox="0 0 ${W} ${H}"${key.endsWith('-day') ? ' data-day="1"' : ''} style="--sw:${W}px" preserveAspectRatio="${W > 192 ? 'xMin' : 'xMid'}YMax slice" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${make()}</svg>`;
}
export const sceneFor = (code, isDay, width) => sceneByKey(`${kind(code)}-${isDay ? 'day' : 'night'}`, width);
