import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Card } from '../src/engine/Card';
import { HandEvaluator } from '../src/engine/HandEvaluator';

describe('HandEvaluator', () => {
  it('evalúa correctamente las 10 jerarquías de manos de poker', () => {
    const highCard = HandEvaluator.evaluate5CardHand([
      new Card('H', 14),
      new Card('D', 12),
      new Card('C', 9),
      new Card('S', 6),
      new Card('H', 3),
    ]);
    assert.equal(highCard.rank, 0);

    const onePair = HandEvaluator.evaluate5CardHand([
      new Card('H', 13),
      new Card('D', 13),
      new Card('C', 9),
      new Card('S', 6),
      new Card('H', 3),
    ]);
    assert.equal(onePair.rank, 1);

    const twoPair = HandEvaluator.evaluate5CardHand([
      new Card('H', 14),
      new Card('D', 14),
      new Card('C', 6),
      new Card('S', 6),
      new Card('H', 3),
    ]);
    assert.equal(twoPair.rank, 2);

    const trips = HandEvaluator.evaluate5CardHand([
      new Card('H', 10),
      new Card('D', 10),
      new Card('C', 10),
      new Card('S', 6),
      new Card('H', 3),
    ]);
    assert.equal(trips.rank, 3);

    const straight = HandEvaluator.evaluate5CardHand([
      new Card('H', 9),
      new Card('D', 8),
      new Card('C', 7),
      new Card('S', 6),
      new Card('H', 5),
    ]);
    assert.equal(straight.rank, 4);

    const flush = HandEvaluator.evaluate5CardHand([
      new Card('H', 14),
      new Card('H', 11),
      new Card('H', 8),
      new Card('H', 5),
      new Card('H', 2),
    ]);
    assert.equal(flush.rank, 5);

    const fullHouse = HandEvaluator.evaluate5CardHand([
      new Card('H', 10),
      new Card('D', 10),
      new Card('C', 10),
      new Card('S', 4),
      new Card('H', 4),
    ]);
    assert.equal(fullHouse.rank, 6);

    const quads = HandEvaluator.evaluate5CardHand([
      new Card('H', 12),
      new Card('D', 12),
      new Card('C', 12),
      new Card('S', 12),
      new Card('H', 4),
    ]);
    assert.equal(quads.rank, 7);

    const straightFlush = HandEvaluator.evaluate5CardHand([
      new Card('S', 9),
      new Card('S', 8),
      new Card('S', 7),
      new Card('S', 6),
      new Card('S', 5),
    ]);
    assert.equal(straightFlush.rank, 8);
    assert.equal(straightFlush.name, 'Escalera de Color');

    const royalFlush = HandEvaluator.evaluate5CardHand([
      new Card('H', 14),
      new Card('H', 13),
      new Card('H', 12),
      new Card('H', 11),
      new Card('H', 10),
    ]);
    assert.equal(royalFlush.rank, 8);
    assert.equal(royalFlush.name, 'Escalera Real');

    const ordered = [
      highCard,
      onePair,
      twoPair,
      trips,
      straight,
      flush,
      fullHouse,
      quads,
      straightFlush,
      royalFlush,
    ];
    for (let i = 1; i < ordered.length; i++) {
      assert.ok(
        HandEvaluator.compareHands(ordered[i], ordered[i - 1]) > 0,
        `${ordered[i].name} debe vencer a ${ordered[i - 1].name}`
      );
    }
  });

  it('evalúa la escalera baja A-2-3-4-5 con carta alta 5', () => {
    const cards = [
      new Card('H', 14),
      new Card('D', 2),
      new Card('C', 3),
      new Card('S', 4),
      new Card('H', 5),
      new Card('D', 11),
      new Card('C', 12),
    ];
    const evalHand = HandEvaluator.evaluate7CardHand(cards);
    assert.equal(evalHand.rank, 4);
    assert.equal(evalHand.tieBreakers[0], 5);
  });

  it('elige los dos pares más altos cuando hay tres pares en 7 cartas', () => {
    const cards = [
      new Card('H', 14),
      new Card('S', 14),
      new Card('D', 13),
      new Card('C', 13),
      new Card('S', 6),
      new Card('H', 6),
      new Card('D', 2),
    ];
    const evalHand = HandEvaluator.evaluate7CardHand(cards);
    assert.equal(evalHand.rank, 2);
    assert.deepEqual(evalHand.tieBreakers, [14, 13, 6]);
  });

  it('desempata por kickers y detecta empates exactos', () => {
    const pairKingKicker = HandEvaluator.evaluate7CardHand([
      new Card('H', 10),
      new Card('S', 10),
      new Card('D', 14),
      new Card('C', 13),
      new Card('S', 9),
      new Card('H', 2),
      new Card('D', 3),
    ]);
    const pairQueenKicker = HandEvaluator.evaluate7CardHand([
      new Card('H', 10),
      new Card('S', 10),
      new Card('D', 14),
      new Card('C', 12),
      new Card('S', 9),
      new Card('H', 2),
      new Card('D', 3),
    ]);
    assert.ok(HandEvaluator.compareHands(pairKingKicker, pairQueenKicker) > 0);

    const tieHand = HandEvaluator.evaluate7CardHand([
      new Card('C', 10),
      new Card('D', 10),
      new Card('H', 14),
      new Card('S', 13),
      new Card('C', 9),
      new Card('S', 4),
      new Card('H', 5),
    ]);
    assert.equal(HandEvaluator.compareHands(pairKingKicker, tieHand), 0);
  });
});
