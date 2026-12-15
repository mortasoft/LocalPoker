import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Card } from '../src/engine/Card';
import { Player } from '../src/engine/Player';
import { Table } from '../src/engine/Table';

describe('Table poker engine', () => {
  it('asigna roles correctamente en heads-up y en 3+ jugadores', () => {
    const hu = new Table('hu', 10, 20);
    hu.addPlayer(new Player('p1', 'Alice', 1000));
    hu.addPlayer(new Player('p2', 'Bob', 1000));
    hu.startGame();

    assert.equal(hu.sbIndex, hu.dealerIndex);
    assert.notEqual(hu.bbIndex, hu.dealerIndex);
    assert.equal(hu.currentTurn, hu.sbIndex);

    const three = new Table('three', 10, 20);
    three.addPlayer(new Player('p1', 'Alice', 1000));
    three.addPlayer(new Player('p2', 'Bob', 1000));
    three.addPlayer(new Player('p3', 'Charlie', 1000));
    three.startGame();

    assert.notEqual(three.sbIndex, three.dealerIndex);
    assert.notEqual(three.bbIndex, three.sbIndex);
    assert.notEqual(three.bbIndex, three.dealerIndex);
  });

  it('completa una mano completa conservando el total de fichas', () => {
    const table = new Table('full', 10, 20);
    const p1 = new Player('p1', 'Alice', 1000);
    const p2 = new Player('p2', 'Bob', 1000);
    const p3 = new Player('p3', 'Charlie', 1000);
    table.addPlayer(p1);
    table.addPlayer(p2);
    table.addPlayer(p3);

    const initialTotal = 3000;
    table.startGame();

    // Pre-flop: call, call, check
    table.executeAction(table.players[table.currentTurn].id, 'call');
    table.executeAction(table.players[table.currentTurn].id, 'call');
    table.executeAction(table.players[table.currentTurn].id, 'check');
    assert.equal(table.stage, 'FLOP');
    assert.equal(table.communityCards.length, 3);

    // Flop: check x3
    for (let i = 0; i < 3; i++) {
      table.executeAction(table.players[table.currentTurn].id, 'check');
    }
    assert.equal(table.stage, 'TURN');
    assert.equal(table.communityCards.length, 4);

    // Turn: raise a 50, call, call
    table.executeAction(table.players[table.currentTurn].id, 'raise', 50);
    table.executeAction(table.players[table.currentTurn].id, 'call');
    table.executeAction(table.players[table.currentTurn].id, 'call');
    assert.equal(table.stage, 'RIVER');
    assert.equal(table.communityCards.length, 5);

    // River: check x3 -> SHOWDOWN
    for (let i = 0; i < 3; i++) {
      table.executeAction(table.players[table.currentTurn].id, 'check');
    }
    assert.equal(table.stage, 'SHOWDOWN');
    assert.ok(table.showdownResults);
    assert.equal(p1.chips + p2.chips + p3.chips, initialTotal);
  });

  it('maneja all-in forzado en ciegas sin bucle infinito y excluye jugadores con 0 fichas', () => {
    const table = new Table('allin-blinds', 10, 20);
    const p1 = new Player('p1', 'Alice', 15);
    const p2 = new Player('p2', 'Bob', 10);
    const p3 = new Player('p3', 'Broke', 0);
    table.addPlayer(p1);
    table.addPlayer(p2);
    table.addPlayer(p3);

    table.startGame();
    assert.equal(table.stage, 'SHOWDOWN');
    assert.equal(table.communityCards.length, 5);
    assert.equal(p1.chips + p2.chips + p3.chips, 25);
    assert.equal(p3.cards.length, 0);
  });

  it('conserva dinero muerto en calculatePots cuando el mayor apostador hace fold', () => {
    const table = new Table('dead-money', 10, 20);
    const p1 = new Player('p1', 'ShortAllIn', 50);
    const p2 = new Player('p2', 'Caller', 200);
    const p3 = new Player('p3', 'FolderHigh', 200);
    table.addPlayer(p1);
    table.addPlayer(p2);
    table.addPlayer(p3);

    p1.totalRoundBet = 50;
    p2.totalRoundBet = 100;
    p3.totalRoundBet = 150;
    p3.isFolded = true;

    const pots = table.calculatePots();
    const totalInPots = pots.reduce((s, p) => s + p.amount, 0);
    assert.equal(totalInPots, 300);
    assert.equal(pots.length, 2);
    assert.equal(pots[0].amount, 150); // 50 * 3
    assert.deepEqual(pots[0].eligiblePlayerIds, ['p1', 'p2']);
    assert.equal(pots[1].amount, 150); // 50 (p2) + 100 (p3)
    assert.deepEqual(pots[1].eligiblePlayerIds, ['p2']);
  });

  it('reparte side pots y split pots correctamente', () => {
    const table = new Table('side-split', 10, 20);
    const p1 = new Player('p1', 'ShortWin', 0);
    const p2 = new Player('p2', 'TieA', 0);
    const p3 = new Player('p3', 'TieB', 0);

    // P1 gana el bote principal (100 * 3 = 300) con trío de Ases
    p1.totalRoundBet = 100;
    p1.isAllIn = true;
    p1.cards = [new Card('H', 14), new Card('D', 14)];

    // P2 y P3 empatan el side pot (100 * 2 = 200) con doble par
    p2.totalRoundBet = 200;
    p2.cards = [new Card('C', 13), new Card('S', 2)];

    p3.totalRoundBet = 200;
    p3.cards = [new Card('D', 13), new Card('C', 3)];

    table.addPlayer(p1);
    table.addPlayer(p2);
    table.addPlayer(p3);
    table.communityCards = [
      new Card('S', 14),
      new Card('H', 13),
      new Card('C', 8),
      new Card('D', 7),
      new Card('S', 4),
    ];

    (table as any).evaluateShowdown();

    assert.equal(p1.chips, 300);
    assert.equal(p2.chips, 100);
    assert.equal(p3.chips, 100);
    assert.equal(p1.chips + p2.chips + p3.chips, 500);
  });

  it('maneja short all-in sin reducir minRaise y bloqueando re-raise a quien ya actuó', () => {
    const table = new Table('short-allin', 10, 20);
    const p1 = new Player('p1', 'Alice', 1000);
    const p2 = new Player('p2', 'Shorty', 25); // solo puede hacer short all-in a 25 (< minRaise 40)
    const p3 = new Player('p3', 'Charlie', 1000);
    table.addPlayer(p1);
    table.addPlayer(p2);
    table.addPlayer(p3);

    table.startGame();
    // En 3 jugadores: dealer=p2, sb=p3(10), bb=p1(20), turno=p2
    assert.equal(table.players[table.currentTurn].id, 'p2');
    // p2 hace short all-in a 25 (incremento 5 < lastRaise 20)
    table.executeAction('p2', 'raise', 25);
    assert.equal(table.currentHighestBet, 25);
    assert.equal(table.lastRaiseAmount, 20);
    assert.equal(table.minRaise, 45);

    // p3 no había actuado aún (solo posteó SB), sí puede hacer full raise a 45
    assert.equal(table.players[table.currentTurn].id, 'p3');
    table.executeAction('p3', 'raise', 45);
    assert.equal(table.currentHighestBet, 45);

    // Ahora p1 (BB) hace call a 45 y p3 ya actuó. Si hubiera un short all-in posterior, quien ya actuó no podría re-raisear.
    table.executeAction('p1', 'call');
    assert.equal(table.stage, 'FLOP');
  });

  it('bloquea re-raise a jugador que ya actuó tras un short all-in', () => {
    const table = new Table('short-allin-lock', 10, 20);
    const p1 = new Player('p1', 'Alice', 1000);
    const p2 = new Player('p2', 'Bob', 1000);
    const p3 = new Player('p3', 'Shorty', 50);
    table.addPlayer(p1);
    table.addPlayer(p2);
    table.addPlayer(p3);

    table.startGame();
    // dealer=p2, sb=p3(10), bb=p1(20), turno=p2
    table.executeAction('p2', 'raise', 40); // p2 ya actuó con full raise a 40 (minRaise=60)
    // turno p3 (tiene 50 total = 10 posteado + 40 chips): short all-in a 50
    table.executeAction('p3', 'raise', 50);
    // p1 foldea
    table.executeAction('p1', 'fold');
    // p2 vuelve a tener acción pero cannotRaiseSet contiene 'p2'
    assert.equal(table.players[table.currentTurn].id, 'p2');
    assert.throws(() => table.executeAction('p2', 'raise', 70), /all-in incompleto/);
    table.executeAction('p2', 'call');
    assert.equal(table.stage, 'SHOWDOWN');
  });

  it('no expone cartas ocultas en ganador por fold ni de jugadores foldeados en showdown', () => {
    const table = new Table('privacy', 10, 20);
    const p1 = new Player('p1', 'Alice', 1000);
    const p2 = new Player('p2', 'Bob', 1000);
    table.addPlayer(p1);
    table.addPlayer(p2);
    table.startGame();

    const firstId = table.players[table.currentTurn].id;
    table.executeAction(firstId, 'fold');
    assert.equal(table.stage, 'SHOWDOWN');
    assert.equal(table.wasWonByFold, true);
    for (const h of table.showdownResults!.allPlayerHands) {
      assert.deepEqual(h.cards, []);
    }
  });

  it('maneja isBettingRoundComplete y foldPlayer correctamente con desconectados', () => {
    const table = new Table('fold-player', 10, 20);
    const p1 = new Player('p1', 'Alice', 1000);
    const p2 = new Player('p2', 'Bob', 1000);
    const p3 = new Player('p3', 'Charlie', 1000);
    table.addPlayer(p1);
    table.addPlayer(p2);
    table.addPlayer(p3);
    table.startGame();

    const turnId = table.players[table.currentTurn].id;
    const other = table.players.find((p) => p.id !== turnId)!;
    other.isActive = false;
    table.foldPlayer(other.id);

    assert.equal(table.stage, 'PRE_FLOP');
    assert.equal(table.isBettingRoundComplete(), false);

    // El otro restante foldea -> gana el último en pie
    table.executeAction(table.players[table.currentTurn].id, 'fold');
    assert.equal(table.stage, 'SHOWDOWN');
  });

  it('rechaza apuestas decimales, negativas o fuera de turno', () => {
    const table = new Table('validation', 10, 20);
    const p1 = new Player('p1', 'Alice', 1000);
    const p2 = new Player('p2', 'Bob', 1000);
    table.addPlayer(p1);
    table.addPlayer(p2);
    table.startGame();

    const turnId = table.players[table.currentTurn].id;
    const notTurnId = table.players.find((p) => p.id !== turnId)!.id;

    assert.throws(() => table.executeAction(notTurnId, 'call'), /No es tu turno/);
    assert.throws(() => table.executeAction(turnId, 'check'), /No puedes pasar/);
    assert.throws(() => table.executeAction(turnId, 'raise', 40.5), /entero/);
    assert.throws(() => p1.bet(-5), /inválido/);
  });

  it('calcula getNextTurnIndex y lastActionSummary correctamente durante la ronda', () => {
    const table = new Table('next-turn', 10, 20);
    const p1 = new Player('p1', 'Alice', 1000);
    const p2 = new Player('p2', 'Bob', 1000);
    const p3 = new Player('p3', 'Charlie', 1000);
    table.addPlayer(p1);
    table.addPlayer(p2);
    table.addPlayer(p3);
    table.startGame();

    // En 3 jugadores: dealer=p2, sb=p3, bb=p1, turno=p2 -> siguiente=p3
    const firstIdx = table.currentTurn;
    const secondIdx = (firstIdx + 1) % 3;
    const thirdIdx = (firstIdx + 2) % 3;
    assert.equal(table.getNextTurnIndex(), secondIdx);

    table.executeAction(table.players[firstIdx].id, 'call');
    assert.deepEqual(table.lastActionSummary, {
      actorId: table.players[firstIdx].id,
      username: table.players[firstIdx].username,
      action: 'CALL',
      amount: 20,
    });
    // Ahora actúa secondIdx -> siguiente es thirdIdx (BB)
    assert.equal(table.currentTurn, secondIdx);
    assert.equal(table.getNextTurnIndex(), thirdIdx);

    // Si secondIdx sube a 60, el siguiente sigue siendo thirdIdx
    // Probamos call de secondIdx -> al llegar a thirdIdx (BB), nadie más falta si hace check -> nextTurn === -1
    table.executeAction(table.players[secondIdx].id, 'call');
    assert.equal(table.currentTurn, thirdIdx);
    assert.equal(table.getNextTurnIndex(), -1);

    // Si thirdIdx (BB) hace raise a 60, vuelven a faltar firstIdx y secondIdx -> nextTurn apunta a firstIdx
    table.executeAction(table.players[thirdIdx].id, 'raise', 60);
    assert.equal(table.currentTurn, firstIdx);
    assert.equal(table.getNextTurnIndex(), secondIdx);
  });
});
