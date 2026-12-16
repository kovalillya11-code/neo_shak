const CELL = 20;
const COUNT = 20;
const BASE_INTERVAL = 180;
const MIN_INTERVAL = 50;
const SPEED_FACTOR = 1.03;
const RESULTS_KEY = 'snakeResults';
const COUNTDOWN_STEPS = 25;
const ACHIEVEMENTS_KEY = 'snakeAchievements';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const statsEl = document.getElementById('stats');
const restartBtn = document.getElementById('restart');
const clearBtn = document.getElementById('clear');
const resultsEl = document.getElementById('results');
const achievementsEl = document.getElementById('achievements');

const ACHIEVEMENTS = [
  { id: 'first10', title: 'Перші 10 очок', check: (g) => g.score >= 10 },
  { id: 'long15', title: 'Довга змійка: 15 клітинок', check: (g) => g.snake.length >= 15 },
  { id: 'gourmet', title: 'Золотий гурман: 25 очок', check: (g) => g.score >= 25 }
];

let snake, dir, nextDir, food, score, timer, currentDelay;
let stepDelay = BASE_INTERVAL;
let speedUpOn = true;
let gameOver = false;
let countdown = 0;
let paused = false;
let tick = 0;
let particles = [];
let particleLoopRunning = false;
let unlocked = loadAchievements();

const KEY_DIRS = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  KeyW: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 }
};

document.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (!gameOver) {
      paused = !paused;
      draw();
    }
    return;
  }
  const newDir = KEY_DIRS[e.code];
  if (!newDir) return;
  e.preventDefault();
  if (newDir.x === -dir.x && newDir.y === -dir.y) return;
  nextDir = newDir;
});

function onFoodEaten() {
  if (speedUpOn) {
    stepDelay = Math.max(MIN_INTERVAL, stepDelay / SPEED_FACTOR);
  }
}

function syncSpeed() {
  const delay = Math.round(stepDelay);
  if (delay !== currentDelay) {
    currentDelay = delay;
    clearInterval(timer);
    timer = setInterval(update, delay);
  }
}

function createSpeedToggle() {
  const label = document.createElement('label');
  label.className = 'speed-toggle';

  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = speedUpOn;
  box.className = 'speed-toggle_checkbox';
  box.onchange = () => {
    speedUpOn = box.checked;
  };

  label.append(box, 'Прискорення з їжею');

  const layout = document.querySelector('.layout');
  layout.parentNode.insertBefore(label, layout);
}


function start() {
  clearInterval(timer);
  snake = [{ x: 10, y: 10 }];
  dir = { x: 1, y: 0 };
  nextDir = dir;
  score = 0;
  tick = 0;
  gameOver = false;
  paused = false;
  countdown = COUNTDOWN_STEPS;
  particles = [];
  stepDelay = BASE_INTERVAL;
  currentDelay = 0;
  scoreEl.textContent = score;
  placeFood();
  syncSpeed();
  draw();
}

function update() {
  if (gameOver || paused) return;
  if (countdown > 0) {
    countdown--;
    draw();
    return;
  }

  tick++;
  dir = nextDir;
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  const hitWall = head.x < 0 || head.y < 0 || head.x >= COUNT || head.y >= COUNT;
  const hitSelf = snake.some((p) => p.x === head.x && p.y === head.y);
  if (hitWall || hitSelf) {
    endGame();
    return;
  }

  snake.unshift(head);

  if (head.x === food.x && head.y === food.y) {
    score++;
    scoreEl.textContent = score;
    spawnParticles(food.x, food.y);
    placeFood();
    checkAchievements();
    onFoodEaten();
    syncSpeed();
  } else {
    snake.pop();
  }

  draw();
}

function endGame() {
  gameOver = true;
  clearInterval(timer);
  saveResult(score);
  draw();
}

function placeFood() {
  do {
    food = {
      x: Math.floor(Math.random() * COUNT),
      y: Math.floor(Math.random() * COUNT)
    };
  } while (snake.some((p) => p.x === food.x && p.y === food.y));
}

function drawCell(x, y, size, color, glow) {
  const pad = (CELL - size) / 2;
  ctx.shadowColor = glow;
  ctx.shadowBlur = 12;
  ctx.fillStyle = color;
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x * CELL + pad, y * CELL + pad, size, size, 4);
  } else {
    ctx.rect(x * CELL + pad, y * CELL + pad, size, size);
  }
  ctx.fill();
}

function drawGrid() {
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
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

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  drawCell(food.x, food.y, CELL - 2, '#ffb020', '#ffb020');

  snake.forEach((part, i) => {
    const t = i / snake.length;
    if (i === 0) {
      drawCell(part.x, part.y, CELL - 2, '#e6fff0', '#38bdf8');
    } else {
      const size = (CELL - 2) * (1 - t * 0.35);
      drawCell(part.x, part.y, size, `hsl(${130 + t * 20}, 60%, ${65 - t * 35}%)`, '#86efac');
    }
  });
  drawEyes(snake[0]);
  drawTongue(snake[0]);

  ctx.save();
  ctx.shadowBlur = 8;

  particles.forEach((p) => {
    if (p.life <= 0) return;

    ctx.globalAlpha = Math.min(1, p.life);
    ctx.shadowColor = p.color;
    ctx.fillStyle = p.color;

    const radius = Math.max(0.5, (p.size || 3) * p.life);

    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();

  if (countdown > 0) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(Math.ceil(countdown / 5), canvas.width / 2, canvas.height / 2 + 20);
  }

  if (gameOver || paused) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(gameOver ? 'КІНЕЦЬ ГРИ' : 'ПАУЗА', canvas.width / 2, canvas.height / 2);
  }
}

function drawEyes(head) {
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#000';
  const x = head.x * CELL;
  const y = head.y * CELL;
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

function drawTongue(head) {
  if (gameOver || tick % 8 >= 4) return;
  const cx = head.x * CELL + CELL / 2;
  const cy = head.y * CELL + CELL / 2;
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

function spawnParticles(cellX, cellY) {
  const colors = ['#ff2020', '#86efac', '#38bdf8'];
  for (let i = 0; i < 14; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1 + Math.random() * 2.5;
    particles.push({
      x: cellX * CELL + CELL / 2,
      y: cellY * CELL + CELL / 2,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1,
      color: colors[i % colors.length]
    });
  }
  if (!particleLoopRunning) {
    particleLoopRunning = true;
    requestAnimationFrame(particleFrame);
  }
}

function particleFrame() {
  particles.forEach((p) => {
    p.x += p.vx;
    p.y += p.vy;
    p.life -= 0.04;
  });
  particles = particles.filter((p) => p.life > 0);
  draw();
  if (particles.length > 0) {
    requestAnimationFrame(particleFrame);
  } else {
    particleLoopRunning = false;
  }
}

function showToast(title) {
  let box = document.getElementById('toasts');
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
  let changed = false;
  ACHIEVEMENTS.forEach((a) => {
    if (!unlocked.includes(a.id) && a.check({ score, snake })) {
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
  if (!achievementsEl) return;
  achievementsEl.innerHTML = '';
  ACHIEVEMENTS.forEach((a) => {
    const done = unlocked.includes(a.id);
    const li = document.createElement('li');
    li.textContent = (done ? '✔ ' : '○ ') + a.title;
    li.style.opacity = done ? '1' : '0.4';
    achievementsEl.appendChild(li);
  });
}

function loadResults() {
  try {
    return JSON.parse(localStorage.getItem(RESULTS_KEY)) || [];
  } catch (error) {
    return [];
  }
}

function saveResult(points) {
  const results = loadResults();
  results.push({ points: points, date: new Date().toLocaleString('uk-UA') });
  try {
    localStorage.setItem(RESULTS_KEY, JSON.stringify(results));
  } catch (error) {
    console.warn('Не вдалося зберегти результат', error);
  }
  showResults();
}

function showResults() {
  const results = loadResults();
  const best = Math.max(0, ...results.map((r) => r.points));
  bestEl.textContent = best;

  if (results.length === 0) {
    statsEl.textContent = 'Ще жодної гри';
  } else {
    const total = results.reduce((sum, r) => sum + r.points, 0);
    statsEl.textContent = `Ігор: ${results.length} · Середній рахунок: ${(total / results.length).toFixed(1)}`;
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

restartBtn.onclick = start;
clearBtn.onclick = clearResults;
createSpeedToggle();
showResults();
showAchievements();
start();