"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Table = void 0;
const Deck_1 = require("./Deck");
const HandEvaluator_1 = require("./HandEvaluator");
class Table {
    id;
    players = [];
    deck;
    communityCards = [];
    stage = 'WAITING';
    dealerIndex = 0;
    sbIndex = -1;
    bbIndex = -1;
    currentTurn = -1;
    currentHighestBet = 0;
    minRaise = 0;
    lastRaiseAmount = 0;
    smallBlindAmount;
    bigBlindAmount;
    showWinProbability;
    startingChips;
    allowRebuy;
    maxRebuys;
    isPrivate;
    blindIncreaseMinutes;
    nextBlindIncreaseAt = null;
    blindLevel = 1;
    handsPlayed = 0;
    biggestPot = 0;
    departedChips = new Map();
    rebuysUsed = new Map();
    handsWon = new Map();
    spectators = new Map();
    hasActedMap = new Map();
    wasWonByFold = false;
    turnDeadline = null;
    turnDurationMs = 0;
    eventSeq = 0;
    lastEvent = null;
    lastActionSummary = null;
    cannotRaiseSet = new Set();
    // Showdown result details to send to client
    showdownResults = null;
    constructor(id, smallBlind = 10, bigBlind = 20, turnDurationMs = null, showWinProbability = true, startingChips = 10_000, allowRebuy = true, isPrivate = false, maxRebuys = null, blindIncreaseMinutes = null) {
        this.id = id;
        this.deck = new Deck_1.Deck();
        this.smallBlindAmount = smallBlind;
        this.bigBlindAmount = bigBlind;
        this.turnDurationMs = turnDurationMs && turnDurationMs > 0 ? turnDurationMs : 0;
        this.showWinProbability = showWinProbability;
        this.startingChips = startingChips > 0 ? Math.floor(startingChips) : 10_000;
        this.allowRebuy = allowRebuy;
        this.maxRebuys = maxRebuys !== null && maxRebuys > 0 ? Math.floor(maxRebuys) : null;
        this.isPrivate = isPrivate;
        this.blindIncreaseMinutes =
            blindIncreaseMinutes !== null && blindIncreaseMinutes > 0
                ? Math.floor(blindIncreaseMinutes)
                : null;
    }
    addPlayer(player) {
        if (this.players.find((p) => p.id === player.id)) {
            return;
        }
        this.players.push(player);
    }
    removePlayer(playerId) {
        const idx = this.players.findIndex((p) => p.id === playerId);
        if (idx === -1)
            return;
        this.departedChips.set(playerId, this.players[idx].chips);
        const wasTurn = this.currentTurn === idx;
        this.players.splice(idx, 1);
        if (this.players.length === 0) {
            this.dealerIndex = 0;
            this.sbIndex = -1;
            this.bbIndex = -1;
            this.currentTurn = -1;
            return;
        }
        if (this.dealerIndex > idx) {
            this.dealerIndex--;
        }
        else if (this.dealerIndex >= this.players.length) {
            this.dealerIndex = 0;
        }
        if (this.sbIndex > idx) {
            this.sbIndex--;
        }
        else if (this.sbIndex === idx) {
            this.sbIndex = -1;
        }
        if (this.bbIndex > idx) {
            this.bbIndex--;
        }
        else if (this.bbIndex === idx) {
            this.bbIndex = -1;
        }
        if (this.stage !== 'WAITING' && this.stage !== 'SHOWDOWN') {
            if (wasTurn) {
                this.currentTurn = idx % this.players.length;
                this.findNextActiveTurn();
            }
            else if (this.currentTurn > idx) {
                this.currentTurn--;
            }
        }
    }
    getPlayer(id) {
        return this.players.find((p) => p.id === id);
    }
    getPlayers() {
        return this.players;
    }
    getActivePlayersCount() {
        return this.players.filter((p) => p.isActive && !p.isFolded).length;
    }
    getInHandPlayersCount() {
        return this.players.filter((p) => !p.isFolded).length;
    }
    startGame() {
        const eligiblePlayers = this.players.filter((p) => p.isActive && !p.isSittingOut && p.chips > 0);
        if (eligiblePlayers.length < 2) {
            throw new Error('Necesitas al menos 2 jugadores activos con fichas para iniciar.');
        }
        this.handsPlayed += 1;
        if (this.blindIncreaseMinutes) {
            const now = Date.now();
            if (!this.nextBlindIncreaseAt) {
                this.nextBlindIncreaseAt = now + this.blindIncreaseMinutes * 60_000;
            }
            else if (now >= this.nextBlindIncreaseAt) {
                this.smallBlindAmount *= 2;
                this.bigBlindAmount *= 2;
                this.blindLevel += 1;
                this.nextBlindIncreaseAt = now + this.blindIncreaseMinutes * 60_000;
            }
        }
        this.stage = 'PRE_FLOP';
        this.communityCards = [];
        this.showdownResults = null;
        this.wasWonByFold = false;
        this.lastActionSummary = null;
        this.cannotRaiseSet.clear();
        // Reset players for new hand; inactive or zero-chip players sit out (folded)
        for (const p of this.players) {
            p.resetForNewRound();
            if (!p.isActive || p.isSittingOut || p.chips <= 0) {
                p.isFolded = true;
            }
        }
        this.deck.reset();
        // Assign Dealer, SB, BB among eligible players
        this.assignRoles();
        // Deal pocket cards (2 each) only to players in the hand
        for (let i = 0; i < 2; i++) {
            for (const p of this.players) {
                if (!p.isFolded) {
                    p.cards.push(this.deck.draw());
                }
            }
        }
        // Post Blinds
        const sbPlayer = this.players[this.sbIndex];
        const bbPlayer = this.players[this.bbIndex];
        const actualSB = Math.min(sbPlayer.chips, this.smallBlindAmount);
        sbPlayer.bet(actualSB);
        const actualBB = Math.min(bbPlayer.chips, this.bigBlindAmount);
        bbPlayer.bet(actualBB);
        this.currentHighestBet = Math.max(actualSB, actualBB);
        this.lastRaiseAmount = this.bigBlindAmount;
        this.minRaise = this.currentHighestBet + this.lastRaiseAmount;
        // Initialize acting tracker
        this.hasActedMap.clear();
        for (const p of this.players) {
            if (!p.isFolded && !p.isAllIn) {
                this.hasActedMap.set(p.id, false);
            }
        }
        // Pre-flop action starts left of Big Blind
        this.currentTurn = (this.bbIndex + 1) % this.players.length;
        this.findNextActiveTurn();
        this.lastEvent = {
            seq: ++this.eventSeq,
            type: 'deal',
            stage: this.stage,
        };
        // If blinds forced all-in such that no further betting is possible, run out immediately
        const nonAllInInHand = this.players.filter((p) => !p.isFolded && !p.isAllIn);
        const allMatched = nonAllInInHand.every((p) => p.currentBet >= this.currentHighestBet);
        if (nonAllInInHand.length === 0 || (nonAllInInHand.length === 1 && allMatched)) {
            this.advanceStage();
        }
    }
    findNextEligibleIndex(startAfterIndex) {
        const len = this.players.length;
        for (let step = 1; step <= len; step++) {
            const idx = (startAfterIndex + step) % len;
            const p = this.players[idx];
            if (p.isActive && !p.isFolded) {
                return idx;
            }
        }
        return -1;
    }
    assignRoles() {
        const eligibleCount = this.players.filter((p) => p.isActive && !p.isFolded).length;
        if (eligibleCount < 2) {
            throw new Error('No hay suficientes jugadores elegibles para asignar roles.');
        }
        const nextDealer = this.findNextEligibleIndex(this.dealerIndex);
        this.dealerIndex = nextDealer !== -1 ? nextDealer : 0;
        if (eligibleCount === 2) {
            // Heads-up: Dealer is SB, other eligible player is BB
            this.sbIndex = this.dealerIndex;
            this.bbIndex = this.findNextEligibleIndex(this.dealerIndex);
        }
        else {
            // 3+ players: SB is first eligible left of Dealer, BB is next
            this.sbIndex = this.findNextEligibleIndex(this.dealerIndex);
            this.bbIndex = this.findNextEligibleIndex(this.sbIndex);
        }
    }
    initBettingRound() {
        this.cannotRaiseSet.clear();
        this.currentHighestBet = 0;
        this.lastRaiseAmount = this.bigBlindAmount;
        this.minRaise = this.bigBlindAmount;
        for (const p of this.players) {
            p.resetForNewBettingRound();
        }
        this.hasActedMap.clear();
        for (const p of this.players) {
            if (!p.isFolded && !p.isAllIn) {
                this.hasActedMap.set(p.id, false);
            }
        }
        // Post-flop action starts with first player in hand (not folded, not all-in) left of Dealer
        this.currentTurn = (this.dealerIndex + 1) % this.players.length;
        this.findNextActiveTurn();
    }
    findNextActiveTurn() {
        if (this.players.length === 0) {
            this.currentTurn = -1;
            return;
        }
        let checkedCount = 0;
        while (checkedCount < this.players.length &&
            (this.players[this.currentTurn].isFolded || this.players[this.currentTurn].isAllIn)) {
            this.currentTurn = (this.currentTurn + 1) % this.players.length;
            checkedCount++;
        }
        if (checkedCount >= this.players.length) {
            this.currentTurn = -1;
        }
    }
    moveToNextTurn() {
        if (this.currentTurn === -1 || this.players.length === 0)
            return;
        this.currentTurn = (this.currentTurn + 1) % this.players.length;
        this.findNextActiveTurn();
    }
    /**
     * Action executed by a player
     * @param playerId player executing the action
     * @param action 'fold' | 'check' | 'call' | 'raise'
     * @param amount target bet size (total bet in this betting round)
     */
    executeAction(playerId, action, amount) {
        const player = this.getPlayer(playerId);
        if (!player)
            throw new Error('Jugador no encontrado');
        if (this.stage === 'WAITING' || this.stage === 'SHOWDOWN') {
            throw new Error('El juego no está en ronda de apuestas activa.');
        }
        if (this.currentTurn === -1 || this.players[this.currentTurn].id !== playerId) {
            throw new Error('No es tu turno');
        }
        player.actionTime = Date.now();
        let actionAmount;
        switch (action) {
            case 'fold':
                player.isFolded = true;
                player.lastAction = 'FOLD';
                this.hasActedMap.delete(player.id);
                this.cannotRaiseSet.delete(player.id);
                break;
            case 'check':
                if (player.currentBet !== this.currentHighestBet) {
                    throw new Error('No puedes pasar (check) si hay una apuesta mayor que la tuya.');
                }
                player.lastAction = 'CHECK';
                this.hasActedMap.set(player.id, true);
                break;
            case 'call': {
                const toCall = Math.max(0, this.currentHighestBet - player.currentBet);
                const actualCall = Math.min(player.chips, toCall);
                player.bet(actualCall);
                actionAmount = actualCall;
                player.lastAction = player.isAllIn ? 'ALL-IN' : 'CALL';
                if (player.isAllIn) {
                    this.hasActedMap.delete(player.id);
                }
                else {
                    this.hasActedMap.set(player.id, true);
                }
                break;
            }
            case 'raise': {
                if (typeof amount !== 'number' ||
                    !Number.isInteger(amount) ||
                    amount <= this.currentHighestBet) {
                    throw new Error(`Monto de subida inválido: debe ser un entero mayor a ${this.currentHighestBet}`);
                }
                if (this.cannotRaiseSet.has(player.id)) {
                    throw new Error('No puedes volver a subir tras un all-in incompleto.');
                }
                const maxTotalBet = player.chips + player.currentBet;
                if (amount > maxTotalBet) {
                    throw new Error('No tienes suficientes fichas para subir esa cantidad.');
                }
                const isAllInRaise = amount === maxTotalBet;
                if (amount < this.minRaise && !isAllInRaise) {
                    throw new Error(`La subida mínima es a ${this.minRaise}`);
                }
                const toAdd = amount - player.currentBet;
                const raiseIncrement = amount - this.currentHighestBet;
                const isFullRaise = raiseIncrement >= this.lastRaiseAmount;
                player.bet(toAdd);
                actionAmount = amount;
                this.currentHighestBet = amount;
                if (isFullRaise) {
                    this.lastRaiseAmount = raiseIncrement;
                    this.minRaise = this.currentHighestBet + this.lastRaiseAmount;
                    this.cannotRaiseSet.clear();
                    for (const p of this.players) {
                        if (!p.isFolded && !p.isAllIn && p.id !== player.id) {
                            this.hasActedMap.set(p.id, false);
                        }
                    }
                }
                else {
                    // Short all-in: reopens call/fold for others, but blocks re-raising for players who already acted
                    this.minRaise = this.currentHighestBet + this.lastRaiseAmount;
                    for (const p of this.players) {
                        if (!p.isFolded && !p.isAllIn && p.id !== player.id) {
                            if (this.hasActedMap.get(p.id) === true) {
                                this.cannotRaiseSet.add(p.id);
                            }
                            this.hasActedMap.set(p.id, false);
                        }
                    }
                }
                player.lastAction = player.isAllIn ? 'ALL-IN' : 'RAISE';
                if (player.isAllIn) {
                    this.hasActedMap.delete(player.id);
                }
                else {
                    this.hasActedMap.set(player.id, true);
                }
                break;
            }
            default:
                throw new Error('Acción no soportada');
        }
        this.lastActionSummary = {
            actorId: player.id,
            username: player.username,
            action: player.lastAction || action.toUpperCase(),
            amount: actionAmount,
        };
        this.lastEvent = {
            seq: ++this.eventSeq,
            type: 'action',
            actorId: playerId,
            action: player.lastAction || action.toUpperCase(),
            amount: actionAmount,
            stage: this.stage,
        };
        if (this.isBettingRoundComplete()) {
            this.advanceStage();
        }
        else {
            this.moveToNextTurn();
        }
    }
    /**
     * Forces a player to fold (e.g., when leaving a lobby mid-hand),
     * safely handling both in-turn and out-of-turn cases.
     */
    foldPlayer(playerId) {
        const player = this.getPlayer(playerId);
        if (!player || this.stage === 'WAITING' || this.stage === 'SHOWDOWN') {
            return;
        }
        if (player.isFolded || player.isAllIn) {
            return;
        }
        if (this.currentTurn !== -1 && this.players[this.currentTurn]?.id === playerId) {
            this.executeAction(playerId, 'fold');
            return;
        }
        player.isFolded = true;
        player.lastAction = 'FOLD';
        this.lastActionSummary = {
            actorId: player.id,
            username: player.username,
            action: 'FOLD',
        };
        this.hasActedMap.delete(player.id);
        this.cannotRaiseSet.delete(player.id);
        if (this.isBettingRoundComplete()) {
            this.advanceStage();
        }
    }
    isBettingRoundComplete() {
        const inHand = this.players.filter((p) => !p.isFolded);
        if (inHand.length <= 1) {
            return true;
        }
        for (const [playerId, acted] of this.hasActedMap.entries()) {
            const p = this.getPlayer(playerId);
            if (p && !p.isFolded && !p.isAllIn && !acted) {
                return false;
            }
        }
        for (const p of inHand) {
            if (!p.isAllIn && p.currentBet !== this.currentHighestBet) {
                return false;
            }
        }
        return true;
    }
    advanceStage() {
        const inHand = this.players.filter((p) => !p.isFolded);
        if (inHand.length === 0) {
            this.stage = 'SHOWDOWN';
            this.currentTurn = -1;
            return;
        }
        if (inHand.length === 1) {
            this.awardPotToSingleWinner(inHand[0]);
            return;
        }
        const nonAllInCount = inHand.filter((p) => !p.isAllIn).length;
        const isRunoutNeeded = nonAllInCount <= 1;
        if (isRunoutNeeded) {
            while (this.communityCards.length < 5) {
                this.dealCommunityCard();
            }
            this.stage = 'SHOWDOWN';
            this.evaluateShowdown();
            return;
        }
        if (this.stage === 'PRE_FLOP') {
            this.stage = 'FLOP';
            this.dealCommunityCard();
            this.dealCommunityCard();
            this.dealCommunityCard();
            this.initBettingRound();
            this.lastEvent = { seq: ++this.eventSeq, type: 'stage', stage: 'FLOP' };
        }
        else if (this.stage === 'FLOP') {
            this.stage = 'TURN';
            this.dealCommunityCard();
            this.initBettingRound();
            this.lastEvent = { seq: ++this.eventSeq, type: 'stage', stage: 'TURN' };
        }
        else if (this.stage === 'TURN') {
            this.stage = 'RIVER';
            this.dealCommunityCard();
            this.initBettingRound();
            this.lastEvent = { seq: ++this.eventSeq, type: 'stage', stage: 'RIVER' };
        }
        else if (this.stage === 'RIVER') {
            this.stage = 'SHOWDOWN';
            this.evaluateShowdown();
        }
    }
    dealCommunityCard() {
        this.communityCards.push(this.deck.draw());
    }
    awardPotToSingleWinner(winner) {
        const totalPot = this.players.reduce((sum, p) => sum + p.totalRoundBet, 0);
        winner.chips += totalPot;
        this.biggestPot = Math.max(this.biggestPot, totalPot);
        this.handsWon.set(winner.id, (this.handsWon.get(winner.id) ?? 0) + 1);
        this.wasWonByFold = true;
        this.currentTurn = -1;
        this.showdownResults = {
            winners: [
                {
                    playerId: winner.id,
                    username: winner.username,
                    handName: 'Todos se retiraron',
                    cards: [],
                    amountWon: totalPot,
                },
            ],
            allPlayerHands: this.players.map((p) => ({
                playerId: p.id,
                username: p.username,
                handName: p.isFolded ? 'Retirado' : 'Ganador por default',
                cards: [], // Never expose pocket cards when won without showdown
                isFolded: p.isFolded,
            })),
        };
        this.stage = 'SHOWDOWN';
        this.lastEvent = { seq: ++this.eventSeq, type: 'showdown', stage: 'SHOWDOWN' };
    }
    evaluateShowdown() {
        const pots = this.calculatePots();
        const winnersList = [];
        const allHands = {};
        for (const p of this.players) {
            if (!p.isFolded) {
                allHands[p.id] = HandEvaluator_1.HandEvaluator.evaluate7CardHand([
                    ...p.cards,
                    ...this.communityCards,
                ]);
            }
        }
        for (const pot of pots) {
            let bestHand = null;
            let potWinners = [];
            for (const pId of pot.eligiblePlayerIds) {
                const hand = allHands[pId];
                if (!hand)
                    continue;
                if (!bestHand) {
                    bestHand = hand;
                    potWinners = [pId];
                }
                else {
                    const comp = HandEvaluator_1.HandEvaluator.compareHands(hand, bestHand);
                    if (comp > 0) {
                        bestHand = hand;
                        potWinners = [pId];
                    }
                    else if (comp === 0) {
                        potWinners.push(pId);
                    }
                }
            }
            if (potWinners.length > 0 && bestHand) {
                const baseShare = Math.floor(pot.amount / potWinners.length);
                const remainder = pot.amount % potWinners.length;
                for (let i = 0; i < potWinners.length; i++) {
                    const winnerId = potWinners[i];
                    const winAmount = baseShare + (i < remainder ? 1 : 0);
                    const winnerPlayer = this.getPlayer(winnerId);
                    winnerPlayer.chips += winAmount;
                    const existingWinner = winnersList.find((w) => w.playerId === winnerId);
                    if (existingWinner) {
                        existingWinner.amountWon += winAmount;
                    }
                    else {
                        winnersList.push({
                            playerId: winnerId,
                            username: winnerPlayer.username,
                            handName: bestHand.name,
                            cards: bestHand.cards.map((c) => c.toShortString()),
                            amountWon: winAmount,
                        });
                    }
                }
            }
        }
        const showdownPot = winnersList.reduce((acc, w) => acc + w.amountWon, 0);
        this.biggestPot = Math.max(this.biggestPot, showdownPot);
        for (const w of winnersList) {
            this.handsWon.set(w.playerId, (this.handsWon.get(w.playerId) ?? 0) + 1);
        }
        this.wasWonByFold = false;
        this.currentTurn = -1;
        this.lastEvent = { seq: ++this.eventSeq, type: 'showdown', stage: 'SHOWDOWN' };
        this.showdownResults = {
            winners: winnersList,
            allPlayerHands: this.players.map((p) => {
                const evaluated = allHands[p.id];
                return {
                    playerId: p.id,
                    username: p.username,
                    handName: p.isFolded ? 'Retirado' : evaluated?.name || '',
                    cards: p.isFolded ? [] : p.cards.map((c) => c.toShortString()),
                    isFolded: p.isFolded,
                };
            }),
        };
    }
    /**
     * Calculates all main and side pots based on each player's total bet in the hand,
     * preserving dead money from folded players.
     */
    calculatePots() {
        const activeBettors = this.players.filter((p) => p.totalRoundBet > 0);
        if (activeBettors.length === 0)
            return [];
        const uniqueBets = Array.from(new Set(activeBettors.map((p) => p.totalRoundBet))).sort((a, b) => a - b);
        const pots = [];
        let cumulativeValue = 0;
        for (const betLevel of uniqueBets) {
            const potSlice = betLevel - cumulativeValue;
            let potAmount = 0;
            const eligiblePlayerIds = [];
            for (const player of this.players) {
                if (player.totalRoundBet >= betLevel) {
                    potAmount += potSlice;
                    if (!player.isFolded) {
                        eligiblePlayerIds.push(player.id);
                    }
                }
                else if (player.totalRoundBet > cumulativeValue) {
                    potAmount += player.totalRoundBet - cumulativeValue;
                }
            }
            if (potAmount > 0) {
                if (eligiblePlayerIds.length > 0) {
                    const prevPot = pots[pots.length - 1];
                    const sameEligible = prevPot &&
                        prevPot.eligiblePlayerIds.length === eligiblePlayerIds.length &&
                        prevPot.eligiblePlayerIds.every((id, idx) => id === eligiblePlayerIds[idx]);
                    if (sameEligible) {
                        prevPot.amount += potAmount;
                    }
                    else {
                        pots.push({
                            amount: potAmount,
                            eligiblePlayerIds,
                        });
                    }
                }
                else if (pots.length > 0) {
                    // Dead money from folded high-bettor stays in the highest active pot
                    pots[pots.length - 1].amount += potAmount;
                }
                else {
                    const fallbackEligible = this.players
                        .filter((p) => !p.isFolded)
                        .map((p) => p.id);
                    if (fallbackEligible.length > 0) {
                        pots.push({
                            amount: potAmount,
                            eligiblePlayerIds: fallbackEligible,
                        });
                    }
                }
            }
            cumulativeValue = betLevel;
        }
        return pots;
    }
    resetToWaiting() {
        this.stage = 'WAITING';
        this.communityCards = [];
        this.showdownResults = null;
        this.wasWonByFold = false;
        this.currentTurn = -1;
        this.lastEvent = { seq: ++this.eventSeq, type: 'showdown', stage: 'SHOWDOWN' };
        this.currentHighestBet = 0;
        this.minRaise = 0;
        this.lastRaiseAmount = 0;
        this.hasActedMap.clear();
        this.cannotRaiseSet.clear();
        this.turnDeadline = null;
        this.lastActionSummary = null;
        this.lastEvent = { seq: ++this.eventSeq, type: 'reset', stage: 'WAITING' };
        const removed = this.players.filter((p) => !p.isActive);
        for (const p of removed) {
            this.removePlayer(p.id);
        }
        for (const p of this.players) {
            p.resetForNewRound();
            p.isReady = false;
        }
        return removed;
    }
    getNextTurnIndex() {
        if (this.stage === 'WAITING' ||
            this.stage === 'SHOWDOWN' ||
            this.currentTurn === -1 ||
            this.players.length < 2) {
            return -1;
        }
        const inHand = this.players.filter((p) => !p.isFolded);
        if (inHand.length <= 1) {
            return -1;
        }
        for (let step = 1; step < this.players.length; step++) {
            const idx = (this.currentTurn + step) % this.players.length;
            const p = this.players[idx];
            if (p.isFolded || p.isAllIn)
                continue;
            const acted = this.hasActedMap.get(p.id);
            if (acted === false || p.currentBet < this.currentHighestBet) {
                return idx;
            }
        }
        return -1;
    }
    getTotalPot() {
        return this.players.reduce((sum, p) => sum + p.totalRoundBet, 0);
    }
}
exports.Table = Table;
