"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setupSocketIO = setupSocketIO;
const crypto_1 = require("crypto");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const db_1 = require("../db");
const config_1 = require("../config");
const lobbyManager_1 = require("../engine/lobbyManager");
const Player_1 = require("../engine/Player");
const CHAT_MAX_MESSAGES = 5;
const CHAT_WINDOW_MS = 5000;
const CHAT_MAX_LENGTH = 500;
const REACTION_MAX_PER_WINDOW = 5;
const REACTION_WINDOW_MS = 5000;
const ALLOWED_REACTIONS = new Set(['🔥', '👏', '😂', '😱', '💎', '🃏', '💰', '😎', '💀', '🎉']);
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
function sanitizeColor(color, fallback = '#10b981') {
    if (typeof color === 'string' && HEX_COLOR_REGEX.test(color.trim())) {
        return color.trim();
    }
    return fallback;
}
function sanitizeIcon(icon, fallback = '') {
    if (typeof icon === 'string') {
        return Array.from(icon.trim()).slice(0, 2).join('');
    }
    return fallback;
}
function setupSocketIO(io, options = {}) {
    const showdownResetMs = options.showdownResetMs ?? 12000;
    const overrideTurnDurationMs = options.turnDurationMs;
    const disconnectGraceMs = options.disconnectGraceMs ?? 15000;
    // Encapsulated state per Socket.IO server instance
    const socketData = new Map();
    const userLobbyMap = new Map();
    const resetTimers = new Map();
    const turnTimers = new Map();
    const disconnectTimers = new Map();
    const chatTimestamps = new Map();
    const reactionTimestamps = new Map();
    function clearDisconnectTimer(userId) {
        const existing = disconnectTimers.get(userId);
        if (existing) {
            clearTimeout(existing);
            disconnectTimers.delete(userId);
        }
    }
    function clearResetTimer(lobbyId) {
        const existing = resetTimers.get(lobbyId);
        if (existing) {
            clearTimeout(existing);
            resetTimers.delete(lobbyId);
        }
    }
    function clearTurnTimer(lobbyId) {
        const existing = turnTimers.get(lobbyId);
        if (existing) {
            clearTimeout(existing);
            turnTimers.delete(lobbyId);
        }
    }
    function cleanupLobbyIfEmpty(table) {
        if (table.players.length === 0) {
            clearResetTimer(table.id);
            clearTurnTimer(table.id);
            lobbyManager_1.lobbyManager.deleteLobby(table.id);
        }
    }
    function processInactiveTurns(table) {
        const maxSteps = Math.max(1, table.players.length * 4);
        let steps = 0;
        while (steps < maxSteps &&
            table.stage !== 'WAITING' &&
            table.stage !== 'SHOWDOWN' &&
            table.currentTurn !== -1) {
            const currentPlayer = table.players[table.currentTurn];
            if (!currentPlayer || currentPlayer.isActive || disconnectTimers.has(currentPlayer.id)) {
                break;
            }
            const canCheck = currentPlayer.currentBet === table.currentHighestBet;
            const action = canCheck ? 'check' : 'fold';
            table.executeAction(currentPlayer.id, action);
            console.log(`Auto-acción para jugador desconectado ${currentPlayer.username}: ${action}`);
            steps++;
        }
    }
    function syncTurnTimer(table) {
        clearTurnTimer(table.id);
        if (table.stage === 'WAITING' ||
            table.stage === 'SHOWDOWN' ||
            table.currentTurn === -1 ||
            !table.players[table.currentTurn]) {
            table.turnDeadline = null;
            return;
        }
        const effectiveTurnMs = table.turnDurationMs <= 0 ? 0 : (overrideTurnDurationMs ?? table.turnDurationMs);
        if (effectiveTurnMs <= 0) {
            table.turnDeadline = null;
            return;
        }
        const turnPlayerId = table.players[table.currentTurn].id;
        table.turnDurationMs = effectiveTurnMs;
        table.turnDeadline = Date.now() + effectiveTurnMs;
        const timer = setTimeout(async () => {
            turnTimers.delete(table.id);
            if (lobbyManager_1.lobbyManager.getLobby(table.id) !== table)
                return;
            if (table.stage === 'WAITING' || table.stage === 'SHOWDOWN')
                return;
            if (table.currentTurn === -1)
                return;
            const currentPlayer = table.players[table.currentTurn];
            if (!currentPlayer || currentPlayer.id !== turnPlayerId)
                return;
            const canCheck = currentPlayer.currentBet === table.currentHighestBet;
            const action = canCheck ? 'check' : 'fold';
            try {
                table.executeAction(currentPlayer.id, action);
                console.log(`Tiempo agotado para ${currentPlayer.username}: auto-${action}`);
                processInactiveTurns(table);
                await handlePostActionState(table);
            }
            catch (err) {
                console.error('Error al auto-accionar por tiempo agotado:', err);
            }
        }, effectiveTurnMs);
        turnTimers.set(table.id, timer);
    }
    async function handlePostActionState(table) {
        if (table.stage === 'SHOWDOWN') {
            clearTurnTimer(table.id);
            table.turnDeadline = null;
            await persistChips(table);
            broadcastTableState(io, table, socketData);
            clearResetTimer(table.id);
            const timer = setTimeout(() => {
                resetTableToWaiting(table);
            }, showdownResetMs);
            resetTimers.set(table.id, timer);
        }
        else {
            syncTurnTimer(table);
            broadcastTableState(io, table, socketData);
        }
    }
    function resetTableToWaiting(table) {
        resetTimers.delete(table.id);
        clearTurnTimer(table.id);
        if (table.stage !== 'SHOWDOWN') {
            return;
        }
        const removedPlayers = table.resetToWaiting();
        for (const p of removedPlayers) {
            const tracked = userLobbyMap.get(p.id);
            if (tracked && tracked.lobbyId === table.id) {
                userLobbyMap.delete(p.id);
            }
        }
        console.log(`Mesa ${table.id} reseteada a estado WAITING.`);
        if (table.players.length === 0) {
            cleanupLobbyIfEmpty(table);
            return;
        }
        broadcastTableState(io, table, socketData);
    }
    // Middleware to authenticate socket connections
    io.use((socket, next) => {
        const rawToken = socket.handshake.auth?.token || socket.handshake.query?.token;
        const token = typeof rawToken === 'string' ? rawToken : '';
        if (!token) {
            return next(new Error('Autenticación fallida: Token no proporcionado.'));
        }
        try {
            const decoded = jsonwebtoken_1.default.verify(token, config_1.config.jwtSecret);
            socket.user = decoded;
            next();
        }
        catch {
            return next(new Error('Autenticación fallida: Token inválido.'));
        }
    });
    io.on('connection', (socket) => {
        const user = socket.user;
        console.log(`Cliente conectado: ${user.username} (Socket: ${socket.id})`);
        socketData.set(socket.id, { userId: user.id, lobbyId: null });
        // 1. Join a lobby (accepts string or { lobbyId, avatarColor, avatarIcon })
        socket.on('join_lobby', async (payload) => {
            try {
                const rawLobbyId = typeof payload === 'string' ? payload : payload?.lobbyId;
                if (typeof rawLobbyId !== 'string' || rawLobbyId.trim().length === 0) {
                    socket.emit('error_message', 'ID de sala inválido.');
                    return;
                }
                const cleanLobbyId = rawLobbyId.trim().toUpperCase();
                const table = lobbyManager_1.lobbyManager.getLobby(cleanLobbyId);
                if (!table) {
                    socket.emit('error_message', 'La sala no existe.');
                    return;
                }
                const requestedColor = typeof payload === 'object' && payload
                    ? sanitizeColor(payload.avatarColor, user.avatarColor || '#10b981')
                    : sanitizeColor(user.avatarColor, '#10b981');
                const requestedIcon = typeof payload === 'object' && payload
                    ? sanitizeIcon(payload.avatarIcon, user.avatarIcon || '')
                    : sanitizeIcon(user.avatarIcon, '');
                // Prevent multi-table chip duplication
                const existingSession = userLobbyMap.get(user.id);
                if (existingSession && existingSession.lobbyId !== cleanLobbyId) {
                    const otherTable = lobbyManager_1.lobbyManager.getLobby(existingSession.lobbyId);
                    if (otherTable && otherTable.getPlayer(user.id)) {
                        socket.emit('error_message', `Ya estás en la sala ${existingSession.lobbyId}. Sal de esa sala antes de unirte a otra.`);
                        return;
                    }
                    userLobbyMap.delete(user.id);
                }
                // Disassociate stale socket if reconnecting from a new tab/connection
                if (existingSession &&
                    existingSession.lobbyId === cleanLobbyId &&
                    existingSession.socketId !== socket.id) {
                    const oldSocket = io.sockets.sockets.get(existingSession.socketId);
                    if (oldSocket) {
                        oldSocket.leave(cleanLobbyId);
                    }
                    socketData.set(existingSession.socketId, { userId: user.id, lobbyId: null });
                }
                let player = table.getPlayer(user.id);
                if (player) {
                    clearDisconnectTimer(user.id);
                    player.isActive = true;
                    player.avatarColor = requestedColor;
                    player.avatarIcon = requestedIcon;
                    console.log(`Jugador ${user.username} reconectó a la sala ${cleanLobbyId}`);
                }
                else {
                    if (table.players.length >= 8) {
                        // Join as spectator when table is full
                        table.spectators.set(user.id, { id: user.id, username: user.username });
                        socket.join(cleanLobbyId);
                        socketData.set(socket.id, { userId: user.id, lobbyId: cleanLobbyId });
                        console.log(`Espectador ${user.username} se unió a la sala ${cleanLobbyId}`);
                        broadcastTableState(io, table, socketData);
                        return;
                    }
                    if (!user.isGuest && !user.id.startsWith('guest_')) {
                        const dbUser = await db_1.prisma.user.findUnique({ where: { id: user.id } });
                        if (!dbUser) {
                            socket.emit('error_message', 'Usuario no encontrado en base de datos.');
                            return;
                        }
                    }
                    const savedChips = table.departedChips.get(user.id);
                    const startingChips = savedChips !== undefined ? savedChips : table.startingChips;
                    if (savedChips !== undefined) {
                        table.departedChips.delete(user.id);
                    }
                    player = new Player_1.Player(user.id, user.username, startingChips, requestedColor, requestedIcon);
                    // If joining mid-hand, sit out until next round
                    if (table.stage !== 'WAITING') {
                        player.isFolded = true;
                    }
                    table.addPlayer(player);
                    console.log(`Jugador ${user.username} se unió a la sala ${cleanLobbyId}`);
                }
                userLobbyMap.set(user.id, { lobbyId: cleanLobbyId, socketId: socket.id });
                socketData.set(socket.id, { userId: user.id, lobbyId: cleanLobbyId });
                socket.join(cleanLobbyId);
                broadcastTableState(io, table, socketData);
            }
            catch (err) {
                socket.emit('error_message', err.message || 'Error al unirse al lobby.');
            }
        });
        // 2. Player toggles ready
        socket.on('player_ready', async () => {
            const metadata = socketData.get(socket.id);
            if (!metadata || !metadata.lobbyId) {
                socket.emit('error_message', 'No estás en ninguna sala.');
                return;
            }
            const table = lobbyManager_1.lobbyManager.getLobby(metadata.lobbyId);
            if (!table)
                return;
            if (table.stage !== 'WAITING') {
                socket.emit('error_message', 'No puedes cambiar el estado listo durante una partida en curso.');
                return;
            }
            const player = table.getPlayer(metadata.userId);
            if (!player)
                return;
            if (player.chips <= 0) {
                socket.emit('error_message', 'No tienes fichas suficientes para jugar. Usa Recargar fichas.');
                return;
            }
            player.isReady = !player.isReady;
            console.log(`Jugador ${player.username} marcó listura como: ${player.isReady}`);
            const activePlayers = table.players.filter((p) => p.isActive);
            const readyWithChips = activePlayers.filter((p) => p.isReady && !p.isSittingOut && p.chips > 0);
            if (activePlayers.length >= 2 &&
                readyWithChips.length === activePlayers.length &&
                table.stage === 'WAITING') {
                try {
                    table.startGame();
                    console.log(`Partida iniciada automáticamente en sala ${table.id}`);
                    await handlePostActionState(table);
                }
                catch (err) {
                    io.to(table.id).emit('error_message', err.message || 'Error al iniciar la partida.');
                }
            }
            else {
                broadcastTableState(io, table, socketData);
            }
        });
        // 2b. Toggle sit out (descansar entre manos)
        socket.on('toggle_sit_out', () => {
            const metadata = socketData.get(socket.id);
            if (!metadata || !metadata.lobbyId)
                return;
            const table = lobbyManager_1.lobbyManager.getLobby(metadata.lobbyId);
            if (!table)
                return;
            const player = table.getPlayer(metadata.userId);
            if (!player)
                return;
            player.isSittingOut = !player.isSittingOut;
            if (player.isSittingOut) {
                player.isReady = false;
            }
            broadcastTableState(io, table, socketData);
        });
        // 2c. Free rebuy when chips === 0 in WAITING
        socket.on('player_rebuy', async () => {
            const metadata = socketData.get(socket.id);
            if (!metadata || !metadata.lobbyId) {
                socket.emit('error_message', 'No estás en ninguna sala.');
                return;
            }
            const table = lobbyManager_1.lobbyManager.getLobby(metadata.lobbyId);
            if (!table)
                return;
            if (!table.allowRebuy) {
                socket.emit('error_message', 'Esta mesa no permite recargar fichas.');
                return;
            }
            if (table.stage !== 'WAITING') {
                socket.emit('error_message', 'Solo puedes recargar fichas entre manos.');
                return;
            }
            const player = table.getPlayer(metadata.userId);
            if (!player)
                return;
            if (player.chips > 0) {
                socket.emit('error_message', 'Solo puedes recargar cuando te quedas sin fichas.');
                return;
            }
            const usedRebuys = table.rebuysUsed.get(metadata.userId) ?? 0;
            if (table.maxRebuys !== null && usedRebuys >= table.maxRebuys) {
                socket.emit('error_message', 'Has alcanzado el límite de recargas en esta mesa.');
                return;
            }
            const rebuyAmount = table.startingChips;
            player.chips = rebuyAmount;
            table.rebuysUsed.set(metadata.userId, usedRebuys + 1);
            if (!user.isGuest && !user.id.startsWith('guest_')) {
                try {
                    await db_1.prisma.user.updateMany({
                        where: { id: user.id },
                        data: { chips: rebuyAmount },
                    });
                }
                catch (err) {
                    console.error('Error al persistir rebuy en BD:', err);
                }
            }
            broadcastTableState(io, table, socketData);
        });
        // 3. Player actions (fold, check, call, raise)
        socket.on('game_action', async (data) => {
            const metadata = socketData.get(socket.id);
            if (!metadata || !metadata.lobbyId) {
                socket.emit('error_message', 'No estás en ninguna sala.');
                return;
            }
            if (!data || typeof data !== 'object' || typeof data.action !== 'string') {
                socket.emit('error_message', 'Formato de acción inválido.');
                return;
            }
            const table = lobbyManager_1.lobbyManager.getLobby(metadata.lobbyId);
            if (!table)
                return;
            try {
                table.executeAction(metadata.userId, data.action, data.amount);
                console.log(`Acción ejecutada: ${user.username} -> ${data.action} ${data.amount ?? ''}`);
                processInactiveTurns(table);
                await handlePostActionState(table);
            }
            catch (err) {
                socket.emit('error_message', err.message || 'Acción inválida.');
            }
        });
        // 4. Leave Lobby
        socket.on('leave_lobby', async () => {
            const metadata = socketData.get(socket.id);
            if (!metadata || !metadata.lobbyId)
                return;
            clearDisconnectTimer(metadata.userId);
            const lobbyId = metadata.lobbyId;
            const table = lobbyManager_1.lobbyManager.getLobby(lobbyId);
            if (table) {
                const player = table.getPlayer(metadata.userId);
                if (player) {
                    if (table.stage !== 'WAITING' && table.stage !== 'SHOWDOWN') {
                        player.isActive = false;
                        if (!player.isAllIn) {
                            table.foldPlayer(player.id);
                            processInactiveTurns(table);
                            await handlePostActionState(table);
                        }
                        else {
                            broadcastTableState(io, table, socketData);
                        }
                    }
                    else {
                        table.removePlayer(player.id);
                        userLobbyMap.delete(player.id);
                        cleanupLobbyIfEmpty(table);
                        if (table.players.length > 0) {
                            broadcastTableState(io, table, socketData);
                        }
                    }
                }
            }
            socket.leave(lobbyId);
            socketData.set(socket.id, { userId: metadata.userId, lobbyId: null });
        });
        // 5. Chat message
        socket.on('chat_message', (message) => {
            const metadata = socketData.get(socket.id);
            if (!metadata || !metadata.lobbyId)
                return;
            if (typeof message !== 'string')
                return;
            const trimmed = message.trim();
            if (trimmed.length === 0 || trimmed.length > CHAT_MAX_LENGTH) {
                if (trimmed.length > CHAT_MAX_LENGTH) {
                    socket.emit('error_message', `El mensaje no puede exceder ${CHAT_MAX_LENGTH} caracteres.`);
                }
                return;
            }
            const now = Date.now();
            const recent = (chatTimestamps.get(user.id) || []).filter((ts) => now - ts < CHAT_WINDOW_MS);
            if (recent.length >= CHAT_MAX_MESSAGES) {
                socket.emit('error_message', 'Estás enviando mensajes demasiado rápido.');
                return;
            }
            recent.push(now);
            chatTimestamps.set(user.id, recent);
            const table = lobbyManager_1.lobbyManager.getLobby(metadata.lobbyId);
            const player = table?.getPlayer(user.id);
            io.to(metadata.lobbyId).emit('chat_message', {
                id: (0, crypto_1.randomUUID)(),
                senderId: user.id,
                sender: user.username,
                avatarColor: player?.avatarColor || user.avatarColor || '#10b981',
                avatarIcon: player?.avatarIcon || user.avatarIcon || '',
                text: trimmed,
                timestamp: now,
            });
        });
        // 6. Floating table reactions
        socket.on('table_reaction', (emoji) => {
            const metadata = socketData.get(socket.id);
            if (!metadata || !metadata.lobbyId)
                return;
            if (typeof emoji !== 'string' || !ALLOWED_REACTIONS.has(emoji)) {
                return;
            }
            const now = Date.now();
            const recent = (reactionTimestamps.get(user.id) || []).filter((ts) => now - ts < REACTION_WINDOW_MS);
            if (recent.length >= REACTION_MAX_PER_WINDOW) {
                return;
            }
            recent.push(now);
            reactionTimestamps.set(user.id, recent);
            const table = lobbyManager_1.lobbyManager.getLobby(metadata.lobbyId);
            const player = table?.getPlayer(user.id);
            io.to(metadata.lobbyId).emit('table_reaction', {
                id: (0, crypto_1.randomUUID)(),
                playerId: user.id,
                username: user.username,
                avatarColor: player?.avatarColor || user.avatarColor || '#10b981',
                emoji,
                timestamp: now,
            });
        });
        async function finalizeDisconnect(userId, lobbyId) {
            disconnectTimers.delete(userId);
            const table = lobbyManager_1.lobbyManager.getLobby(lobbyId);
            if (!table) {
                userLobbyMap.delete(userId);
                return;
            }
            const player = table.getPlayer(userId);
            if (!player || player.isActive)
                return;
            if (table.stage === 'WAITING') {
                table.removePlayer(player.id);
                userLobbyMap.delete(player.id);
                cleanupLobbyIfEmpty(table);
                if (table.players.length > 0) {
                    broadcastTableState(io, table, socketData);
                }
            }
            else if (table.stage !== 'SHOWDOWN') {
                try {
                    processInactiveTurns(table);
                    await handlePostActionState(table);
                }
                catch (err) {
                    console.error('Error al auto-accionar jugador desconectado:', err);
                }
            }
        }
        socket.on('disconnect', async () => {
            console.log(`Cliente desconectado: ${user.username} (Socket: ${socket.id})`);
            const metadata = socketData.get(socket.id);
            socketData.delete(socket.id);
            if (!metadata || !metadata.lobbyId)
                return;
            const lobbyId = metadata.lobbyId;
            // Ignore disconnect from an old socket replaced by reconnection
            const currentSession = userLobbyMap.get(metadata.userId);
            if (currentSession && currentSession.socketId !== socket.id) {
                return;
            }
            const table = lobbyManager_1.lobbyManager.getLobby(lobbyId);
            if (!table) {
                userLobbyMap.delete(metadata.userId);
                return;
            }
            const player = table.getPlayer(metadata.userId);
            if (!player)
                return;
            player.isActive = false;
            console.log(`Jugador ${player.username} marcado como Inactivo.`);
            if (table.stage === 'SHOWDOWN') {
                broadcastTableState(io, table, socketData);
                return;
            }
            if (disconnectGraceMs <= 0) {
                await finalizeDisconnect(metadata.userId, lobbyId);
                return;
            }
            broadcastTableState(io, table, socketData);
            clearDisconnectTimer(metadata.userId);
            const timer = setTimeout(() => {
                void finalizeDisconnect(metadata.userId, lobbyId);
            }, disconnectGraceMs);
            disconnectTimers.set(metadata.userId, timer);
        });
    });
}
async function persistChips(table) {
    console.log(`\n================ SHOWDOWN EN MESA: ${table.id} ================`);
    console.log(`Cartas Comunitarias: ${table.communityCards.map((c) => c.toString()).join(' ')}`);
    if (table.showdownResults) {
        console.log(`Ganadores:`);
        for (const w of table.showdownResults.winners) {
            console.log(` - ${w.username} ganó ${w.amountWon} fichas con: ${w.handName} [${w.cards.join(' ')}]`);
        }
        console.log(`Manos mostradas:`);
        for (const h of table.showdownResults.allPlayerHands) {
            console.log(` - ${h.username}: [${h.cards.join(' ')}] (${h.handName})`);
        }
    }
    console.log(`=============================================================\n`);
    const registeredPlayers = table.players.filter((p) => !p.id.startsWith('guest_'));
    if (registeredPlayers.length === 0) {
        return;
    }
    try {
        await db_1.prisma.$transaction(registeredPlayers.map((player) => db_1.prisma.user.updateMany({
            where: { id: player.id },
            data: { chips: player.chips },
        })));
        console.log(`Fichas actualizadas en base de datos para la mesa ${table.id}`);
    }
    catch (err) {
        console.error('Error al persistir fichas en BD:', err);
    }
}
/**
 * Returns clean representations of the table, masking card details of other players.
 */
function getMaskedTableState(table, recipientUserId) {
    return {
        id: table.id,
        smallBlind: table.smallBlindAmount,
        bigBlind: table.bigBlindAmount,
        startingChips: table.startingChips,
        showWinProbability: table.showWinProbability,
        allowRebuy: table.allowRebuy,
        maxRebuys: table.maxRebuys,
        isPrivate: table.isPrivate,
        blindIncreaseMinutes: table.blindIncreaseMinutes,
        nextBlindIncreaseAt: table.nextBlindIncreaseAt,
        blindLevel: table.blindLevel,
        handsPlayed: table.handsPlayed,
        biggestPot: table.biggestPot,
        spectatorCount: table.spectators.size,
        stage: table.stage,
        communityCards: table.communityCards.map((c) => c.toShortString()),
        pot: table.getTotalPot(),
        currentHighestBet: table.currentHighestBet,
        minRaise: table.minRaise,
        dealerIndex: table.dealerIndex,
        sbIndex: table.sbIndex,
        bbIndex: table.bbIndex,
        currentTurn: table.currentTurn,
        nextTurn: table.getNextTurnIndex(),
        turnDeadline: table.turnDeadline,
        turnDurationMs: table.turnDurationMs,
        lastEvent: table.lastEvent,
        lastActionSummary: table.lastActionSummary,
        showdownResults: table.showdownResults,
        players: table.players.map((p) => {
            const isSelf = p.id === recipientUserId;
            const showCards = isSelf || (table.stage === 'SHOWDOWN' && !table.wasWonByFold && !p.isFolded);
            return {
                id: p.id,
                username: p.username,
                avatarColor: p.avatarColor,
                avatarIcon: p.avatarIcon,
                chips: p.chips,
                currentBet: p.currentBet,
                totalRoundBet: p.totalRoundBet,
                isFolded: p.isFolded,
                isAllIn: p.isAllIn,
                isReady: p.isReady,
                isSittingOut: p.isSittingOut,
                rebuysRemaining: table.maxRebuys !== null
                    ? Math.max(0, table.maxRebuys - (table.rebuysUsed.get(p.id) ?? 0))
                    : null,
                handsWon: table.handsWon.get(p.id) ?? 0,
                netChips: p.chips -
                    table.startingChips -
                    (table.rebuysUsed.get(p.id) ?? 0) * table.startingChips,
                isActive: p.isActive,
                lastAction: p.lastAction,
                cards: showCards
                    ? p.cards.map((c) => c.toShortString())
                    : p.cards.length > 0
                        ? ['?', '?']
                        : [],
            };
        }),
    };
}
function broadcastTableState(io, table, socketData) {
    const socketsInRoom = io.sockets.adapter.rooms.get(table.id);
    if (!socketsInRoom)
        return;
    for (const socketId of socketsInRoom) {
        const socket = io.sockets.sockets.get(socketId);
        if (socket) {
            const metadata = socketData.get(socketId);
            if (metadata) {
                const state = getMaskedTableState(table, metadata.userId);
                socket.emit('table_update', state);
            }
        }
    }
}
