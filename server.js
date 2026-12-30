'use strict';

const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// Serve Three.js directly from node_modules for guaranteed reliability
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three', 'build'), {
  maxAge: '7d',
  immutable: true
}));

app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1h',
  etag: true
}));

app.get('/healthz', (_req, res) => {
  res.status(200).json({ ok: true, players: players.size });
});

app.get('/api/rtc-config', (_req, res) => {
  res.json({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' }
    ]
  });
});

app.get('/api/status', (_req, res) => {
  res.json({
    playersOnline: players.size,
    uptimeSec: Math.round(process.uptime())
  });
});

const ALLOWED_VEHICLES = new Set(['petit_taxi', 'grand_taxi', 'coupe', 'suv']);
const MAX_PLAYERS = 60;

/** @type {Map<string, { id: string, ws: WebSocket, state: object }>} */
const players = new Map();

function sanitizeText(input, fallback, maxLen = 24) {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeColor(input, fallback = '#c8372d') {
  if (typeof input === 'string' && /^#[0-9a-fA-F]{6}$/.test(input)) {
    return input.toLowerCase();
  }
  return fallback;
}

function clampNum(val, min, max, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeSend(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(payload, excludeId = null) {
  const raw = JSON.stringify(payload);
  for (const [id, entry] of players.entries()) {
    if (id !== excludeId && entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(raw);
    }
  }
}

function publicPlayerList() {
  const list = [];
  for (const entry of players.values()) {
    list.push(entry.state);
  }
  return list;
}

wss.on('connection', (ws) => {
  if (players.size >= MAX_PLAYERS) {
    safeSend(ws, { type: 'error', message: 'المدينة عامرة دابا، حاول بعد لحظة.' });
    ws.close(1013, 'Server full');
    return;
  }

  const id = crypto.randomBytes(6).toString('hex');
  const defaultState = {
    id,
    name: `سائق ${id.slice(0, 3).toUpperCase()}`,
    vehicle: 'petit_taxi',
    color: '#c8372d',
    x: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    district: 'المعاريف',
    street: 'شارع المسيرة الخضراء',
    speaking: false,
    muted: true,
    voiceMode: 'global',
    joined: false,
    updatedAt: Date.now()
  };

  players.set(id, { id, ws, state: defaultState });

  safeSend(ws, {
    type: 'welcome',
    id,
    players: publicPlayerList()
  });

  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    const entry = players.get(id);
    if (!entry) return;
    const st = entry.state;

    switch (msg.type) {
      case 'join': {
        st.name = sanitizeText(msg.name, st.name, 22);
        st.vehicle = ALLOWED_VEHICLES.has(msg.vehicle) ? msg.vehicle : 'petit_taxi';
        st.color = sanitizeColor(
          msg.color,
          st.vehicle === 'petit_taxi' ? '#c8372d' : st.vehicle === 'grand_taxi' ? '#f5f2ea' : '#0f766e'
        );
        st.x = clampNum(msg.x, -1200, 1200, 0);
        st.z = clampNum(msg.z, -1200, 1200, 0);
        st.yaw = clampNum(msg.yaw, -Math.PI * 4, Math.PI * 4, 0);
        st.district = sanitizeText(msg.district, 'المعاريف', 40);
        st.street = sanitizeText(msg.street, 'شارع المسيرة الخضراء', 48);
        st.voiceMode = msg.voiceMode === 'proximity' ? 'proximity' : 'global';
        st.joined = true;
        st.updatedAt = Date.now();

        safeSend(ws, {
          type: 'joined',
          self: st,
          players: publicPlayerList().filter((p) => p.id !== id && p.joined)
        });

        broadcast({ type: 'player_join', player: st }, id);
        break;
      }

      case 'update': {
        if (!st.joined) return;
        st.x = clampNum(msg.x, -1200, 1200, st.x);
        st.z = clampNum(msg.z, -1200, 1200, st.z);
        st.yaw = clampNum(msg.yaw, -Math.PI * 4, Math.PI * 4, st.yaw);
        st.speed = clampNum(msg.speed, -60, 220, 0);
        if (typeof msg.district === 'string') {
          st.district = sanitizeText(msg.district, st.district, 40);
        }
        if (typeof msg.street === 'string') {
          st.street = sanitizeText(msg.street, st.street, 48);
        }
        st.updatedAt = Date.now();
        break;
      }

      case 'voice_state': {
        st.speaking = Boolean(msg.speaking);
        st.muted = Boolean(msg.muted);
        if (msg.voiceMode === 'proximity' || msg.voiceMode === 'global') {
          st.voiceMode = msg.voiceMode;
        }
        broadcast({
          type: 'voice_state',
          id,
          speaking: st.speaking,
          muted: st.muted,
          voiceMode: st.voiceMode
        }, id);
        break;
      }

      case 'horn': {
        if (!st.joined) return;
        broadcast({
          type: 'horn',
          id,
          x: st.x,
          z: st.z,
          pattern: msg.pattern === 'double' ? 'double' : 'single'
        }, id);
        break;
      }

      case 'chat': {
        if (!st.joined) return;
        const text = sanitizeText(msg.text, '', 140);
        if (!text) return;
        broadcast({
          type: 'chat',
          id,
          name: st.name,
          text,
          district: st.district,
          ts: Date.now()
        });
        break;
      }

      case 'rtc_signal': {
        const targetId = typeof msg.to === 'string' ? msg.to : '';
        const target = players.get(targetId);
        if (!target || !msg.signal) return;
        safeSend(target.ws, {
          type: 'rtc_signal',
          from: id,
          signal: msg.signal
        });
        break;
      }

      default:
        break;
    }
  });

  ws.on('close', () => {
    const entry = players.get(id);
    players.delete(id);
    if (entry && entry.state.joined) {
      broadcast({ type: 'player_leave', id });
    }
  });

  ws.on('error', () => {
    const entry = players.get(id);
    players.delete(id);
    if (entry && entry.state.joined) {
      broadcast({ type: 'player_leave', id });
    }
  });
});

// Broadcast compact world snapshots at 16Hz for smooth multiplayer driving
const snapshotInterval = setInterval(() => {
  if (players.size === 0) return;
  const active = [];
  for (const entry of players.values()) {
    if (!entry.state.joined) continue;
    const s = entry.state;
    active.push([
      s.id,
      Number(s.x.toFixed(2)),
      Number(s.z.toFixed(2)),
      Number(s.yaw.toFixed(3)),
      Math.round(s.speed),
      s.district,
      s.street,
      s.speaking ? 1 : 0,
      s.muted ? 1 : 0
    ]);
  }
  if (active.length === 0) return;
  const packet = JSON.stringify({ type: 'snap', t: Date.now(), p: active });
  for (const entry of players.values()) {
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(packet);
    }
  }
}, 62);

// Heartbeat to drop dead sockets cleanly
const heartbeatInterval = setInterval(() => {
  for (const [id, entry] of players.entries()) {
    if (!entry.ws.isAlive) {
      entry.ws.terminate();
      players.delete(id);
      if (entry.state.joined) {
        broadcast({ type: 'player_leave', id });
      }
      continue;
    }
    entry.ws.isAlive = false;
    entry.ws.ping();
  }
}, 25000);

server.listen(PORT, HOST, () => {
  console.log(`Casa Drive running at http://localhost:${PORT}`);
});

function shutdown() {
  clearInterval(snapshotInterval);
  clearInterval(heartbeatInterval);
  wss.close(() => {
    server.close(() => process.exit(0));
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
