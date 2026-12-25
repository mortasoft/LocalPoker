"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listLobbies = listLobbies;
exports.createLobby = createLobby;
const crypto_1 = require("crypto");
const lobbyManager_1 = require("../engine/lobbyManager");
const MAX_BLIND_AMOUNT = 1_000_000;
const MIN_TURN_SECONDS = 5;
const MAX_TURN_SECONDS = 300;
const DEFAULT_TURN_SECONDS = null;
const DEFAULT_STARTING_CHIPS = 10_000;
const MIN_STARTING_CHIPS = 100;
const MAX_STARTING_CHIPS = 10_000_000;
const ROOM_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function parseTurnTimerSeconds(value) {
    if (value === undefined) {
        return { ok: true, seconds: DEFAULT_TURN_SECONDS };
    }
    if (value === null || value === false || value === 0 || value === '0' || value === '') {
        return { ok: true, seconds: null };
    }
    if (typeof value === 'number') {
        if (!Number.isInteger(value) || value < MIN_TURN_SECONDS || value > MAX_TURN_SECONDS) {
            return { ok: false };
        }
        return { ok: true, seconds: value };
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!/^\d+$/.test(trimmed)) {
            return { ok: false };
        }
        const parsed = Number(trimmed);
        if (!Number.isSafeInteger(parsed) || parsed < MIN_TURN_SECONDS || parsed > MAX_TURN_SECONDS) {
            return { ok: false };
        }
        return { ok: true, seconds: parsed };
    }
    return { ok: false };
}
function parseStrictPositiveInt(value, max = MAX_BLIND_AMOUNT) {
    if (typeof value === 'number') {
        if (!Number.isInteger(value) || value <= 0 || value > max) {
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
        if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > max) {
            return null;
        }
        return parsed;
    }
    return null;
}
function generateUniqueRoomCode() {
    for (let attempt = 0; attempt < 20; attempt++) {
        let code = '';
        for (let i = 0; i < 5; i++) {
            code += ROOM_CHARS.charAt((0, crypto_1.randomInt)(0, ROOM_CHARS.length));
        }
        if (!lobbyManager_1.lobbyManager.getLobby(code)) {
            return code;
        }
    }
    return null;
}
function listLobbies(req, res) {
    const lobbies = lobbyManager_1.lobbyManager.getAllLobbies();
    res.json(lobbies);
}
function createLobby(req, res) {
    const { smallBlind, bigBlind, turnTimerSeconds, showWinProbability, startingChips, allowRebuy, maxRebuys, blindIncreaseMinutes, isPrivate } = req.body ?? {};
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
    const parsedTimer = parseTurnTimerSeconds(turnTimerSeconds);
    if (!parsedTimer.ok) {
        res.status(400).json({
            error: `El tiempo por turno debe ser 0 (sin límite) o un entero entre ${MIN_TURN_SECONDS} y ${MAX_TURN_SECONDS} segundos.`,
        });
        return;
    }
    let parsedShowWinProb = true;
    if (showWinProbability !== undefined) {
        if (typeof showWinProbability !== 'boolean') {
            res.status(400).json({
                error: 'showWinProbability debe ser un valor booleano.',
            });
            return;
        }
        parsedShowWinProb = showWinProbability;
    }
    let parsedAllowRebuy = true;
    if (allowRebuy !== undefined) {
        if (typeof allowRebuy !== 'boolean') {
            res.status(400).json({
                error: 'allowRebuy debe ser un valor booleano.',
            });
            return;
        }
        parsedAllowRebuy = allowRebuy;
    }
    let parsedMaxRebuys = null;
    if (maxRebuys !== undefined && maxRebuys !== null && maxRebuys !== '') {
        const parsed = parseStrictPositiveInt(maxRebuys, 100);
        if (parsed === null) {
            res.status(400).json({
                error: 'maxRebuys debe ser un entero positivo entre 1 y 100, o null para ilimitadas.',
            });
            return;
        }
        parsedMaxRebuys = parsed;
    }
    let parsedBlindIncreaseMinutes = null;
    if (blindIncreaseMinutes !== undefined && blindIncreaseMinutes !== null && blindIncreaseMinutes !== '') {
        const parsed = parseStrictPositiveInt(blindIncreaseMinutes, 120);
        if (parsed === null) {
            res.status(400).json({
                error: 'blindIncreaseMinutes debe ser un entero positivo entre 1 y 120, o null.',
            });
            return;
        }
        parsedBlindIncreaseMinutes = parsed;
    }
    let parsedIsPrivate = false;
    if (isPrivate !== undefined) {
        if (typeof isPrivate !== 'boolean') {
            res.status(400).json({
                error: 'isPrivate debe ser un valor booleano.',
            });
            return;
        }
        parsedIsPrivate = isPrivate;
    }
    const minChips = Math.max(MIN_STARTING_CHIPS, bb);
    let parsedStartingChips = Math.max(DEFAULT_STARTING_CHIPS, bb);
    if (startingChips !== undefined && startingChips !== null && startingChips !== '') {
        const parsed = parseStrictPositiveInt(startingChips, MAX_STARTING_CHIPS);
        if (parsed === null || parsed < minChips) {
            res.status(400).json({
                error: `El saldo inicial debe ser un entero entre ${minChips} y ${MAX_STARTING_CHIPS}.`,
            });
            return;
        }
        parsedStartingChips = parsed;
    }
    const roomCode = generateUniqueRoomCode();
    if (!roomCode) {
        res.status(503).json({
            error: 'No se pudo generar un código de sala disponible. Intenta de nuevo.',
        });
        return;
    }
    const turnDurationMs = parsedTimer.seconds ? parsedTimer.seconds * 1000 : 0;
    try {
        const table = lobbyManager_1.lobbyManager.createLobby(roomCode, sb, bb, turnDurationMs, parsedShowWinProb, parsedStartingChips, parsedAllowRebuy, parsedIsPrivate, parsedMaxRebuys, parsedBlindIncreaseMinutes);
        res.status(201).json({
            message: 'Sala creada con éxito.',
            lobby: {
                id: table.id,
                smallBlind: table.smallBlindAmount,
                bigBlind: table.bigBlindAmount,
                startingChips: table.startingChips,
                turnTimerSeconds: parsedTimer.seconds,
                showWinProbability: table.showWinProbability,
                allowRebuy: table.allowRebuy,
                maxRebuys: table.maxRebuys,
                blindIncreaseMinutes: table.blindIncreaseMinutes,
                isPrivate: table.isPrivate,
                playerCount: 0,
                maxPlayers: 8,
                stage: table.stage,
            },
        });
    }
    catch (err) {
        res.status(400).json({ error: err.message || 'Error al crear la sala.' });
    }
}
