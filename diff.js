'use strict';

// Give up on a perfect match after this many edits, keep the best path so far,
// and carry on from there. Bounds time and memory on very different files.
const MAX_EDITS = 1000;

function splitLines(text) {
  if (text === '') return [];
  const lines = text.split(/\r\n|\r|\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function lineKey(line, ignoreWhitespace) {
  return ignoreWhitespace ? line.replace(/\s+/g, '') : line;
}

// Longest common subsequence. Returns an array where result[i] is the index in
// b matched to a[i], or -1.
function matchSequences(a, b) {
  const match = new Array(a.length).fill(-1);
  let start = 0;
  let endA = a.length;
  let endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) {
    match[start] = start;
    start++;
  }
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    match[--endA] = --endB;
  }

  // Items missing from the other side can never match, so leave them out.
  const inA = new Set(a.slice(start, endA));
  const inB = new Set(b.slice(start, endB));
  const idxA = [];
  const idxB = [];
  for (let i = start; i < endA; i++) if (inB.has(a[i])) idxA.push(i);
  for (let j = start; j < endB; j++) if (inA.has(b[j])) idxB.push(j);

  let x = 0;
  let y = 0;
  while (x < idxA.length && y < idxB.length) {
    [x, y] = myers(a, b, idxA, idxB, x, y, match);
  }
  return match;
}

// Greedy Myers diff from (x0, y0). Records matches and returns where it stopped.
function myers(a, b, idxA, idxB, x0, y0, match) {
  const n = idxA.length - x0;
  const m = idxB.length - y0;
  const limit = Math.min(n + m, MAX_EDITS);
  const offset = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  const trace = [];
  let endD = 0;
  let endK = 0;

  search: for (let d = 0; d <= limit; d++) {
    trace.push(v.slice(offset - d, offset + d + 1));
    let best = -1;
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]);
      let x = down ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[idxA[x0 + x]] === b[idxB[y0 + y]]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x <= n && y <= m && x + y > best) {
        best = x + y;
        endD = d;
        endK = k;
      }
      if (x >= n && y >= m) break search;
    }
  }

  const endX = v[offset + endK];
  const endY = endX - endK;
  let x = endX;
  let y = endY;
  for (let d = endD; d >= 0; d--) {
    const k = x - y;
    const prev = trace[d];
    const at = (key) => (Math.abs(key) <= d ? prev[key + d] : 0);
    let prevX = 0;
    let prevY = 0;
    if (d > 0) {
      const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
      const prevK = down ? k + 1 : k - 1;
      prevX = at(prevK);
      prevY = prevX - prevK;
    }
    while (x > prevX && y > prevY) {
      x--;
      y--;
      match[idxA[x0 + x]] = idxB[y0 + y];
    }
    x = prevX;
    y = prevY;
  }
  return [x0 + endX, y0 + endY];
}

function tokenize(line) {
  return line.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) || [];
}

// Splits `line` into { text, changed } parts, marking what differs from `base`.
function diffWords(base, line, ignoreWhitespace) {
  const tokens = tokenize(line);
  const matched = new Set(matchSequences(tokenize(base), tokens));
  const parts = [];
  tokens.forEach((text, i) => {
    const changed = !matched.has(i) && !(ignoreWhitespace && /^\s/.test(text));
    const last = parts[parts.length - 1];
    if (last && last.changed === changed) last.text += text;
    else parts.push({ text, changed });
  });
  return parts;
}

// Share of words two lines have in common, from 0 to 1.
function similarity(wordsA, wordsB) {
  if (!wordsA.length || !wordsB.length) return 0;
  const counts = new Map();
  for (const w of wordsA) counts.set(w, (counts.get(w) || 0) + 1);
  let common = 0;
  for (const w of wordsB) {
    const left = counts.get(w) || 0;
    if (left) {
      common++;
      counts.set(w, left - 1);
    }
  }
  return (2 * common) / (wordsA.length + wordsB.length);
}

const MIN_SIMILARITY = 0.4;
const MAX_PAIRING_CELLS = 10000;

// Pairs removed lines with added lines that look like edits of them, in order.
// Returns [indexInRemoved, indexInAdded] pairs.
function pairChanges(removed, added) {
  const words = (line) => tokenize(line).filter((t) => !/^\s/.test(t));
  const r = removed.map(words);
  const s = added.map(words);
  const pairs = [];
  if (r.length * s.length > MAX_PAIRING_CELLS) {
    for (let i = 0; i < Math.min(r.length, s.length); i++) {
      if (similarity(r[i], s[i]) >= MIN_SIMILARITY) pairs.push([i, i]);
    }
    return pairs;
  }
  const score = Array.from({ length: r.length + 1 }, () => new Float64Array(s.length + 1));
  const sim = r.map((line) => s.map((other) => similarity(line, other)));
  for (let i = r.length - 1; i >= 0; i--) {
    for (let j = s.length - 1; j >= 0; j--) {
      const pair = sim[i][j] >= MIN_SIMILARITY ? sim[i][j] + score[i + 1][j + 1] : 0;
      score[i][j] = Math.max(pair, score[i + 1][j], score[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < r.length && j < s.length) {
    if (score[i][j] === score[i + 1][j]) i++;
    else if (score[i][j] === score[i][j + 1]) j++;
    else pairs.push([i++, j++]);
  }
  return pairs;
}

// Compares one file with the baseline.
// cells[i]: what the file has at baseline line i. gaps[i]: lines added before it.
function compareToBaseline(base, other, ignoreWhitespace) {
  const match = matchSequences(
    base.map((l) => lineKey(l, ignoreWhitespace)),
    other.map((l) => lineKey(l, ignoreWhitespace))
  );
  const cells = new Array(base.length);
  const gaps = Array.from({ length: base.length + 1 }, () => []);
  let i = 0;
  let j = 0;
  while (i < base.length || j < other.length) {
    if (i < base.length && match[i] === j) {
      cells[i++] = { type: 'same', line: j++ };
      continue;
    }
    let endI = i;
    while (endI < base.length && match[endI] === -1) endI++;
    const endJ = endI < base.length ? match[endI] : other.length;
    const pairs = pairChanges(base.slice(i, endI), other.slice(j, endJ));
    pairs.push([endI - i, endJ - j]);
    let r = 0;
    let s = 0;
    for (const [pr, ps] of pairs) {
      for (; r < pr; r++) cells[i + r] = { type: 'removed' };
      for (; s < ps; s++) gaps[i + pr].push({ type: 'added', line: j + s });
      if (i + pr < endI) cells[i + pr] = { type: 'changed', line: j + ps };
      r = pr + 1;
      s = ps + 1;
    }
    i = endI;
    j = endJ;
  }
  return { cells, gaps };
}

// Lines up every file on shared rows. `files` holds arrays of lines, baseline
// first. Each row is { same, cells }, with one cell per file.
function buildRows(files, ignoreWhitespace) {
  const [base, ...others] = files;
  const results = others.map((o) => compareToBaseline(base, o, ignoreWhitespace));
  const rows = [];
  for (let i = 0; i <= base.length; i++) {
    const extra = results.reduce((max, r) => Math.max(max, r.gaps[i].length), 0);
    for (let g = 0; g < extra; g++) {
      const cells = results.map((r) => r.gaps[i][g] || { type: 'empty' });
      rows.push({ same: false, cells: [{ type: 'empty' }, ...cells] });
    }
    if (i < base.length) {
      const cells = results.map((r) => r.cells[i]);
      rows.push({
        same: cells.every((c) => c.type === 'same'),
        cells: [{ type: 'base', line: i }, ...cells],
      });
    }
  }
  return rows;
}

if (typeof module !== 'undefined') {
  module.exports = { splitLines, matchSequences, diffWords, compareToBaseline, buildRows };
}
