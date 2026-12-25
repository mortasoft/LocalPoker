import crypto from 'node:crypto';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

// Configurar entorno de prueba ANTES de cargar app/config/db/socketHandler
process.env.JWT_SECRET = 'test-jwt-secret-mortapoker';
process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.ADMIN_PASSWORD = 'test-admin-secret';

interface UserRecord {
  id: string;
  username: string;
  password: string;
  chips: number;
  createdAt: Date;
  updatedAt: Date;
}

const usersStore = new Map<string, UserRecord>();

const mockPrisma = {
  user: {
    async findUnique({ where }: { where: { id?: string; username?: string } }) {
      if (where.id) {
        const found = usersStore.get(where.id);
        return found ? { ...found } : null;
      }
      if (where.username) {
        for (const u of usersStore.values()) {
          if (u.username === where.username) {
            return { ...u };
          }
        }
      }
      return null;
    },
    async create({
      data,
    }: {
      data: { username: string; password: string; chips?: number };
    }) {
      const now = new Date();
      const record: UserRecord = {
        id: crypto.randomUUID(),
        username: data.username,
        password: data.password,
        chips: data.chips ?? 10000,
        createdAt: now,
        updatedAt: now,
      };
      usersStore.set(record.id, record);
      return { ...record };
    },
    async update({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<UserRecord>;
    }) {
      const existing = usersStore.get(where.id);
      if (!existing) {
        throw new Error(`User ${where.id} not found`);
      }
      Object.assign(existing, data, { updatedAt: new Date() });
      return { ...existing };
    },
    async updateMany({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<UserRecord>;
    }) {
      const existing = usersStore.get(where.id);
      if (!existing) {
        return { count: 0 };
      }
      Object.assign(existing, data, { updatedAt: new Date() });
      return { count: 1 };
    },
    async findMany(args?: { select?: Record<string, boolean> }) {
      const list = Array.from(usersStore.values());
      if (!args?.select) {
        return list.map((u) => ({ ...u }));
      }
      return list.map((u) => {
        const picked: Record<string, any> = {};
        for (const [k, include] of Object.entries(args.select!)) {
          if (include) picked[k] = (u as any)[k];
        }
        return picked;
      });
    },
  },
  async $transaction(ops: Promise<any>[] | ((tx: any) => Promise<any>)) {
    if (Array.isArray(ops)) {
      return Promise.all(ops);
    }
    return ops(mockPrisma);
  },
  async $disconnect() {
    // no-op for in-memory stub
  },
};

// Inyectar stub en require.cache antes de importar módulos que dependen de ../src/db
const dbModulePath = require.resolve('../src/db');
require.cache[dbModulePath] = {
  id: dbModulePath,
  filename: dbModulePath,
  loaded: true,
  exports: { prisma: mockPrisma },
} as any;

// Cargar módulos tras configurar el stub y variables de entorno
const app = require('../src/app').default;
const { setupSocketIO } = require('../src/socket/socketHandler');
const { lobbyManager } = require('../src/engine/lobbyManager');
const { createRateLimiter } = require('../src/middlewares/rateLimitMiddleware');

class MockSocket extends EventEmitter {
  public id: string;
  public handshake: { auth: { token?: string }; query: { token?: string } };
  public emitted: { event: string; payload: any }[] = [];
  private rooms: Set<string> = new Set();
  private server: MockServer;

  constructor(id: string, token: string | undefined, server: MockServer) {
    super();
    this.id = id;
    this.handshake = { auth: { token }, query: {} };
    this.server = server;
  }

  emit(event: string | symbol, ...args: any[]): boolean {
    if (typeof event === 'string') {
      this.emitted.push({ event, payload: args[0] });
    }
    return super.emit(event, ...args);
  }

  async trigger(event: string, ...args: any[]): Promise<void> {
    const listeners = this.listeners(event);
    for (const fn of listeners) {
      await fn(...args);
    }
  }

  join(room: string): void {
    this.rooms.add(room);
    this.server.addToRoom(room, this.id);
  }

  leave(room: string): void {
    this.rooms.delete(room);
    this.server.removeFromRoom(room, this.id);
  }

  disconnect(): void {
    for (const r of Array.from(this.rooms)) {
      this.leave(r);
    }
    this.server.sockets.sockets.delete(this.id);
  }
}

class MockServer extends EventEmitter {
  private middlewares: ((socket: any, next: (err?: Error) => void) => void)[] = [];
  public sockets = {
    sockets: new Map<string, MockSocket>(),
    adapter: {
      rooms: new Map<string, Set<string>>(),
    },
  };

  use(fn: (socket: any, next: (err?: Error) => void) => void): void {
    this.middlewares.push(fn);
  }

  to(room: string) {
    return {
      emit: (event: string, payload: any) => {
        const ids = this.sockets.adapter.rooms.get(room);
        if (!ids) return;
        for (const id of ids) {
          this.sockets.sockets.get(id)?.emit(event, payload);
        }
      },
    };
  }

  addToRoom(room: string, socketId: string): void {
    let set = this.sockets.adapter.rooms.get(room);
    if (!set) {
      set = new Set();
      this.sockets.adapter.rooms.set(room, set);
    }
    set.add(socketId);
  }

  removeFromRoom(room: string, socketId: string): void {
    const set = this.sockets.adapter.rooms.get(room);
    if (!set) return;
    set.delete(socketId);
    if (set.size === 0) {
      this.sockets.adapter.rooms.delete(room);
    }
  }

  async connectClient(id: string, token?: string): Promise<MockSocket> {
    const socket = new MockSocket(id, token, this);
    for (const mw of this.middlewares) {
      await new Promise<void>((resolve, reject) => {
        mw(socket, (err?: Error) => (err ? reject(err) : resolve()));
      });
    }
    this.sockets.sockets.set(id, socket);
    super.emit('connection', socket);
    return socket;
  }
}

describe('REST API & Socket.io Integration', () => {
  let httpServer: http.Server;
  let baseUrl: string;
  let mockIo: MockServer;

  before(async () => {
    httpServer = http.createServer(app);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    mockIo = new MockServer();
    setupSocketIO(mockIo as any, { showdownResetMs: 50, disconnectGraceMs: 0 });
  });

  after(async () => {
    usersStore.clear();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  it('registra, valida entradas, inicia sesión y consulta /api/auth/me', async () => {
    // Username inválido
    const badUser = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'a', password: 'password123' }),
    });
    assert.equal(badUser.status, 400);

    // Password corto
    const badPass = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Alice_1', password: '123' }),
    });
    assert.equal(badPass.status, 400);

    // Registro válido
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Alice_1', password: 'password123' }),
    });
    assert.equal(reg.status, 201);
    const regData = (await reg.json()) as any;
    assert.ok(regData.token);
    assert.equal(regData.user.chips, 10000);

    // Duplicado (mensaje neutro anti-enumeración)
    const dup = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Alice_1', password: 'password123' }),
    });
    assert.equal(dup.status, 400);
    const dupData = (await dup.json()) as any;
    assert.doesNotMatch(dupData.error, /ya está registrado/i);
    assert.match(dupData.error, /No se pudo completar el registro/i);

    // Login
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Alice_1', password: 'password123' }),
    });
    assert.equal(login.status, 200);

    // /me
    const me = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.equal(me.status, 200);
    const meData = (await me.json()) as any;
    assert.equal(meData.username, 'Alice_1');
  });

  it('valida blinds al crear salas y lista salas activas', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'LobbyOwner', password: 'password123' }),
    });
    const { token } = (await reg.json()) as any;

    // Blinds inválidos
    const badFloat = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ smallBlind: 10.5, bigBlind: 20 }),
    });
    assert.equal(badFloat.status, 400);

    const badOrder = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ smallBlind: 50, bigBlind: 20 }),
    });
    assert.equal(badOrder.status, 400);

    // Sala por defecto (Sin límite de tiempo y saldo inicial 10000)
    const defaultRes = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ smallBlind: 10, bigBlind: 20 }),
    });
    assert.equal(defaultRes.status, 201);
    const defaultCreated = (await defaultRes.json()) as any;
    assert.equal(defaultCreated.lobby.turnTimerSeconds, null);
    assert.equal(defaultCreated.lobby.startingChips, 10000);

    // Validación de startingChips
    const badChipsLow = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ smallBlind: 10, bigBlind: 20, startingChips: 50 }),
    });
    assert.equal(badChipsLow.status, 400);

    // Sala válida
    const ok = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        smallBlind: 25,
        bigBlind: 50,
        turnTimerSeconds: 45,
        startingChips: 2500,
      }),
    });
    assert.equal(ok.status, 201);
    const created = (await ok.json()) as any;
    assert.match(created.lobby.id, /^[A-Z0-9]{5}$/);
    assert.equal(created.lobby.turnTimerSeconds, 45);
    assert.equal(created.lobby.startingChips, 2500);

    // Sala sin límite de tiempo y validaciones de turnTimerSeconds
    const badTimerLow = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ smallBlind: 10, bigBlind: 20, turnTimerSeconds: 2 }),
    });
    assert.equal(badTimerLow.status, 400);

    const badTimerHigh = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ smallBlind: 10, bigBlind: 20, turnTimerSeconds: 500 }),
    });
    assert.equal(badTimerHigh.status, 400);

    const noTimerRes = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        smallBlind: 10,
        bigBlind: 20,
        turnTimerSeconds: null,
        showWinProbability: false,
      }),
    });
    assert.equal(noTimerRes.status, 201);
    const noTimerCreated = (await noTimerRes.json()) as any;
    assert.equal(noTimerCreated.lobby.turnTimerSeconds, null);
    assert.equal(noTimerCreated.lobby.showWinProbability, false);

    const badProb = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ smallBlind: 10, bigBlind: 20, showWinProbability: 'si' }),
    });
    assert.equal(badProb.status, 400);

    const list = await fetch(`${baseUrl}/api/lobbies`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(list.status, 200);
    const lobbies = (await list.json()) as any[];
    assert.ok(
      lobbies.some(
        (l) =>
          l.id === created.lobby.id &&
          l.turnTimerSeconds === 45 &&
          l.startingChips === 2500 &&
          l.showWinProbability === true
      )
    );
    assert.ok(
      lobbies.some(
        (l) =>
          l.id === noTimerCreated.lobby.id &&
          l.turnTimerSeconds === null &&
          l.showWinProbability === false
      )
    );

    lobbyManager.deleteLobby(defaultCreated.lobby.id);
    lobbyManager.deleteLobby(created.lobby.id);
    lobbyManager.deleteLobby(noTimerCreated.lobby.id);
  });

  it('aplica rate limiting (HTTP 429) cuando se excede el límite configurado', () => {
    const prev = process.env.DISABLE_RATE_LIMIT;
    delete process.env.DISABLE_RATE_LIMIT;

    try {
      const limiter = createRateLimiter({ windowMs: 10_000, max: 2, message: 'Límite alcanzado' });
      const fakeReq: any = { ip: '127.0.0.99', socket: { remoteAddress: '127.0.0.99' } };
      let nextCalls = 0;
      let statusCode = 200;
      let jsonBody: any = null;
      const fakeRes: any = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(body: any) {
          jsonBody = body;
          return this;
        },
      };

      limiter(fakeReq, fakeRes, () => {
        nextCalls++;
      });
      limiter(fakeReq, fakeRes, () => {
        nextCalls++;
      });
      assert.equal(nextCalls, 2);

      limiter(fakeReq, fakeRes, () => {
        nextCalls++;
      });
      assert.equal(nextCalls, 2);
      assert.equal(statusCode, 429);
      assert.equal(jsonBody.error, 'Límite alcanzado');
    } finally {
      if (prev !== undefined) {
        process.env.DISABLE_RATE_LIMIT = prev;
      }
    }
  });

  it('autentica sockets, previene multimesa, juega mano completa, persiste fichas y limpia salas vacías', async () => {
    // Rechazar sin token y con token inválido
    await assert.rejects(() => mockIo.connectClient('bad-1', undefined), /Token/);
    await assert.rejects(() => mockIo.connectClient('bad-2', 'invalid.jwt.token'), /Token/);

    // Crear 2 usuarios vía REST
    const r1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'SockAlice', password: 'password123' }),
    });
    const u1 = (await r1.json()) as any;

    const r2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'SockBob', password: 'password123' }),
    });
    const u2 = (await r2.json()) as any;

    const lobby1 = lobbyManager.createLobby('PK-TEST1', 10, 20);
    const lobby2 = lobbyManager.createLobby('PK-TEST2', 10, 20);

    const s1 = await mockIo.connectClient('sock-1', u1.token);
    const s2 = await mockIo.connectClient('sock-2', u2.token);

    await s1.trigger('join_lobby', 'PK-TEST1');
    await s2.trigger('join_lobby', 'PK-TEST1');

    // Bloqueo multimesa para s1
    await s1.trigger('join_lobby', 'PK-TEST2');
    const multiErr = s1.emitted.find((e) => e.event === 'error_message');
    assert.ok(multiErr);
    assert.match(multiErr.payload, /Ya estás en la sala PK-TEST1/);

    // Chat válido y rechazo por longitud
    await s1.trigger('chat_message', 'Hola mesa');
    assert.ok(s2.emitted.some((e) => e.event === 'chat_message' && e.payload.text === 'Hola mesa'));
    await s1.trigger('chat_message', 'x'.repeat(501));
    assert.ok(s1.emitted.some((e) => e.event === 'error_message' && /500/.test(e.payload)));

    // Ready ambos -> inicia mano
    await s1.trigger('player_ready');
    await s2.trigger('player_ready');
    assert.equal(lobby1.stage, 'PRE_FLOP');

    // Verificar enmascaramiento de cartas
    const lastUpdateS1 = [...s1.emitted].reverse().find((e) => e.event === 'table_update')!.payload;
    const p1Self = lastUpdateS1.players.find((p: any) => p.id === u1.user.id);
    const p2Masked = lastUpdateS1.players.find((p: any) => p.id === u2.user.id);
    assert.notDeepEqual(p1Self.cards, ['?', '?']);
    assert.deepEqual(p2Masked.cards, ['?', '?']);

    // Rechazar player_ready durante partida
    await s1.trigger('player_ready');
    assert.ok(s1.emitted.some((e) => e.event === 'error_message' && /partida en curso/.test(e.payload)));

    // Jugador en turno hace fold -> SHOWDOWN y persistencia en BD
    const turnPlayer = lobby1.players[lobby1.currentTurn];
    const turnSocket = turnPlayer.id === u1.user.id ? s1 : s2;
    await turnSocket.trigger('game_action', { action: 'fold' });
    assert.equal(lobby1.stage, 'SHOWDOWN');

    // Verificar persistencia en el store
    const dbU1 = await mockPrisma.user.findUnique({ where: { id: u1.user.id } });
    const dbU2 = await mockPrisma.user.findUnique({ where: { id: u2.user.id } });
    assert.equal((dbU1?.chips ?? 0) + (dbU2?.chips ?? 0), 20000);
    assert.notEqual(dbU1?.chips, 10000);

    // Esperar reset automático (50ms)
    await new Promise((r) => setTimeout(r, 90));
    assert.equal(lobby1.stage, 'WAITING');

    // Salir ambos -> limpia lobby vacío
    await s1.trigger('leave_lobby');
    await s2.trigger('leave_lobby');
    assert.equal(lobbyManager.getLobby('PK-TEST1'), undefined);

    lobbyManager.deleteLobby(lobby2.id);
    s1.disconnect();
    s2.disconnect();
  });

  it('auto-resuelve turno de jugador desconectado en mitad de una mano', async () => {
    const r1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'DiscA', password: 'password123' }),
    });
    const u1 = (await r1.json()) as any;

    const r2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'DiscB', password: 'password123' }),
    });
    const u2 = (await r2.json()) as any;

    const lobby = lobbyManager.createLobby('PK-DISC1', 10, 20);
    const s1 = await mockIo.connectClient('disc-1', u1.token);
    const s2 = await mockIo.connectClient('disc-2', u2.token);

    await s1.trigger('join_lobby', 'PK-DISC1');
    await s2.trigger('join_lobby', 'PK-DISC1');
    await s1.trigger('player_ready');
    await s2.trigger('player_ready');

    const turnPlayer = lobby.players[lobby.currentTurn];
    const discSocket = turnPlayer.id === u1.user.id ? s1 : s2;
    const staySocket = turnPlayer.id === u1.user.id ? s2 : s1;

    // Desconexión en su turno -> auto-fold -> SHOWDOWN
    await discSocket.trigger('disconnect');
    assert.equal(lobby.stage, 'SHOWDOWN');

    // Esperar reset y salir el jugador restante -> elimina sala
    await new Promise((r) => setTimeout(r, 90));
    assert.equal(lobby.stage, 'WAITING');
    assert.equal(lobby.players.length, 1);

    await staySocket.trigger('leave_lobby');
    assert.equal(lobbyManager.getLobby('PK-DISC1'), undefined);
    staySocket.disconnect();
  });

  it('soporta invitados, avatar en join_lobby, player_rebuy, table_reaction y temporizador de turno', async () => {
    const g1Res = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'InvitadoVIP',
        avatarColor: '#eab308',
        avatarIcon: '👑',
      }),
    });
    assert.equal(g1Res.status, 200);
    const g1 = (await g1Res.json()) as any;
    assert.equal(g1.user.isGuest, true);
    assert.equal(g1.user.chips, 10000);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${g1.token}` },
    });
    assert.equal(meRes.status, 200);
    const meData = (await meRes.json()) as any;
    assert.equal(meData.username, 'InvitadoVIP');
    assert.equal(meData.isGuest, true);

    const g2Res = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'InvitadoDos' }),
    });
    const g2 = (await g2Res.json()) as any;

    const timerIo = new MockServer();
    setupSocketIO(timerIo as any, { showdownResetMs: 120, turnDurationMs: 70 });

    const lobby = lobbyManager.createLobby('PK-FEAT1', 10, 20, 30_000, true, 2500);
    const s1 = await timerIo.connectClient('feat-1', g1.token);
    const s2 = await timerIo.connectClient('feat-2', g2.token);

    await s1.trigger('join_lobby', {
      lobbyId: 'PK-FEAT1',
      avatarColor: '#eab308',
      avatarIcon: '👑',
    });
    await s2.trigger('join_lobby', 'PK-FEAT1');

    const p1 = lobby.getPlayer(g1.user.id)!;
    assert.equal(p1.avatarColor, '#eab308');
    assert.equal(p1.avatarIcon, '👑');
    assert.equal(p1.chips, 2500);

    // Reacciones: válida se emite, inválida se ignora
    await s1.trigger('table_reaction', '🔥');
    assert.ok(
      s2.emitted.some((e) => e.event === 'table_reaction' && e.payload.emoji === '🔥')
    );
    await s1.trigger('table_reaction', 'INVALID_EMOJI');
    assert.equal(
      s2.emitted.filter((e) => e.event === 'table_reaction').length,
      1
    );

    // Rebuy rechazado si tiene fichas > 0
    await s1.trigger('player_rebuy');
    assert.ok(
      s1.emitted.some((e) => e.event === 'error_message' && /sin fichas/.test(e.payload))
    );

    // Rebuy permitido cuando chips === 0 en WAITING (recarga al startingChips de la mesa)
    p1.chips = 0;
    await s1.trigger('player_rebuy');
    assert.equal(p1.chips, 2500);

    // Iniciar partida y esperar vencimiento del temporizador de turno (80ms) -> auto-fold -> SHOWDOWN
    await s1.trigger('player_ready');
    await s2.trigger('player_ready');
    assert.equal(lobby.stage, 'PRE_FLOP');
    assert.ok(lobby.turnDeadline);

    await new Promise((r) => setTimeout(r, 110));
    assert.equal(lobby.stage, 'SHOWDOWN');

    // Esperar reset automático (120ms) y limpiar
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(lobby.stage, 'WAITING');

    await s1.trigger('leave_lobby');
    await s2.trigger('leave_lobby');
    assert.equal(lobbyManager.getLobby('PK-FEAT1'), undefined);
    s1.disconnect();
    s2.disconnect();
  });

  it('preserva sala y partida al recargar dentro del período de gracia y limpia al expirar', async () => {
    const g1Res = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ReloadA' }),
    });
    const g1 = (await g1Res.json()) as any;

    const g2Res = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ReloadB' }),
    });
    const g2 = (await g2Res.json()) as any;

    const graceIo = new MockServer();
    setupSocketIO(graceIo as any, {
      showdownResetMs: 120,
      turnDurationMs: 5000,
      disconnectGraceMs: 120,
    });

    const lobby = lobbyManager.createLobby('PK-RELOAD', 10, 20);
    let s1 = await graceIo.connectClient('rel-1a', g1.token);
    await s1.trigger('join_lobby', 'PK-RELOAD');

    // 1) Recargar estando solo en WAITING: desconecta y reconecta antes de 120ms -> no borra la sala
    await s1.trigger('disconnect');
    s1.disconnect();
    assert.ok(lobbyManager.getLobby('PK-RELOAD'));
    assert.equal(lobby.players.length, 1);

    await new Promise((r) => setTimeout(r, 40));
    s1 = await graceIo.connectClient('rel-1b', g1.token);
    await s1.trigger('join_lobby', 'PK-RELOAD');
    assert.equal(lobby.getPlayer(g1.user.id)?.isActive, true);

    // 2) Iniciar mano y recargar en su turno -> no auto-foldea, conserva cartas y turno
    const s2 = await graceIo.connectClient('rel-2', g2.token);
    await s2.trigger('join_lobby', 'PK-RELOAD');
    await s1.trigger('player_ready');
    await s2.trigger('player_ready');
    assert.equal(lobby.stage, 'PRE_FLOP');

    const turnId = lobby.players[lobby.currentTurn].id;
    const isG1Turn = turnId === g1.user.id;
    const turnSock = isG1Turn ? s1 : s2;
    const turnToken = isG1Turn ? g1.token : g2.token;
    const savedCards = lobby.getPlayer(turnId)!.cards.map((c: any) => c.toShortString());

    await turnSock.trigger('disconnect');
    turnSock.disconnect();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(lobby.stage, 'PRE_FLOP');

    const reconnectedSock = await graceIo.connectClient('rel-reconn', turnToken);
    await reconnectedSock.trigger('join_lobby', 'PK-RELOAD');
    assert.equal(lobby.stage, 'PRE_FLOP');
    assert.equal(lobby.players[lobby.currentTurn].id, turnId);
    assert.deepEqual(
      lobby.getPlayer(turnId)!.cards.map((c: any) => c.toShortString()),
      savedCards
    );

    // 3) Si no reconecta tras expirar la gracia (>120ms), sí se auto-foldea
    await reconnectedSock.trigger('disconnect');
    reconnectedSock.disconnect();
    await new Promise((r) => setTimeout(r, 170));
    assert.equal(lobby.stage, 'SHOWDOWN');

    // Esperar reset y limpiar el jugador restante
    await new Promise((r) => setTimeout(r, 150));
    const staySock = isG1Turn ? s2 : s1;
    await staySock.trigger('leave_lobby');
    staySock.disconnect();
    assert.equal(lobbyManager.getLobby('PK-RELOAD'), undefined);
  });

  it('protege endpoints admin y permite listar usuarios y restablecer contraseña', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'AdminTarget', password: 'oldPassword1' }),
    });
    assert.equal(reg.status, 201);

    // Sin header o clave incorrecta -> 401
    const noAuth = await fetch(`${baseUrl}/api/admin/users`);
    assert.equal(noAuth.status, 401);

    const wrongAuth = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { 'x-admin-password': 'wrong-password' },
    });
    assert.equal(wrongAuth.status, 401);

    // Listar usuarios sin exponer password
    const listRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { 'x-admin-password': 'test-admin-secret' },
    });
    assert.equal(listRes.status, 200);
    const listData = (await listRes.json()) as any;
    const found = listData.users.find((u: any) => u.username === 'AdminTarget');
    assert.ok(found);
    assert.equal(found.password, undefined);

    // Validaciones de reset-password
    const shortReset = await fetch(`${baseUrl}/api/admin/users/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': 'test-admin-secret',
      },
      body: JSON.stringify({ username: 'AdminTarget', newPassword: '123' }),
    });
    assert.equal(shortReset.status, 400);

    const missingReset = await fetch(`${baseUrl}/api/admin/users/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': 'test-admin-secret',
      },
      body: JSON.stringify({ username: 'NoExiste99', newPassword: 'newPassword1' }),
    });
    assert.equal(missingReset.status, 404);

    // Reset válido -> clave vieja falla, clave nueva inicia sesión
    const okReset = await fetch(`${baseUrl}/api/admin/users/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-password': 'test-admin-secret',
      },
      body: JSON.stringify({ username: 'AdminTarget', newPassword: 'newPassword1' }),
    });
    assert.equal(okReset.status, 200);

    const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'AdminTarget', password: 'oldPassword1' }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'AdminTarget', password: 'newPassword1' }),
    });
    assert.equal(newLogin.status, 200);
  });

  it('respeta salas configuradas sin límite de tiempo (turnDeadline null, sin auto-fold)', async () => {
    const g1 = (await (
      await fetch(`${baseUrl}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'NoTimerA' }),
      })
    ).json()) as any;
    const g2 = (await (
      await fetch(`${baseUrl}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'NoTimerB' }),
      })
    ).json()) as any;

    const noTimerIo = new MockServer();
    setupSocketIO(noTimerIo as any, { showdownResetMs: 50, disconnectGraceMs: 0 });

    const lobby = lobbyManager.createLobby('NOTIM', 10, 20, 0);
    const s1 = await noTimerIo.connectClient('nt-1', g1.token);
    const s2 = await noTimerIo.connectClient('nt-2', g2.token);

    await s1.trigger('join_lobby', 'NOTIM');
    await s2.trigger('join_lobby', 'NOTIM');
    await s1.trigger('player_ready');
    await s2.trigger('player_ready');

    assert.equal(lobby.stage, 'PRE_FLOP');
    assert.equal(lobby.turnDeadline, null);

    await new Promise((r) => setTimeout(r, 80));
    assert.equal(lobby.stage, 'PRE_FLOP');

    await s1.trigger('leave_lobby');
    await s2.trigger('leave_lobby');
    await new Promise((r) => setTimeout(r, 80));
    s1.disconnect();
    s2.disconnect();
    assert.equal(lobbyManager.getLobby('NOTIM'), undefined);
  });

  it('respeta la opción allowRebuy: false en API y rechaza player_rebuy', async () => {
    const g1 = (await (
      await fetch(`${baseUrl}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'NoRebuyPlayer' }),
      })
    ).json()) as any;

    const createRes = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${g1.token}`,
      },
      body: JSON.stringify({ smallBlind: 10, bigBlind: 20, allowRebuy: false }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as any;
    assert.equal(created.lobby.allowRebuy, false);

    const noRebuyIo = new MockServer();
    setupSocketIO(noRebuyIo as any, { showdownResetMs: 50, disconnectGraceMs: 0 });
    const s1 = await noRebuyIo.connectClient('nr-1', g1.token);

    await s1.trigger('join_lobby', created.lobby.id);
    const lobby = lobbyManager.getLobby(created.lobby.id)!;
    assert.equal(lobby.allowRebuy, false);

    const player = lobby.getPlayer(g1.user.id)!;
    player.chips = 0;

    await s1.trigger('player_rebuy');
    const lastError = s1.emitted.filter((e) => e.event === 'error_message').pop();
    assert.equal(lastError?.payload, 'Esta mesa no permite recargar fichas.');
    assert.equal(player.chips, 0);

    await s1.trigger('leave_lobby');
    s1.disconnect();
    assert.equal(lobbyManager.getLobby(created.lobby.id), undefined);
  });

  it('oculta mesas privadas de GET /api/lobbies pero permite unirse por código', async () => {
    const g1 = (await (
      await fetch(`${baseUrl}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'PrivHost' }),
      })
    ).json()) as any;

    const privRes = await fetch(`${baseUrl}/api/lobbies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${g1.token}`,
      },
      body: JSON.stringify({ smallBlind: 10, bigBlind: 20, isPrivate: true }),
    });
    assert.equal(privRes.status, 201);
    const privData = (await privRes.json()) as any;
    assert.equal(privData.lobby.isPrivate, true);

    const listRes = await fetch(`${baseUrl}/api/lobbies`, {
      headers: { Authorization: `Bearer ${g1.token}` },
    });
    const listData = (await listRes.json()) as any[];
    assert.equal(listData.some((l) => l.id === privData.lobby.id), false);

    lobbyManager.deleteLobby(privData.lobby.id);
  });

  it('restaura las fichas anteriores cuando un jugador sale y vuelve a entrar a la misma sala', async () => {
    const g1 = (await (
      await fetch(`${baseUrl}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'RejoinHost' }),
      })
    ).json()) as any;
    const g2 = (await (
      await fetch(`${baseUrl}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'RejoinGuest' }),
      })
    ).json()) as any;

    const rejoinIo = new MockServer();
    setupSocketIO(rejoinIo as any, { showdownResetMs: 50, disconnectGraceMs: 0 });
    const lobby = lobbyManager.createLobby('REJOIN1', 10, 20, 0, true, 10000);

    const s1 = await rejoinIo.connectClient('rj-1', g1.token);
    const s2 = await rejoinIo.connectClient('rj-2', g2.token);

    await s1.trigger('join_lobby', 'REJOIN1');
    await s2.trigger('join_lobby', 'REJOIN1');

    const p2 = lobby.getPlayer(g2.user.id)!;
    p2.chips = 3500;

    await s2.trigger('leave_lobby');
    assert.equal(lobby.getPlayer(g2.user.id), undefined);

    await s2.trigger('join_lobby', 'REJOIN1');
    const p2Rejoined = lobby.getPlayer(g2.user.id)!;
    assert.equal(p2Rejoined.chips, 3500);

    await s1.trigger('leave_lobby');
    await s2.trigger('leave_lobby');
    s1.disconnect();
    s2.disconnect();
    assert.equal(lobbyManager.getLobby('REJOIN1'), undefined);
  });
});
