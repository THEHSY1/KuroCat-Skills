// Meow Racers · 猫眯赛车 — Thehsy, MIT
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = (x, size) => ((x % size) + size) % size;
  const TAU = Math.PI * 2;
  const { sin, cos, abs, round, floor } = Math;
  const shortTime = ms => {
    if (ms == null) return '--:--.---';
    const pad = (x, n = 2) => String(x).padStart(n, '0');
    const t = Math.max(0, round(ms));
    return pad(floor(t / 60000)) + ':' + pad(floor(t / 1000) % 60) + '.' + pad(t % 1000, 3);
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const api = window.KuroSkill;
  let english = false;
  const tr = (zh, en) => english ? en : zh;
  const nameOf = item => tr(item.zh, item.en);
  const garage = $('garage');
  const game = $('game');
  const panel = $('panel');
  const content = $('content');
  let race = null;

  const tracks = [
    {
      zh: '灯塔海湾', en: 'Beacon Bay', length: 1080,
      // Control points in map coordinates, resampled by arc length below.
      path: [[0,35], [60,35], [85,54], [114,54], [135,29], [126,5],
        [80,-11], [46,-2], [10,-14], [-20,-3], [-22,23]],
      sky: ['#168ff8', '#55d6ff', '#fffbc8'], grass: ['#69cd76', '#86dc74'],
      road: ['#657795', '#687b99'], kerb: '#ff4d43', fog: '#caefff', edge: '#fffce3',
      pads: [[.089, 2.2], [.415, -2.4], [.768, 1.8]]
    },
    {
      zh: '樱花山道', en: 'Sakura Pass', length: 1296,
      path: [[0,36], [42,36], [63,13], [83,32], [108,45], [133,30],
        [130,6], [110,-2], [102,-26], [73,-36], [36,-14], [4,-28], [-24,-14], [-28,15]],
      sky: ['#7777ea', '#ffb6cd', '#ffe7a8'], grass: ['#b3cc82', '#d6d98b'],
      road: ['#716e91', '#767296'], kerb: '#f14c80', fog: '#ffdfed', edge: '#ffeac8',
      pads: [[.054, -2.8], [.308, 1.8], [.595, -2.2], [.869, 1]]
    },
    {
      zh: '霓虹夜城', en: 'Neon City', length: 1512,
      path: [[0,37], [43,37], [61,16], [87,40], [113,39], [115,13], [139,3],
        [136,-25], [105,-40], [80,-15], [56,-40], [30,-36], [20,-10],
        [-8,-21], [-29,0], [-22,30]],
      sky: ['#121850', '#5033a8', '#fe79bd'], grass: ['#254586', '#2a4988'],
      road: ['#373965', '#3e4274'], kerb: '#ff4da0', fog: '#997fff', edge: '#72f9ff',
      pads: [[.053, 2.3], [.258, 0], [.491, -2.5], [.69, 1.7], [.93, -2]]
    }
  ];
  const cars = [
    {
      zh: '草莓闪电', en: 'Berry Bolt', type: ['均衡型', 'All-round'], number: '07',
      paint: ['#ff9071', '#ff433e', '#ce1635', '#8d1640'], trim: '#fff7da',
      top: 45, accel: 15.8, steer: 10.8, grip: 1, boost: 1.8
    },
    {
      zh: '薄荷旋风', en: 'Mint Drift', type: ['灵巧型', 'Agile'], number: '23',
      paint: ['#9bffe4', '#10d6c0', '#0388aa', '#1e4f76'], trim: '#fff198',
      top: 43.6, accel: 19.8, steer: 11.7, grip: 1.2, boost: 2.0
    },
    {
      zh: '星夜飞梭', en: 'Star Jet', type: ['极速型', 'Speed'], number: '88',
      paint: ['#a89bff', '#7757fb', '#5035bd', '#2f2668'], trim: '#6bfbff',
      top: 47.8, accel: 13.4, steer: 10.1, grip: .88, boost: 1.85
    }
  ];
  const cats = [
    { zh: '橘子', en: 'Mikan', fur: '#ffae45', light: '#ffcf68', shade: '#ec7430', mark: '#ca5726', bib: '#fff5da' },
    { zh: '乌米', en: 'Inky', fur: '#354262', light: '#52627a', shade: '#27334c', mark: '#1b2542', bib: '#fff5e9' },
    { zh: '奶芙', en: 'Mochi', fur: '#fffdfa', light: '#ffffff', shade: '#e0d1e2', mark: '#ffa046', bib: '#fffefa' },
    { zh: '银豆', en: 'Pip', fur: '#a8bad3', light: '#d6e4ec', shade: '#7684a8', mark: '#5e6d96', bib: '#fff8ef' }
  ];

  // Keep a closed, bounded schema. A time trial ghost has one [ms, lateral cm]
  // sample every 6 m. It contains vehicle coordinates, never an input stream.
  const defaults = {
    track: 0, car: 0, cat: 0, song: 0, laps: 2, trial: false, auto: true,
    ghost: true, mute: false, effects: true, desktop: true, usePet: true, camera: true, scenes: true
  };
  let prefs = { ...defaults };
  const records = {};
  const recent = [];
  // Four permanent stamps per track. Old records can prove finishes and wins.
  const stamps = [0, 0, 0];
  const stampLabels = () => [
    tr('完赛', 'Finish'), tr('弹射起跑', 'Launch'), tr('收集 5 鱼', '5 fish'), tr('夺冠', 'Win')
  ];
  const earned = mask => stampLabels().filter((_, i) => mask & (1 << i));
  const laps = () => prefs.trial ? 1 : prefs.laps;
  const recordKey = (track, n, trial) => track + (trial ? '-solo' : '-' + n);
  const currentKey = () => recordKey(prefs.track, laps(), prefs.trial);
  const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const indexLimit = { track: 2, car: 2, cat: 3, song: 3, laps: 3 };
  const maxTime = 24 * 60 * 60 * 1000;
  const storageKey = 'championship-v1';
  let storageState = 'loading';
  let writeQueue = Promise.resolve();

  function readResult(row, allowGhost) {
    if (!row || !inRange(row.track, 0, 2) || !inRange(row.car, 0, 2) ||
        !inRange(row.cat, 0, petSlot) || !inRange(row.laps, 1, 3) ||
        typeof row.trial !== 'boolean' || !inRange(row.ms, 1, maxTime) ||
        !inRange(row.rank, 1, 6) || (row.trial && (row.laps !== 1 || row.rank !== 1))) return;
    const { track, car, cat, trial, laps, ms, rank, ghost } = row;
    const result = { track, car, cat, trial, laps, ms, rank };
    if (allowGhost && trial && Array.isArray(ghost) && ghost.length === tracks[track].length / 6 + 1 &&
        ghost.every((pt, i) => Array.isArray(pt) && pt.length === 2 &&
          inRange(pt[0], 0, ms) && inRange(pt[1], -720, 720) &&
          (i === 0 ? pt[0] === 0 : pt[0] > ghost[i - 1][0])) && ghost.at(-1)[0] === ms) {
      result.ghost = ghost;
    }
    return result;
  }

  function restore(data) {
    if (!data || typeof data !== 'object') return;
    for (const key of Object.keys(defaults)) {
      const value = data.prefs?.[key];
      if (typeof defaults[key] === 'boolean' ? typeof value === 'boolean'
        : inRange(value, key === 'laps' ? 1 : 0, indexLimit[key])) prefs[key] = value;
    }
    for (const [key, row] of Object.entries(data.records || {})) {
      const result = readResult(row, true);
      if (result && recordKey(result.track, result.laps, result.trial) === key) records[key] = result;
    }
    if (Array.isArray(data.recent)) {
      for (const row of data.recent.slice(0, 12)) {
        const result = readResult(row, false);
        if (result) recent.push(result);
      }
    }
    stamps.forEach((_, i) => {
      if (inRange(data.stamps?.[i], 0, 15)) stamps[i] = data.stamps[i];
    });
    for (const row of [...recent, ...Object.values(records)]) {
      stamps[row.track] |= 1 | (!row.trial && row.rank === 1 ? 8 : 0);
    }
  }

  function save() {
    if (storageState !== 'ready') return;
    const snapshot = JSON.stringify({ prefs, records, recent, stamps });
    if (new TextEncoder().encode(snapshot).length > 60 * 1024) {
      storageState = 'failed';
      showSaveStatus();
      return;
    }
    writeQueue = writeQueue.then(() => api.storage.set(storageKey, JSON.parse(snapshot))).catch(() => {
      storageState = 'failed';
      showSaveStatus();
    });
  }

  // Optional desktop feedback is best-effort, including on 5.2.3.
  function desktopCall(group, method, payload) {
    try {
      const reply = api?.[group]?.[method]?.(payload);
      reply?.catch?.(() => {});
    } catch { /* No desktop bridge in standalone previews. */ }
  }

  function clearDesktop() {
    if (!prefs.desktop) return;
    desktopCall('dock', 'clear');
    desktopCall('bubble', 'dismiss');
  }

  function publishProgress(force = false) {
    if (!prefs.desktop || !api?.dock?.set || !race) return;
    const seconds = floor(race.elapsed);
    if (!force && seconds === race.lastDock) return;
    race.lastDock = seconds;
    desktopCall('dock', 'set', {
      value: race.paused ? tr('暂停', 'Paused') : shortTime(seconds * 1000).slice(0, -4),
      badge: prefs.trial ? tr('计时', 'Solo') : race.rank + '/6',
      unit: race.lap + '/' + laps(),
      tooltip: nameOf(race.track) + ' · ' + tr('点击回到赛道', 'Click to return'),
      accent: race.rank === 1 ? 'amber' : 'lime'
    });
  }

  // Only a driver slot is recorded. The host owns the cat catalogue, skin and
  // name. Snapshots live in this window, with one stable driver per race.
  const petSlot = 4; // Stable ID in championship-v1, following the four original drivers.
  const hasCamera = typeof api?.pet?.captureSnapshot === 'function';
  let pet = null;
  let petState = hasCamera ? 'idle' : 'offline';
  let captureId = 0;
  let refreshChooser;
  const selectedPet = () => prefs.usePet ? pet : null;
  const petTitle = () => tr('我的桌宠', 'My pet');
  const driverName = (id, driver) => driver?.name || (id === petSlot ? petTitle() : nameOf(cats[id]));

  function withTimeout(task, ms) {
    let timer;
    return Promise.race([task, new Promise((_, reject) => {
      timer = setTimeout(reject, ms);
    })]).finally(() => clearTimeout(timer));
  }

  // Both renderers include the desk and tail in the PNG bounds. Measure the
  // longest opaque run in each upper scanline to centre the face independently
  // of mouse side, keyboard layout, whiskers and transparent margins.
  function framePet(image) {
    const probe = document.createElement('canvas');
    const width = probe.width = 192;
    const height = probe.height = round(width * image.height / image.width);
    const ctx = probe.getContext('2d');
    ctx.drawImage(image, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, Math.ceil(height * .41)).data;
    const rows = [];
    let top = -1;
    for (let y = 0; y < height * .41; y++) {
      let span = 0, run = 0, center = 0;
      for (let x = 0; x < width; x++) {
        run = data[(y * width + x) * 4 + 3] >= 96 ? run + 1 : 0;
        if (run > span) {
          span = run;
          center = x + 1 - span / 2;
        }
      }
      if (span >= 3 && top === -1) top = y;
      if (span >= width * .12) rows.push({ y, span, center });
    }
    if (rows.length < 5) throw new Error('Empty pet');
    rows.sort((a, b) => a.span - b.span);
    const face = rows[floor(rows.length * .78)].span;
    const wide = rows.filter(row => row.span >= face * .94).sort((a, b) => a.center - b.center);
    const center = wide[floor(wide.length / 2)].center;
    // Bake the outline once at 2x. Leave the bottom behind the kart body.
    const portrait = document.createElement('canvas');
    portrait.width = 504;
    portrait.height = 456;
    const c = portrait.getContext('2d');
    // Tall accessories push the eyes lower. Leave extra room above the scarf.
    const brow = Math.min(...rows.filter(row => row.span >= face * .8).map(row => row.y));
    const hat = Math.max(0, brow - top - face * .245);
    const scale = Math.max(184 / (face + 1.65 * hat), 220 / (height * .60 - top));
    c.scale(2, 2);
    c.drawImage(image, 126 - center * scale, 8 - top * scale, width * scale, height * scale);
    const rim = document.createElement('canvas');
    rim.width = portrait.width;
    rim.height = portrait.height;
    const r = rim.getContext('2d');
    r.drawImage(portrait, 0, 0);
    // Don't expand fine whiskers into thick stripes with the outline.
    r.globalCompositeOperation = 'destination-in';
    r.drawImage(portrait, 0, 3);
    r.drawImage(portrait, 0, -3);
    r.globalCompositeOperation = 'source-in';
    r.fillStyle = ink;
    r.fillRect(0, 0, rim.width, rim.height);
    c.globalCompositeOperation = 'destination-over';
    for (let i = 0; i < 12; i++) {
      c.drawImage(rim, 3.4 * cos(i * TAU / 12), 4.7 * sin(i * TAU / 12), 252, 228);
    }
    return portrait;
  }

  // The API has no back view. Estimate a stylized coat from the normalized
  // portrait, without a breed lookup or a copy of any user's skin definition.
  function readCoat(portrait) {
    const pixels = portrait.getContext('2d').getImageData(0, 0, 504, 300).data;
    const index = (x, y) => (round(y * 2) * 504 + round(252 + x * 2)) * 4;
    function sample(x, y, radius = 5) {
      const colors = [[], [], []];
      for (let j = -radius; j <= radius; j += 2) {
        for (let i = -radius; i <= radius; i += 2) {
          const p = index(x + i, y + j);
          if (pixels[p + 3] < 180) continue;
          for (let k = 0; k < 3; k++) colors[k].push(pixels[p + k]);
        }
      }
      return colors.map(channel => channel.sort((a, b) => a - b)[floor(channel.length / 2)] ?? 64);
    }
    function top(x) {
      for (let y = 0; y < 76; y++) {
        if (pixels[index(x, y) + 3] > 170) return y;
      }
      return 76;
    }
    const crown = top(0);
    const rgb = color => 'rgb(' + color.join(',') + ')';
    const difference = (a, b) => Math.max(...a.map((n, i) => abs(n - b[i])));
    const band = sample(0, crown + 11);
    const hat = [20, 32, 46, 54].some(y => {
      const [r, g, b] = sample(0, y);
      return r > 135 && r > g * 1.8 && r > b * 1.65;
    });
    const earcups = [-84, 84].every(x => {
      const [r, g, b] = sample(x, 102, 3);
      return pixels[index(x, 102) + 3] > 180 && b > r + 10 && g >= r && b < 164;
    });
    const phones = hat ? earcups : crown < 14 && band[2] > band[0] + 12 && band[0] < 140;
    const covered = hat || phones;
    const forehead = sample(0, covered ? 77 : crown + 17);
    const cheeks = [-68, 68].map(x => sample(x, 107));
    const whiteCheeks = cheeks.every(([r, g, b]) => Math.min(r, g, b) > 205);
    const base = whiteCheeks ? cheeks[0] : hat ? sample(0, 129) : forehead;
    const sides = [-1, 1].map(sign => {
      const columns = [];
      for (let x = 26; x < 88; x += 2) columns.push({ x, y: top(sign * x) });
      const peak = Math.min(...columns.map(p => p.y));
      const tips = columns.filter(p => p.y <= peak + 4);
      const x = tips[floor(tips.length / 2)].x;
      const ear = sample(sign * x, peak + 13);
      const patch = sample(sign * 58, covered ? 70 : 42);
      return {
        x: covered ? 55 : clamp(x, 42, 69),
        height: covered ? 51 : clamp(47 + (crown - peak) * .74, 54, 69),
        roundness: clamp(tips.length * 1.05, 6, 23),
        ear: rgb(covered ? patch : ear), patch: rgb(patch),
        marked: !covered && difference(patch, base) > 52 && difference(patch, ear) < 52
      };
    });
    // The brightest saturated pixels beside the pupil tint the strap buckle.
    let accent = [255, 204, 53], best = 60;
    for (let y = 64; y < 116; y += 2) {
      for (let x = 19; x <= 53; x += 2) {
        const p = index(x, y);
        const color = [pixels[p], pixels[p+1], pixels[p+2]];
        const score = Math.max(...color) - Math.min(...color) + color[1] * .24;
        if (score > best && pixels[p+3] > 200) {
          accent = color;
          best = score;
        }
      }
    }
    return {
      fur: rgb(base), sides, phones, hat,
      accent: rgb(accent.map(n => round(lerp(n, 255, .24)))),
      tabby: base[0] > base[2] + 56 && !sides.some(side => side.marked)
    };
  }

  async function capture(pose) {
    const shot = await api.pet.captureSnapshot({ pose, width: 960, height: 640 });
    const src = shot?.dataUrl;
    if (typeof src !== 'string' || !src.startsWith('data:image/png;base64,') || src.length > 8 * 1024 * 1024) {
      throw new Error('Invalid pet image');
    }
    const image = new Image();
    image.src = src;
    await image.decode();
    if (image.width < 32 || image.height < 32 || image.width * image.height > 12000000 ||
        image.height > 4 * image.width || image.width > 4 * image.height) throw new Error('Invalid pet size');
    return { portrait: framePet(image), breed: shot.breed, mode: shot.mode };
  }

  function syncPet() {
    syncGarage();
    if (panelName === 'driver') refreshChooser?.();
    else if (!garage.hidden) showroom();
  }

  async function loadPet(meta) {
    if (!hasCamera) return;
    const id = ++captureId;
    pet = null;
    petState = 'loading';
    syncPet();
    try {
      const info = meta || withTimeout(Promise.resolve().then(() => api.pet.getMeta()), 1400).catch(() => null);
      const [photo, details] = await Promise.all([withTimeout(capture('current'), 4800), info]);
      if (id !== captureId) return;
      const name = details?.breed === photo.breed && typeof details?.name === 'string'
        ? details.name.trim().slice(0, 32) : '';
      const driver = {
        portrait: photo.portrait, coat: readCoat(photo.portrait), mode: photo.mode === '3d' ? '3D' : '2D',
        name: name && name !== 'KuroCat' ? name : petTitle()
      };
      pet = driver;
      petState = 'ready';
      syncPet();
      // Boost and finish use a second pose when supported. Never mix cats
      // if the user changes skins between the two asynchronous host replies.
      if (photo.mode === '3d') {
        const happy = await withTimeout(capture('happy'), 4800).catch(() => null);
        if (id === captureId && happy?.breed === photo.breed && happy?.mode === photo.mode) {
          driver.happy = happy.portrait;
        }
      }
    } catch {
      if (id !== captureId) return;
      pet = null;
      petState = 'error';
      syncPet();
    }
  }

  function petChanged(meta) {
    if (prefs.usePet || panelName === 'driver') loadPet(meta);
    else {
      captureId++;
      pet = null;
      petState = 'idle';
    }
  }

  // Canvas artwork uses small vector primitives at a fixed design scale.
  const ink = '#142544';
  const white = '#fff';
  const yellow = '#ffcf35';
  const pathCache = new Map();

  function paint(c, p, fill, stroke, width = 1) {
    if (fill) {
      c.fillStyle = fill;
      c.fill(p);
    }
    if (stroke) {
      c.lineWidth = width;
      c.strokeStyle = stroke;
      c.stroke(p);
    }
  }

  function shape(c, d, fill, stroke, width) {
    if (!pathCache.has(d)) pathCache.set(d, new Path2D(d));
    paint(c, pathCache.get(d), fill, stroke, width);
  }

  function oval(c, x, y, rx, ry, fill, stroke, width = 1, tilt = 0) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, tilt, 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(); }
  }

  function box(c, x, y, w, h, radius, fill, stroke, width) {
    const path = new Path2D();
    if (path.roundRect) path.roundRect(x, y, w, h, radius);
    else path.rect(x, y, w, h);
    paint(c, path, fill, stroke, width);
  }

  function polygon(c, fill, ...points) {
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.closePath();
    c.fill();
  }

  function line(c, stroke, width, ...points) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.stroke();
  }

  function grad(c, y1, y2, ...colors) {
    const g = c.createLinearGradient(0, y1, 0, y2);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }

  function at(c, x, y, scale, draw, angle = 0) {
    c.save();
    c.translate(x, y);
    if (angle) c.rotate(angle);
    c.scale(scale, scale);
    draw();
    c.restore();
  }

  function badge(c, text, x, y, size, fill, outline, width = 2) {
    c.font = 'italic 1000 ' + size + 'px "Arial Black", "Segoe UI", "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (outline) { c.strokeStyle = outline; c.lineWidth = width; c.strokeText(text, x, y); }
    c.fillStyle = fill;
    c.fillText(text, x, y);
  }

  function star(c, x, y, r, color = white) {
    at(c, x, y, r / 10, () => shape(c, 'M0-13Q1-2 10 0Q1 1 0 13Q-2 2-10 0Q-2-1 0-13Z', color));
  }

  function paw(c, x, y, s, col) {
    at(c, x, y, s, () => {
      shape(c, 'M-10 4Q-6-4 0-3Q6-4 10 4Q15 14 0 10Q-15 14-10 4', col);
      for (const side of [-1, 1]) {
        oval(c, 12 * side, -4, 3.6, 4.8, col, null, 0, side * .44);
        oval(c, 4.5 * side, -10, 3.65, 5, col, null, 0, side * .1);
      }
    });
  }

  function catHead(c, index, blink = false, back = false) {
    const cat = cats[index];
    const { fur, light, shade, mark, bib } = cat;
    const head = 'M-79-19Q-88-57-79-89Q-75-100-41-76L-30-68Q-6-75 28-68Q58-94 72-94Q83-93 80-25Q92-4 89 16C87 48 52 65 0 65Q-75 66-88 27Q-96 6-79-19Z';
    const fill = grad(c, -69, 52, light, fur, fur, shade);
    shape(c, head, fill, ink, 5);
    c.save();
    c.clip(pathCache.get(head));
    if (!back) {
      shape(c, 'M-72-41Q-76-75-71-82Q-57-78-40-59L-71-34ZM41-60Q56-77 70-81Q75-72 69-39Z', '#ff9890', mark, 3);
      shape(c, 'M-73-51L-62-44-68-60-56-50-52-41ZM52-51L62-59 61-47 70-54 68-39Z', bib);
    }
    if (index === 2) {
      shape(c, 'M0-83Q3-49-25-30Q-46-6-96-9L-94-96Z', mark);
      shape(c, 'M32-82Q31-22 94-15L102-92Z', '#425069');
    } else {
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        shape(c, 'M91-8Q56-2 65 4Q72 11 93 8ZM96 14Q55 14 68 24Q74 29 93 30Z', mark);
        shape(c, 'M19-74Q13-51 17-44Q24-44 33-77Z', mark);
        c.restore();
      }
      shape(c, 'M-7-74Q-4-27 1-35Q7-37 8-75Z', mark);
    }
    if (back) {
      shape(c, 'M-100-41Q0-20 99-41L99-10Q0 7-99-10Z', '#1c3457', ink, 5);
      shape(c, 'M-100-30Q0-12 99-30L100-23Q0-5-100-23Z', '#67dfff');
      box(c, -20, -32, 40, 32, 7, yellow, ink, 4);
      paw(c, 0, -14, .85, ink);
      shape(c, 'M-84 41Q-24 58 0 41Q24 59 84 41V78H-84Z', shade);
    } else {
      shape(c, 'M-89 34Q-53 6-24 13Q-6 1 12 12Q44 3 84 34L60 70H-65Z', bib);
    }
    c.restore();
    shape(c, head, null, ink, 5);
    if (back) return;

    // Aviator goggles sit above the eyes, leaving the face visible.
    at(c, -4, -49, 1, () => {
      shape(c, 'M-83 11Q-25-8 77 5L81 20Q7 11-82 26Z', '#395271', ink, 4);
      box(c, -18, -1, 36, 14, 6, yellow, ink, 4);
      for (const side of [-1, 1]) {
        at(c, 39 * side, 4, 1, () => {
          oval(c, 0, 0, 32, 25, '#ffe059', ink, 4);
          oval(c, 0, 0, 25, 19, grad(c, -18, 17, '#16366c', '#157ac2', '#6de8ff'), ink, 3);
          shape(c, 'M-21-8Q-14-19 5-17L-7 3-15 2-4-14Z', '#96f7ff');
          line(c, white, 3.5, -16, -8, -11, -12, -6, -13);
          oval(c, 16, 5, 3.2, 2.5, '#fff9bd');
        }, side * .11);
      }
    }, -.055);
    for (const side of [-1, 1]) {
      const x = side * 37 - 7;
      if (blink) {
        at(c, x, 7, 1, () => shape(c, 'M-12 2Q0 12 12 1', null, ink, 5));
      } else {
        oval(c, x, 4, 11.5, 15, '#151e39', index === 1 ? '#ffd563' : null, 3);
        oval(c, x, 11, 7, 4.8, '#674448');
        oval(c, x - 3.5, -2, 4.8, 5.1, white);
        oval(c, x + 4.5, 7, 2.6, 2.6, '#ffe4bf');
      }
      oval(c, side * 54 - 6, 23, 12, 6, '#ff9390');
      line(c, '#ff686a', 2, side * 54 - 9, 21, side * 54 - 11, 25);
      line(c, '#ff686a', 2, side * 54 - 3, 21, side * 54 - 5, 25);
      for (let k = 0; k < 2; k++) {
        line(c, ink, 3.4, side * 68, 19 + k * 9, side * (99 - k * 5), 14 + k * 23);
      }
    }
    at(c, -8, 17, 1, () => {
      shape(c, 'M-6-2Q-8-7 0-7T6-2L1 2Q0 4-6-2Z', ink);
      shape(c, 'M-10 10Q1 32 10 10L0 4Z', '#ff7e85', ink, 3);
      shape(c, 'M-18 5Q-10 16 0 4Q10 16 18 5M0 4V1', null, ink, 3.8);
    });
  }

  // Front camera, in a 480 by 330 design space. The harness follows the
  // torso. Both gloves share the wheel's axis, independent of the head.
  function racingGlove(c, car) {
    const [, paint, mid] = car.paint;
    shape(c, 'M-19 10L-17 25Q0 33 16 24L17 9Z', mid, ink, 4);
    line(c, car.trim, 4, -15, 20, -3, 23, 13, 20);
    shape(c, 'M-17 12Q-27 3-18-10Q-7-24 12-14Q22-10 17 1Q29 2 23 11Q17 18 6 15Q-5 21-17 12Z',
      grad(c, -18, 17, '#ffffff', '#fff9e7', '#cfdeed'), ink, 4);
    shape(c, 'M-17-5Q-6-20 10-11L15-5Q0-8-17 2Z', paint);
    shape(c, 'M18 0Q9 1 9 9M-11 9L-10 14M-1 11L-1 16', null, '#5b678a', 2.6);
  }

  function steeringWheel(c, car, angle) {
    at(c, 235, 183, 1, () => {
      // Foreshortened rim, spokes, column and centre marker.
      c.save();
      c.scale(1, .72);
      c.rotate(angle);
      oval(c, 0, 0, 57, 53, null, '#101b31', 20);
      oval(c, 0, 0, 57, 53, null, '#424f68', 9);
      shape(c, 'M-34-40Q-22-50-12-49', null, '#909eb7', 4);
      line(c, yellow, 12, -3, -53, 3, -53);
      for (let i = 0; i < 3; i++) {
        at(c, 0, 0, 1, () => {
          shape(c, 'M-15 0L-6 46H6L15 0Z', '#91a9c2', ink, 4);
          oval(c, 0, 28, 3, 4, ink);
        }, i * TAU / 3);
      }
      c.restore();
      oval(c, 0, 0, 19, 16, '#213253', ink, 3);
      paw(c, 0, 0, .72, yellow);
      for (const side of [-1, 1]) {
        const x = side * 53 * cos(angle) + 14 * sin(angle);
        const y = .72 * (side * 53 * sin(angle) - 14 * cos(angle));
        at(c, x, y, .92, () => {
          c.scale(-side, 1);
          racingGlove(c, car);
        }, side * -.22 + angle * .68);
      }
    });
  }

  function cockpit(c, car, catId, driver, pose) {
    const { lean = 0, turn = 0, lift = 0, tilt = 0, joy = false, flutter = 0 } = pose;
    const [shine, main, mid, dark] = car.paint;
    // Padded bucket seat and side bolsters.
    shape(c, 'M126 210L144 116Q149 94 176 94H320Q346 94 353 118L368 205Z',
      grad(c, 97, 204, '#56678b', '#15223d', '#0b1434'), ink, 6);
    for (const side of [-1, 1]) {
      at(c, 250, 0, 1, () => {
        c.scale(side, 1);
        shape(c, 'M99 203L82 139L85 111Q102 108 106 142L118 203Z', '#486085', ink, 4);
        line(c, '#889cbb', 4, 94, 121, 104, 166);
      });
    }
    at(c, 303, 130, 1, () => {
      shape(c, 'M-12 8Q34-22 60-5T139-7L115 11L126 20Q78 32 44 13Q21 5 4 23Z', '#ff4340', ink, 4);
      shape(c, 'M38-4Q46-9 71 2T113 5Q91 16 66 8Z', '#ffbd52');
    }, flutter);
    at(c, 249 + lean * 9, 145, 1, () => {
      shape(c, 'M-93 40Q-84-19-47-26H45Q84-18 91 44L62 72H-68Z', grad(c, -25, 65, shine, main, mid, dark), ink, 5);
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        shape(c, 'M44-16L65-6L28 58H8Z', '#1b2b49', ink, 3);
        line(c, '#92a6bd', 3, 52, 0, 32, 32);
        shape(c, 'M65 2L84 25Q84 49 60 53L38 39Z', mid, ink, 4);
        line(c, car.trim, 6, 67, 13, 74, 26);
        c.restore();
      }
      box(c, -12, 7, 22, 29, 5, '#dce1f5', ink, 4);
    }, tilt * .32);
    // The transparent portrait ends inside the collar, behind the harness.
    at(c, 251 + lean * 13, 76 + lift, 1, () => {
      if (driver) {
        const photo = joy && driver.happy ? driver.happy : driver.portrait;
        c.drawImage(photo, 0, 0, 504, 348, -111, -76, 222, 153.3);
      } else {
        at(c, 0, 10, .85, () => catHead(c, catId, joy));
      }
    }, tilt);
    at(c, 249 + lean * 10, 138 + lift * .35, 1, () => {
      shape(c, 'M-73-12Q-3 12 73-15L69 4Q-6 27-69 5Z', '#eb3040', ink, 4);
      shape(c, 'M41 4L69-4L58 25Z', '#fa4f34', ink, 3);
      oval(c, 54, 5, 9, 8, yellow, ink, 3);
      paw(c, 54, 6, .37, ink);
    }, tilt * .42);
    steeringWheel(c, car, turn);
  }

  // Exposed tyres use a broad tread and a narrow alloy rim on the camera side.
  function frontTyre(c, car, spin, near) {
    const w = near ? 41 : 36;
    box(c, -w, -52, 2 * w, 105, 22, grad(c, -50, 50, '#576783', '#263550', '#10182e', '#1c2539'), ink, 5);
    c.save();
    const tyre = new Path2D();
    tyre.rect(-w + 3, -42, w * 2 - 6, 83);
    c.clip(tyre);
    for (let y = -60 + wrap(spin * 65, 21); y <= 51; y += 21) {
      line(c, '#0a172c', 5, -w, y, -8, y + 9);
      line(c, '#0a172c', 5, 8, y + 9, w, y);
      line(c, '#43516b', 2, -w, y + 3, -8, y + 12);
    }
    c.restore();
    line(c, '#111e35', 5, 0, -50, 0, 49);
    if (near) {
      oval(c, 31, -1, 25, 51, '#152138', ink, 4);
      oval(c, 34, -1, 17, 39, '#192844', '#9eaec3', 5);
      at(c, 34, -1, 1, () => {
        c.scale(.44, 1);
        c.rotate(-spin);
        for (let i = 0; i < 5; i++) {
          c.rotate(TAU / 5);
          shape(c, 'M-9 2L-5-34H6L10 2Z', '#d1e8ff');
        }
        oval(c, 0, 0, 15, 15, car.paint[1], ink, 4);
        oval(c, 0, 0, 6, 6, yellow);
      });
    }
  }

  function nose(c, carIndex) {
    const car = cars[carIndex];
    const [shine, main, mid, dark] = car.paint;
    const trim = car.trim;
    // Low smoked windscreen. Rim ends at the mirrors, below the driver's face.
    shape(c, 'M118 212L132 169Q136 155 156 163Q239 180 322 162Q340 157 349 170L367 214Z',
      grad(c, 159, 214, '#c4fbff35', '#71d6ff3a', '#299deb95'), ink, 4);
    shape(c, 'M142 163Q128 162 127 193L144 204L169 166ZM302 167L267 207H282L318 164Z', '#e4fbff75');
    shape(c, 'M135 169Q140 158 161 165Q233 179 310 166', null, '#edffff', 2.8);
    const shell = 'M73 241Q80 209 117 204L161 201Q211 208 296 202L346 194Q376 186 396 218L384 268Q352 290 232 292Q120 296 77 271Z';
    shape(c, shell, grad(c, 196, 290, shine, main, main, mid, dark), ink, 6);
    c.save();
    c.clip(pathCache.get(shell));
    shape(c, 'M53 258Q235 282 387 244L409 296H58Z', mid);
    shape(c, 'M384 184L290 290H321L405 207Z', dark);
    shape(c, 'M201 201H225L203 296H173ZM234 201H246L227 296H214Z', trim);
    if (carIndex === 2) {
      shape(c, 'M88 211L152 247L136 215L191 255L110 234ZM318 208L265 242L278 222L246 245L267 215Z', '#7ffbff');
    } else if (carIndex === 1) {
      for (const x of [155, 282]) {
        for (let j = 0; j < 3; j++) oval(c, x, 223 + j * 13, 4, 4, trim);
      }
    }
    shape(c, 'M91 220Q121 195 191 211Q125 209 91 220ZM270 207Q354 181 376 207Q341 197 270 207Z', '#ffffffa6');
    c.restore();
    // Separate lamp shapes give each chassis its own front profile.
    for (const side of [-1, 1]) {
      at(c, side === 1 ? 325 : 110, side === 1 ? 230 : 236, side === 1 ? 1 : .92, () => {
        c.scale(side, 1);
        if (carIndex === 2) {
          shape(c, 'M-30 8L22-20L32-12L21 12L-15 20Z', '#91cdff', ink, 4);
          shape(c, 'M-22 10L23-14L13 5Z', '#fff');
          line(c, trim, 4, -4, 12, 19, 6);
        } else {
          oval(c, 0, 0, 26, 24, '#799aba', ink, 4);
          oval(c, -2, -1, 21, 19, grad(c, -20, 16, '#fbffff', '#fffbdc', '#ffc448'), '#585471', 2.8);
          oval(c, -6, -7, 10, 6, white, null, 0, -.32);
          if (carIndex === 1) oval(c, 30, 11, 9, 8, '#fffadd', ink, 3);
        }
        line(c, '#ffba30', 6, -21, 28, -4, 29);
      });
    }
    shape(c, 'M62 264Q206 287 364 257L389 258L377 287Q202 314 57 289Z',
      grad(c, 258, 288, '#98b3cc', '#384965', '#18253f'), ink, 5);
    shape(c, 'M66 284Q192 302 378 279', null, trim, 5);
    shape(c, 'M129 271Q202 281 280 270L263 290Q204 297 145 289Z', '#0e1d34', ink, 4);
    for (const x of [151,166,244,259]) line(c, '#4f6684', 3, x, 280, x + 3, 286);
    at(c, 216, 244, 1, () => {
      oval(c, 0, 0, 40, 31, '#ffefb5', ink, 4.5);
      oval(c, 0, -2, 36, 26, '#fffdf0');
      badge(c, car.number, -1, 3, 35, ink);
    }, -.045);
    paw(c, 207, 286, .58, yellow);
  }

  function showcase(c, carIndex, catId, joy = false, driver = selectedPet(), pose = {}) {
    const car = cars[carIndex];
    const [shine, main, mid, dark] = car.paint;
    const { spin = 0, bounce = 0, turn = 0 } = pose;
    oval(c, 241, 301, 218, 21, '#09173042', null, 0, -.032);
    oval(c, 235, 300, 194, 15, '#0b193e91', null, 0, -.031);
    box(c, 77, 216, 310, 68, 21, ink);
    for (const side of [-1, 1]) {
      at(c, side === 1 ? 407 : 92, 216, .81, () => frontTyre(c, car, spin, side === 1));
    }
    at(c, 0, bounce, 1, () => {
      line(c, ink, 14, 102, 129, 132, 211);
      line(c, ink, 14, 402, 122, 378, 210);
      shape(c, 'M65 122L439 107L439 135L64 152Z', mid, ink, 5);
      shape(c, 'M57 106L102 117L93 163L55 148ZM420 115L460 95L451 139L423 145Z', main, ink, 5);
      line(c, shine, 5, 67, 115, 91, 121);
      line(c, shine, 5, 431, 118, 452, 108);
      shape(c, 'M93 189Q119 162 158 167L333 161Q388 145 423 204L363 265L92 262Z',
        grad(c, 147, 259, shine, main, mid, dark), ink, 5);
      cockpit(c, car, catId, driver, { ...pose, joy });
      for (const side of [-1, 1]) {
        at(c, side < 0 ? 112 : 361, side < 0 ? 183 : 174, 1, () => {
          c.scale(side, 1);
          line(c, ink, 9, -5, 21, 19, -4);
          shape(c, 'M2-13Q4-25 39-21Q58-16 43-1L14 6Q0 4 2-13Z', main, ink, 4);
          line(c, shine, 4, 12, -15, 32, -17);
          line(c, car.trim, 4, 19, -3, 38, -7);
        });
      }
    });
    for (const side of [-1, 1]) {
      at(c, (side < 0 ? 65 : 383) + turn * 7, side < 0 ? 257 : 253, side < 0 ? .95 : 1.05,
        () => frontTyre(c, car, spin, side > 0), turn * .055);
    }
    at(c, 0, bounce, 1, () => {
      shape(c, 'M24 240Q29 181 98 193L150 216L114 246Q82 201 24 240Z',
        grad(c, 192, 231, shine, main, mid), ink, 5);
      shape(c, 'M292 214Q359 158 413 196L439 229Q389 205 363 256Z',
        grad(c, 180, 237, shine, main, mid), ink, 5);
      shape(c, 'M39 212Q69 183 103 202Q64 199 39 212ZM322 200Q381 172 407 200Q379 187 322 200Z', '#ffffffbf');
      nose(c, carIndex);
    });
  }

  function cloud(c, x, y, size, rim, base) {
    at(c, x, y, size, () => {
      shape(c, 'M-116 2Q-106-11-82-9Q-79-32-49-30C-35-66 7-76 33-43Q53-47 66-25Q89-26 95-9Q124-8 127 2Z', rim);
      shape(c, 'M-96 2Q-81-4-56-5Q-50-17-28-14Q-9-51 28-30Q56-32 63-13Q84-13 101 2Z', base);
    });
  }

  function tower(c, x, y, size) {
    at(c, x, y, size, () => {
      shape(c, 'M-34 0L-19-140H17L37 0Z', '#fff7da', '#365683', 3);
      shape(c, 'M-24-99H23L28-65H-27ZM-32-32H33L37 0H-34Z', '#ff564e');
      shape(c, 'M0-139H18L36 0H8Z', '#25497941');
      box(c, -6, -57, 11, 17, 5, '#355e87');
      box(c, -6, -119, 11, 13, 5, '#355e87');
      box(c, -19, -171, 38, 36, 4, '#ffed8b', '#2b4d76', 4);
      line(c, '#365883', 3, -8, -170, -8, -140);
      line(c, '#365883', 3, 8, -170, 8, -140);
      shape(c, 'M-25-171L0-193L25-171Z', '#ff534b', '#365583', 3);
      line(c, '#355785', 4, 0, -193, 0, -212);
      polygon(c, '#f64b51', 1, -210, 36, -203, 1, -196);
      box(c, -32, -142, 64, 10, 4, '#42628c');
      line(c, '#375e87', 2, -29, -142, -29, -154, 29, -154, 29, -142);
      star(c, -10, -158, 10);
    });
  }

  function sail(c, x, y, size, color) {
    at(c, x, y, size, () => {
      polygon(c, '#fdfef9', -28, -6, 3, -70, 3, -7);
      polygon(c, color, 9, -54, 30, -8, 9, -8);
      polygon(c, '#2b5e96', -36, -3, 36, -3, 25, 4, -25, 4);
      line(c, '#fffae7', 3, -31, 7, 32, 7);
    });
  }

  function palm(c, x, y, size) {
    at(c, x, y, size, () => {
      shape(c, 'M-12 0Q-8-114 42-175Q8-76 12 0Z', '#975b49', '#633b48', 3);
      shape(c, 'M-5-5Q1-115 42-175Q3-85 9-5Z', '#d59261');
      for (let i = 0; i < 6; i++) {
        const a = i / 6;
        line(c, '#81434b', 3.5, -9 + a * a * 34, -14 - 142 * a, 8 + a * a * 20, -11 - 142 * a);
      }
      const leaf = 'M0 0Q36-63 115-7L91-8L94-1L66-7L69 1L50-5L51 4Q24-5 0 0Z';
      at(c, 39, -167, 1, () => {
        for (const side of [1, -1]) {
          c.save();
          c.scale(side, 1);
          for (const angle of [-.68, .17, .88]) {
            at(c, 0, 0, angle > .8 ? .85 : 1, () => {
              shape(c, leaf, '#008269', '#186173', 2);
              shape(c, 'M1-1Q36-62 112-8Q42-33 1-1Z', angle > .8 ? '#3ac677' : '#9fe452');
            }, angle);
          }
          c.restore();
        }
        oval(c, 0, 5, 8, 9, '#714451');
        oval(c, 12, 6, 8, 9, '#a2634e');
      });
    });
  }

  function sakura(c, x, y, s) {
    at(c, x, y, s, () => {
      shape(c, 'M-11 2Q0-76-20-108L-62-134L-28-128L-43-167L-6-122L11-158L8-108L54-162L33-112L10-89L12 3Z', '#623758', '#422d54', 3);
      shape(c, 'M-5 0Q9-79-10-100Q14-79 5 0Z', '#b96470');
      for (const [cx, cy, r] of [[0,-166,51],[-60,-141,42],[56,-147,45],[19,-131,36],[-21,-126,32]]) {
        oval(c, cx, cy, r * 1.08, r, '#cf5187');
        oval(c, cx - 3, cy - 7, r, r * .94, '#ff8cb6');
        oval(c, cx - 9, cy - 14, r * .82, r * .68, '#ffc2d1');
        oval(c, cx - 14, cy - 21, r * .5, r * .39, '#ffe0e0');
        for (let k = 0; k < 7; k++) {
          oval(c, cx + sin(k * 35) * r * .7, cy + cos(k * 38) * r * .6, 4, 3, '#fff2e5');
        }
      }
    });
  }

  function pagoda(c, x, y, s) {
    at(c, x, y, s, () => {
      line(c, '#573963', 5, 0, -148, 0, -216);
      for (let k = 0; k < 4; k++) {
        at(c, 0, -k * 38, 1 - k * .1, () => {
          box(c, -39, -44, 78, 44, 2, '#bc405f', '#763454', 3);
          for (let w = -25; w < 32; w += 17) box(c, w - 5, -34, 10, 20, 1, '#ffca83');
          shape(c, 'M-68-51Q-39-41 0-81Q39-41 68-51L48-37H-47Z', '#553b70', '#43325d', 2);
          line(c, '#ffa169', 4, -53, -37, 53, -37);
        });
      }
    });
  }

  function building(c, x, y, w, h, seed, far) {
    const color = seed % 3 === 0 ? '#18dffa' : seed % 3 === 1 ? '#fe5eb6' : '#d5a8ff';
    const wall = far ? '#6649bf' : '#242362';
    c.fillStyle = wall;
    c.fillRect(x, y - h, w, h + 2);
    c.fillStyle = far ? '#8a63d9' : '#393284';
    c.fillRect(x, y - h, w * .27, h + 1);
    if (!far && seed % 3 === 1) {
      box(c, x + w * .25, y - h - 12, w * .5, 13, 2, wall);
      line(c, wall, 3, x + w / 2, y - h - 38, x + w / 2, y - h);
      oval(c, x + w / 2, y - h - 38, 2.6, 2.6, '#ff6e9c');
    }
    c.fillStyle = color;
    c.fillRect(x, y - h + 3, w, far ? 2 : 4);
    if (seed % 3 === 0) c.fillRect(x + w * .24, y - h + 3, 2, h - 4);
    for (let a = 5; a < w - 5; a += 9) {
      for (let b = 10; b < h - 3; b += 11) {
        if (cos(a * b + seed * 14) > -.15) c.fillRect(x + a, y - h + b, 4.4, 4.5);
      }
    }
  }

  // A panorama tile spans x=0..1000. The road renderer scrolls two copies
  // according to the actual bearing of the course.
  function landscape(c, id, hero = false) {
    const track = tracks[id];
    c.fillStyle = grad(c, 0, 246, ...track.sky);
    c.fillRect(0, 0, 1000, 375);
    const night = id === 2;
    const sunX = hero ? 465 : 689;
    const sunY = id === 1 ? 126 : 90;
    const glow = c.createRadialGradient(sunX, sunY, 20, sunX, sunY, 190);
    glow.addColorStop(0, night ? '#ffabe289' : '#fffbcc99');
    glow.addColorStop(1, '#fff8cc00');
    c.fillStyle = glow;
    c.fillRect(sunX - 195, 0, 390, 280);
    if (night) {
      for (let i = 0; i < 107; i++) {
        const x = wrap(i * 307.29, 1000);
        const y = wrap(i * 35.67, 185);
        if (i % 17) oval(c, x, y, 1.2, 1.2, '#ffe2fe');
        else star(c, x, y, 5);
      }
      oval(c, sunX, 107, 65, 65, grad(c, 38, 170, '#fff1b9', '#ff9ca6', '#ff41ab'));
      for (let i = 0; i < 7; i++) {
        const y = 103 + 9 * i;
        c.fillStyle = '#ad51b8';
        c.fillRect(sunX - 66, y, 132, 2 + i * .7);
      }
      for (let i = 0; i < 32; i++) {
        building(c, i * 32, 261, 33, 100 + 62 * sin(1.4 * i) ** 2, i, true);
      }
      for (let i = 0; i < 20; i++) {
        const dx = abs(i * 50 + 25 - sunX);
        building(c, i * 50, 266, 51, 87 + Math.min(1, dx / 168) * (36 + 101 * cos(i * 2.5) ** 2), i, false);
      }
      for (const x of [158, 837]) {
        line(c, '#151945', 18, x, 245, x, 90);
        line(c, '#fa6fc3', 6, x, 234, x, 90, x + 18, 90);
        const curve = new Path2D();
        curve.moveTo(x - 270, 242);
        curve.quadraticCurveTo(x - 60, 230, x, 97);
        curve.quadraticCurveTo(x + 70, 230, x + 290, 242);
        paint(c, curve, null, '#27dff4', 3);
      }
    } else {
      if (id === 1) oval(c, sunX - 48, sunY + 16, 60, 60, '#fff1b5');
      const rim = id === 0 ? '#ffffff' : '#ffeddc';
      const base = id === 0 ? '#ccf3fe' : '#ffcdd7';
      cloud(c, 43, 120, 1.74, rim, base);
      cloud(c, 246, 94, .62, rim, base);
      cloud(c, 613, 101, 1.12, rim, base);
      cloud(c, 905, 135, 2.03, rim, base);
      for (let i = 0; i < 10; i++) cloud(c, 101 * i, 192 + 23 * cos(i * 7), .97, rim, base);
      if (id === 1) {
        at(c, hero ? 683 : 415, 233, 1.03, () => {
          shape(c, 'M-352 4Q-181-32-43-161L1-170L26-171Q194-23 357 4Z', '#827ac0');
          shape(c, 'M-235 0L0-166L41-100L106-65L133 0Z', '#6360a6');
          shape(c, 'M-136-86L-43-161L1-170L26-171L142-81L36-120L38-96L-14-137L-89-87L-73-117Z', '#fff4ea');
        });
      }
      for (let k = 0; k < 3; k++) {
        const color = id === 1 ? ['#ae80bd', '#986eaa', '#694f84'][k] : ['#85ccdf', '#5aadc5', '#329f9a'][k];
        for (let i = -1; i < 9; i++) {
          const x = 144 * i + k * 34;
          const h = (14 + 37 * sin(2.1 * i + k * 4) ** 2) * (1 - .22 * k);
          oval(c, x, 236 + 5 * k, 123, h, color);
        }
      }
      if (id === 0) {
        for (const [x, y, s] of [[380,71,.83],[414,52,.55],[298,152,.78],[797,77,.9],[841,90,.6]]) {
          at(c, x, y, s, () => shape(c, 'M-14-5Q-6-6 0 2Q5-6 14-7', null, '#2e6f9c', 3));
        }
      }
    }
    const water = night ? ['#8232ad','#3051b4','#182b63'] : id === 1
      ? ['#fa9ab8','#c088c7','#7371b9'] : ['#00b1e3','#27e5e0','#0286c6'];
    c.fillStyle = grad(c, 240, 365, ...water);
    c.fillRect(0, 240, 1000, 138);
    for (let i = 0; i < 193; i++) {
      const x = wrap(39.77 * i, 1000);
      const y = wrap(33.1 * i, 123);
      c.fillStyle = i % 3 ? '#ffffff67' : night ? '#ff5ad0' : '#fff7dd';
      c.fillRect(x, y + 241, 6 + sin(i) ** 2 * 32, 1.5 + y * .021);
    }
    if (!night) {
      const islandX = hero === 'tall' ? 765 : hero ? 508 : 719;
      at(c, islandX, 265, 1, () => {
        shape(c, 'M-130 0L-103-13L-74-27L-44-30L-5-45L39-39L52-26L104-15L124 1Z', '#376582');
        shape(c, 'M-104-13L-74-27L-44-30L-5-45L39-39L52-26L104-15L58-12L26-14L-30-7Z', '#258575');
        for (let i = 0; i < 11; i++) {
          oval(c, i * 16 - 80, -20 - 12 * sin(i / 10 * Math.PI), 20, 12 + sin(i) * 5,
            id === 1 ? '#df668a' : i % 2 ? '#5bcf60' : '#9ed957');
        }
        if (id === 0) tower(c, -4, -31, .92);
        else pagoda(c, -3, -26, .94);
        if (id === 1) sakura(c, 53, -15, .43);
        line(c, '#fff5e1', 4, -121, 1, 139, 1);
      });
      sail(c, 282, 274, .9, '#ff5145');
      sail(c, 859, 282, 1.12, '#ffaf31');
      sail(c, 335, 252, .48, '#fff5cb');
      star(c, 354, 286, 7);
      star(c, 189, 255, 6);
    }
  }

  function preview(c, id, w, h) {
    const track = tracks[id];
    c.save();
    const span = clamp(w / h * 434, 668, 1000);
    c.scale(w / span, h / 434);
    c.translate((span - 1000) * .55, 0);
    landscape(c, id);
    if (id === 0) {
      palm(c, 0, 346, 1.63);
      palm(c, 182, 308, .9);
    } else if (id === 1) {
      sakura(c, 50, 339, 1.82);
      sakura(c, 924, 291, 1.08);
    } else {
      building(c, 38, 313, 117, 259, 4, false);
      building(c, 880, 313, 75, 272, 5, false);
      box(c, 108, 104, 99, 90, 17, '#671d96', '#ff80bf', 7);
      paw(c, 157, 153, 2.2, '#fffbaa');
    }
    const barrier = id === 2 ? '#4bebff' : '#fff7ce';
    shape(c, 'M-20 439V307Q102 239 478 289T1020 209V440Z', track.road[0]);
    shape(c, 'M-21 307Q102 239 478 289T1020 209', null, barrier, 14);
    shape(c, 'M1100 290Q791 277 671 302Q515 334 871 441H1080Z', track.grass[0]);
    shape(c, 'M1100 290Q791 277 671 302Q515 334 871 441', null, track.kerb, 26);
    c.setLineDash([53, 59]);
    shape(c, 'M1100 290Q791 277 671 302Q515 334 871 441', null, '#fff8e5', 26);
    shape(c, 'M-10 405Q138 301 520 302', null, '#fffcdd', 12);
    c.restore();
  }

  function checks(c, x, y, cols, rows, step, dark, light) {
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        c.fillStyle = (i + j) % 2 ? light : dark;
        c.fillRect(x + j * step, y + i * step, step + .3, step + .3);
      }
    }
  }

  function logo(c) {
    c.save();
    c.rotate(-.058);
    c.transform(1, 0, -.12, 1, 12, 0);
    shape(c, 'M-207-3L198-3L179 61L-182 61Z', ink, ink, 6);
    shape(c, 'M-211-1H-147L-157 12H-202ZM-224-23H-149V-12H-209Z', yellow, ink, 5);
    shape(c, 'M208 14L225 0H141V15ZM188 34L209 23H149V34Z', yellow, ink, 5);
    const zh = ['猫','眯','赛','车'];
    const text = english ? ['M','E','O','W'] : zh;
    for (let layer = 0; layer < 4; layer++) {
      for (let n = 0; n < 4; n++) {
        const x = (n - 1.5) * 87;
        const y = -14 + [8, 5, 0, 0][layer];
        c.font = '1000 ' + (english ? 102 : 84) + 'px "Arial Black","Microsoft YaHei","PingFang SC",sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.lineWidth = [23, 17, 13, 3][layer];
        c.strokeStyle = [ink,'#1263bf',ink,'#fffef0'][layer];
        c.strokeText(text[n], x, y);
        if (layer === 3) {
          c.fillStyle = '#fffef0';
          c.fillText(text[n], x, y);
        }
      }
    }
    shape(c, 'M-123 37H130L112 80H-139Z', '#ffcc26', ink, 6);
    checks(c, -173, 40, 5, 3, 9, ink, '#fff');
    checks(c, 130, 40, 5, 3, 9, ink, '#fff');
    badge(c, english ? 'RACERS' : 'MEOW RACERS', -4, 60, english ? 31 : 24, ink, ink, .6);
    star(c, -174, -68, 16, '#ffe444');
    star(c, 191, -53, 12);
    star(c, 208, -70, 6, '#fff586');
    c.restore();
  }

  function surface(canvas, sizeCap = 2) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, sizeCap);
    canvas.width = Math.max(1, round(w * ratio));
    canvas.height = Math.max(1, round(h * ratio));
    const c = canvas.getContext('2d');
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.lineCap = c.lineJoin = 'round';
    return { c, w, h };
  }

  // Animate only the small foreground canvas. The landscape, logo and track
  // tiles stay cached while the kart idles. Stop when covered or out of view.
  const displayKart = $('show-kart');
  let showroomView;
  let showroomFrame = 0;
  let rollIn = -2000;
  let lastPaint = 0;
  function idleKart(now, force = false) {
    if (!showroomView || garage.hidden) return;
    const age = Math.max(0, (now - rollIn) / 1000);
    const idle = age > .68;
    const still = reduced.matches || document.hidden || panel.open;
    if (!force && idle && now - lastPaint < 62) return;
    lastPaint = now;
    const { c, scale, w, h } = showroomView;
    const t = now * .001;
    const progress = still ? 1 : clamp(age / .56, 0, 1);
    const travel = (1 - progress) ** 3;
    const settle = sin(progress * Math.PI * 3) * (1 - progress);
    const look = still ? 0 : sin(t * 1.15) * .14 + sin(t * 2.1) * .08;
    const pose = still ? {} : {
      bounce: 7 * settle + .37 * sin(t * 3.6),
      spin: travel * 8.2,
      turn: settle * .26 + .048 * sin(t * 1.42),
      tilt: look * .16 - .07 * settle, lean: look,
      lift: 1.65 * sin(t * 2.58) - 5 * settle, flutter: .046 * sin(t * 4.7) - travel * .17
    };
    const joy = !still && (selectedPet() ? age > .58 && age < 1.02 : wrap(t, 5.4) < .13);
    displayKart.style.transform = travel ? 'translateX(' + 95 * travel + '%)' : '';
    c.clearRect(0, 0, w, h);
    at(c, 0, 6 * scale, scale, () => showcase(c, prefs.car, prefs.cat, joy, selectedPet(), pose));
  }

  function wakeShowroom() {
    cancelAnimationFrame(showroomFrame);
    if (garage.hidden || document.hidden || panel.open) return;
    idleKart(performance.now(), true);
    if (reduced.matches) return;
    function animate(now) {
      if (garage.hidden || document.hidden || panel.open || reduced.matches) return;
      idleKart(now);
      showroomFrame = requestAnimationFrame(animate);
    }
    showroomFrame = requestAnimationFrame(animate);
  }

  function showroom() {
    const { c, w, h } = surface($('scene'));
    const id = prefs.track;
    const tall = matchMedia('(max-aspect-ratio: 4/5) and (min-height: 585px)').matches;
    const horizon = h * (tall ? .528 : .54);
    c.save();
    c.scale(w / 1000, horizon / 240);
    landscape(c, id, tall ? 'tall' : true);
    if (id === 0) {
      palm(c, -52, 340, 1.94);
      palm(c, 961, 291, 1.34);
    } else if (id === 1) {
      sakura(c, -42, 309, 1.67);
      sakura(c, 986, 313, 1.44);
    } else {
      building(c, 5, 302, 82, 290, 5, false);
      building(c, 922, 320, 98, 298, 7, false);
    }
    const light = id === 2 ? '#64eafa' : '#fff8e9';
    polygon(c, ink, -5, 327, 1005, 251, 1005, 275, -5, 355);
    for (let i = -1; i < 15; i++) {
      const x = i * 81;
      const y = 322 - x * .075;
      polygon(c, i % 2 ? tracks[id].kerb : light, x, y, x + 82, y - 6.1, x + 82, y + 16, x, y + 23);
    }
    polygon(c, grad(c, 272, 445, id === 2 ? '#4a468e' : '#647695', '#34466d'), -5, 351, 1004, 273, 1004, 604, -5, 604);
    polygon(c, light, 0, 376, 1000, 287, 1000, 290, 0, 386);
    polygon(c, id === 2 ? '#f66ee6' : '#ffd87d', 176, 466, 1000, 333, 1000, 337, 215, 474);
    for (let i = 0; i < 22; i++) {
      const x = wrap(177 * i, 1043);
      const y = 366 - x * .079 + 126 * sin(i * 9) ** 2;
      line(c, '#ffffff3b', i % 3 + 1, x - 115, y + 15, x + 7, y - 1);
    }
    c.restore();
    const base = tall ? h - $('car').offsetHeight - h * .045 - $('driver-tag').offsetHeight - 18 : h * .97;
    const nav = $('help').parentElement;
    const safeTop = nav.offsetTop + nav.offsetHeight + 5;
    const scale = tall ? Math.min(w * .88 / 480, (base - h * .30) / 330)
      : Math.min(w * .51 / 480, (base - safeTop) / 330);
    const x = tall ? w / 2 : w * .723;
    if (tall) {
      const available = nav.offsetLeft - 24;
      const s = Math.min(available / 442, h * .25 / 153);
      at(c, nav.offsetLeft * .505, h * .156, s, () => logo(c));
    } else {
      const s = Math.min(w * .426 / 430, h * .475 / 153);
      at(c, w * .235, h * .349, s, () => logo(c));
    }
    Object.assign($('driver').style, {
      left: (x - 232 * scale) + 'px', top: (base - 322 * scale) + 'px',
      width: (453 * scale) + 'px', height: (319 * scale) + 'px'
    });
    Object.assign(displayKart.style, {
      left: (x - 244 * scale) + 'px', top: (base - 336 * scale) + 'px',
      width: (480 * scale) + 'px', height: (340 * scale) + 'px'
    });
    showroomView = { ...surface(displayKart), scale };
    if (panel.open) idleKart(performance.now(), true);
    else wakeShowroom();
  }

  const trackButtons = [...document.querySelectorAll('.track')];
  function drawGarage() {
    if (garage.hidden) return;
    showroom();
    trackButtons.forEach((button, id) => {
      const { c, w, h } = surface(button.querySelector('canvas'));
      preview(c, id, w, h);
    });
  }

  // Closed Catmull-Rom splines. Resample each course at one-metre intervals
  // so drawing, steering, ghost checkpoints and the map use the same distance.
  function plotCourse(track) {
    const nodes = track.path;
    const arc = [];
    let total = 0;
    function cubic(a, b, c, d, t) {
      return b + .5 * t * (c - a + t * (2*a - 5*b + 4*c - d + t * (3*b - a - 3*c + d)));
    }
    for (let i = 0; i < nodes.length; i++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map(k => nodes[wrap(i + k, nodes.length)]);
      for (let k = 0; k <= 100; k++) {
        if (i && k === 0) continue;
        const x = cubic(a[0], b[0], c[0], d[0], k / 100);
        const y = cubic(a[1], b[1], c[1], d[1], k / 100);
        const prev = arc.at(-1);
        if (prev) total += Math.hypot(x - prev.x, y - prev.y);
        arc.push({ x, y, total });
      }
    }
    const points = [];
    const scale = track.length / total;
    let next = 1;
    for (let d = 0; d < track.length; d++) {
      const target = d / scale;
      while (arc[next].total < target) next++;
      const a = arc[next - 1];
      const b = arc[next];
      const t = (target - a.total) / (b.total - a.total);
      points.push({ x: lerp(a.x, b.x, t) * scale, y: lerp(a.y, b.y, t) * scale });
    }
    const point = d => points[wrap(d, track.length)];
    points.forEach((p, d) => {
      const a = point(d - 6);
      const b = point(d + 6);
      p.angle = Math.atan2(b.y - a.y, b.x - a.x);
    });
    points.forEach((p, d) => {
      const turn = angleDiff(point(d + 16).angle, point(d - 12).angle);
      p.bend = clamp(turn * 1.32, -1.18, 1.18);
    });
    const xs = points.map(p => p.x);
    const ys = points.map(p => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const width = Math.max(...xs) - minX;
    const height = Math.max(...ys) - minY;
    const mapScale = Math.min(296 / width, 178 / height);
    points.forEach(p => {
      p.mx = 180 + (p.x - minX - width / 2) * mapScale;
      p.my = 120 + (p.y - minY - height / 2) * mapScale;
    });
    const items = [];
    for (const [fraction, x] of track.pads) {
      items.push({ d: round(fraction * track.length), x, pad: true });
    }
    for (let d = 56; d < track.length - 32; d += 82) {
      if (items.some(item => item.pad && abs(item.d - d) < 30)) continue;
      const inside = point(d + 7).bend;
      const x = abs(inside) > .26 ? inside * 2.4 : sin(d) * 2.9;
      for (const offset of [0, 10, 20]) items.push({ d: d + offset, x, pad: false });
    }
    track.points = points;
    track.items = items.sort((a, b) => a.d - b.d);
  }

  const angleDiff = (a, b) => wrap(a - b + Math.PI, TAU) - Math.PI;
  tracks.forEach(plotCourse);

  function position(track, distance) {
    const d = floor(distance);
    const a = track.points[wrap(d, track.length)];
    const b = track.points[wrap(d + 1, track.length)];
    const f = distance - d;
    return {
      x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f),
      angle: a.angle + angleDiff(b.angle, a.angle) * f,
      bend: lerp(a.bend, b.bend, f)
    };
  }

  function relativeDistance(d, origin, size) {
    return wrap(d - origin + size / 2, size) - size / 2;
  }

  function ghostPosition(result, ms) {
    const samples = result?.ghost;
    if (!samples || ms < 0 || ms >= result.ms) return null;
    let lo = 0, hi = samples.length - 1;
    while (hi > lo + 1) {
      const i = (lo + hi) >> 1;
      if (samples[i][0] <= ms) lo = i;
      else hi = i;
    }
    const a = samples[lo], b = samples[hi];
    const t = (ms - a[0]) / (b[0] - a[0]);
    return { d: 6 * (lo + t), x: lerp(a[1], b[1], t) / 100, car: result.car, cat: result.cat };
  }

  // Fixed step simulation, in seconds and metres. Progress along the spline
  // and lateral position within its local road frame are independent.
  const STEP = 1 / 120;
  const GO_TIME = .7;
  const ROAD_HALF = 6.6;
  const ROUGH = 5.72;
  const LIMIT = 7.15;
  const inputs = { left: false, right: false, gas: false, brake: false };
  const approach = (a, b, amount) => a + clamp(b - a, -amount, amount);

  // The suspension, rider and loose parts respond at different rates. These
  // springs run at the same fixed 120 Hz as the race, never in the paint loop.
  function driverMotion() {
    const spring = () => ({ x: 0, v: 0 });
    return {
      roll: spring(), body: spring(), head: spring(), pitch: spring(),
      ear: spring(), cloth: spring(), shock: spring(),
      fishAt: -2, passAt: -2, bumpAt: -2, speed: 0
    };
  }

  function follow(part, goal, frequency, damping, dt) {
    const force = (goal - part.x) * frequency * frequency;
    part.v += (force - part.v * 2 * damping * frequency) * dt;
    part.x += part.v * dt;
  }

  function moveDriver(r, dt, lastRank, lastFish) {
    const m = r.motion;
    const speed = Math.min(1, r.v / 40);
    const corner = r.steer * speed * (r.slide > .08 ? 1.23 : 1);
    const acceleration = clamp((r.v - m.speed) / (dt * 30), -1, 1);
    const rough = abs(r.x) > ROUGH;
    if (r.fish > lastFish) m.fishAt = r.elapsed;
    if (r.rank < lastRank && r.elapsed > .8 && r.elapsed - m.passAt > 1.4) m.passAt = r.elapsed;
    if (r.bump >= .72 && r.elapsed - m.bumpAt > .5) {
      m.bumpAt = r.elapsed;
      m.shock.v -= 225;
      m.pitch.v -= 16;
    }
    if (r.v > m.speed + 3 && r.boost > 0) m.pitch.v += 14;
    m.speed = r.v;
    follow(m.roll, corner, 37, .81, dt);
    follow(m.body, m.roll.x, 27, .83, dt);
    follow(m.head, m.body.x, 22, .71, dt);
    follow(m.ear, m.head.x, 18, .54, dt);
    follow(m.cloth, m.body.x, 12, .52, dt);
    follow(m.pitch, acceleration * .86 + (r.boost > 0 ? .63 : 0), 21, .66, dt);
    follow(m.shock, speed * (rough ? 4.8 : .72) * sin(r.d * .52), 37, .55, dt);
  }

  function driverPose(r) {
    if (reduced.matches) return {};
    const m = r.motion;
    const grip = Math.min(1, r.v / 34);
    const lean = m.head.x;
    const bump = m.shock.x;
    const pass = r.elapsed - m.passAt;
    return {
      lean, body: m.body.x, roll: m.roll.x,
      turn: -.51 * r.steer, tilt: -.104 * lean + bump * .011,
      lift: 3.2 * m.pitch.x + bump * .52 - 3 * Math.max(0, 1 - pass * 2.5),
      bounce: bump, ear: (m.ear.x - lean) * .34 + bump * .024,
      flutter: -.19 * m.cloth.x + grip * (.066 * sin(r.elapsed * 22) + .04 * sin(r.elapsed * 35)),
      joy: pass > .04 && pass < .39 && r.bump <= 0 && r.boost <= 0
    };
  }

  function makeRace() {
    const track = tracks[prefs.track];
    const car = cars[prefs.car];
    const rivals = [];
    if (!prefs.trial) {
      for (let i = 0; i < 5; i++) {
        rivals.push({
          d: 7 * floor((i + 1) / 2), x: i % 2 ? -2.35 : 2.35,
          v: 0, lane: [3.8, -3.5, .2, -2.2, 2.2][i],
          pace: [37.2, 42.7, 40.1, 45.5, 47.2][i] + prefs.track * 2.35,
          turbo: 0, lastPad: -1,
          car: (i + prefs.car + 1) % opponentCars.length, cat: (prefs.cat + 2 * i + floor(i / 2) + 1) % cats.length,
          phase: i * 1.67, bump: 0, finished: false
        });
      }
    }
    const x = prefs.trial ? 0 : -2.35;
    const driver = selectedPet();
    return {
      track, car, rivals, carId: prefs.car, catId: driver ? petSlot : prefs.cat, driver,
      x, d: 0, vx: 0, v: 0, steer: 0, energy: 50, boost: 0, bump: 0, slide: 0,
      elapsed: 0, lap: 1, lapTimes: [], rank: 1 + rivals.length, countdown: 3,
      total: track.length * laps(), collected: new Set(), fish: 0,
      launchAttempt: false, launched: false, draft: 0, newStamps: 0,
      paused: false, done: false, lastDock: -1, message: '', messageUntil: 0,
      motion: driverMotion(), samples: [[0, round(x * 100)]],
      ghost: prefs.trial && prefs.ghost ? records[currentKey()] : null
    };
  }

  function announce(message, duration = 1.1) {
    race.message = message;
    race.messageUntil = Math.max(GO_TIME, race.elapsed) + duration;
  }

  function boost() {
    if (!race || race.done || race.paused || race.boost > 0) return;
    if (race.countdown > 0) {
      if (!race.launchAttempt && race.countdown <= 1.4) {
        race.launchAttempt = true;
        race.launched = race.countdown <= .39;
      }
      return;
    }
    if (race.energy < 50) {
      announce(tr('收集小鱼，攒满半格', 'Fill half a bar to boost'));
      return;
    }
    race.energy -= 50;
    race.boost = race.car.boost;
    race.v = Math.min(race.v + 12, race.car.top * 1.4);
    audio.effect('boost');
    announce(tr('冲刺！', 'Boost!'), .8);
  }

  function driveRivals(r, dt) {
    // Lane changes begin before slower cars. Rivals see one another and the
    // player, but never gain speed from the player's rank.
    for (const ai of r.rivals) {
      if (ai.finished) continue;
      const ahead = r.track.points[wrap(floor(ai.d + 10), r.track.length)];
      const lane = ai.lane + 1.12 * sin(r.elapsed * .69 + ai.phase) + ahead.bend * 1.35;
      let target = lane;
      for (const [fraction, x] of r.track.pads) {
        const pad = floor(ai.d / r.track.length) * r.track.length + round(fraction * r.track.length);
        const gap = pad - ai.d;
        if (ai.pace > 43 && gap > 0 && gap < 38) target = x;
        if (pad !== ai.lastPad && gap >= 0 && gap < .7 && abs(ai.x - x) < 2.03) {
          ai.turbo = 1.16;
          ai.lastPad = pad;
        }
      }
      ai.turbo = Math.max(0, ai.turbo - dt);
      let speed = ai.pace * (1 - .15 * abs(ahead.bend)) + 1.8 * sin(r.elapsed * .97 + ai.phase);
      if (ai.turbo) speed *= 1.34;
      for (const other of [...r.rivals, r]) {
        if (ai === other || other.finished) continue;
        const gap = relativeDistance(other.d, ai.d, r.track.length);
        const dx = ai.x - other.x;
        if (gap > 0 && gap < 13 && abs(dx) < 2.65) {
          const side = abs(other.x) > 2.2 ? -Math.sign(other.x) : dx < 0 ? -1 : 1;
          target = other.x + 3 * side;
          if (gap < 3.6 && abs(dx) < 1.95) speed = Math.min(speed, other.v * .93);
        }
      }
      ai.bump = Math.max(0, ai.bump - dt);
      ai.x = approach(ai.x, clamp(target, -4.8, 4.8), dt * (ai.bump ? 1 : 3.85));
      ai.v = approach(ai.v, speed, dt * (ai.turbo ? 28 : ai.v < speed ? 14 + sin(ai.phase) * 2 : 21));
      ai.d += ai.v * dt;
      if (ai.d >= r.total) {
        ai.finished = true;
        ai.finishMs = (r.elapsed - (ai.d - r.total) / ai.v) * 1000;
        continue;
      }
      if (abs(relativeDistance(ai.d, r.d, r.track.length)) < 2.54 && abs(ai.x - r.x) < 2.1 && !r.bump && !ai.bump) {
        const side = r.x < ai.x ? -1 : 1;
        r.vx += side * 7;
        ai.x = clamp(ai.x - side * .65, -5.2, 5.2);
        if (!r.boost) r.v *= .82;
        ai.v *= r.boost ? .67 : .9;
        r.bump = .72;
        ai.bump = 1.05;
        audio.effect('bump');
      }
    }
    r.rank = 1 + r.rivals.filter(ai => ai.finished || ai.d > r.d).length;
  }

  function drive(r, dt) {
    const car = r.car;
    const oldD = r.d, oldX = r.x;
    const lastRank = r.rank, lastFish = r.fish;
    const bend = position(r.track, r.d).bend;
    const rough = abs(r.x) > ROUGH;
    const brake = inputs.brake;
    const dir = Number(inputs.right) - Number(inputs.left);
    const turbo = r.boost > 0;
    r.elapsed += dt;
    r.boost = Math.max(0, r.boost - dt);
    r.bump = Math.max(0, r.bump - dt);
    const following = !rough && !turbo && !brake && r.v > 16 && r.rivals.some(ai => {
      const gap = relativeDistance(ai.d, r.d, r.track.length);
      return !ai.finished && gap > 3 && gap < 16 && abs(ai.x - r.x) < 1.65;
    });
    r.draft = approach(r.draft, following ? 1 : 0, dt * 3);
    const charge = 1.5 + (following ? 15 * r.draft : 0);
    r.energy = Math.min(100, r.energy + (turbo ? 0 : dt * Math.min(1, r.v / 32) * charge));
    const target = rough ? car.top * .53 : car.top * (turbo ? 1.41 : 1);
    if (brake) r.v = Math.max(0, r.v - 29 * dt);
    else if (prefs.auto || inputs.gas || turbo) {
      const accel = r.v > target ? (rough ? 27 : 13) : turbo ? 29 : car.accel;
      r.v = approach(r.v, target, accel * dt);
    } else r.v = Math.max(0, r.v - (rough ? 24 : 6) * dt);

    // A short, controlled brake into a bend trades speed for boost charge.
    if (brake && !rough && dir * bend > .22 && r.v > 19) {
      r.slide += dt;
    } else {
      if (!rough && r.slide >= .25) {
        const credit = Math.min(20, round(r.slide * 27), floor(100 - r.energy));
        r.energy += credit;
        if (credit) announce(tr('漂移 +', 'Drift +') + credit + '%', .86);
      }
      r.slide = 0;
    }
    r.steer = approach(r.steer, dir, dt * (dir ? 8 : 12));
    const ratio = r.v / 45;
    const turn = r.steer * car.steer * Math.min(1, r.v / 13) * (brake ? 1.18 : 1);
    const drift = bend * 7.6 * ratio ** 1.82 / car.grip;
    const recovery = rough ? Math.sign(r.x) * (abs(r.x) - ROUGH) * Math.min(4, r.v) : 0;
    r.vx += (turn - drift - recovery - r.vx) * Math.min(1, dt * 10 * car.grip);
    r.x = clamp(r.x + r.vx * dt, -LIMIT, LIMIT);
    if (abs(r.x) === LIMIT && Math.sign(r.vx) === Math.sign(r.x)) r.vx = 0;
    r.d += r.v * dt;
    if (r.rivals.length) driveRivals(r, dt);

    for (const item of r.track.items) {
      const d = item.d + (r.lap - 1) * r.track.length;
      if (d <= oldD || d > r.d || abs(r.x - item.x) > (item.pad ? 2.03 : 1.55)) continue;
      r.collected.add(item);
      if (item.pad) {
        r.boost = Math.max(r.boost, 1.16);
        r.v = Math.min(car.top * 1.41, r.v + 9);
        announce(tr('加速带！', 'Turbo strip!'), .72);
        audio.effect('boost');
      } else {
        r.fish++;
        r.energy = Math.min(100, r.energy + (r.carId === 1 ? 13 : 10));
        audio.effect('fish', r.fish);
      }
    }

    moveDriver(r, dt, lastRank, lastFish);

    // Interpolate crossings within the step, including the final ghost point.
    const crossing = d => (r.elapsed - dt + dt * (d - oldD) / (r.d - oldD)) * 1000;
    if (prefs.trial) {
      const sampleD = r.samples.length * 6;
      if (sampleD <= r.d && sampleD <= r.total) {
        const x = lerp(oldX, r.x, (sampleD - oldD) / (r.d - oldD));
        r.samples.push([round(crossing(sampleD)), round(x * 100)]);
      }
    }
    if (r.d >= r.lap * r.track.length) {
      const ms = round(crossing(r.lap * r.track.length));
      r.lapTimes.push(ms - r.lapTimes.reduce((a, b) => a + b, 0));
      if (r.lap === laps()) {
        r.done = true;
        r.d = r.total;
        r.elapsed = ms / 1000;
        r.rank = 1 + r.rivals.filter(ai => ai.finishMs < ms).length;
        return;
      }
      r.lap++;
      r.collected.clear();
      announce(tr('第 ' + r.lap + ' 圈', 'Lap ' + r.lap) + '  ·  ' + shortTime(r.lapTimes.at(-1)), 2);
      audio.effect('lap');
    }
  }

  // Race artwork. Bake repeatable scenery into local transparent canvases.
  const opponentCars = cars.concat([
    { paint: ['#fff185','#ffb51e','#ed680e','#a23d23'], trim: '#fff8de', number: '12' },
    { paint: ['#ffc1dc','#ff6aa8','#cf3571','#801950'], trim: '#fff2c2', number: '56' },
    { paint: ['#81e1ff','#2597ff','#1051ab','#1b3270'], trim: '#caffff', number: '31' }
  ]);
  const props = new Map();
  let panorama;
  let roadView;

  function bitmap(w, h, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext('2d');
    c.lineJoin = c.lineCap = 'round';
    draw(c, w, h);
    return canvas;
  }

  function backOfHead(c, coat, car, flex) {
    const { sides, fur, tabby, accent, phones, hat } = coat;
    // Front-left maps to rear-right. Only the outer silhouette and broad
    // markings are knowable. No facial pixels are projected onto the back.
    if (!hat) {
      for (const sign of [-1, 1]) {
        const ear = sides[sign < 0 ? 1 : 0];
        at(c, sign * ear.x, -29, 1, () => {
          c.scale(sign, 1);
          const h = ear.height, radius = ear.roundness;
          const p = new Path2D();
          p.moveTo(-38, -7);
          p.quadraticCurveTo(-radius, -h, 8, -h);
          p.quadraticCurveTo(28, -h, 26, 21);
          p.lineTo(-38, 12);
          p.closePath();
          paint(c, p, ear.ear, ink, 5);
          c.clip(p);
          oval(c, 18, -h + 1, 24, 12, '#ffffff29');
          shape(c, 'M5 10Q21-2 18-25L31 17Z', '#111c4038');
        }, flex + sign * .046);
      }
    }
    const head = 'M-82-26Q-77-59-25-59Q19-64 55-52Q84-46 88-6Q104 57 37 63Q-40 72-74 46Q-99 29-82-26Z';
    shape(c, head, fur, ink, 5);
    c.save();
    c.clip(pathCache.get(head));
    for (const sign of [-1, 1]) {
      const ear = sides[sign < 0 ? 1 : 0];
      c.save();
      c.scale(sign, 1);
      if (ear.marked) {
        shape(c, 'M24-69Q8-32 36-7T87 12L98-65Z', ear.patch);
      }
      if (tabby) {
        shape(c, 'M5-66Q7-29 16-24L29-63ZM55-70Q37-41 40-26L76-53ZM96 1L57 18L94 14ZM94 23L61 32L83 35Z', '#81391885');
      }
      c.restore();
    }
    shape(c, head, grad(c, -61, 66, '#ffffff38', '#ffffff00', '#10193608', '#10193866'));
    shape(c, 'M-45-49Q-19-58 6-54Q-30-49-45-43Z', '#ffffff4d');
    c.restore();
    // A paw clasp in the pet's colours, above the kart's own number plate.
    shape(c, 'M-89-17Q-2 2 88-16L90 7Q0 26-92 8Z', '#263655', ink, 4);
    shape(c, 'M-88-12Q0 7 88-11L89-4Q0 16-89-5Z', car.paint[1]);
    box(c, -22, -13, 44, 34, 10, accent, ink, 4);
    paw(c, 0, 5, .94, ink);
    if (hat) {
      shape(c, 'M-78-41Q-18-131 33-89L83-62Q26-76 59-36Z', '#ed3b4b', ink, 4);
      shape(c, 'M-87-50Q-20-72 74-50L80-26Q-5-44-83-25Z', '#fff9ec', ink, 4);
      oval(c, 81, -57, 16, 16, white, ink, 4);
    }
    if (phones) {
      shape(c, 'M-89-7C-100-108 97-108 91-6', null, ink, 16);
      shape(c, 'M-89-7C-100-108 97-108 91-6', null, '#6e84a4', 6);
      for (const sign of [-1, 1]) {
        box(c, sign * 88 - 15, -27, 30, 55, 13, '#344363', ink, 4);
        line(c, accent, 5, sign * 94, -12, sign * 94, 12);
      }
    }
  }

  function rearDriver(c, car, catId, driver, pose) {
    const { lean = 0, body = 0, lift = 0, ear = 0, flutter = 0, tilt = 0 } = pose;
    // Seat surround, suit and shoulder belts in front of the rear wheels.
    shape(c, 'M-91-78L-73-128Q-72-141-54-141H54Q72-141 73-128L91-78Z', '#34486a', ink, 5);
    at(c, body * 8, -106, 1, () => {
      shape(c, 'M-65 17Q-76-41 0-41Q76-41 65 17Z', car.paint[2], ink, 4);
      for (const sign of [-1, 1]) {
        line(c, car.trim, 9, 49 * sign, -22, 32 * sign, 11);
      }
    }, body * .06);
    at(c, lean * 13, -163 + lift, .83, () => {
      if (driver) backOfHead(c, driver.coat, car, ear);
      else catHead(c, catId === petSlot ? 1 : catId, false, true);
    }, -tilt);
    at(c, body * 9, -113 + lift * .26, 1, () => {
      shape(c, 'M-56-15Q0 4 56-15L54 3Q0 18-55 3Z', '#ed3042', ink, 4);
      shape(c, 'M-45-9Q-5 1 38-6Q-4 5-45-5Z', '#ff9d4b');
      at(c, -46, 0, 1, () => {
        shape(c, 'M10 6Q-16 17-38 6T-100 3L-81-10L-99-19Q-66-29-34-11Q-14-2 7-9Z', '#ff4941', ink, 4);
        shape(c, 'M-90-17Q-60-23-30-6Q-62-15-90-17Z', '#ffb048');
      }, flutter);
      oval(c, -48, -2, 10, 9, '#ff663e', ink, 3);
    }, body * .06);
  }

  function rearKart(c, carId, catId, brake, driver, pose = {}) {
    const car = opponentCars[carId];
    const [shine, main, mid, dark] = car.paint;
    // Rear tyres, tread and rear axle.
    oval(c, 0, -4, 139, 14, '#0c12396e');
    box(c, -95, -44, 190, 34, 10, '#131b33');
    for (const side of [-1, 1]) {
      at(c, side * 102, -38, 1, () => {
        box(c, -30, -46, 60, 83, 13, grad(c, -46, 38, '#394965', '#13223e', '#0b162e'), '#0a162c', 4);
        for (let k = 0; k < 4; k++) shapeTread(k);
        function shapeTread(k) {
          line(c, '#48526a', 3, -25, -31 + k * 16, -11, -24 + k * 16);
          line(c, '#48526a', 3, 25, -31 + k * 16, 11, -24 + k * 16);
        }
        line(c, '#090f27', 4, 0, -43, 0, 29);
      });
    }
    shape(c, 'M-109-70L-76-115Q0-146 76-115L109-70Z', mid, ink, 5);
    rearDriver(c, car, catId, driver, pose);

    const shell = 'M-110-66Q-91-95-48-99H48Q91-95 110-66L95-20Q0-4-95-20Z';
    shape(c, shell, grad(c, -94, -19, shine, main, mid, dark), ink, 5);
    shape(c, 'M-25-98H-6V-20H-32ZM25-98H6V-20H32Z', car.trim);
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      shape(c, 'M80-63Q93-111 135-81L135-64Q116-80 80-63Z', main, ink, 4);
      shape(c, 'M88-69Q106-93 132-76Q113-88 88-69Z', shine);
      line(c, ink, 10, 66, -87, 60, -66);
      if (brake) oval(c, 68, -55, 39, 20, '#ff610a9c');
      box(c, 34, -66, 61, 21, 9, '#681738', ink, 4);
      box(c, 39, -63, 51, 13, 6, brake ? '#fffab1' : '#ff493d');
      line(c, brake ? white : '#ffac69', 4, 43, -59, 86, -59);
      oval(c, 62, -24, 19, 12, '#647394', ink, 4);
      oval(c, 62, -23, 13, 8, '#101b33');
      c.restore();
    }
    box(c, -29, -57, 58, 36, 7, '#fff4dd', ink, 4);
    badge(c, car.number, 0, -36, 26, ink);
    if (carId === 1) {
      shape(c, 'M-103-92Q0-111 103-92L98-77Q0-88-98-77Z', main, ink, 5);
    } else {
      box(c, -109, -98, 218, 21, 5, main, ink, 5);
      line(c, shine, 3, -103, -94, 103, -94);
      for (const side of [-1, 1]) {
        box(c, side * 104 - 7, -105, 14, 35, 5, mid, ink, 4);
      }
    }

    paw(c, 0, -86, .66, car.trim);
  }

  function exhaust(c, t, scale) {
    for (const side of [-1, 1]) {
      at(c, 62 * side, -23, scale, () => {
        polygon(c, '#1ed2ffad', -17, 0, 16, 0, 23, 34, 11, 28, 0, 58 + sin(t * 30) * 14, -18, 22);
        polygon(c, '#ecffff', -9, -2, 10, -2, 10, 18, 0, 34 + cos(t * 36) * 7, -11, 12);
      }, -side * .19);
    }
  }

  function fishToken(c) {
    oval(c, 0, 0, 44, 44, '#ffa925', '#753e29', 5);
    oval(c, 0, -2, 40, 39, grad(c, -37, 36, '#fff694', '#ffce2a', '#ff9813'), '#fff9be', 4);
    shape(c, 'M-14 0Q4-24 27 0Q4 24-14 0L-27 12V-13Z', '#fffbc9', '#984b17', 3.6);
    oval(c, 13, -2, 3, 3, '#743c27');
    star(c, -20, -27, 10);
  }

  function arch(c, id) {
    const accent = id === 2 ? '#66eeff' : yellow;
    for (const x of [-360, 360]) {
      box(c, x - 18, -324, 36, 330, 6, white, ink, 8);
      box(c, x - 31, -60, 62, 68, 6, '#f04c44', ink, 7);
      checks(c, x - 17, -255, 2, 8, 17, ink, white);
    }
    box(c, -406, -379, 812, 118, 15, ink, '#0a1c3d', 6);
    checks(c, -385, -356, 6, 4, 18, '#1a3453', white);
    checks(c, 277, -356, 6, 4, 18, '#1a3453', white);
    box(c, -250, -367, 500, 91, 14, accent, ink, 5);
    badge(c, 'MEOW RACERS', 0, -316, 52, ink, ink, 1.5);
    for (let i = -2; i <= 2; i++) oval(c, i * 42, -260, 14, 14, '#58efac', ink, 6);
  }

  function prepareArtwork(id) {
    props.clear();
    panorama = bitmap(2000, 700, c => {
      c.scale(2, 2);
      landscape(c, id);
    });
    function prop(key, w, h, draw) {
      props.set(key, bitmap(w * 2, h * 2, c => {
        c.scale(2, 2);
        c.translate(w / 2, h - 3);
        draw(c);
      }));
    }
    prop('tree', 300, 282, c => {
      if (id === 0) palm(c, -30, 0, 1.01);
      if (id === 1) sakura(c, 0, 0, 1.24);
      if (id === 2) {
        line(c, '#23204c', 13, 0, 0, 0, -235, -75, -270);
        line(c, '#79f9ff', 6, 0, 0, 0, -235, -75, -270);
        box(c, -47, -206, 94, 92, 18, '#372470', '#ff599f', 6);
        paw(c, 0, -155, 2.2, '#ffffa0');
      }
    });
    prop('landmark', 332, 393, c => {
      if (id === 1) pagoda(c, 0, 0, 1.72);
      if (id === 2) {
        building(c, -105, 0, 210, 345, 7, false);
        box(c, -74, -279, 148, 96, 18, '#681d91', '#56ffff', 6);
        badge(c, 'GO!', 0, -223, 55, '#ffdc4e');
      }
    });
    prop('flag', 142, 252, c => {
      line(c, ink, 8, -31, 0, -31, -245);
      shape(c, 'M-28-238H59L40-82H-28Z', id === 2 ? '#cc46e8' : '#fc5040', ink, 4);
      paw(c, 6, -185, 1.85, white);
      checks(c, -28, -137, 5, 3, 14, ink, white);
    });
    prop('turn', 160, 141, c => {
      line(c, ink, 11, 0, 0, 0, -62);
      box(c, -73, -131, 146, 88, 8, id === 2 ? '#81f2ff' : yellow, ink, 6);
      for (let i = -1; i <= 1; i++) line(c, ink, 13, 37 * i - 10, -111, 37 * i + 11, -87, 37 * i - 10, -63);
    });
    prop('arch', 830, 402, c => arch(c, id));
    prop('coin', 106, 108, c => at(c, 0, -50, 1, () => fishToken(c)));
    const drivers = [...race.rivals, race.ghost].filter(Boolean);
    for (const ai of drivers) {
      prop('kart' + ai.car + ai.cat, 302, 257, c => {
        at(c, 0, -12, 1, () => rearKart(c, ai.car, ai.cat, false));
      });
    }
  }

  function makeProjection(r, w, h) {
    const origin = position(r.track, r.d);
    const rightX = -sin(origin.angle);
    const rightY = cos(origin.angle);
    const horizon = h * .354;
    const focal = Math.min(Math.max(w * .72, Math.min(w * .91, h * .98)), h * 1.12);
    const depth = 10;
    const eye = (.784 * h - horizon) * depth;
    const cameraX = r.x * .85;
    // Longitudinal distance is the depth axis. This keeps the downhill
    // sightline continuous even around tight hairpins on the city course.
    function project(delta) {
      const p = position(r.track, r.d + delta);
      const side = (p.x - origin.x) * rightX + (p.y - origin.y) * rightY;
      const zoom = focal / (depth + delta);
      return {
        x: w / 2 + (side * .94 - cameraX) * zoom,
        y: horizon + eye / (depth + delta),
        z: zoom
      };
    }
    return { project, horizon, heading: origin.angle };
  }

  function strip(c, near, far, left, right, color) {
    polygon(c, color,
      near.x + near.z * left, near.y + .6,
      near.x + near.z * right, near.y + .6,
      far.x + far.z * right, far.y - .35,
      far.x + far.z * left, far.y - .35);
  }

  function rail(c, a, b, side, id, n) {
    const x = a.x + a.z * 8.4 * side;
    const x2 = b.x + b.z * 8.4 * side;
    const color = id === 2 ? '#44327b' : '#5a6e91';
    line(c, color, Math.max(1, .12 * a.z), x, a.y, x, a.y - .82 * a.z);
    polygon(c, color, x, a.y - .26 * a.z, x2, b.y - .26 * b.z,
      x2, b.y - .78 * b.z, x, a.y - .78 * a.z);
    const stripe = id === 2 ? (n % 4 ? '#74ebff' : '#ff5eb7') : (n % 5 ? '#faf7ed' : '#ff604d');
    polygon(c, stripe, x, a.y - .54 * a.z, x2, b.y - .54 * b.z,
      x2, b.y - .8 * b.z, x, a.y - .8 * a.z);
  }

  function roadSurface(c, r, project, w, h, horizon, objects) {
    const t = r.track;
    const id = prefs.track;
    c.fillStyle = t.grass[1];
    c.fillRect(0, horizon, w, h - horizon);
    const from = floor(r.d / 3);
    const bands = [];
    let far = project((from + 62) * 3 - r.d);
    for (let i = 61; i >= -2; i--) {
      const d = (from + i) * 3;
      const delta = d - r.d;
      const p = project(delta);
      const n = wrap(from + i, t.length / 3);
      const phase = floor(n / 2) % 2;
      if (far.y > h + 2) break;
      c.fillStyle = t.grass[phase];
      c.fillRect(0, far.y - .5, w, p.y - far.y + 1.1);
      bands.push({ p, far, phase, n, d, delta });
      far = p;
    }
    for (const { p, far, phase, n, d, delta } of bands) {
      strip(c, p, far, -7.46, 7.46, id === 2 ? '#6e5da3' : '#d5b58e');
      strip(c, p, far, -ROAD_HALF, ROAD_HALF, t.road[phase]);
      for (const sign of [-1, 1]) {
        strip(c, p, far, 6.42 * sign, 7.19 * sign, n % 2 ? t.kerb : white);
        strip(c, p, far, 6.20 * sign, 6.42 * sign, t.edge);
        strip(c, p, far, 5.71 * sign, 6.13 * sign, '#18284928');
        if (n % 4 < 2) strip(c, p, far, 2.08 * sign, 2.22 * sign, '#f7fbffcc');
        if (delta < 63) {
          strip(c, p, far, 3.33 * sign, 3.93 * sign, '#14214412');
          strip(c, p, far, .71 * sign, 1.24 * sign, '#1421440d');
        }
        rail(c, p, far, sign, id, n);
      }
      if (n % 4 === 0 && delta > -3 && delta < 146) {
        const turn = t.points[wrap(d + 9, t.length)].bend;
        const outside = -Math.sign(turn);
        for (const side of [-1, 1]) {
          const k = n / 4 + side;
          if (abs(turn) > .42 && side === outside) {
            objects.push({ delta, key: 'turn', x: side * 8.26, width: 3.06, flip: turn < 0 });
          } else if (k % 3 === 0) {
            objects.push({ delta, key: 'flag', x: side * 8.8, width: 2.8 });
          }
          if (k % 2 === 0 && (id !== 0 || k % 6 !== 0) || n === 4) {
            objects.push({ delta, key: 'tree', x: side * (11.9 + 2 * sin(n * side)), width: 10.5, flip: side > 0 });
          }
        }
      }
      if (id > 0 && n % 70 === 29) {
        objects.push({ delta, key: 'landmark', x: sin(n) < 0 ? 19 : -19, width: 18 });
      }
    }
    const stripeD = relativeDistance(0, r.d, t.length);
    if (stripeD > -3 && stripeD < 130) {
      for (let row = 0; row < 3; row++) {
        const a = project(stripeD + row * .76);
        const b = project(stripeD + (row + 1) * .76);
        for (let col = 0; col < 16; col++) {
          strip(c, a, b, (col - 8) * .78, (col - 7) * .78, (row + col) % 2 ? ink : white);
        }
      }
    }
    if (r.d < 19 && !prefs.trial) {
      for (const d of [0, 7, 14]) {
        if (d - r.d < -4) continue;
        for (const x of [-2.35, 2.35]) {
          const near = project(d - r.d + .3);
          const far = project(d - r.d + 2);
          strip(c, near, far, x - 1.63, x - 1.51, white);
          strip(c, near, far, x + 1.51, x + 1.63, white);
          strip(c, project(d - r.d + 1.7), far, x - 1.63, x + 1.63, white);
        }
      }
    }
    if (r.d < 27) objects.push({ delta: 21 - r.d, key: 'arch', x: 0, width: 17.2 });
    if (stripeD > -5 && stripeD < 138 && r.d > 140) {
      objects.push({ delta: stripeD, key: 'arch', x: 0, width: 17.2 });
    }
    for (const item of t.items) {
      const delta = relativeDistance(item.d, r.d, t.length);
      if (delta > 124 || delta < -4 || delta + r.d > r.total) continue;
      if (item.pad) drawPad(c, project, item.x, delta);
      else if (delta > 0 || !r.collected.has(item)) {
        objects.push({ delta, key: 'coin', x: item.x, width: 1.22, lift: .69 + .13 * sin(r.elapsed * 5 + item.d) });
      }
    }
  }

  function drawPad(c, project, x, d) {
    const a = project(d - 1.9);
    const b = project(d + 4.4);
    strip(c, a, b, x - 1.9, x + 1.9, '#0954cd');
    strip(c, a, b, x - 1.68, x + 1.68, '#15cafa');
    for (let i = 0; i < 3; i++) {
      const near = project(d - 1.66 + i * 1.93);
      const mid = project(d - .95 + i * 1.93);
      const tip = project(d + i * 1.93);
      const cut = project(d - .6 + i * 1.93);
      polygon(c, '#efffff', near.x + (x - 1.56) * near.z, near.y,
        mid.x + (x - 1.56) * mid.z, mid.y, tip.x + x * tip.z, tip.y,
        mid.x + (x + 1.56) * mid.z, mid.y, near.x + (x + 1.56) * near.z, near.y,
        cut.x + x * cut.z, cut.y);
    }
  }

  function drawObject(c, obj, project, w, h) {
    const p = project(obj.delta);
    const img = props.get(obj.key);
    const width = obj.width * p.z;
    const height = width * img.height / img.width;
    const x = p.x + obj.x * p.z;
    const y = p.y - (obj.lift || 0) * p.z;
    if (x < -width * .55 || x > w + width * .55 || y - height > h || width < 1) return;
    c.save();
    c.globalAlpha = (obj.ghost ? .4 : 1) * clamp((151 - obj.delta) / 60, 0, 1);
    if (obj.kart) c.globalAlpha *= clamp(1 + obj.delta / 1.5, 0, 1);
    c.translate(x, y);
    if (obj.flip) c.scale(-1, 1);
    if (obj.key === 'coin') {
      oval(c, 0, p.y - y, width * .41, width * .096, '#19265055');
      if (!reduced.matches) c.scale(.8 + .2 * sin(race.elapsed * 6 + obj.delta * .04), 1);
    }
    c.drawImage(img, -width / 2, -height, width, height);
    if (obj.key === 'arch' && race.countdown > 0) {
      at(c, 0, -3 * width / 830, width / 830, () => {
        for (let i = -2; i <= 2; i++) oval(c, i * 42, -260, 14, 14, '#ff5048', ink, 6);
      });
    }
    if (obj.turbo) at(c, 0, -width * .05, width / 302, () => exhaust(c, race.elapsed, .9));
    c.restore();
  }

  function drawMap(r, ghost) {
    const c = $('map').getContext('2d');
    c.clearRect(0, 0, 360, 240);
    c.lineJoin = c.lineCap = 'round';
    const route = new Path2D();
    for (let i = 0; i < r.track.length; i += 4) {
      const p = r.track.points[i];
      route.lineTo(p.mx, p.my);
    }
    route.closePath();
    paint(c, route, '#11214242', '#0d1f48db', 23);
    paint(c, route, null, '#e6f2ff', 11);
    const start = r.track.points[0];
    checks(c, start.mx - 10, start.my - 14, 3, 4, 7, ink, white);
    function pin(d, radius, color) {
      const p = r.track.points[wrap(floor(d), r.track.length)];
      oval(c, p.mx, p.my, radius, radius, color, ink, 4);
    }
    for (const ai of r.rivals) {
      if (!ai.finished) pin(ai.d, 9, opponentCars[ai.car].paint[1]);
    }
    if (ghost) pin(ghost.d, 11, '#53f6ff');
    pin(r.d, 16, yellow);
    const p = r.track.points[wrap(floor(r.d), r.track.length)];
    at(c, p.mx, p.my, 1, () => polygon(c, ink, 11, 0, -7, -9, -4, 0, -7, 9), p.angle);
  }

  function speedLines(c, w, h, r) {
    for (let k = 0; k < 28; k++) {
      const angle = k * TAU / 28;
      const t = wrap(k * .423 + r.elapsed * 1.9, 1);
      const x = cos(angle) * w, y = sin(angle) * h;
      const start = .31 + t * .34;
      line(c, '#fff8bd70', 2 + t * 2, w / 2 + x * start, h * .44 + y * start,
        w / 2 + x * (start + .16), h * .44 + y * (start + .16));
    }
  }

  // A separate, switchable on-board shot keeps the actual pet's face visible.
  // It uses the two cached poses, never a stream of host captures.
  const cam = $('cam');
  const lens = new Path2D('M31 7H293Q322 7 316 36L298 137Q294 155 270 155H54Q30 155 26 137L8 36Q2 7 31 7Z');
  function paintCamera(r, pose) {
    const visible = prefs.camera && !r.done && !r.countdown && r.elapsed >= GO_TIME;
    if (cam.hidden === visible) cam.hidden = !visible;
    if (!visible) return;
    const c = cam.getContext('2d');
    const { lean = 0, lift = 0 } = pose;
    const m = r.motion, t = r.elapsed;
    const flash = r.bump > .45 ? '#ff7145' : r.boost > 0 ? '#42eaff' : r.car.paint[1];
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, 324, 162);
    c.lineJoin = c.lineCap = 'round';
    c.save();
    c.clip(lens);
    c.fillStyle = grad(c, 0, 155, r.track.sky[0], r.track.sky[1], r.track.sky[2]);
    c.fillRect(0, 0, 324, 162);
    const speed = reduced.matches ? 0 : r.d;
    for (let i = 0; i < 9; i++) {
      const x = wrap(i * 53 - speed * 1.6, 394) - 32;
      const y = 47 + (i * 23) % 53;
      line(c, '#ffffff93', 4, x + 5, y, x + 34, y);
    }
    polygon(c, '#243855', 0, 101, 324, 101, 324, 160, 0, 160);
    for (const sign of [-1, 1]) {
      const x = 162 + 121 * sign;
      line(c, ink, 21, x + sign * 12, 0, x - sign * 28, 151);
      line(c, flash, 9, x + sign * 12, 0, x - sign * 28, 151);
    }
    // The cab camera faces the driver, so left/right motion reverses.
    at(c, 162, 13, .755, () => {
      c.translate(-250, 0);
      cockpit(c, r.car, r.catId, r.driver, { ...pose, lean: -lean, lift: lift * 1.7 });
    });
    if (r.boost > 0 && !reduced.matches) {
      for (const sign of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          const x = sign * (82 + wrap(j * 31 + t * 123, 77));
          const y = 19 + j * 31;
          line(c, '#efffffaf', 3, 162 + x, y, 162 + x * 1.36, y * 1.24 - 17);
        }
      }
    }
    if (!reduced.matches) {
      const pop = (t - m.fishAt) / .64;
      if (pop < 1) {
        const k = Math.min(1, 2 * (1 - pop));
        at(c, 67, 122 - 61 * pop, .52 * k, () => fishToken(c));
        star(c, 42, 69, 12 * k);
      }
      if (pose.joy || t - m.bumpAt < .28) {
        star(c, 254, 55 + 6 * sin(t * 17), 19, yellow);
        star(c, 271, 24, 9);
      }
    }
    c.restore();
    paint(c, lens, null, ink, 12);
    paint(c, lens, null, white, 3);
    shape(c, 'M246 118H304L299 140Q294 159 273 159H228Z', yellow, ink, 5);
    badge(c, r.car.number, 268, 141, 32, ink);
  }

  // The grid and victory cameras look back along the straight. They share
  // the actual course artwork and kart geometry with the race and garage.
  function straight(c, w, h, track, movement) {
    const horizon = h * .43;
    const span = Math.max(w, h * 1.37);
    c.drawImage(panorama, (w - span) / 2, 0, span, horizon * 350 / 282);
    c.fillStyle = grad(c, horizon, h, ...track.road, '#293859');
    c.fillRect(0, horizon, w, h - horizon);
    for (const side of [-1, 1]) {
      c.save();
      c.translate(w / 2, horizon);
      c.scale(side, 1);
      const end = h - horizon;
      const shoulder = .12 * w;
      const edge = .94 * w;
      polygon(c, track.grass[0], shoulder, 0, w, 0, w, end, edge, end);
      polygon(c, white, shoulder - 3, 0, shoulder + 3, 0, edge, end, edge - .04 * w, end);
      for (let i = 0; i < 18; i++) {
        const start = wrap(i - movement, 18);
        const a = (start / 18) ** 2.5, b = ((start + 1.02) / 18) ** 2.5;
        const ax = lerp(shoulder, edge, a), bx = lerp(shoulder, edge, b);
        polygon(c, i % 2 ? white : track.kerb, ax, end * a, bx, end * b,
          bx + 3 + w * b * .094, end * b, ax + 3 + w * a * .094, end * a);
        if (i % 3 === 1) {
          polygon(c, '#ffffffb0', .54 * ax, end * a, .54 * bx, end * b,
            .54 * bx + 1 + 14 * b, end * b, .54 * ax + 1 + 14 * a, end * a);
        }
      }
      // Passing scenery recedes towards the vanishing point as the car rolls.
      const tree = props.get('tree');
      for (let j = 0; j < 7; j++) {
        const q = .08 + ((j + wrap(1 - movement * .12, 1)) / 7) ** 2;
        const height = q * h * .78;
        const width = height * tree.width / tree.height;
        c.drawImage(tree, w * (.145 + q * .54) - width / 2, .15 * h * q - height, width, height);
      }
      polygon(c, ink, .14 * w, -2, .58 * w, -h * .038, .58 * w, h * .124, .14 * w, 4);
      for (let i = 0; i < 12; i++) {
        const x = .14 * w + i * w * .035;
        polygon(c, i % 2 ? track.kerb : white, x, 1, x + .036 * w, 1, x + w * .036,
          (i + 1) * h * .008 + 2, x, i * h * .008 + 2);
      }
      c.restore();
    }
    const marker = h * (.75 - .3 * Math.min(1, movement / 8));
    const size = (marker - horizon) * .16;
    const depth = (marker - horizon) / (h - horizon);
    const spanAt = i => w * (.12 + .78 * depth * (1 + i * .16));
    const cols = Math.max(10, 2 * round(spanAt(0) / size));
    for (let row = 0; row < 2; row++) {
      const far = spanAt(row), near = spanAt(row + 1);
      const y = marker + size * row;
      for (let j = 0; j < cols; j++) {
        const a = 2 * j / cols - 1, b = a + 2 / cols;
        polygon(c, (j + row) % 2 ? '#172c49' : '#f0f7ff',
          w / 2 + a * far, y, w / 2 + b * far + .6, y,
          w / 2 + b * near + .6, y + size + .6, w / 2 + a * near, y + size + .6);
      }
    }
  }

  function confetti(c, w, h, t) {
    const colors = ['#ffda2e', '#ff5877', '#fffdfa', '#5ef9eb', '#ae77ff'];
    for (let i = 0; i < 78; i++) {
      const x = w * wrap(i * .618 + .06 * sin(t * 3 + i * 13), 1);
      const y = h * (-.46 + wrap(.387 * i, 1) + (.48 + .14 * sin(i)) * t);
      if (y > h || y < -12) continue;
      if (abs(x - w * .5) < w * .19 && y < h * .6) continue;
      const color = colors[i % colors.length];
      if (i % 6 === 1) star(c, x, y, 6 + 4 * sin(i + t * 7), color);
      else at(c, x, y, Math.min(w / 580, 1), () => {
        c.fillStyle = color;
        c.fillRect(-3, -6, 6, 13 * cos(i + t * 8));
      }, i + t * 3);
    }
  }

  function closeUp(r, age, finish) {
    const { c, w, h } = roadView;
    const ease = 1 - (1 - clamp(age / 1.35, 0, 1)) ** 3;
    const motion = finish ? ease * 8 : 0;
    straight(c, w, h, r.track, motion);
    const angle = sin(age * 3.2);
    const pose = finish ? {
      spin: motion * 1.65, turn: -.22 * (1 - ease),
      bounce: 8 * sin(age * 16) * (1 - ease), tilt: -.075 * sin(age * 4.7),
      lift: -6 * sin(ease * Math.PI) + angle * 2, flutter: .09 * sin(age * 18)
    } : {
      bounce: 1.6 * sin(age * 32), turn: .15 * sin(age * 4.5),
      lift: 2 * angle + 3.3 * ease, tilt: .033 * angle,
      flutter: .068 * sin(age * 12), lean: .25 * angle
    };
    const base = Math.min(w / 508, h / 565);
    const k = base * (finish ? .68 + ease * .36 : 1.085 - .13 * ease);
    const x = w * (.5 + (finish ? .09 : .035) * (1 - ease));
    const y = h * (finish ? .785 : .799);
    at(c, x - 240 * k, y - 315 * k, k, () => {
      showcase(c, r.carId, r.catId, finish && age > .38 && age < 1.23, r.driver, pose);
    });
    if (finish) {
      const win = r.rank === 1 && !prefs.trial;
      const text = win ? tr('冠军！', 'WINNER!') : r.result.best ? tr('个人最佳', 'BEST TIME') : tr('冲线！', 'FINISH!');
      const scale = Math.min(w / 540, h / 620) * (.84 + .16 * ease);
      at(c, w / 2, h * .139, scale, () => {
        checks(c, -232, -11, 4, 2, 17, ink, white);
        checks(c, 164, -11, 4, 2, 17, ink, white);
        badge(c, text, 0, 10, 53, ink, ink, 13);
        badge(c, text, 0, 4, 53, yellow, ink, 10);
      }, -.04);
      confetti(c, w, h, age);
    } else {
      const k = Math.min(w / 490, h / 610);
      for (const side of [-1, 1]) {
        at(c, w / 2, h * .154, k, () => {
          c.scale(side, 1);
          box(c, 53, -24, 126, 48, 18, '#19263e', '#edf9ff', 3);
          for (let i = 0; i < 3; i++) {
            const x = 78 + 38 * i, lit = i <= floor(age);
            oval(c, x, 0, 15, 15, lit ? '#ff3846' : '#4d4256', '#09162b', 3);
            oval(c, x - 3, -5, 6, 4, lit ? '#ffc99f' : '#786377');
          }
        });
      }
    }
  }

  function paintRace() {
    const { c, w, h } = roadView;
    const r = race;
    if (r.sceneTime != null) {
      closeUp(r, r.sceneTime, true);
      return;
    }
    const front = prefs.scenes && !reduced.matches ? clamp((r.countdown - 1) / .36, 0, 1) : 0;
    game.classList.toggle('grid-shot', front > .45);
    if (front === 1) {
      cam.hidden = true;
      closeUp(r, 3 - r.countdown, false);
      return;
    }
    const { project, horizon, heading } = makeProjection(r, w, h);
    const panW = Math.max(w * 1.16, horizon * 3.32);
    const panH = horizon * 350 / 291;
    const offset = -wrap(heading * 4 / TAU, 2) * panW;
    for (let tile = 0; tile < 3; tile++) {
      const x = offset + tile * panW;
      if (x > w || x + panW < 0) continue;
      c.save();
      c.translate(x, 0);
      if (tile % 2) { c.translate(panW, 0); c.scale(-1, 1); }
      c.drawImage(panorama, -.5, 0, panW + 1, panH);
      c.restore();
    }
    const objects = [];
    roadSurface(c, r, project, w, h, horizon, objects);
    const haze = c.createLinearGradient(0, horizon, 0, horizon + h * .085);
    haze.addColorStop(0, r.track.fog);
    haze.addColorStop(1, r.track.fog + '00');
    c.fillStyle = haze;
    c.fillRect(0, horizon, w, h * .09);
    const ghost = ghostPosition(r.ghost, r.elapsed * 1000);
    for (const ai of ghost ? [...r.rivals, ghost] : r.rivals) {
      if (ai.finished) continue;
      const delta = relativeDistance(ai.d, r.d, r.track.length);
      if (delta < -1.5 || delta > 125) continue;
      objects.push({
        delta, key: 'kart' + ai.car + ai.cat, x: ai.x, width: 2.95, kart: true, ghost: ai === ghost, turbo: ai.turbo
      });
    }
    const origin = project(0);
    const px = origin.x + r.x * origin.z;
    const py = origin.y;
    const k = origin.z * .0098;
    const pose = driverPose(r);

    objects.sort((a, b) => b.delta - a.delta);
    objects.push({ player: true });
    for (const obj of objects) {
      if (!obj.player) {
        drawObject(c, obj, project, w, h);
        continue;
      }
      at(c, px, py + (pose.bounce || 0) * .65, k, () => {
        rearKart(c, r.carId, r.catId, inputs.brake, r.driver, pose);
        if (r.boost > 0) exhaust(c, r.elapsed, 1);
      }, -(pose.roll || 0) * (r.slide ? .086 : .039));

      if (r.slide > .08 && !reduced.matches) {
        for (let i = 0; i < 12; i++) {
          const t = wrap(r.elapsed * 2.1 + .177 * i, 1);
          const x = px + k * ((i % 2 ? 85 : -85) - r.steer * t * 105);
          const y = py - 7 + k * t * 52;
          oval(c, x, y, k * (9 + t * 21), k * (7 + t * 14), '#ffffff77');
          if (r.slide > .25 && i % 3 === 0) star(c, x, y, 9 * k, '#ffe051');
        }
      }
      if (abs(r.x) > ROUGH && r.v > 6 && !reduced.matches) {
        for (let i = 0; i < 12; i++) {
          const t = wrap(r.elapsed * 2 + .218 * i, 1);
          oval(c, px + (i % 2 ? 1 : -1) * (96 + t * 58) * k,
            py + t * 49 * k, (7 + t * 14) * k, (6 + t * 9) * k, '#ffda9485');
        }
      }
      if (r.bump > .47 && !reduced.matches) {
        for (let i = 0; i < 5; i++) {
          star(c, px + 150 * k * cos(i * 1.25), py - 90 * k + 90 * k * sin(i * 1.25), 13 * k, yellow);
        }
      }
    }
    if (!reduced.matches && r.boost > 0) speedLines(c, w, h, r);
    drawMap(r, ghost);
    paintCamera(r, pose);
    if (front > 0) {
      const x = (1 - front) * (w + .34 * h) - .08 * h;
      c.save();
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(w, 0);
      c.lineTo(w, h);
      c.lineTo(x - .18 * h, h);
      c.clip();
      closeUp(r, 3 - r.countdown, false);
      c.restore();
      line(c, ink, 24, x, 0, x - .18 * h, h);
      line(c, yellow, 13, x, 0, x - .18 * h, h);
    }
  }

  function setText(id, value) {
    const node = $(id);
    const text = String(value);
    if (node.textContent !== text) node.textContent = text;
  }

  function updateHud() {
    const r = race;
    const duringStart = r.countdown > 0;
    const firstMoment = !duringStart && r.elapsed < GO_TIME;
    const waitingForGas = !prefs.auto && r.elapsed > 1 && r.v === 0;
    game.classList.toggle('show-hint', duringStart || waitingForGas);
    const perfect = duringStart && r.countdown <= .39 && !r.launchAttempt;
    $('count').classList.toggle('launch', perfect || (r.launched && firstMoment));
    setText('count', duringStart ? (perfect ? tr('踩！', 'NOW!') : Math.ceil(r.countdown))
      : firstMoment ? (r.launched ? tr('弹射！', 'BOOST!') : 'GO!') : '');
    setText('hint', duringStart ? (prefs.auto
      ? tr('自动油门 · ← → 转向 · ↓ 刹车 · 空格冲刺', 'Auto gas · ← → steer · ↓ brake · Space boost')
      : tr('↑ 油门 · ← → 转向 · ↓ 刹车 · 空格冲刺', '↑ gas · ← → steer · ↓ brake · Space boost'))
      : (waitingForGas ? tr('按住 ↑ 或油门起步', 'Hold ↑ or the gas pedal') : ''));
    if (duringStart && r.countdown <= 1.65) {
      setText('hint', r.launched ? tr('弹射就绪', 'Launch ready') : r.launchAttempt
        ? tr('早了一点，正常起步', 'Too early · normal start')
        : tr('看到「踩！」按空格或点闪电', 'Press Space or tap ⚡ on NOW!'));
    }
    setText('callout', firstMoment ? '' : r.messageUntil > r.elapsed ? r.message
      : r.draft > .8 && !r.boost && r.energy < 100 ? tr('跟车充能', 'Slipstream')
      : abs(r.x) > ROUGH ? tr('驶回赛道', 'Back to the road') : '');
    if (!prefs.trial) setText('place', r.rank);
    setText('field', prefs.trial ? '' : '/6');
    setText('lap', prefs.trial ? tr('计时赛', 'Time trial') : tr('圈数 ', 'Lap ') + r.lap + ' / ' + laps());
    setText('timer', shortTime(r.elapsed * 1000));
    setText('speed', round(r.v * 3.6));
    setText('fish-count', r.fish);
    const samples = r.ghost?.ghost;
    $('delta').hidden = !samples;
    if (samples) {
      const i = Math.min(floor(r.d / 6), samples.length - 2);
      const reference = lerp(samples[i][0], samples[i+1][0], r.d / 6 - i);
      const gap = round((r.elapsed - reference / 1000) * 100) / 100;
      setText('delta', (gap > 0 ? '+' : '') + gap.toFixed(2) + ' s');
      $('delta').classList.toggle('ahead', gap <= 0);
    }
    $('energy-bar').style.width = r.energy + '%';
    $('energy-bar').classList.toggle('ready', r.energy >= 50);
    document.querySelector('[data-control="boost"]').classList.toggle('charged', r.energy >= 50 && r.boost <= 0);
  }

  // Original, locally synthesized arrangements. Pitches are MIDI note
  // numbers. Zero means rest. No audio files, microphones or remote assets.
  const music = [
    {
      zh: '海盐汽水', en: 'Sea Soda', bpm: 126, wave: 'triangle',
      roots: [48, 43, 45, 41, 48, 43, 41, 43],
      lead: [
        76,0,79,81,0,79,76,72, 74,0,71,74,0,79,78,0,
        76,0,72,76,81,0,84,81, 79,77,0,72,0,69,72,74,
        76,79,84,0,0,83,81,79, 74,0,79,0,71,74,76,0,
        77,0,76,72,69,72,77,81, 79,0,74,0,71,74,79,0
      ]
    },
    {
      zh: '花见小调', en: 'Petal Waltz', bpm: 109, wave: 'sine',
      roots: [50, 45, 47, 43, 47, 45, 43, 50],
      lead: [
        78,81,0,78,76,0,74,0, 73,0,69,0,76,78,76,0,
        71,0,74,78,0,81,83,0, 79,0,78,76,74,0,71,0,
        71,74,78,0,81,0,78,0, 76,0,73,0,69,73,76,78,
        79,0,83,81,0,79,78,76, 74,0,0,69,74,0,0,0
      ]
    },
    {
      zh: '午夜电台', en: 'Night FM', bpm: 142, wave: 'square',
      roots: [40, 40, 36, 38, 40, 43, 45, 38],
      lead: [
        64,0,71,76,0,67,0,71, 0,76,0,79,78,0,71,0,
        72,0,67,0,76,0,67,72, 74,69,0,74,0,78,0,69,
        64,0,71,0,79,78,0,76, 67,0,74,0,79,0,83,81,
        81,76,72,0,69,0,76,0, 74,0,69,74,78,0,66,0
      ]
    },
    { zh: '关闭配乐', en: 'Music off' }
  ];

  const audio = (() => {
    let ctx, output, noise, engine, engineGain, beatTimer;
    let step = 0, next = 0;
    const hz = n => 440 * 2 ** ((n - 69) / 12);
    function open() {
      if (prefs.mute) return false;
      try {
        if (!ctx) {
          ctx = new AudioContext();
          noise = ctx.createBuffer(1, floor(ctx.sampleRate * .1), ctx.sampleRate);
          const values = noise.getChannelData(0);
          for (let i = 0; i < values.length; i++) values[i] = Math.random() * 2 - 1;
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        if (!output) {
          output = ctx.createGain();
          output.gain.value = .66;
          output.connect(ctx.destination);
        }
        return true;
      } catch { return false; }
    }

    function note(frequency, duration, volume, type = 'sine', time = ctx.currentTime, end) {
      const voice = type === 'noise' ? ctx.createBufferSource() : ctx.createOscillator();
      if (type === 'noise') voice.buffer = noise;
      else {
        voice.type = type;
        voice.frequency.setValueAtTime(frequency, time);
        if (end) voice.frequency.exponentialRampToValueAtTime(end, time + duration);
      }
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(0, time);
      amp.gain.linearRampToValueAtTime(volume, time + .008);
      amp.gain.exponentialRampToValueAtTime(.0001, time + duration);
      voice.connect(amp).connect(output);
      voice.start(time);
      voice.stop(time + duration + .02);
    }

    function schedule(song) {
      const beat = 30 / song.bpm;
      if (next < ctx.currentTime) next = ctx.currentTime;
      while (next < ctx.currentTime + .12) {
        const i = step % song.lead.length;
        const n = song.lead[i];
        const root = song.roots[floor(i / 8)];
        if (n) {
          note(hz(n), beat * 1.65, song.wave === 'square' ? .042 : .12, song.wave, next);
          note(hz(n), beat * .96, .025, 'sine', next + beat * .75);
        }
        if (i % 2 === 0) {
          note(hz(root + (i % 8 === 6 ? 7 : 0)), beat * 1.75, .145, 'triangle', next);
          note(148, .128, .18, 'sine', next, 43);
        } else {
          note(hz(root + 19), beat * .77, .045, 'triangle', next);
          note(0, .035, .032, 'noise', next);
        }
        if (i % 4 === 2) note(0, .098, .067, 'noise', next);
        next += beat;
        step++;
      }
    }

    function stop() {
      clearInterval(beatTimer);
      if (engine) { engine.stop(); engine = null; }
      if (output) {
        output.gain.setTargetAtTime(0, ctx.currentTime, .012);
        output = null;
      }
    }

    function play(index, racing = false) {
      stop();
      if (!open()) return false;
      if (music[index].lead) {
        next = ctx.currentTime + .025;
        step = 0;
        schedule(music[index]);
        beatTimer = setInterval(() => schedule(music[index]), 70);
      }
      if (racing && prefs.effects) {
        engine = ctx.createOscillator();
        engine.type = 'triangle';
        engineGain = ctx.createGain();
        engineGain.gain.value = .012;
        engine.frequency.value = 40;
        engine.connect(engineGain).connect(output);
        engine.start();
      }
      return true;
    }

    function rev(speed) {
      if (!engine) return;
      const pitch = 46 + speed * 1.05 + (speed % 15) * 2.8;
      engine.frequency.setTargetAtTime(pitch, ctx.currentTime, .046);
      engineGain.gain.setTargetAtTime(speed > 1 ? .048 : .01, ctx.currentTime, .07);
    }

    function effect(kind, n) {
      if (!prefs.effects || !open()) return;
      if (kind === 'tick') note(493, .19, .17, 'triangle');
      if (kind === 'go') note(987, .36, .23, 'triangle');
      if (kind === 'fish') note(hz([84, 88, 91][(n - 1) % 3]), .17, .14, 'sine');
      if (kind === 'boost') note(190, .43, .115, 'triangle', ctx.currentTime, 1290);
      if (kind === 'bump') {
        note(165, .19, .19, 'triangle', ctx.currentTime, 53);
        note(0, .08, .095, 'noise');
      }
      if (kind === 'finish' || kind === 'lap') {
        const notes = kind === 'lap' ? [76, 79, 84] : [72, 76, 79, 84, 88, 91, 96];
        notes.forEach((pitch, i) => note(hz(pitch), .45, .15, 'triangle', ctx.currentTime + .081 * i));
      }
    }
    return { open, stop, play, effect, rev };
  })();

  // Garage and dialogs. Dynamic text is always inserted as text nodes.
  let panelName = '';
  let previewing = -1;
  let toastTimer;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  }
  function label(node, text) {
    node.setAttribute('aria-label', text);
    node.title = text;
  }
  function button(text, className, onClick) {
    const b = el('button', className, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function row(key, value) {
    const line = el('div', 'row');
    line.append(el('span', '', key), el('strong', '', value));
    content.append(line);
  }
  function buttons(...list) {
    const group = el('div', 'buttons');
    group.append(...list);
    content.append(group);
  }
  function pressed(node, on) { node.setAttribute('aria-pressed', String(on)); }
  function options(key, list, onChange, render = value => value) {
    const group = el('div', 'choice-row');
    for (const value of list) {
      const b = button(render(value), 'choice', () => {
        prefs[key] = value;
        for (const other of group.children) pressed(other, other === b);
        onChange?.(value);
        changed();
      });
      pressed(b, prefs[key] === value);
      group.append(b);
    }
    content.append(group);
    return group;
  }
  function toggle(key, text, onChange) {
    const wrapper = el('label', 'toggle', text);
    const input = el('input');
    input.type = 'checkbox';
    input.checked = prefs[key];
    input.addEventListener('change', () => {
      onChange?.(input.checked);
      prefs[key] = input.checked;
      changed();
    });
    wrapper.append(input);
    content.append(wrapper);
  }
  function toast(message) {
    clearTimeout(toastTimer);
    $('toast').hidden = false;
    $('toast').textContent = message;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3200);
  }
  function showSaveStatus() {
    const msg = storageState === 'failed' ? tr('存档暂不可用，本次成绩只保留到关闭窗口。', 'Storage unavailable. Results last until this window closes.')
      : storageState === 'memory' ? tr('当前为独立预览，关闭窗口后成绩会消失。', 'Standalone preview. Results last until you close the window.') : '';
    if (!msg) return;
    if (panel.open) {
      if (!$('save-note')) {
        const note = el('p', 'center', msg);
        note.id = 'save-note';
        content.append(note);
      }
    } else toast(msg);
  }

  function showPanel(kind, title) {
    panelName = kind;
    content.replaceChildren();
    $('panel-title').textContent = title;
    $('close').hidden = kind === 'result';
    if (!panel.open) panel.showModal();
    panel.scrollTop = 0;
  }
  function hidePanel() {
    if (panelName === 'driver' && prefs.car !== initialCar) rollIn = performance.now();
    if (panelName === 'music') {
      audio.stop();
      previewing = -1;
    }
    panelName = '';
    refreshChooser = null;
    panel.close();
    if (!garage.hidden) wakeShowroom();
  }
  function dismiss() {
    if (panelName === 'pause') resume();
    else if (panelName === 'result') returnHome();
    else if (panelName === 'erase') showRecords();
    else hidePanel();
  }

  function raceType(solo, n) {
    return solo ? tr('计时赛', 'Time trial')
      : tr('竞速赛 · ' + n + ' 圈', 'Race · ' + n + (n === 1 ? ' lap' : ' laps'));
  }

  function syncGarage() {
    $('car-name').textContent = nameOf(cars[prefs.car]);
    $('car-type').textContent = tr(...cars[prefs.car].type);
    label($('car'), tr('选择赛车与车手', 'Choose kart and cat') + ' · ' + nameOf(cars[prefs.car]));
    const driver = selectedPet();
    const waiting = prefs.usePet && petState === 'loading';
    const title = driverName(prefs.cat, driver);
    const status = waiting ? tr('桌宠上车中…', 'Loading pet…')
      : prefs.usePet && petState === 'error' ? tr('重试桌宠实拍', 'Retry pet photo')
      : driver ? title + ' · ' + driver.mode : title;
    label($('driver'), tr('更换车手', 'Choose driver') + ' · ' + title);
    $('driver-name').textContent = status;
    $('driver-tag').hidden = !hasCamera;
    label($('driver-tag'), tr('选择车手', 'Choose driver') + ' · ' + status);
    $('start').disabled = waiting;
    $('mode-name').textContent = raceType(prefs.trial, laps());
    $('song-name').textContent = nameOf(music[prefs.song]);
    $('best').textContent = shortTime(records[currentKey()]?.ms);
    $('mute').replaceChildren(icon(prefs.mute ? 'muted' : 'sound'));
    label($('mute'), prefs.mute ? tr('打开声音', 'Unmute') : tr('静音', 'Mute'));
    pressed($('mute'), prefs.mute);
    trackButtons.forEach((b, i) => pressed(b, i === prefs.track));
  }

  function changed(redraw = false) {
    syncGarage();
    if (redraw && !garage.hidden) showroom();
    save();
  }

  function initGarage() {
    document.documentElement.lang = english ? 'en' : 'zh-CN';
    for (const node of document.querySelectorAll('[data-label]')) label(node, tr(...node.dataset.label.split('|')));
    if (english) {
      for (const node of document.querySelectorAll('[data-en]')) node.textContent = node.dataset.en;
    }
    trackButtons.forEach((b, id) => {
      const track = tracks[id];
      const difficulty = tr(['入门', '进阶', '挑战'][id], ['Easy', 'Medium', 'Hard'][id]);
      label(b, nameOf(track) + ' · ' + track.length + ' m · ' + difficulty);
      const check = el('span', 'check');
      check.append(icon('check'));
      const title = el('span', 'track-title', nameOf(track));
      const rating = el('span', 'rating');
      for (let n = 0; n < 3; n++) rating.append(el('i', n > id ? 'empty' : ''));
      title.append(rating);
      b.append(check, title);
      b.onclick = () => {
        prefs.track = id;
        changed(true);
      };
    });
    for (const [id, dir] of [['prev', -1], ['next', 1]]) {
      $(id).onclick = () => {
        rollIn = performance.now();
        prefs.car = wrap(prefs.car + dir, cars.length);
        changed(true);
      };
    }
    $('mute').onclick = () => {
      prefs.mute = !prefs.mute;
      if (prefs.mute) audio.stop();
      else audio.effect('tick');
      changed();
    };
    $('car').onclick = $('driver').onclick = chooseDriver;
    $('driver-tag').onclick = () => {
      if (prefs.usePet && petState === 'error') loadPet();
      else chooseDriver();
    };
    $('music').onclick = chooseMusic;
    $('mode').onclick = configure;
    $('records').onclick = showRecords;
    $('help').onclick = instructions;
    $('start').onclick = start;
    $('pause').onclick = pause;
    $('skip-scene').onclick = showResults;
    $('close').onclick = dismiss;
    panel.addEventListener('cancel', e => {
      e.preventDefault();
      dismiss();
    });
    syncGarage();
    drawGarage();
  }

  let initialCar = 0;
  function chooseDriver() {
    initialCar = prefs.car;
    showPanel('driver', tr('赛车与车手', 'Karts and drivers'));
    const details = el('p', 'center');
    function updateDetails() {
      const car = cars[prefs.car];
      const type = tr(...car.type);
      const extra = [
        tr('起步、过弯和极速均衡', 'Balanced handling'),
        tr('转向更快，每条小鱼多充 3%', 'Quick turns, +3% per fish'),
        tr('直道最快，入弯记得减速', 'Fast on straights, brake early')
      ];
      details.textContent = type + ' · ' + round(car.top * 3.6) + ' km/h · ' + extra[prefs.car];
    }
    function refresh() {
      for (const [i, b] of [...carOptions.children].entries()) {
        const { c, w, h } = surface(b.querySelector('canvas'));
        const k = Math.min(w / 485, h / 333);
        at(c, w / 2 - 242 * k, (h - k * 330) / 2, k, () => showcase(c, i, prefs.cat, false));
      }
      for (const [i, b] of [...catOptions.children].entries()) {
        pressed(b, !selectedPet() && i === prefs.cat);
        const { c, w, h } = surface(b.querySelector('canvas'));
        const k = Math.min(w / 210, h / 170);
        at(c, w / 2, h * .59, k, () => catHead(c, i));
      }
      const waiting = petState === 'loading';
      pressed(petButton, !!selectedPet());
      petButton.disabled = !pet;
      refreshButton.disabled = waiting;
      petName.textContent = pet?.name || petTitle();
      petStatus.textContent = pet ? pet.mode + (selectedPet() ? tr(' · 已上车', ' · Driving') : tr(' · 点此上车', ' · Pick driver'))
        : waiting ? tr('正在实拍…', 'Taking photo…') : hasCamera ? tr('暂时无法实拍', 'Photo unavailable') : tr('需要 KuroCat 客户端', 'Requires KuroCat');
      thumbnail.hidden = !pet;
      placeholder.toggleAttribute('hidden', !!pet);
      if (pet) {
        const { c, w, h } = surface(thumbnail);
        const k = Math.min(w / 242, h / 184);
        c.drawImage(pet.portrait, 0, 0, 504, 360, w / 2 - 126 * k, 0, 252 * k, 180 * k);
      }
      updateDetails();
      showroom();
    }
    const carOptions = options('car', [0, 1, 2], refresh, i => nameOf(cars[i]));
    content.append(details, el('h3', 'pet-heading', tr('选择车手', 'Choose your cat')));
    const petRow = el('div', 'pet-row');
    const petButton = button('', 'choice pet-choice', () => {
      prefs.usePet = true;
      changed();
      refresh();
    });
    const thumbnail = el('canvas');
    const placeholder = icon('paw');
    const petLabel = el('span', 'pet-label');
    const petName = el('b');
    const petStatus = el('small');
    petStatus.setAttribute('aria-live', 'polite');
    petLabel.append(petName, petStatus);
    petButton.append(thumbnail, placeholder, petLabel);
    const refreshButton = button(tr('重新实拍', 'Refresh'), 'link', () => loadPet());
    refreshButton.hidden = !hasCamera;
    petRow.append(petButton, refreshButton);
    const hint = hasCamera
      ? tr('在 KuroCat 中切换内置猫或自定义猫，车库会跟着更新。', 'Switch built-in or custom cats in KuroCat to update this garage.')
      : tr('在 KuroCat 中打开技能，就能让你的内置猫或自定义猫上车。', 'Open the skill in KuroCat to race your own built-in or custom cat.');
    content.append(petRow, el('p', 'pet-hint', hint));
    const catOptions = options('cat', [0, 1, 2, 3], () => {
      prefs.usePet = false;
      refresh();
    }, i => nameOf(cats[i]));
    for (const b of [...carOptions.children, ...catOptions.children]) b.prepend(el('canvas'));
    for (const b of catOptions.children) b.classList.add('driver');
    buttons(button(tr('准备好了', 'Ready'), 'primary', hidePanel));
    content.lastElementChild.classList.add('driver-ready');
    refreshChooser = refresh;
    if (petState === 'idle') loadPet();
    else refresh();
  }

  function configure() {
    showPanel('mode', tr('比赛设置', 'Race setup'));
    const description = el('p');
    function changeMode() {
      description.textContent = prefs.trial
        ? tr('单人跑一圈，挑战自己在这条赛道的最佳时间。', 'One solo lap against your personal best on this track.')
        : tr('和五位猫咪车手同时出发，第一个冲线获胜。', 'Start alongside five cats. Cross the line first to win.');
      lapsTitle.hidden = lapChoices.hidden = prefs.trial;
      ghostOption.hidden = !prefs.trial;
    }
    options('trial', [false, true], changeMode, solo => solo ? tr('计时赛', 'Time trial') : tr('竞速赛', 'Race'));
    const lapsTitle = el('h3', '', tr('比赛圈数', 'Race length'));
    content.append(description, lapsTitle);
    const lapChoices = options('laps', [1, 2, 3], null, n => tr(n + ' 圈', n + (n === 1 ? ' lap' : ' laps')));
    toggle('ghost', tr('显示这条赛道的个人最佳影车', 'Show my best ghost on this track'));
    const ghostOption = content.lastElementChild;
    toggle('auto', tr('自动油门（关闭后按住 ↑ 或 W 加速）', 'Auto gas (hold ↑ or W if off)'));
    toggle('camera', tr('车手镜头 · 比赛时显示猫咪正脸', 'Show the on-board driver camera'));
    toggle('scenes', tr('发车特写与冲线庆祝', 'Start and finish close-ups'));
    if (api?.dock?.set || api?.bubble?.show) {
      toggle('desktop', tr('猫旁比赛进度和冲线气泡', 'Desktop race progress and finish bubble'), on => {
        if (!on) clearDesktop();
      });
    }
    buttons(button(tr('完成', 'Done'), 'primary', hidePanel));
    changeMode();
  }

  function chooseMusic() {
    showPanel('music', tr('比赛配乐', 'Race soundtrack'));
    const picks = [], play = [];
    const note = el('p');
    function update() {
      picks.forEach((b, i) => {
        pressed(b, i === prefs.song);
        b.lastElementChild.style.visibility = i === prefs.song ? 'visible' : 'hidden';
      });
      play.forEach((b, i) => {
        const active = i === previewing;
        b.replaceChildren(icon(active ? 'pause' : 'play'));
        pressed(b, active);
        label(b, (active ? tr('停止试听', 'Stop') : tr('试听', 'Preview')) + ' · ' + nameOf(music[i]));
      });
      note.textContent = prefs.mute ? tr('当前已静音。试听会打开声音。', 'Muted. Previewing turns sound on.') : '';
    }
    music.forEach((song, i) => {
      const line = el('div', 'tune');
      const pick = button('', 'choose', () => {
        prefs.song = i;
        if (previewing !== i) {
          audio.stop();
          previewing = -1;
        }
        changed();
        update();
      });
      pick.append(icon(song.lead ? 'music' : 'muted'), el('span', '', nameOf(song)), icon('check'));
      if (song.lead) pick.insertBefore(el('small', '', song.bpm + ' bpm'), pick.lastChild);
      picks.push(pick);
      line.append(pick);
      if (song.lead) {
        const listen = button('', 'round', () => {
          if (previewing === i) {
            previewing = -1;
            audio.stop();
          } else {
            prefs.mute = false;
            changed();
            previewing = audio.play(i) ? i : -1;
          }
          update();
          if (!window.AudioContext) note.textContent = tr('当前环境不支持音频。', 'Audio is unavailable here.');
        });
        play.push(listen);
        line.append(listen);
      }
      content.append(line);
    });
    toggle('effects', tr('引擎与比赛音效', 'Engine and race effects'));
    content.append(note);
    buttons(button(tr('完成', 'Done'), 'primary', hidePanel));
    update();
  }

  function instructions() {
    showPanel('help', tr('驾驶指南', 'How to race'));
    content.append(el('p', '', tr('在 KuroCat 中切换内置或自定义猫咪，车库会自动更新。点猫咪或车名可重新实拍、换车手和赛车。发车后，换猫会在下一场生效。',
      'Switch built-in or custom cats in KuroCat. Tap the cat or kart name to refresh the photo, pick a driver or change karts. Mid-race switches apply to the next run.')));
    row(tr('开关车手镜头', 'Driver camera'), 'V');
    content.append(el('p', '', tr('倒计时出现「踩！」时点闪电或按空格弹射。跟在前车后面可持续充能。完成比赛后，在战绩的手账里查看印章。',
      'Tap boost or press Space on NOW! for a fast launch. Draft behind a rival to charge. Finish to collect stamps in Records.')));
    row(tr('左右转向', 'Steer'), '← →  /  A D');
    row(tr('手动油门 / 刹车', 'Gas / Brake'), '↑ ↓  /  W S');
    row(tr('冲刺 / 暂停', 'Boost / Pause'), tr('空格 / Esc 或 P', 'Space / Esc or P'));
    content.append(el('p', '', tr('默认自动加速。也可按住屏幕上的方向键和踏板。离开窗口会暂停比赛。',
      'Auto gas is on by default. Hold the on-screen arrows and pedals to drive. Losing focus pauses the race.')));
    content.append(el('h3', '', tr('出弯时冲刺', 'Boost out of corners')));
    content.append(el('p', '', tr('金色小鱼补充能量，每次冲刺消耗半管。蓝色箭头会免费加速。高速入弯容易滑出路肩，碰车和压草地都会减速。',
      'Gold fish recharge your gauge. Each boost costs half. Blue arrows give free speed. Brake into tight turns to avoid sliding onto the grass or hitting other karts.')));
    content.append(el('p', '', tr('高速时顺弯转向并轻踩刹车，保持漂移四分之一秒以上，松开可回充能量。计时赛的绿色负秒差表示领先影车。',
      'Steer into a fast turn and brake for at least a quarter second to recharge on release. In time trials a negative gap means you are ahead of your ghost.')));
    buttons(button(tr('知道了', 'Got it'), 'primary', hidePanel));
  }

  function showRecords() {
    showPanel('records', tr('我的战绩', 'My records'));
    const board = el('div');
    function render(isHistory) {
      board.replaceChildren();
      const list = isHistory ? recent : Object.values(records).sort((a, b) =>
        a.track - b.track || Number(a.trial) - Number(b.trial) || a.laps - b.laps);
      if (!list.length) {
        board.append(el('p', 'center', tr('还没有成绩，跑完第一场比赛就会出现在这里。', 'Finish your first race to see it here.')));
      }
      for (const entry of list) {
        const { track, car, cat, rank, trial, laps, ms } = entry;
        const li = button('', 'record', () => {
          Object.assign(prefs, { track, car, trial });
          if (!trial) prefs.laps = laps;
          hidePanel();
          rollIn = performance.now();
          changed(true);
          toast(nameOf(tracks[track]) + ' · ' + nameOf(cars[car]));
        });
        li.title = tr('使用这场比赛的赛车和赛道', 'Load this kart and track');
        const info = el('div', '', nameOf(tracks[track]) + ' · ' + raceType(trial, laps));
        info.append(el('small', '', nameOf(cars[car]) + ' / ' + driverName(cat)));
        li.append(info, el('b', '', shortTime(ms)), el('span', 'rank' + (rank === 1 ? ' win' : ''),
          trial ? tr('单人', 'Solo') : '#' + rank));
        board.append(li);
      }
    }
    const best = button(tr('个人最佳', 'Bests'), 'choice', () => tab(false));
    const history = button(tr('最近 12 场', 'Last 12'), 'choice', () => tab(true));
    const tabs = el('div', 'choice-row');
    const book = button(tr('手账', 'Stamps'), 'choice', () => tab(null));
    tabs.append(best, history, book);
    content.append(tabs, board);
    function tab(isHistory) {
      pressed(best, isHistory === false);
      pressed(history, isHistory === true);
      pressed(book, isHistory === null);
      if (isHistory === null) {
        board.replaceChildren();
        const count = stamps.reduce((n, mask) => n + earned(mask).length, 0);
        board.append(el('h3', 'center', tr('旅途印章　', 'Race stamps · ') + count + ' / 12'));
        tracks.forEach((track, id) => {
          const ticket = button('', 'ticket', () => {
            prefs.track = id;
            hidePanel();
            changed(true);
          });
          const picture = el('canvas');
          picture.width = 240;
          picture.height = 170;
          preview(picture.getContext('2d'), id, 240, 170);
          const info = el('div');
          info.append(el('strong', '', nameOf(track) + '　' + earned(stamps[id]).length + '/4'));
          const seals = el('div', 'seals');
          stampLabels().forEach((text, i) => {
            const seal = el('span', stamps[id] & (1 << i) ? 'lit' : '');
            seal.append(icon(['flag','boost','paw','cup'][i]), text);
            seals.append(seal);
          });
          info.append(seals);
          ticket.append(picture, info);
          board.append(ticket);
        });
        board.append(el('p', 'center', tr('点选赛道回车库。单场收集 5 条小鱼可得猫爪章，完赛后入账。', 'Choose a track to return. Finish with 5 fish to earn a paw stamp.')));
      } else {
        render(isHistory);
        if (board.querySelector('.record')) board.prepend(el('p', 'center', tr('点成绩，带上原赛车和赛道回车库', 'Tap a time to load the kart and track')));
      }
      panel.scrollTop = 0;
    }
    tab(false);
    if (recent.length || Object.keys(records).length) {
      content.append(button(tr('清空比赛记录', 'Clear race data'), 'link danger', () => {
        showPanel('erase', tr('清空比赛记录？', 'Clear race data?'));
        content.append(el('p', '', tr('将删除本技能的全部成绩、印章和最佳影车。保留赛车、配乐和驾驶设置。此操作无法撤销。',
          'All results, stamps and ghosts will be erased. Your preferences stay. This cannot be undone.')));
        buttons(button(tr('取消', 'Cancel'), 'secondary', showRecords),
          button(tr('确认清空', 'Clear all'), 'primary', () => {
            recent.length = 0;
            stamps.fill(0);
            for (const k of Object.keys(records)) delete records[k];
            changed();
            showRecords();
          }));
        content.querySelector('button').focus();
      }));
    }
    showSaveStatus();
  }

  function finish() {
    const r = race;
    clearInput();
    audio.stop();
    audio.effect('finish');
    if (prefs.desktop) desktopCall('dock', 'clear');
    const entry = {
      track: prefs.track, car: r.carId, cat: r.catId, laps: laps(), trial: prefs.trial,
      ms: round(r.elapsed * 1000), rank: r.rank
    };
    const key = currentKey();
    const previous = records[key];
    const valid = entry.ms <= maxTime;
    const best = valid && (!previous || entry.ms < previous.ms);
    if (valid) {
      if (best) {
        records[key] = prefs.trial ? { ...entry, ghost: r.samples } : entry;
      }
      const mask = 1 | (r.launched ? 2 : 0) | (r.fish >= 5 ? 4 : 0) | (!entry.trial && entry.rank === 1 ? 8 : 0);
      r.newStamps = mask & ~stamps[entry.track];
      stamps[entry.track] |= mask;
      recent.unshift(entry);
      recent.length = Math.min(recent.length, 12);
      save();
    }
    const title = prefs.trial ? tr('计时完成', 'Time trial complete')
      : r.rank === 1 ? tr('冠军到站！', 'First place!') : tr('冲线！第 ' + r.rank + ' 名', 'Finished · #' + r.rank);
    const course = nameOf(r.track) + ' · ' + raceType(prefs.trial, laps());
    if (prefs.desktop) {
      desktopCall('bubble', 'show', {
        title: tr('猫眯赛车', 'Meow Racers') + ' · ' + title,
        sub: nameOf(r.track) + '  ' + shortTime(entry.ms) + (best ? tr(' · 个人最佳', ' · Personal best') : ''),
        icon: '🏁', actionLabel: tr('查看战绩', 'See result'), accent: best ? 'amber' : 'sky', ttlMs: 6500
      });
    }
    // Commit the result before the optional shot. Skipping it, minimizing
    // or resizing can never advance the simulation or save a second score.
    r.result = { entry, best, previous, title, course, valid };
    if (!prefs.scenes || reduced.matches || document.hidden) {
      showResults();
      return;
    }
    game.classList.add('parade');
    $('skip-scene').hidden = false;
    const startTime = performance.now();
    function celebrate(now) {
      if (race !== r || panel.open) return;
      r.sceneTime = Math.max(0, (now - startTime) / 1000);
      if (r.sceneTime >= 1.75 || document.hidden || reduced.matches) {
        showResults();
        return;
      }
      paintRace();
      frameId = requestAnimationFrame(celebrate);
    }
    celebrate(startTime);
  }

  function showResults() {
    const r = race;
    if (!r?.result || panel.open) return;
    cancelAnimationFrame(frameId);
    $('skip-scene').hidden = true;
    const { entry, best, previous, title, course, valid } = r.result;
    showPanel('result', title);
    const art = el('canvas', 'finish-art');
    const sub = el('p', 'center', course);
    const time = el('div', 'result-time', shortTime(entry.ms));
    const ribbon = el('div', 'center');
    if (best) ribbon.append(el('span', 'new-best', previous ? tr('刷新纪录', 'New record') : tr('首次完赛', 'First finish')));
    if (previous) {
      const diff = (entry.ms - previous.ms) / 1000;
      ribbon.append(el('span', '', '  ' + tr('与原纪录相差 ', 'vs best ') + (diff > 0 ? '+' : '') + diff.toFixed(3) + ' s'));
    }
    const splits = el('div', 'result-laps');
    if (r.lapTimes.length > 1) {
      r.lapTimes.forEach((ms, i) => splits.append(el('span', '', tr('第 ' + (i+1) + ' 圈 ', 'Lap ' + (i+1) + ' ') + shortTime(ms))));
    }
    content.append(art, sub, time, ribbon, splits);
    if (r.newStamps) content.append(el('div', 'stamp-news', tr('新印章　', 'New · ') + earned(r.newStamps).join(' · ')));
    content.append(el('p', 'center result-driver', driverName(r.catId, r.driver) + ' · ' + nameOf(cars[r.carId]) + ' · ' + tr('小鱼 × ', 'Fish × ') + r.fish));
    if (!valid) content.append(el('p', 'center', tr('赛程超过 24 小时，未保存。', 'Runs longer than 24 hours are not saved.')));
    buttons(button(tr('回到车库', 'Garage'), 'secondary', returnHome), button(tr('再跑一场', 'Race again'), 'primary', start));
    const { c, w, h } = surface(art);
    const k = Math.min(h / 332, w * .87 / 480);
    for (let i = 0; i < 34; i++) {
      const x = (.5 + .47 * sin(i * 71)) * w;
      const y = (.5 + .4 * cos(i * 31)) * h;
      if (abs(x - w / 2) < k * 190) continue;
      const color = ['#18aed6', '#ffc02a', '#ff5561', '#9263eb'][i % 4];
      if (i % 3 === 0) star(c, x, y, 7, color);
      else line(c, color, 4, x, y, x + 6 * sin(i), y + 7 * cos(i));
    }
    at(c, w / 2 - 240 * k, 3, k, () => showcase(c, r.carId, r.catId, true, r.driver));
    content.querySelector('.primary').focus({ preventScroll: true });
    showSaveStatus();
  }

  // Race lifecycle. Only controls held right now exist in memory.
  const pedals = [...document.querySelectorAll('[data-control]')];
  const controlSources = new Map();
  const bindings = new Map([
    ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'],
    ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ArrowDown', 'brake'], ['KeyS', 'brake'],
    ['Space', 'boost']
  ]);
  const active = () => race && !race.done && !race.paused && !panel.open;
  function syncControls() {
    const actions = new Set(controlSources.values());
    for (const key of Object.keys(inputs)) inputs[key] = actions.has(key);
    for (const b of pedals) b.classList.toggle('held', actions.has(b.dataset.control));
  }
  function clearInput() {
    controlSources.clear();
    syncControls();
  }
  function press(source, action) {
    if (!active()) return;
    controlSources.set(source, action);
    syncControls();
    if (action === 'boost') boost();
  }
  function release(source) {
    if (controlSources.delete(source)) syncControls();
  }
  for (const b of pedals) {
    b.addEventListener('pointerdown', e => {
      if (!active() || e.button !== 0) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      press(e.pointerId, b.dataset.control);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      b.addEventListener(type, e => release(e.pointerId));
    }
    b.addEventListener('contextmenu', e => e.preventDefault());
    b.addEventListener('click', e => {
      if (e.detail === 0 && b.dataset.control === 'boost' && active()) boost();
    });
  }
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (race?.done && !panel.open && !e.repeat && ['Escape', 'Enter', 'Space'].includes(e.code)) {
      e.preventDefault();
      showResults();
      return;
    }
    if (e.code === 'KeyP' && panelName === 'pause' && !e.repeat) {
      e.preventDefault();
      resume();
      return;
    }
    if (!active()) return;
    if (e.code === 'KeyV') {
      e.preventDefault();
      if (!e.repeat) {
        prefs.camera = !prefs.camera;
        save();
        announce(prefs.camera ? tr('镜头已开启', 'Camera on') : tr('镜头已关闭', 'Camera off'), .65);
      }
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      if (!e.repeat) pause();
      return;
    }
    const action = bindings.get(e.code);
    if (!action) return;
    e.preventDefault();
    if (!e.repeat) press('key-' + action + (e.code.startsWith('Arrow') ? '-arrow' : ''), action);
  });
  window.addEventListener('keyup', e => {
    const action = bindings.get(e.code);
    if (action) release('key-' + action + (e.code.startsWith('Arrow') ? '-arrow' : ''));
  });

  let frameId = 0;
  let previousFrame = 0;
  let accumulator = 0;
  function frame(now) {
    if (!active()) return;
    const delta = Math.max(0, (now - previousFrame) / 1000);
    previousFrame = now;
    if (delta > 1 || document.hidden) {
      pause();
      return;
    }
    accumulator += delta;
    while (accumulator >= STEP && !race.done) {
      if (race.countdown > 0) {
        const before = Math.ceil(race.countdown);
        race.countdown = Math.max(0, race.countdown - STEP);
        if (race.countdown < 1e-8) {
          race.countdown = 0;
          if (race.launched) {
            race.v = 12;
            race.boost = 1.18;
          }
          for (const [i, ai] of race.rivals.entries()) {
            ai.v = [2, 4, 6, 8, 11][i];
            if (i >= 3) ai.turbo = i === 4 ? 2.6 : 1.35;
          }
          audio.play(prefs.song, true);
          audio.effect('go');
        } else if (Math.ceil(race.countdown) < before) audio.effect('tick');
      } else drive(race, STEP);
      accumulator -= STEP;
    }
    audio.rev(race.v);
    paintRace();
    updateHud();
    if (race.done) finish();
    else {
      publishProgress();
      frameId = requestAnimationFrame(frame);
    }
  }

  function run() {
    game.focus({ preventScroll: true });
    previousFrame = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function start() {
    if (prefs.usePet && petState === 'loading') {
      if (race) returnHome();
      return;
    }
    cancelAnimationFrame(frameId);
    hidePanel();
    clearInput();
    clearDesktop();
    $('toast').hidden = true;
    cancelAnimationFrame(showroomFrame);
    garage.hidden = true;
    game.hidden = false;
    game.classList.remove('parade');
    game.classList.toggle('manual', !prefs.auto);
    label($('delta'), tr('与个人最佳影车的差距，负数表示领先', 'Gap to personal best. Negative means ahead.'));
    label($('fish-count'), tr('收集的小鱼', 'Fish collected'));
    document.querySelector('[data-control="gas"]').hidden = prefs.auto;
    $('place').replaceChildren();
    if (prefs.trial) $('place').append(icon('timer'));
    audio.stop();
    audio.open();
    audio.effect('tick');
    race = makeRace();
    accumulator = 0;
    prepareArtwork(prefs.track);
    roadView = surface($('road'), 1.75);
    paintRace();
    updateHud();
    run();
  }

  function pause() {
    if (!active()) return;
    cancelAnimationFrame(frameId);
    race.paused = true;
    audio.stop();
    clearInput();
    publishProgress(true);
    showPanel('pause', tr('比赛暂停', 'Paused'));
    row(nameOf(race.track), raceType(prefs.trial, laps()));
    row(tr('当前用时', 'Elapsed'), shortTime(race.elapsed * 1000));
    toggle('mute', tr('静音', 'Mute'));
    toggle('camera', tr('车手镜头 · V', 'Driver camera · V'));
    content.append(el('p', 'center', tr('← → 转向　↓ 刹车　空格冲刺　跟车充能', '← → steer · ↓ brake · Space boost · Draft to charge')));
    buttons(button(tr('继续比赛', 'Resume'), 'primary', resume));
    buttons(button(tr('回到车库', 'Garage'), 'secondary', returnHome),
      button(tr('重新开始', 'Restart'), 'secondary', start));
    content.append(el('p', 'center', tr('未完赛的成绩不会保存。', 'Unfinished races are not saved.')));
    content.querySelector('.primary').focus({ preventScroll: true });
  }

  function resume() {
    if (!race?.paused || document.hidden) return;
    hidePanel();
    race.paused = false;
    if (race.countdown <= 0) audio.play(prefs.song, true);
    else audio.open();
    publishProgress(true);
    run();
  }

  function returnHome() {
    cancelAnimationFrame(frameId);
    hidePanel();
    clearDesktop();
    audio.stop();
    clearInput();
    race = null;
    props.clear();
    panorama = null;
    roadView = null;
    game.hidden = true;
    garage.hidden = false;
    syncGarage();
    drawGarage();
    $('start').focus({ preventScroll: true });
  }

  function loseFocus() {
    if (race?.done && !panel.open) showResults();
    if (active()) pause();
    else if (panelName === 'music' && previewing >= 0) {
      audio.stop();
      previewing = -1;
      chooseMusic();
    } else audio.stop();
    clearInput();
  }
  window.addEventListener('blur', loseFocus);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) loseFocus();
    else wakeShowroom();
  });
  reduced.addEventListener?.('change', wakeShowroom);
  window.addEventListener('pagehide', () => {
    loseFocus();
    clearDesktop();
  });
  window.addEventListener('resize', () => {
    if (!garage.hidden) {
      drawGarage();
      if (panelName === 'driver') refreshChooser?.();
    } else if (race) {
      roadView = surface($('road'), 1.75);
      paintRace();
    }
  });

  async function boot() {
    garage.inert = true;
    storageState = 'memory';
    let meta;
    if (api?.ready) {
      try {
        const init = await withTimeout(api.ready(), 2400);
        meta = init?.petMeta;
        english = Boolean(init?.locale && !/^zh/i.test(init.locale));
        restore(await withTimeout(api.storage.get(storageKey), 2400));
        storageState = 'ready';
      } catch {
        // A failed read must never lead to overwriting a previous save.
        storageState = 'failed';
      }
    }
    initGarage();
    if (hasCamera) {
      api.on?.('pet-changed', petChanged);
      if (prefs.usePet) loadPet(meta);
    }

    garage.inert = false;
    if (storageState === 'failed') showSaveStatus();
  }
  boot();
})();
