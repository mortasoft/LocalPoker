import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const winProbSource = fs.readFileSync(
  path.join(__dirname, '../client/src/utils/winProbability.ts'),
  'utf8'
);
const transpiled = ts.transpileModule(winProbSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

const mod = { exports: {} as any };
vm.runInNewContext(transpiled, {
  exports: mod.exports,
  module: mod,
  Int32Array,
  Math,
  Set,
  Array,
});

const { calculateWinProbability, evaluateCardsFast, parseCardCode } = mod.exports;

describe('winProbability', () => {
  it('evalúa correctamente jerarquías clave de 7 cartas (wheel, flush, full house, 3 pares)', () => {
    const wheel = ['Ah', '2d', '3c', '4s', '5h', 'Kd', 'Qc'].map(parseCardCode);
    const evalWheel = evaluateCardsFast(wheel);
    assert.equal(evalWheel.category, 4); // Escalera

    const flush = ['Ah', 'Jh', '9h', '6h', '2h', 'Kd', 'Qc'].map(parseCardCode);
    const evalFlush = evaluateCardsFast(flush);
    assert.equal(evalFlush.category, 5); // Color

    const fullHouse = ['10h', '10d', '10c', '4s', '4h', 'Ad', '2c'].map(parseCardCode);
    const evalFull = evaluateCardsFast(fullHouse);
    assert.equal(evalFull.category, 6); // Full House

    const royal = ['Ah', 'Kh', 'Qh', 'Jh', '10h', '2d', '3c'].map(parseCardCode);
    const evalRoyal = evaluateCardsFast(royal);
    assert.equal(evalRoyal.category, 9); // Escalera Real

    assert.ok(evalRoyal.score > evalFull.score);
    assert.ok(evalFull.score > evalFlush.score);
    assert.ok(evalFlush.score > evalWheel.score);
  });

  it('estima equity coherente en pre-flop, river y sin rivales', () => {
    // AA vs 1 rival pre-flop (~85%)
    const aa = calculateWinProbability(['Ah', 'As'], [], 1, 800);
    assert.ok(aa.equityPct >= 75, `AA equity esperada >= 75%, obtuvo ${aa.equityPct}%`);
    assert.equal(aa.currentHandName, 'Par de mano');

    // 72o vs 1 rival pre-flop (~34%)
    const sevenTwo = calculateWinProbability(['7h', '2c'], [], 1, 800);
    assert.ok(
      sevenTwo.equityPct <= 45,
      `72o equity esperada <= 45%, obtuvo ${sevenTwo.equityPct}%`
    );

    // Escalera Real en el river = 100%
    const royalRiver = calculateWinProbability(
      ['Ah', 'Kh'],
      ['Qh', 'Jh', '10h', '2c', '7d'],
      3,
      300
    );
    assert.equal(royalRiver.equityPct, 100);
    assert.equal(royalRiver.currentHandName, 'Escalera Real');

    // Sin rivales = 100%
    const noOpp = calculateWinProbability(['7h', '2c'], [], 0, 100);
    assert.equal(noOpp.equityPct, 100);
  });
});
