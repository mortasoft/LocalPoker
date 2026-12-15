import { randomInt } from 'crypto';
import { Response } from 'express';
import { lobbyManager } from '../engine/lobbyManager';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';

const MAX_BLIND_AMOUNT = 1_000_000;
const ROOM_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function parseStrictPositiveInt(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value <= 0 || value > MAX_BLIND_AMOUNT) {
      return null;
    }
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) {
      return null;
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > MAX_BLIND_AMOUNT) {
      return null;
    }
    return parsed;
  }
  return null;
}

function generateUniqueRoomCode(): string | null {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = 'PK-';
    for (let i = 0; i < 4; i++) {
      code += ROOM_CHARS.charAt(randomInt(0, ROOM_CHARS.length));
    }
    if (!lobbyManager.getLobby(code)) {
      return code;
    }
  }
  return null;
}

export function listLobbies(req: AuthenticatedRequest, res: Response): void {
  const lobbies = lobbyManager.getAllLobbies();
  res.json(lobbies);
}

export function createLobby(req: AuthenticatedRequest, res: Response): void {
  const { smallBlind, bigBlind } = req.body ?? {};

  const hasSB = smallBlind !== undefined && smallBlind !== null && smallBlind !== '';
  const hasBB = bigBlind !== undefined && bigBlind !== null && bigBlind !== '';

  let sb = 10;
  let bb = 20;

  if (hasSB) {
    const parsedSB = parseStrictPositiveInt(smallBlind);
    if (parsedSB === null) {
      res.status(400).json({
        error: `La ciega pequeña debe ser un entero positivo entre 1 y ${MAX_BLIND_AMOUNT}.`,
      });
      return;
    }
    sb = parsedSB;
    if (!hasBB) {
      bb = sb * 2;
    }
  }

  if (hasBB) {
    const parsedBB = parseStrictPositiveInt(bigBlind);
    if (parsedBB === null) {
      res.status(400).json({
        error: `La ciega grande debe ser un entero positivo entre 1 y ${MAX_BLIND_AMOUNT}.`,
      });
      return;
    }
    bb = parsedBB;
    if (!hasSB) {
      sb = Math.max(1, Math.floor(bb / 2));
    }
  }

  if (bb < sb) {
    res.status(400).json({
      error: 'La ciega grande debe ser mayor o igual que la ciega pequeña.',
    });
    return;
  }

  const roomCode = generateUniqueRoomCode();
  if (!roomCode) {
    res.status(503).json({
      error: 'No se pudo generar un código de sala disponible. Intenta de nuevo.',
    });
    return;
  }

  try {
    const table = lobbyManager.createLobby(roomCode, sb, bb);
    res.status(201).json({
      message: 'Sala creada con éxito.',
      lobby: {
        id: table.id,
        smallBlind: table.smallBlindAmount,
        bigBlind: table.bigBlindAmount,
        playerCount: 0,
        maxPlayers: 8,
        stage: table.stage,
      },
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Error al crear la sala.' });
  }
}
