'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { splitLines, matchSequences, diffWords, buildRows } = require('./diff.js');

const types = (files, ws) =>
  buildRows(files.map(splitLines), ws).map((r) => r.cells.map((c) => c.type).join(' '));

// Every line of every file must appear exactly once, in order.
function assertComplete(files, rows) {
  files.forEach((lines, f) => {
    const seen = rows.map((r) => r.cells[f].line).filter((l) => l !== undefined);
    assert.deepEqual(seen, lines.map((_, i) => i));
  });
}

test('splitLines handles line endings and empty text', () => {
  assert.deepEqual(splitLines(''), []);
  assert.deepEqual(splitLines('a\r\nb\rc\n'), ['a', 'b', 'c']);
  assert.deepEqual(splitLines('a\n\n'), ['a', '']);
});

test('identical files', () => {
  assert.deepEqual(types(['a\nb', 'a\r\nb\r\n']), ['base same', 'base same']);
});

test('empty files on either side', () => {
  assert.deepEqual(types(['', '']), []);
  assert.deepEqual(types(['', 'a']), ['empty added']);
  assert.deepEqual(types(['a', '']), ['base removed']);
});

test('added, removed and changed lines', () => {
  assert.deepEqual(types(['a\nc', 'a\nb\nc']), ['base same', 'empty added', 'base same']);
  assert.deepEqual(types(['a\nb\nc', 'a\nc']), ['base same', 'base removed', 'base same']);
  assert.deepEqual(types(['x\nlet a = 1;', 'x\nlet a = 2;']), ['base same', 'base changed']);
});

test('an edited line pairs with its original, not its neighbor', () => {
  assert.deepEqual(types(['alpha\nlet total = 1;', 'let total = 2;']), [
    'base removed',
    'base changed',
  ]);
});

test('unrelated lines are removed and added, not changed', () => {
  assert.deepEqual(types(['apple', 'zebra']).sort(), ['base removed', 'empty added']);
});

test('ignore whitespace', () => {
  assert.deepEqual(types(['if (a) b', '  if(a)  b']), ['base changed']);
  assert.deepEqual(types(['if (a) b', '  if(a)  b'], true), ['base same']);
});

test('diffWords marks only what differs', () => {
  assert.deepEqual(diffWords('let a = 1;', 'let a = 22;'), [
    { text: 'let a = ', changed: false },
    { text: '22', changed: true },
    { text: ';', changed: false },
  ]);
  assert.ok(diffWords('a b', 'a   b', true).every((p) => !p.changed));
});

test('ten files line up on shared rows', () => {
  const base = 'one\ntwo\nthree';
  const files = [base, ...Array(7).fill(base), 'one\nnew\ntwo\nthree', 'one\nthree'].map(splitLines);
  const rows = buildRows(files);
  assert.equal(rows.length, 4);
  assert.ok(rows.every((r) => r.cells.length === 10));
  assert.deepEqual(rows.map((r) => r.same), [true, false, false, true]);
  assertComplete(files, rows);
});

// Deterministic random numbers, so failures can be reproduced.
function random(seed) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

function lcsLength(a, b) {
  const t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  return t[0][0];
}

function assertValidMatch(a, b, match) {
  let last = -1;
  match.forEach((j, i) => {
    if (j === -1) return;
    assert.ok(j > last);
    assert.equal(a[i], b[j]);
    last = j;
  });
}

test('random inputs: matches are valid and as long as possible', () => {
  const next = random(7);
  const make = () => Array.from({ length: Math.floor(next() * 14) }, () => 'abcd'[Math.floor(next() * 4)]);
  for (let n = 0; n < 3000; n++) {
    const files = [make(), make(), make()];
    const match = matchSequences(files[0], files[1]);
    assertValidMatch(files[0], files[1], match);
    assert.equal(match.filter((j) => j !== -1).length, lcsLength(files[0], files[1]));
    assertComplete(files, buildRows(files));
  }
});

test('large, heavily shuffled files stay valid and finish', () => {
  const next = random(11);
  const make = () => Array.from({ length: 8000 }, () => `line ${Math.floor(next() * 4000)}`);
  const files = [make(), make()];
  assertValidMatch(files[0], files[1], matchSequences(files[0], files[1]));
  assertComplete(files, buildRows(files));
});
