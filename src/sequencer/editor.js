/* ---------- piano roll editor ---------- */
const sq = $('sq'), roll = $('roll'), velCv = $('velCv');
let sqSide = 'A', rollDrag = null;
const cur = () => state.seq[sqSide];
function openSeq(side) {
  sqSide = side || sqSide;
  sq.classList.add('open'); sq.classList.toggle('b', sqSide === 'B');
  syncSeqControls(); updateKnobs(); drawRoll(); drawLanes();
  $('sqDone').focus({ preventScroll:true });
}
function closeSeq() { sq.classList.remove('open'); $('seqEdit').focus({ preventScroll:true }); }
$('seqEdit').addEventListener('click', () => openSeq());
$('sqDone').addEventListener('click', closeSeq);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sq.classList.contains('open')) closeSeq(); });
onPill($('sqSide'), k => openSeq(k ? 'B' : 'A'));
function syncSeqControls() {
  const s = cur(); fixSeq(s);
  const dn = Math.round(seqDensity(s) * 100); $('sqDens').value = dn; $('sqDensVal').textContent = dn + '%';
  setPill($('sqSide'), sqSide === 'A' ? 0 : 1);
  $('pk_gen').classList.toggle('off', !s.gen);   // a plain (drawn or older) pattern: the knobs do nothing until New
  $('sqLen').textContent = s.n16; $('sqLenBox').setAttribute('aria-valuenow', s.n16);
  $('sqOther').textContent = `Copy to ${sqSide === 'A' ? 'B' : 'A'}`;
}
// the shared Scale (root and type) sits at the top left of the Seq panel, and again in the Play panel, where it decides
// the notes of the grid and which keys are roots (2026-11-11)
const scaleSel = p => `<span class="qscale"><span class="lbl">Key</span><select id="${p}Root" aria-label="Scale root">${NOTE_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select><button type="button" class="lock slock" data-slock="seqRoot" aria-pressed="false"></button><select id="${p}Scale" aria-label="Scale type">${Object.keys(SCALES).map(n => `<option>${n}</option>`).join('')}</select><button type="button" class="lock slock" data-slock="seqScale" aria-pressed="false"></button></span>`;
$('hKey').insertAdjacentHTML('afterbegin', scaleSel('q'));   // the Key sits in the header, beside the Everything die (2026-11-11)
/* Key and scale each have a padlock (2026-11-26): locked, no die changes it (state.locks.seqRoot, state.locks.seqScale) */
function updateScaleLocks() { document.querySelectorAll('[data-slock]').forEach(b => { const on = !!state.locks[b.dataset.slock], what = b.dataset.slock === 'seqRoot' ? 'key' : 'scale'; b.setAttribute('aria-pressed', on); b.innerHTML = lockIcon(on); b.setAttribute('aria-label', `${on ? 'Unlock' : 'Lock'} the ${what} for the dice`); }); }
document.addEventListener('click', e => { const b = e.target.closest('[data-slock]'); if (!b) return; state.locks[b.dataset.slock] = !state.locks[b.dataset.slock]; updateScaleLocks(); save(); });
function syncScaleUI() {
  updateScaleLocks();
  for (const p of ['q']) { $(p + 'Root').value = state.seq.A.root; $(p + 'Scale').value = state.seq.A.scale; }
  if (typeof buildKeys === 'function') buildKeys();
}
for (const p of ['q']) {
  $(p + 'Root').addEventListener('change', () => { pushUndo(); setScale(+$(p + 'Root').value, state.seq.A.scale); if (sq.classList.contains('open')) syncSeqControls(); seqChanged(); });
  $(p + 'Scale').addEventListener('change', () => { pushUndo(); setScale(state.seq.A.root, $(p + 'Scale').value); if (sq.classList.contains('open')) syncSeqControls(); seqChanged(); });
}
function snapToScale(s) {
  const pcs = scalePcs(s);
  s.steps.forEach(st => { for (let d = 0; d < 12; d++) { if (pcs.has(((st.note - d) % 12 + 12) % 12)) { st.note -= d; break; } if (pcs.has((st.note + d) % 12)) { st.note += d; break; } } });
}
function editSeq(fn) { pushUndo(); fn(cur()); syncSeqControls(); seqChanged(); }
function setScale(root, scale) {   // shared by both sides
  ['A', 'B'].forEach(k => { const q = state.seq[k]; q.root = root; q.scale = scale; snapToScale(q); });
}
{ // the number of steps: a box you drag up or down, like the tempo (2026-11-26; it was − and + keys); one undo step per drag
  const el = $('sqLenBox'); let pid = null, y0 = 0, n0 = 0, fresh = false;
  const setLen = n => { const s = cur(); n = Math.max(1, Math.min(MAXSTEPS, Math.round(n))); if (n === s.n16) return; s.n16 = n; fitSlots(s); syncSeqControls(); seqChanged(); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); pid = e.pointerId; el.setPointerCapture(pid); y0 = e.clientY; n0 = cur().n16; fresh = true; el.classList.add('drag'); });
  el.addEventListener('pointermove', e => { if (e.pointerId !== pid) return; const n = n0 + Math.round((y0 - e.clientY) / 8); if (fresh && n !== n0) { fresh = false; pushUndo(); } if (!fresh) setLen(n); });
  ['pointerup', 'pointercancel'].forEach(t => el.addEventListener(t, () => { pid = null; el.classList.remove('drag'); }));
  el.addEventListener('keydown', e => { const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); pushUndo(); setLen(cur().n16 + d * (e.shiftKey ? 4 : 1)); } });
}
['pointerdown', 'keydown'].forEach(t => $('sqDens').addEventListener(t, () => pushUndo()));
$('sqDens').addEventListener('input', () => { setParam(sqSide, IX.sqdens, $('sqDens').value / 100); $('sqDensVal').textContent = $('sqDens').value + '%'; });
// shift the whole pattern one step, wrapping around the loop
function rotateSeq(s, dir) {
  const n = s.steps.length;
  if (dir < 0) s.steps.push(s.steps.shift()); else s.steps.unshift(s.steps.pop()); s.rot = ((s.rot || 0) + dir + n) % n;
  if (s.gen) { s.gen.shift = ((s.gen.shift || 0) + dir + n) % n; const ov = {}; for (const i of Object.keys(s.gen.ov || {})) ov[(+i + dir + n) % n] = s.gen.ov[i]; s.gen.ov = ov; s.gen.sig = JSON.stringify({ ...JSON.parse(s.gen.sig || '{}'), shift: s.gen.shift }); }   // a generated sequence shifts with its drawn notes
}
$('sqLeft').addEventListener('click', () => editSeq(s => rotateSeq(s, -1)));
$('sqRight').addEventListener('click', () => editSeq(s => rotateSeq(s, 1)));
// the Seq tab's arrows beside lanes A and B shift that side's pattern a step, so you can watch what it does to Now (2026-11-25)
document.querySelectorAll('[data-rot]').forEach(b => b.addEventListener('click', () => { pushUndo(); rotateSeq(state.seq[b.dataset.rot], +b.dataset.dir); if (sq.classList.contains('open')) syncSeqControls(); seqChanged(); }));
$('sqClear').addEventListener('click', () => editSeq(s => { delete s.gen; s.steps.forEach(st => { st.on = false; }); }));   // Clear leaves a plain pattern to draw in
// New: a new seed for this side. The knobs stay where you put them (the Seq dice roll those too).
$('sqNew').addEventListener('click', () => editSeq(s => newGen(s, false)));
const pick = a => a[Math.floor(Math.random() * a.length)];
function randNotes(s) {
  const n = SCALES[s.scale].length, span = n * 2, P = stepPos(s);
  let d = Math.floor(Math.random() * span);
  s.steps = s.steps.map((old, i) => {
    const beat = P.pos[i] % 48 === 0;
    d += Math.random() < 0.15 ? Math.round((Math.random() * 2 - 1) * n) : Math.round((Math.random() * 2 - 1) * 2);   // mostly small moves, sometimes a leap
    d = Math.max(0, Math.min(span - 1, d));
    const x = Math.random();
    return { on: beat ? Math.random() < 0.92 : Math.random() < 0.72, note: tame(degNote(s, d)), len: x < 0.12 ? 2 : x < 0.22 ? 0.5 : 1, vel: beat ? 1 : 0.75, dur: old.dur };
  });
}
function randVel(s) { s.steps.forEach(st => { st.vel = 0.05 + Math.random() * 0.95; }); }
function randRhythm(s) { s.steps.forEach(st => { const x = Math.random(); if (x < 0.07) st.on = false; else if (x < 0.25) st.len = 2; else if (x < 0.33) st.len = 0.5; }); }
// launch: a new shared scale, then each side gets a whole new 16-step pattern
function randSeqs() {
  ['A', 'B'].forEach(k => { const q = state.seq[k]; fixSeq(q); q.n16 = 16; fitSlots(q); });
  setScale(state.locks.seqRoot ? state.seq.A.root : Math.floor(Math.random() * 12), state.locks.seqScale ? state.seq.A.scale : pick(Object.keys(SCALES)));   // a locked key or scale stays
  ['A', 'B'].forEach(k => fullSeqRandom(state.seq[k]));
}
// top bar: new patterns for one side (keeps the shared scale) or both (new scale too)
// main-page sequence dice and launch: new rate, new generator settings (Arp or Riff), rhythm, velocity,
// and a density that leans high (never below 50%, 2026-11-06; it was 30%)
const highDensity = () => 1 - 0.4 * Math.random() ** 3;   // 2026-11-26: denser still (half of all rolls are above 95%)
/* Random patterns (2026-11-06, owner: "tend toward a note on the downbeat of the bar, and more notes, always at least 5"):
   - at least 5 notes, and usually more: 40% of the note slots (7 of 16 sixteenths), whichever is larger;
   - a note on the downbeat of every bar 95% of the time (it was the first beat only, 90%), and Density keeps it.
   A slow rate that can't fit 5 notes into one bar gets two bars. */
const MIN_NOTES = 5, NOTE_SHARE = 0.5;   // 2026-11-26: at least half the slots (it was 40%)
const wantNotes = s => Math.min(s.steps.length, Math.max(MIN_NOTES, Math.ceil(s.steps.length * NOTE_SHARE)));
function roomForNotes(s) { if (s.steps.length < MIN_NOTES && s.n16 < MAXSTEPS) { s.n16 = MAXSTEPS; fitSlots(s, true); } }
// the note slots that start a bar (every 16 sixteenths)
const barSlots = s => { const P = stepPos(s); return s.steps.map((_, i) => i).filter(i => P.pos[i] % 192 === 0); };
function shapeRandom(s) {
  const kept = () => keptSteps(s).filter(Boolean).length, bars = barSlots(s).filter(() => Math.random() < 0.95);
  bars.forEach(i => { s.steps[i].on = true; });
  for (let k = 0; k < 80 && kept() < wantNotes(s); k++) {
    const d = seqDensity(s);
    if (d < 1) setSeqDensity(s, Math.min(1, d + 0.1));   // thin less first, then switch rests back on
    else { const off = s.steps.filter(st => !st.on); if (!off.length) break; off[Math.floor(Math.random() * off.length)].on = true; }
  }
  // which notes density keeps depends on dseed (not how many), so pick one that keeps the downbeats; failing that, thin less
  const keepsBars = () => { const kp = keptSteps(s); return bars.every(i => kp[i]); };
  for (let k = 0; k < 60 && !keepsBars(); k++) { s.dseed = Math.random(); if (k % 15 === 14) setSeqDensity(s, Math.min(1, seqDensity(s) + 0.1)); }
}
/* Speed and Octave (per side): usually 1× and no shift. Half speed only for quick patterns, double only for slow ones,
   so a random pattern never crawls or blurs. */
function randSpeedOct(q) {
  const k = sideOf(q); if (!k) return;
  const r = RATES[q.rate][1] || 18, x = Math.random();   // Mixed counts as fairly quick
  state[k][IX.sqspeed] = norm(DEFS[IX.sqspeed], 1);
  const o = Math.random(); state[k][IX.sqoct] = norm(DEFS[IX.sqoct], o < 0.04 ? -2 : o < 0.14 ? -1 : o > 0.985 ? 2 : o > 0.89 ? 1 : 0);   // two octaves up is rare (1.5%)
}
// a whole new sequence for a side: a new seed and new generator knobs (2026-12-03; it was a rate, an Arp or Riff, then random rests and velocities)
function fullSeqRandom(q) { fixSeq(q); newGen(q, true); setSeqDensity(q, highDensity()); randSpeedOct(q); shapeRandom(q); }
function randSeqSide(k) { fullSeqRandom(state.seq[k]); }
$('sqOther').addEventListener('click', () => copySeq(sqSide, sqSide === 'A' ? 'B' : 'A'));

// copy a whole sequence to the other side (from the bottom pane), with its Density, Speed and Octave; the scale is shared anyway
const SEQ_KEYS = ['sqdens', 'sqspeed', 'sqoct', ...GEN_P];
function copySeqTo(from, to) { state.seq[to] = cloneSeq(state.seq[from]); SEQ_KEYS.forEach(k => { state[to][IX[k]] = state[from][IX[k]]; }); }
const refreshSeqKnobs = () => SEQ_KEYS.forEach(k => updateKnob(IX[k]));
const copySeq = (from, to) => { pushUndo(); copySeqTo(from, to); refreshSeqKnobs(); if (ready) sendState(); if (sq.classList.contains('open')) syncSeqControls(); seqChanged(); };

/* Pattern Set A / Set B (2026-11-10): the sequence heard at the Pattern knob's current value becomes sequence A (or B):
   a 1/16 pattern as long as the loop (at most 32 sixteenths), each note at its sixteenth, with its length and velocity.
   Speed and Octave are already in the notes, so that side's Speed goes to 1x, Octave to 0 and Density to 100%, and the Pattern
   knob's handle for that side goes to its end (All A or All B), so that end plays exactly the captured sequence. */
function capturePattern(side, noUndo) {
  if (!noUndo) pushUndo();
  const s = buildSeq(), mm = resolveNorm(IX.pattern), n16 = Math.max(1, Math.min(MAXSTEPS, Math.round(s.loop / 12)));
  const q = cloneSeq(state.seq[side]); q.rate = R16; q.n16 = n16; q.rot = 0; delete q.gen;   // captured notes are plain notes
  q.steps = Array.from({ length: n16 }, () => ({ on: false, note: 48 + q.root, len: 1, vel: 0.75, dur: 12 }));
  s.events.forEach(e => {
    const k = Math.round(e.tick / 12); if (k >= n16) return;
    const r = MorphEngine.seqEval(e, mm, state.walk, s.scale); if (!r) return;
    q.steps[k] = { on: true, note: r.note, len: Math.max(0.25, Math.round(r.len / 12 * 4) / 4), vel: r.vel, dur: 12 };
  });
  state.seq[side] = q;
  state[side][IX.sqspeed] = norm(DEFS[IX.sqspeed], 1); state[side][IX.sqoct] = norm(DEFS[IX.sqoct], 0); state[side][IX.sqdens] = 1;
  state[side][IX.pattern] = side === 'A' ? 0 : 1;   // that end of the Pattern knob plays the captured sequence
  if (ready) sendState();
  refreshSeqKnobs(); updateKnob(IX.pattern); if (sq.classList.contains('open')) syncSeqControls(); seqChanged();
}

/* The editor's layout (2026-12-03): one strip (side, steps, shift, New), the generator's four knobs, then the roll */
$('sqHelpBtn').addEventListener('click', () => { const h = $('sqHelp'); h.hidden = !h.hidden; $('sqHelpBtn').setAttribute('aria-expanded', String(!h.hidden)); });
