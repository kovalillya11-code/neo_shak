const CELL = 20;
const COUNT = 20;
const BASE_INTERVAL = 180;
const MIN_INTERVAL = 50;
const STEP_EVERY = 5;     // кожні 5 очок...
const STEP_MS = 10;       // ...інтервал зменшується на 10 мс
const LEVEL_EVERY = 10;   // кожні 10 очок новий рівень
const GOLD_LIFETIME = 5000;
const COUNTDOWN_STEPS = 25;
const RESULTS_KEY = 'snakeResults';
const ACHIEVEMENTS_KEY = 'snakeAchievements';
const THEME_KEY = 'snakeTheme';
const SOUND_KEY = 'snakeSound';
const DIRS = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
const KEY_DIRS = {
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
  KeyW: { x: 0, y: -1 }, KeyS: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, KeyD: { x: 1, y: 0 }
};

const THEMES = {
  neon: {
    name: 'Неон', grid: 'rgba(56, 189, 248, 0.07)', accent: '#38bdf8',
    food: '#ffb020', gold: '#fff176', poison: '#ff5c5c',
    players: [
      { head: '#e6fff0', glow: '#86efac', hue: 130, sat: 60, light: 65 },
      { head: '#fdf2ff', glow: '#e879f9', hue: 290, sat: 65, light: 70 }
    ]
  },
  retro: {
    name: 'Ретро-зелений', grid: 'rgba(124, 252, 0, 0.08)', accent: '#7cfc00',
    food: '#ff7a18', gold: '#ffe066', poison: '#ff3b3b',
    players: [
      { head: '#d9ffb0', glow: '#7cfc00', hue: 100, sat: 80, light: 55 },
      { head: '#fff3c4', glow: '#ffb020', hue: 45, sat: 90, light: 60 }
    ]
  },
  pastel: {
    name: 'Пастель', grid: 'rgba(167, 139, 250, 0.10)', accent: '#a78bfa',
    food: '#fde68a', gold: '#fcd34d', poison: '#a78bfa',
    players: [
      { head: '#f0fff8', glow: '#a7f3d0', hue: 170, sat: 55, light: 75 },
      { head: '#fff0f7', glow: '#fbcfe8', hue: 330, sat: 60, light: 78 }
    ]
  }
};

const ACHIEVEMENTS = [
  { id: 'first10', title: 'Перші 10 очок', check: (g) => g.score >= 10 },
  { id: 'long15', title: 'Довга змійка: 15 клітинок', check: (g) => g.snake.length >= 15 },
  { id: 'gourmet', title: 'Золотий гурман: 25 очок', check: (g) => g.score >= 25 }
];

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const scoreEl = $('score');
const levelEl = $('level');
const bestEl = $('best');
const statsEl = $('stats');
const resultsEl = $('results');
const achievementsEl = $('achievements');
const restartBtn = $('restart');
const clearBtn = $('clear');
const soundBtn = $('sound');
const themeEl = $('theme');
const speedEl = $('speedup');
const wrapEl = $('wrap');
const mazeEl = $('maze');
const twopEl = $('twop');
const botEl = $('bot');

const same = (a, b) => a.x === b.x && a.y === b.y;
const keyOf = (c) => c.x + ',' + c.y;

function safeGet(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}

// ---------- звук: WAV генерується в JS, окремі файли не потрібні ----------
function makeTone(freq, ms) {
  const rate = 22050;
  const n = Math.floor(rate * ms / 1000);
  const view = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  str(36, 'data'); view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const env = 1 - i / n;
    const s = Math.sin(2 * Math.PI * freq * i / rate) * 0.3 * env;
    view.setInt16(44 + i * 2, s * 32767, true);
  }
  return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
}

const SOUNDS = {};
try {
  SOUNDS.eat = new Audio(makeTone(880, 80));
  SOUNDS.gold = new Audio(makeTone(1320, 160));
  SOUNDS.poison = new Audio(makeTone(180, 260));
  SOUNDS.over = new Audio(makeTone(110, 600));
} catch (e) {
  console.warn('Звук недоступний', e);
}

let soundOn = safeGet(SOUND_KEY) !== '0';

function playSound(name) {
  const a = SOUNDS[name];
  if (!soundOn || !a) return;
  a.currentTime = 0;
  a.play().catch(() => {});
}

// ---------- стан ----------
const savedTheme = safeGet(THEME_KEY);
let themeName = THEMES[savedTheme] ? savedTheme : 'neon';
let theme = THEMES[themeName];

let settings = { wrap: false, maze: false, twoP: false, bot: false };
let players = [];
let foods = [];
let obstacles = [];
let particles = [];
let level = 1;
let timer = null;
let currentDelay = 0;
let lastTickTime = 0;
let countdown = 0;
let tick = 0;
let paused = false;
let gameOver = false;
let winnerText = '';
let levelBannerUntil = 0;
let speedUpOn = speedEl.checked;
let unlocked = loadAchievements();

function readSettings() {
  settings = {
    wrap: wrapEl.checked,
    maze: mazeEl.checked,
    twoP: twopEl.checked,
    bot: botEl.checked
  };
}

const botActive = () => settings.bot && !settings.twoP;
const maxScore = () => Math.max(0, ...players.map((p) => p.score));

function modeKey() {
  return [settings.wrap ? 'wrap' : 'walls', settings.maze && 'maze', settings.twoP && '2p', settings.bot && 'bot']
    .filter(Boolean).join('+');
}

function modeLabel() {
  return [settings.wrap ? 'без стін' : 'зі стінами', settings.maze && 'лабіринт', settings.twoP && '2 гравці', settings.bot && 'бот']
    .filter(Boolean).join(', ');
}

function makePlayer(i) {
  const start = i === 0 ? { x: 5, y: 10 } : { x: COUNT - 6, y: 6 };
  const dir = i === 0 ? { x: 1, y: 0 } : { x: -1, y: 0 };
  return { id: i, snake: [start], prev: null, dir, nextDir: dir, score: 0, alive: true };
}

// ---------- керування ----------
function queueDir(p, d) {
  if (!p || !p.alive) return;
  if (d.x === -p.dir.x && d.y === -p.dir.y) return;
  p.nextDir = d;
}

function togglePause() {
  if (!gameOver) paused = !paused;
}

document.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    togglePause();
    return;
  }
  const d = KEY_DIRS[e.code];
  if (!d) return;
  e.preventDefault();
  const idx = settings.twoP && e.code.startsWith('Arrow') ? 1 : 0;
  if (idx === 0 && botActive()) return;
  queueDir(players[idx], d);
});

document.querySelectorAll('.pad button').forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!botActive()) queueDir(players[0], { x: +btn.dataset.x, y: +btn.dataset.y });
  });
});

let touchStart = null;
canvas.addEventListener('touchstart', (e) => {
  const t = e.touches[0];
  touchStart = { x: t.clientX, y: t.clientY };
  e.preventDefault();
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
  e.preventDefault();
  if (!touchStart) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStart.x;
  const dy = t.clientY - touchStart.y;
  touchStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 15) {
    togglePause();
    return;
  }
  const d = Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
  if (!botActive()) queueDir(players[0], d);
}, { passive: false });

// ---------- швидкість ----------
function intervalFor(score) {
  if (!speedUpOn) return BASE_INTERVAL;
  return Math.max(MIN_INTERVAL, BASE_INTERVAL - Math.floor(score / STEP_EVERY) * STEP_MS);
}

function syncSpeed() {
  if (gameOver) return;
  const delay = intervalFor(maxScore());
  if (delay !== currentDelay) {
    currentDelay = delay;
    clearInterval(timer);
    timer = setInterval(update, delay);
  }
}

// ---------- старт і гра ----------
function start() {
  clearInterval(timer);
  readSettings();
  players = [makePlayer(0)];
  if (settings.twoP) players.push(makePlayer(1));
  obstacles = [];
  if (settings.maze) addObstacles(14);
  foods = [];
  spawnFood('normal');
  particles = [];
  level = 1;
  tick = 0;
  countdown = COUNTDOWN_STEPS;
  lastTickTime = 0;
  paused = false;
  gameOver = false;
  winnerText = '';
  currentDelay = 0;
  syncSpeed();
  showResults();
  updateHud();
}

function updateHud() {
  scoreEl.textContent = players.map((p) => p.score).join(' : ');
  levelEl.textContent = level;
}

function nextHead(h, d) {
  let x = h.x + d.x;
  let y = h.y + d.y;
  if (settings.wrap) {
    x = (x + COUNT) % COUNT;
    y = (y + COUNT) % COUNT;
  } else if (x < 0 || y < 0 || x >= COUNT || y >= COUNT) {
    return null;
  }
  return { x, y };
}

function update() {
  if (gameOver || paused) return;
  if (countdown > 0) {
    countdown--;
    return;
  }

  tick++;
  lastTickTime = performance.now();
  if (botActive()) botTurn();
  pruneGold();

  const oldSnakes = players.map((p) => p.snake.map((s) => ({ x: s.x, y: s.y })));
  const heads = players.map((p) => {
    p.dir = p.nextDir;
    return nextHead(p.snake[0], p.dir);
  });

  players.forEach((p, i) => {
    const h = heads[i];
    if (!h) {
      p.alive = false;
      return;
    }
    const hitObstacle = obstacles.some((o) => same(o, h));
    const hitSnake = players.some((q) => q.snake.some((s) => same(s, h)));
    const headOn = players.some((q, j) => j !== i && heads[j] && same(heads[j], h));
    if (hitObstacle || hitSnake || headOn) p.alive = false;
  });
  if (players.some((p) => !p.alive)) {
    endGame();
    return;
  }

  players.forEach((p, i) => {
    p.snake.unshift(heads[i]);
    const idx = foods.findIndex((f) => same(f, heads[i]));
    if (idx !== -1) {
      const [food] = foods.splice(idx, 1);
      eat(p, food);
    } else {
      p.snake.pop();
    }
    p.prev = buildPrev(oldSnakes[i], p.snake);
  });

  if (players.some((p) => !p.alive)) {
    endGame();
    return;
  }

  checkLevel();
  syncSpeed();
  checkAchievements();
  updateHud();
}

function buildPrev(oldSnake, newSnake) {
  return newSnake.map((_, i) =>
    i === 0 ? { ...oldSnake[0] } : { ...oldSnake[Math.min(i - 1, oldSnake.length - 1)] }
  );
}

function eat(p, food) {
  if (food.type === 'poison') {
    playSound('poison');
    for (let k = 0; k < 3 && p.snake.length; k++) p.snake.pop(); // голова +1, мінус 3 = −2 клітинки
    if (p.snake.length === 0) p.alive = false;
    spawnParticles(food.x, food.y, theme.poison);
  } else if (food.type === 'gold') {
    p.score += 5;
    playSound('gold');
    spawnParticles(food.x, food.y, theme.gold);
  } else {
    p.score++;
    playSound('eat');
    spawnParticles(food.x, food.y, theme.food);
    spawnFood('normal');
    if (Math.random() < 0.2 && !foods.some((f) => f.type === 'gold')) spawnFood('gold');
    if (Math.random() < 0.3 && foods.filter((f) => f.type === 'poison').length < 3) spawnFood('poison');
  }
}

function pruneGold() {
  const now = performance.now();
  foods = foods.filter((f) => f.type !== 'gold' || now - f.born < GOLD_LIFETIME);
}

function checkLevel() {
  const next = Math.floor(maxScore() / LEVEL_EVERY) + 1;
  if (next > level) {
    level = next;
    addObstacles(4);
    levelBannerUntil = performance.now() + 1500;
  }
}

function endGame() {
  gameOver = true;
  clearInterval(timer);
  if (settings.twoP) {
    const alive = players.filter((p) => p.alive);
    winnerText = alive.length ? `Переміг гравець ${alive[0].id + 1}` : 'Нічия';
  } else {
    winnerText = '';
  }
  saveResult(maxScore());
  playSound('over');
  updateHud();
  if (botActive()) setTimeout(() => { if (gameOver && botActive()) start(); }, 1500);
}

// ---------- розміщення ----------
function isOccupied(c) {
  return obstacles.some((o) => same(o, c)) ||
    foods.some((f) => same(f, c)) ||
    players.some((p) => p.snake.some((s) => same(s, c)));
}

function freeCell(minDistFromHeads) {
  for (let t = 0; t < 500; t++) {
    const c = { x: Math.floor(Math.random() * COUNT), y: Math.floor(Math.random() * COUNT) };
    if (isOccupied(c)) continue;
    if (minDistFromHeads && players.some((p) =>
      Math.max(Math.abs(p.snake[0].x - c.x), Math.abs(p.snake[0].y - c.y)) < minDistFromHeads)) continue;
    return c;
  }
  return null;
}

function spawnFood(type) {
  const c = freeCell(0);
  if (c) foods.push({ x: c.x, y: c.y, type, born: performance.now() });
}

function addObstacles(n) {
  for (let i = 0; i < n && obstacles.length < 60; i++) {
    const c = freeCell(3);
    if (c) obstacles.push(c);
  }
}

// ---------- бот ----------
function botTurn() {
  const p = players[0];
  if (!p || !p.alive) return;
  const head = p.snake[0];

  const blocked = new Set(obstacles.map(keyOf));
  players.forEach((q) => q.snake.forEach((s) => blocked.add(keyOf(s))));
  foods.filter((f) => f.type === 'poison').forEach((f) => blocked.add(keyOf(f)));

  const targets = foods.filter((f) => f.type !== 'poison');
  const seen = new Set([keyOf(head)]);
  const queue = [{ x: head.x, y: head.y, first: null }];
  let found = null;

  for (let qi = 0; qi < queue.length && !found; qi++) {
    const c = queue[qi];
    for (const d of DIRS) {
      const n = nextHead(c, d);
      if (!n) continue;
      const k = keyOf(n);
      if (seen.has(k) || blocked.has(k)) continue;
      seen.add(k);
      const entry = { x: n.x, y: n.y, first: c.first || d };
      if (targets.some((t) => same(t, n))) {
        found = entry;
        break;
      }
      queue.push(entry);
    }
  }

  if (found) {
    p.nextDir = found.first;
    return;
  }
  for (const d of DIRS) {
    if (d.x === -p.dir.x && d.y === -p.dir.y) continue;
    const n = nextHead(head, d);
    if (n && !blocked.has(keyOf(n))) {
      p.nextDir = d;
      return;
    }
  }
}

// ---------- частинки (цикл requestAnimationFrame) ----------
function spawnParticles(cx, cy, color) {
  const colors = [color, '#ffffff', color];
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 1 + Math.random() * 2.5;
    particles.push({
      x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: 1, color: colors[i % 3]
    });
  }
}

function stepParticles() {
  particles.forEach((p) => {
    p.x += p.vx;
    p.y += p.vy;
    p.life -= 0.04;
  });
  particles = particles.filter((p) => p.life > 0);
}

// ---------- малювання ----------
function frame(now) {
  stepParticles();
  draw(now);
  requestAnimationFrame(frame);
}

function draw(now) {
  const delay = currentDelay || BASE_INTERVAL;
  const f = paused || gameOver || !lastTickTime ? 1 : Math.min(1, (now - lastTickTime) / delay);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();
  drawObstacles();
  drawFoods(now);
  players.forEach((p) => drawSnake(p, f));
  drawParticles();
  drawOverlays(now);
}

function drawBlock(gx, gy, size, color, glow, blur) {
  const pad = (CELL - size) / 2;
  const x = gx * CELL + pad;
  const y = gy * CELL + pad;
  ctx.shadowColor = glow;
  ctx.shadowBlur = blur;
  ctx.fillStyle = color;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, size, size, 4);
  else ctx.rect(x, y, size, size);
  ctx.fill();
}

function drawGrid() {
  ctx.shadowBlur = 0;
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < COUNT; i++) {
    ctx.moveTo(i * CELL, 0);
    ctx.lineTo(i * CELL, canvas.height);
    ctx.moveTo(0, i * CELL);
    ctx.lineTo(canvas.width, i * CELL);
  }
  ctx.stroke();
}

function drawObstacles() {
  const c = `hsl(${(level * 47 + 200) % 360}, 70%, 55%)`;
  obstacles.forEach((o) => drawBlock(o.x, o.y, CELL - 2, c, c, 8));
}

function drawFoods(now) {
  foods.forEach((f) => {
    if (f.type === 'gold') {
      const left = GOLD_LIFETIME - (now - f.born);
      if (left < 1500 && Math.floor(now / 150) % 2) return; // миготить перед зникненням
      drawBlock(f.x, f.y, CELL - 2, theme.gold, theme.gold, 16);
    } else if (f.type === 'poison') {
      drawBlock(f.x, f.y, CELL - 6, theme.poison, theme.poison, 10);
    } else {
      drawBlock(f.x, f.y, CELL - 2, theme.food, theme.food, 12);
    }
  });
}

function drawSnake(p, f) {
  const pal = theme.players[p.id];
  const cells = p.snake.map((s, i) => {
    const pr = p.prev && p.prev[i];
    if (!pr || f >= 1 || Math.abs(pr.x - s.x) > 1 || Math.abs(pr.y - s.y) > 1) return s;
    return { x: pr.x + (s.x - pr.x) * f, y: pr.y + (s.y - pr.y) * f };
  });

  for (let i = cells.length - 1; i >= 0; i--) {
    const c = cells[i];
    if (i === 0) {
      drawBlock(c.x, c.y, CELL - 2, pal.head, pal.glow, 14);
    } else {
      const t = i / cells.length;
      drawBlock(
        c.x, c.y, (CELL - 2) * (1 - t * 0.35),
        `hsl(${pal.hue + t * 20}, ${pal.sat}%, ${pal.light - t * 35}%)`,
        pal.glow, 10
      );
    }
  }

  if (cells.length) {
    const h = cells[0];
    drawEyes(h.x * CELL, h.y * CELL, p.dir);
    drawTongue(h.x * CELL + CELL / 2, h.y * CELL + CELL / 2, p.dir);
  }
}

function drawEyes(x, y, dir) {
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#000';
  let eyes;
  if (dir.x === 1) eyes = [[x + 14, y + 5], [x + 14, y + 13]];
  else if (dir.x === -1) eyes = [[x + 4, y + 5], [x + 4, y + 13]];
  else if (dir.y === 1) eyes = [[x + 5, y + 14], [x + 13, y + 14]];
  else eyes = [[x + 5, y + 4], [x + 13, y + 4]];
  eyes.forEach(([ex, ey]) => {
    ctx.beginPath();
    ctx.arc(ex, ey, 2, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawTongue(cx, cy, dir) {
  if (gameOver || tick % 8 >= 4) return;
  const sx = cx + dir.x * 9;
  const sy = cy + dir.y * 9;
  const ex = sx + dir.x * 6;
  const ey = sy + dir.y * 6;
  const px = -dir.y * 2;
  const py = dir.x * 2;
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ff5c5c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex + dir.x * 3 + px, ey + dir.y * 3 + py);
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex + dir.x * 3 - px, ey + dir.y * 3 - py);
  ctx.stroke();
}

function drawParticles() {
  ctx.save();
  ctx.shadowBlur = 8;
  particles.forEach((p) => {
    if (p.life <= 0) return;
    ctx.globalAlpha = Math.min(1, p.life);
    ctx.shadowColor = p.color;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.5, 3 * p.life), 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

function drawOverlays(now) {
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';

  if (countdown > 0) {
    ctx.fillStyle = theme.accent;
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(Math.ceil(countdown / 5), cx, cy + 20);
  }

  if (now < levelBannerUntil) {
    ctx.fillStyle = theme.gold;
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(`Рівень ${level}`, cx, 50);
  }

  if (gameOver || paused) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = theme.accent;
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(gameOver ? 'КІНЕЦЬ ГРИ' : 'ПАУЗА', cx, cy);
    if (gameOver && winnerText) {
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(winnerText, cx, cy + 36);
    }
  }
}

// ---------- досягнення ----------
function showToast(title) {
  let box = $('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  const small = document.createElement('small');
  small.textContent = 'Досягнення отримано!';
  const strong = document.createElement('strong');
  strong.textContent = title;
  el.append(small, strong);
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.add('hide');
    setTimeout(() => el.remove(), 400);
  }, 3000);
}

function loadAchievements() {
  try {
    return JSON.parse(localStorage.getItem(ACHIEVEMENTS_KEY)) || [];
  } catch (error) {
    return [];
  }
}

function checkAchievements() {
  const g = { score: players[0].score, snake: players[0].snake };
  let changed = false;
  ACHIEVEMENTS.forEach((a) => {
    if (!unlocked.includes(a.id) && a.check(g)) {
      unlocked.push(a.id);
      showToast(a.title);
      changed = true;
    }
  });
  if (changed) {
    try {
      localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(unlocked));
    } catch (error) {
      console.warn('Не вдалося зберегти досягнення', error);
    }
    showAchievements();
  }
}

function showAchievements() {
  achievementsEl.innerHTML = '';
  ACHIEVEMENTS.forEach((a) => {
    const done = unlocked.includes(a.id);
    const li = document.createElement('li');
    li.textContent = (done ? '✔ ' : '○ ') + a.title;
    li.style.opacity = done ? '1' : '0.4';
    achievementsEl.appendChild(li);
  });
}

// ---------- результати (окремо для кожного режиму) ----------
function loadResults() {
  try {
    return JSON.parse(localStorage.getItem(RESULTS_KEY)) || [];
  } catch (error) {
    return [];
  }
}

function saveResult(points) {
  const results = loadResults();
  results.push({ points, date: new Date().toLocaleString('uk-UA'), mode: modeKey() });
  try {
    localStorage.setItem(RESULTS_KEY, JSON.stringify(results));
  } catch (error) {
    console.warn('Не вдалося зберегти результат', error);
  }
  showResults();
}

function showResults() {
  const key = modeKey();
  const results = loadResults().filter((r) => (r.mode || 'walls') === key);
  const best = Math.max(0, ...results.map((r) => r.points));
  bestEl.textContent = best;

  if (results.length === 0) {
    statsEl.textContent = `Режим: ${modeLabel()} · Ще жодної гри`;
  } else {
    const total = results.reduce((sum, r) => sum + r.points, 0);
    statsEl.textContent = `Режим: ${modeLabel()} · Ігор: ${results.length} · Середній рахунок: ${(total / results.length).toFixed(1)}`;
  }

  resultsEl.innerHTML = '';
  results.slice(-10).reverse().forEach((r) => {
    const li = document.createElement('li');
    const pts = document.createElement('span');
    pts.className = 'pts';
    const isRecord = best > 0 && r.points === best;
    pts.textContent = r.points + (isRecord ? ' 🏆' : '');
    const date = document.createElement('span');
    date.className = 'date';
    date.textContent = r.date;
    li.append(pts, date);
    if (isRecord) li.classList.add('record');
    resultsEl.appendChild(li);
  });
}

function clearResults() {
  try {
    localStorage.removeItem(RESULTS_KEY);
  } catch (error) {
    console.warn('Не вдалося очистити результати', error);
  }
  showResults();
}

// ---------- обробники інтерфейсу ----------
restartBtn.onclick = start;
clearBtn.onclick = clearResults;

[wrapEl, mazeEl, twopEl, botEl].forEach((el) => el.addEventListener('change', start));

speedEl.addEventListener('change', () => {
  speedUpOn = speedEl.checked;
  currentDelay = -1;
  syncSpeed();
});

themeEl.value = themeName;
themeEl.addEventListener('change', () => {
  themeName = themeEl.value;
  theme = THEMES[themeName];
  try { localStorage.setItem(THEME_KEY, themeName); } catch (e) {}
});

function renderSoundBtn() {
  soundBtn.textContent = soundOn ? 'Звук: увімк.' : 'Звук: вимк.';
}
soundBtn.onclick = () => {
  soundOn = !soundOn;
  try { localStorage.setItem(SOUND_KEY, soundOn ? '1' : '0'); } catch (e) {}
  renderSoundBtn();
};
renderSoundBtn();

showAchievements();
showResults();
start();
requestAnimationFrame(frame);