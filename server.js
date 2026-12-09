// server.js
const http = require('http');
const WebSocket = require('ws');

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('Shooter Server Running');
});

const wss = new WebSocket.Server({ server });

// Состояние игры
const players = {};
let bulletId = 0;
const bullets = [];

// Константы
const MAP_SIZE = 2000;
const PLAYER_RADIUS = 20;
const BULLET_SPEED = 15;
const BULLET_DAMAGE = 10;

function getRandomColor() {
  const colors = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6'];
  return colors[Math.floor(Math.random() * colors.length)];
}

wss.on('connection', (ws) => {
  const id = Math.random().toString(36).substr(2, 9);
  
  // Создаем игрока
  players[id] = {
    id: id,
    x: Math.random() * MAP_SIZE,
    y: Math.random() * MAP_SIZE,
    hp: 100,
    color: getRandomColor(),
    angle: 0,
    input: { up: false, down: false, left: false, right: false },
    ws: ws,
    lastShot: 0
  };

  console.log(`Player ${id} connected`);

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);
      const player = players[id];
      if (!player) return;

      if (msg.type === 'input') {
        player.input = msg.data;
      } else if (msg.type === 'shoot') {
        const now = Date.now();
        if (now - player.lastShot < 300) return; // Кулдаун
        player.lastShot = now;
        
        // Создаем пулю
        bullets.push({
          id: bulletId++,
          x: player.x,
          y: player.y,
          vx: Math.cos(msg.angle) * BULLET_SPEED,
          vy: Math.sin(msg.angle) * BULLET_SPEED,
          owner: id,
          life: 60 // 60 тиков
        });
      }
    } catch (e) { console.error(e); }
  });

  ws.on('close', () => {
    console.log(`Player ${id} disconnected`);
    delete players[id];
  });
});

// Игровой цикл (30 FPS)
setInterval(() => {
  // Движение игроков
  for (let id in players) {
    const p = players[id];
    const speed = 5;
    if (p.input.up) p.y -= speed;
    if (p.input.down) p.y += speed;
    if (p.input.left) p.x -= speed;
    if (p.input.right) p.x += speed;
    
    // Коллизия со стенами (границы карты)
    p.x = Math.max(PLAYER_RADIUS, Math.min(MAP_SIZE - PLAYER_RADIUS, p.x));
    p.y = Math.max(PLAYER_RADIUS, Math.min(MAP_SIZE - PLAYER_RADIUS, p.y));
  }

  // Движение и коллизии пуль
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += b.vx;
    b.y += b.vy;
    b.life--;

    // Удаление старых пуль
    if (b.life <= 0 || b.x < 0 || b.x > MAP_SIZE || b.y < 0 || b.y > MAP_SIZE) {
      bullets.splice(i, 1);
      continue;
    }

    // Проверка попадания
    for (let pid in players) {
      const p = players[pid];
      if (pid === b.owner) continue; // Не бьем себя
      
      const dist = Math.hypot(p.x - b.x, p.y - b.y);
      if (dist < PLAYER_RADIUS + 5) {
        p.hp -= BULLET_DAMAGE;
        bullets.splice(i, 1);
        
        // Респавн
        if (p.hp <= 0) {
          p.hp = 100;
          p.x = Math.random() * MAP_SIZE;
          p.y = Math.random() * MAP_SIZE;
        }
        break;
      }
    }
  }

  // Рассылка состояния
  const state = {
    players: Object.values(players).map(p => ({
      id: p.id, x: p.x, y: p.y, hp: p.hp, color: p.color
    })),
    bullets: bullets.map(b => ({ x: b.x, y: b.y, color: '#f1c40f' }))
  };

  const msg = JSON.stringify({ type: 'state', data: state });
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}, 1000 / 30);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});