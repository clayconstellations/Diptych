/* =====================================================================
   SEQUENCE GENERATOR (2026-12-03; replaces the Arp and Riff generators)
   A generated sequence is a seed plus four knobs per side (params.js: Shape, Rhythm, Range, Chords). The notes are
   worked out from those alone, on the sixteenth grid with mixed note lengths, and every choice is a fixed random number
   (from the seed) compared against a knob. So the same seed with a knob turned gives a related sequence, not a new one:
   the knobs stay live, and the dice can glide them.
     Rhythm   each step has a straight weight (beats, then eighths, then sixteenths) and a syncopated weight (the starts
              of odd groupings such as 3+3+2); the knob blends them and the best-scoring steps get notes
     Chords   the loop moves through 1, 2, 4 or 8 chords from a progression in the key; more chords add to the fewer
     Range    how far above the root the notes reach
     Shape    each note is either the next note of an arpeggio of the current chord or the next note of a melody
              (a motif that repeats and varies, following the chords); the knob sets how many are melody
   Notes drawn by hand in the roll are kept on top (s.gen.ov) until the next New: when the settings have not changed,
   whatever differs from the generated notes is taken to be drawn by hand. A sequence without s.gen is plain notes.
   ===================================================================== */
const GEN_P = ['sqshape', 'sqrhy', 'sqrange', 'sqchords'];
const GEN_GROUPS = [[3, 3, 2], [3, 3, 3, 3, 4], [3, 2, 3], [2, 3, 3], [3, 3, 4, 3, 3]];
const GEN_PROG = [[0, 5, 3, 4], [0, 3, 4, 3], [0, 4, 5, 3], [0, 2, 3, 4], [0, 5, 1, 4], [0, 3, 0, 4]];   // chord roots, as degrees of a seven-note scale
const MAJ = [0, 2, 4, 5, 7, 9, 11];
function genSteps(p) {
  const n = p.n, ns = SCALES[p.scale].length, chrom = ns === 12;
  const H = (a, b) => { const x = Math.sin((p.seed + 1) * 9301.7 + a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
  // ---- rhythm: the best-scoring steps get notes; the first step of every bar always does
  const grp = GEN_GROUPS[Math.floor(H(0, 1) * GEN_GROUPS.length)], gStart = new Array(n).fill(false);
  for (let i = 0, g = 0; i < n; i += grp[g++ % grp.length]) gStart[i] = true;
  const weight = i => { const st = i % 4 === 0 ? 1 : i % 2 === 0 ? 0.6 : 0.15, sy = gStart[i] ? 1 : 0.1; return st + (sy - st) * p.rhy; };
  const score = i => weight(i) + (H(i, 2) - 0.5) * 0.3 + (i % 16 === 0 ? 3 : 0);
  const K = Math.min(n, Math.max(3, Math.round(n * (0.55 + 0.2 * H(0, 3)))));
  const on = new Array(n).fill(false);
  [...Array(n).keys()].sort((a, b) => score(b) - score(a)).slice(0, K).forEach(i => { on[i] = true; });
  // ---- chords: eight slots (a progression of four, each followed by itself or a passing chord); 1, 2 or 4 chords take every 8th, 4th or 2nd
  const T = GEN_PROG[Math.floor(H(0, 4) * GEN_PROG.length)], E = [];
  T.forEach((c, k) => { E.push(c); E.push(H(k, 5) < 0.5 ? c : 1 + Math.floor(H(k, 6) * 5)); });
  const nCh = [1, 2, 4, 8][Math.max(0, Math.min(3, Math.round(p.chords)))], seventh = H(0, 7) < 0.3;
  const chordAt = i => E[Math.min(nCh - 1, Math.floor(i * nCh / n)) * (8 / nCh)];
  // a chord as scale degrees (in a chromatic "scale", semitones: the chords of the major key)
  const rootOf = c => { let d = chrom ? MAJ[c] : ns === 7 ? c : Math.round(c * ns / 7); if (d > ns * 0.6) d -= ns; return d; };
  const tonesOf = c => (chrom ? [0, [0, 3, 4].includes(c) ? 4 : 3, 7, ...(seventh ? [10] : [])] : [0, 2, 4, ...(seventh && ns >= 7 ? [6] : [])]);
  const span = Math.max(3, Math.round(ns * p.range)), low = p.range > 2 ? -ns : 0;
  const fold = d => { const m = 2 * (span - 1); let x = (((d - low) % m) + m) % m; if (x > span - 1) x = m - x; return low + x; };   // reflect into the range
  const ladder = c => {
    const r = rootOf(c), all = [];
    for (let o = -2; o <= 4; o++) for (const t of tonesOf(c)) all.push(r + t + ns * o);
    all.sort((x, y) => x - y);
    let L = all.filter(d => d >= low && d < low + span);
    if (L.length < 3) { const k = Math.max(0, all.findIndex(d => d >= low)); L = all.slice(k, k + 3); }
    return L;
  };
  const mode = Math.floor(H(0, 8) * 4);
  const arpAt = (L, j) => {
    const m = L.length;
    if (mode === 0 || m < 2) return L[j % m];
    if (mode === 1) return L[m - 1 - (j % m)];
    if (mode === 2) { const q = j % (2 * m - 2); return L[q < m ? q : 2 * m - 2 - q]; }
    const q = j % m; return q % 2 ? L[m - 1 - (q >> 1)] : L[q >> 1];   // converge: low, high, next low, next high
  };
  // ---- melody: a motif per half bar, in the order A B A C, each a walk of small steps (some repeats, some leaps)
  const move = (m, q) => { const h = H(m * 37 + q, 9), up = H(m * 37 + q, 10) < 0.5 ? 1 : -1; return h < 0.15 ? 0 : h < 0.55 ? up : h < 0.85 ? 2 * up : (3 + Math.floor(H(m * 37 + q, 15) * 2)) * up; };
  const out = [], noteOf = d => tame(chrom ? 48 + p.root + d : degNote(p, d));
  let lastChord = -1, j = 0, cell = -1, q = 0, mel = 0, L = null;
  for (let i = 0; i < n; i++) {
    const c = chordAt(i), ci = Math.floor(i * nCh / n);
    if (ci !== lastChord) { lastChord = ci; j = 0; L = ladder(c); }
    if (Math.floor(i / 8) !== cell) { cell = Math.floor(i / 8); q = 0; const m = [0, 1, 0, 2][cell % 4]; mel = Math.floor(H(m, 11) * Math.min(span, ns)); }
    if (!on[i]) { out.push({ on: false, note: 48 + p.root, len: 1, vel: 0.75, dur: 12 }); continue; }
    const m = [0, 1, 0, 2][cell % 4];
    if (q) mel += move(m, q);
    const d = H(i, 12) < p.shape ? fold(mel + rootOf(c)) : arpAt(L, j);
    let gap = 1; while (gap < n && !on[(i + gap) % n]) gap++;
    out.push({ on: true, note: noteOf(d), len: H(i, 13) < 0.45 ? Math.min(gap, 4) : 1, vel: weight(i) > 0.7 ? 1 : +(0.55 + 0.35 * H(i, 14)).toFixed(3), dur: 12 });
    j++; q++;
  }
  const sh = (((p.shift || 0) % n) + n) % n;   // the arrows shift a generated sequence too
  return sh ? out.map((_, i) => out[(i - sh + n) % n]) : out;
}
const genParams = (k, s) => ({ seed: s.gen.seed, shift: s.gen.shift || 0, n: s.n16, root: s.root, scale: s.scale,
  shape: seqSetting(k, 'sqshape'), rhy: seqSetting(k, 'sqrhy'), range: seqSetting(k, 'sqrange'), chords: seqSetting(k, 'sqchords') });
// keep a generated side's notes in step with its seed and knobs; notes drawn by hand ride on top
function syncGen(k) {
  const s = state.seq && state.seq[k]; if (!s || !s.gen) return;
  const p = genParams(k, s), sig = JSON.stringify(p), base = genSteps(p);
  if (s.gen.sig === sig && s.steps.length === base.length) {   // same settings: whatever differs was drawn by hand
    const ov = {};
    s.steps.forEach((st, i) => { const b = base[i]; if (st.on !== b.on || (st.on && (st.note !== b.note || st.len !== b.len || Math.abs(st.vel - b.vel) > 1e-6))) ov[i] = { on: st.on, note: st.note, len: st.len, vel: st.vel }; });
    s.gen.ov = ov; return;
  }
  const ov = s.gen.ov || {}, pcs = scalePcs(s);
  const snap = nt => { for (let d = 0; d < 12; d++) { if (pcs.has(((nt - d) % 12 + 12) % 12)) return nt - d; if (pcs.has((nt + d) % 12)) return nt + d; } return nt; };
  s.rate = R16;
  s.steps = base.map((b, i) => (ov[i] ? { ...b, ...ov[i], note: snap(ov[i].note) } : b));
  for (const i of Object.keys(ov)) if (+i >= base.length) delete ov[i];
  s.gen.ov = ov; s.gen.sig = sig;
}
// a new roll of one knob: Shape anywhere, Rhythm leaning syncopated, Range mostly one to two octaves, Chords mostly 1, 2 or 4
function genRand(key) {
  const x = Math.random();
  if (key === 'sqshape') return x;
  if (key === 'sqrhy') return 1 - 0.9 * x * x;
  if (key === 'sqrange') return norm(DEFS[IX.sqrange], 0.7 + 1.6 * x);
  return (x < 0.3 ? 0 : x < 0.6 ? 1 : x < 0.92 ? 2 : 3) / 3;
}
// New: a new seed (and so a whole new sequence) for a side; its knobs are rolled too unless locked
function newGen(q, rollKnobs) {
  const k = sideOf(q);
  q.rate = R16; fitSlots(q); q.gen = { seed: Math.random(), shift: 0, ov: {} }; q.rot = 0;
  if (k && rollKnobs) GEN_P.forEach(key => { if (!state.locks[key]) state[k][IX[key]] = genRand(key); });
  if (k) syncGen(k);
}
