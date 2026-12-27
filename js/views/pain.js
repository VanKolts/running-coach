// The pain log: one sheet used everywhere pain comes up (the check-in, the run review,
// skipping a run, a lighter run, the niggles list). 1 where on the body, 2 what it is
// like, 3 what to do and rest days, then the niggle's page. The rules are in ../pain.js.

import { get, update } from '../store.js';
import { h, row, section, list, sheet, toast, seg, chips, icon } from '../ui.js';
import { dial } from '../motion.js';
import { haptic } from '../native.js';
import { allSessions, planSessions } from '../plan.js';
import { ymd, fmtDate, addDays, uuid, daysBetween } from '../util.js';
import { FRONT, BACK, ELSEWHERE, PARTS, KINDS, WHENS, SIGNS, spotLabel, spotView, placeName, placeFromText, painAdvice, recordPain, restSessions, SPOT_HELP, likelyInjuries, injuriesAt } from '../pain.js';
import { logChange } from './safety.js';
import { easingLine, easing } from './comeback.js';

export const SC = 0.851; // the leg drawing: 200 × 470 shown at 170 × 400
export const LEG_FRONT = '<path d="M58 34 C90 6 150 4 174 18 C184 64 174 142 152 204 C147 222 148 238 146 252 C152 292 141 340 127 380 C125 398 130 412 141 428 C152 444 147 462 121 464 L82 464 C60 462 58 446 72 430 C80 414 82 400 79 382 C71 340 61 292 63 254 C61 240 61 224 65 208 C70 150 66 76 58 34 Z" class="leg"/><ellipse cx="106" cy="226" rx="20" ry="22" class="line"/><path d="M104 262 C102 300 100 340 102 378" class="line"/>';
export const LEG_BACK = '<path d="M58 30 C90 6 150 4 174 18 C186 64 176 142 154 206 C150 224 152 238 154 252 C168 280 160 330 130 372 C124 392 126 410 128 428 C130 452 118 466 102 466 C86 466 74 452 76 428 C78 410 80 392 74 372 C44 330 38 280 54 252 C58 238 60 224 62 206 C64 150 62 76 58 30 Z" class="leg"/><path d="M62 60 C90 78 140 80 170 58" class="line"/><path d="M78 226 C94 232 116 232 132 226" class="line"/><path d="M102 350 L102 430" class="line thick"/>';

const label = (xs, k) => xs.find(x => x[0] === k)?.[1] || k;
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;
// The same bands as the advice: 0–2 green, 3–4 orange, 5+ red.
const band = p => (p >= 5 ? 'p3' : p >= 3 ? 'p2' : 'p1');
const openNiggles = st => (st.niggles || []).filter(n => !n.resolved).sort((a, b) => b.date.localeCompare(a.date));
const levelOf = n => painAdvice(n).level;

/** Rests the sessions from `from` for `days` days for this niggle. Returns their ids. */
export function restForNiggle(x, from, days, n) {
  const ids = restSessions(x.plan, from, days, n.id);
  if (ids.length) logChange(x, `Resting ${n.where}: ${ids.length} session${ids.length === 1 ? '' : 's'} from ${fmtDate(from)}`);
  return ids;
}

// What a pain at this spot usually is: the most likely names first. Not a diagnosis.
function mightBe(p, max = 3, strict = false) {
  const xs = likelyInjuries(p, max, { strict });
  if (!xs.length) return null;
  return h('div', { class: 'inj-list' }, ...xs.map(i => h('div', { class: 'inj' + (i.check ? ' check' : '') },
    h('div', { class: 'inj-name' }, i.name, i.check ? h('span', { class: 'inj-flag' }, i.today ? 'Get help today' : 'Get it checked') : null),
    h('div', { class: 'small' }, i.what),
    h('div', { class: 'small muted' }, h('b', {}, i.check ? 'What to do: ' : 'What helps: '), i.help),
    i.src ? h('a', { class: 'inj-src', href: i.src, target: '_blank', rel: 'noopener noreferrer' }, `Read more: ${srcName(i.src)}`) : null)));
}
const srcName = u => { const d = new URL(u).hostname.replace(/^www\./, ''); return /(^|\.)nhs\.(uk|scot)$|nhslanarkshire/.test(d) ? 'NHS' : { 'patient.info': 'Patient.info', 'aafp.org': 'American Family Physician', 'orthoinfo.aaos.org': 'OrthoInfo', 'medlineplus.gov': 'MedlinePlus', 'my.clevelandclinic.org': 'Cleveland Clinic', 'health.harvard.edu': 'Harvard Health' }[d] || 'medical research'; };
const spotName = k => (spotLabel(k) === 'Achilles' ? 'Achilles' : spotLabel(k).toLowerCase());

// The body model: one leg, front or back, with a button on each spot.
function legPicker(f, onPick) {
  const left = f.side === 'left';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 200 470'); svg.setAttribute('width', '170'); svg.setAttribute('height', '400'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<g${left ? ' transform="translate(200,0) scale(-1,1)"' : ''}>${f.view === 'front' ? LEG_FRONT : LEG_BACK}</g>`;
  const leg = h('div', { class: 'pain-leg' }, svg);
  for (const [k, name, x0, y] of f.view === 'front' ? FRONT : BACK) {
    const x = (left ? 200 - x0 : x0) * SC, yy = y * SC, on = f.spot === k;
    leg.append(h('button', { type: 'button', class: 'pain-spot', 'aria-pressed': String(on), 'aria-label': `${f.side} ${name}`, style: { left: `${x - 22}px`, top: `${yy - 22}px` }, onclick: () => onPick(k) }, h('i', {})));
    if (on) leg.append(h('div', { class: 'pain-tag', style: x > 85 ? { right: `${170 - x + 18}px`, top: `${yy - 14}px` } : { left: `${x + 18}px`, top: `${yy - 14}px` } }, name));
  }
  return h('div', { class: 'pain-fig' },
    h('span', { class: 'pain-edge l' }, left ? 'Outside' : 'Inside'), h('span', { class: 'pain-edge r' }, left ? 'Inside' : 'Outside'),
    leg, h('div', { class: 'pain-legname' }, `${left ? 'Left' : 'Right'} leg, ${f.view === 'front' ? 'from the front' : 'from behind'}`));
}

/**
 * Opens the pain log.
 * opts.niggleId  update this niggle (starts at "what is it like")
 * opts.date      first day to rest (default today), e.g. the run being skipped
 * opts.minRest   at least this many rest days (1 when skipping a run)
 * opts.text      words the runner typed ("left calf tight"), to start on that spot
 * opts.source    'checkin' | 'run' | 'skip' | 'lighter' | 'niggles', kept in the log
 * opts.onSaved   called with the niggle after saving
 */
export function painSheet(opts = {}) {
  const today = ymd(), from = opts.date || today, minRest = opts.minRest || 0;
  const old = opts.niggleId ? get().niggles.find(n => n.id === opts.niggleId) : null;
  const pre = !old && opts.text ? placeFromText(opts.text) : null;
  const f = { id: null, side: 'left', view: 'front', spot: null, part: null, where: '', pain: 3, kinds: [], whens: [], signs: [], note: '', rest: null };
  const take = n => Object.assign(f, { id: n.id, side: n.side || 'left', spot: n.spot || null, view: n.spot ? spotView(n.spot) : 'front', part: n.part || null, where: n.where, pain: n.pain ?? 3, kinds: [...(n.kinds || [])], whens: [...(n.whens || [])], signs: [...(n.signs || (n.type === 'bone' ? ['bone'] : []))] });
  if (old) take(old);
  if (pre) Object.assign(f, { side: pre.side, spot: pre.spot, view: spotView(pre.spot) });
  let step = old ? 2 : 1, savedId = null;
  const place = () => f.spot ? placeName(f.side, f.spot) : f.where;
  const go = (s, n) => { const dir = n > step ? 1 : -1; step = n; s.step(dir); };

  sheet(old ? `How is your ${old.where} today?` : 'Where does it hurt?', s => {
    const st = get();
    const nav = (back, next) => h('div', { class: 'btn-row pain-nav' }, back, next);
    const backBtn = (to) => h('button', { class: 'btn secondary', type: 'button', onclick: () => go(s, to) }, 'Back');

    // ---- 1. where ----
    if (step === 1) {
      s.setTitle('Where does it hurt?');
      const open = openNiggles(st);
      return h('div', { class: 'pain' },
        open.length ? list(...open.map(n => row({ left: h('span', { class: 'pain-dot ' + levelOf(n) }), title: `Your ${n.where}, the same pain?`, meta: `Logged ${fmtDate(n.date)} · pain ${n.pain}/10 · tap to update it`, onclick: () => { take(n); s.setTitle(`How is your ${n.where} today?`); go(s, 2); } }))) : null,
        h('p', { class: 'small muted' }, open.length ? 'Or show a new spot:' : 'Tap the spot on the leg. Switch legs and sides with the buttons.'),
        h('div', { class: 'pain-segs' },
          seg([['left', 'Left leg'], ['right', 'Right leg']], f.side, v => { f.side = v; s.refresh(); }, 'which leg'),
          seg([['front', 'Front'], ['back', 'Back']], f.view, v => { f.view = v; if (spotView(f.spot) !== v && !ELSEWHERE.some(e => e[0] === f.spot)) { f.spot = null; f.part = null; } s.refresh(); }, 'front or back')),
        legPicker(f, k => { haptic('selection'); f.spot = k; f.part = null; s.refresh(); }),
        f.spot && SPOT_HELP[f.spot] ? h('p', { class: 'small pain-help' }, h('b', {}, `${spotLabel(f.spot)}: `), SPOT_HELP[f.spot]) : null,
        f.spot && PARTS[f.spot] ? section(`Which part of the ${spotName(f.spot)}?`, chips(PARTS[f.spot].map(p => [p, p]), f.part ? [f.part] : [], v => { f.part = v; s.refresh(); }, { multi: false })) : null,
        f.spot && f.spot !== 'other' ? (f.part || !PARTS[f.spot]
          ? section('Common here', mightBe({ spot: f.spot, part: f.part }, 3), h('p', { class: 'small muted' }, 'Only a physio or GP can say for sure.'))
          : h('p', { class: 'small muted' }, h('b', {}, 'Common here: '), injuriesAt(f.spot).map(q => q.name).join(', ') + '. Pick the part to narrow it down.')) : null,
        section('Not on the leg', chips(ELSEWHERE, ELSEWHERE.some(e => e[0] === f.spot) ? [f.spot] : [], v => { f.spot = v; f.part = null; s.refresh(); }, { multi: false })),
        nav(null, h('button', { class: 'btn block', type: 'button', disabled: !f.spot, onclick: () => { s.setTitle(`Your ${place()}`); go(s, 2); } }, f.spot ? 'Next' : 'Tap where it hurts')));
    }

    // ---- 2. what it is like ----
    if (step === 2) {
      const word = h('b', { class: 'pain-num ' + band(f.pain) }, String(f.pain));
      return h('div', { class: 'pain' },
        h('div', { class: 'card' },
          h('div', { class: 'pain-row' }, h('b', {}, 'How bad, 0 to 10'), word),
          dial({ values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], value: f.pain, label: 'pain from 0 to 10', itemClass: v => 'p' + Math.min(3, Math.ceil(v / 3)), onchange: v => { f.pain = v; word.textContent = String(v); word.className = 'pain-num ' + band(v); }, onsettle: v => { f.pain = v; } }),
          h('div', { class: 'pain-scale small muted' }, h('span', {}, 'Barely there'), h('span', {}, 'Can\u2019t run'))),
        section('What does it feel like?', chips(KINDS, f.kinds, v => { f.kinds = v; })),
        section('When does it hurt?', chips(WHENS, f.whens, v => { f.whens = v; })),
        section('Any of these?', chips(SIGNS, f.signs, v => { f.signs = v; }),
          h('p', { class: 'small muted' }, 'Press along the bone with one finger. Pain in one exact spot on the bone, or pain when you hop, is a sign to stop and get it checked.')),
        section('Anything else (optional)', h('div', { class: 'list' }, h('div', { class: 'row stack' }, h('textarea', { 'aria-label': 'note about the pain', rows: 2, placeholder: 'e.g. started on the long run, worse downhill', oninput: e => { f.note = e.target.value; } }, f.note)))),
        nav(old ? null : backBtn(1), h('button', { class: 'btn block', type: 'button', onclick: () => { f.rest = null; go(s, 3); } }, 'See what to do')));
    }

    // ---- 3. what to do ----
    if (step === 3) {
      const adv = painAdvice(f);
      if (f.rest == null) f.rest = Math.max(minRest, adv.days);
      const opts2 = [[0, 'None'], [1, from === today ? 'Today' : '1 day'], [2, '2 days'], [3, '3 days'], [7, 'A week']].filter(([d]) => d >= minRest);
      const sessions = allSessions(st.plan);
      const week = Array.from({ length: 5 }, (_, i) => {
        const d = addDays(from, i), ss = sessions.filter(q => q.date === d && !q.done);
        const off = i < f.rest;
        return row({ title: ss.length ? ss.map(q => q.title).join(' + ') : 'Nothing planned', meta: fmtDate(d, { day: true }), cls: off && ss.length ? 'pain-off' : '', right: off && ss.length ? h('span', { class: 'pain-resting' }, 'Resting') : null });
      });
      const ach = f.spot === 'achilles' && f.whens.includes('morning');
      return h('div', { class: 'pain' },
        h('div', { class: 'pain-adv ' + adv.level },
          h('div', { class: 'small' }, `${cap(place())}${f.part ? ` (${f.part.toLowerCase()})` : ''} · pain ${f.pain}/10`),
          h('div', { class: 'pain-adv-title' }, adv.title),
          ...adv.why.map(w => h('div', {}, '\u00b7 ' + w))),
        ach ? h('div', { class: 'card small' }, h('b', {}, 'Achilles tip. '), 'Stiff for the first steps in the morning is typical. Walk around for a few minutes before judging it, and skip hills and fast running until it has gone.') : null,
        f.spot && f.spot !== 'other' ? section('What it might be', mightBe(f, 2, true), h('p', { class: 'small muted' }, 'From where it hurts and how it behaves. Not a diagnosis.')) : null,
        section('Rest it', seg(opts2, f.rest, v => { f.rest = v; s.refresh(); }, 'rest days')),
        list(...week),
        h('p', { class: 'small muted' }, 'Rest days keep your streak and show as Resting: injured. Hard runs, sprints and time trials come out of the plan until you have built back up. Not medical advice: pain that lasts over 10 days, or gets worse, needs a physio or GP.'),
        nav(backBtn(2), h('button', { class: 'btn block', type: 'button', onclick: () => {
          let n = null, ids = [];
          update(x => {
            n = recordPain(x.niggles ||= [], { id: f.id, side: ELSEWHERE.some(e => e[0] === f.spot) ? null : f.side, spot: f.spot, part: f.part, where: f.spot ? null : f.where, pain: f.pain, kinds: f.kinds, whens: f.whens, signs: f.signs, note: f.note.trim(), source: opts.source }, today, uuid);
            if (f.rest) ids = restForNiggle(x, from, f.rest, n);
          });
          savedId = n.id; haptic('success');
          toast((ids.length ? `Saved. ${ids.length} session${ids.length === 1 ? '' : 's'} set to rest. ` : 'Saved. ') + (easingLine() || ''),
            ids.length ? { action: 'Undo rest', onAction: () => update(x => { for (const se of planSessions(x.plan)) if (ids.includes(se.id)) { se.skipped = false; delete se.skipReason; delete se.niggleId; } }) } : {});
          opts.onSaved?.(n);
          s.setTitle(cap(n.where)); go(s, 4);
        } }, f.rest ? `Rest ${f.rest === 1 ? (from === today ? 'today' : '1 day') : f.rest === 7 ? 'a week' : f.rest + ' days'} and save` : 'Save, keep the plan')));
    }

    // ---- 4. the niggle's page ----
    return nigglePageBody(savedId, s);
  }, { tall: true });
}

/** A niggle's page on its own: its history and what to do next. */
export function nigglePage(id) {
  const n = get().niggles.find(q => q.id === id);
  if (!n) return;
  sheet(n.where[0].toUpperCase() + n.where.slice(1), s => nigglePageBody(id, s), { tall: true });
}

function nigglePageBody(id, s) {
  const st = get(), n = st.niggles.find(q => q.id === id), today = ymd();
  if (!n) return h('p', { class: 'muted' }, 'This niggle was deleted.');
  const log = (n.log?.length ? n.log : [{ date: n.date, pain: n.pain }]).slice(-10);
  const adv = painAdvice(n);
  const resting = allSessions(st.plan).filter(q => q.niggleId === n.id && q.skipped === 'injured' && q.date >= today);
  return h('div', { class: 'pain' },
    h('div', { class: 'card' },
      h('div', { class: 'pain-row' }, h('span', { class: 'pain-dot ' + adv.level }), h('b', { style: { flex: 1 } }, adv.title), h('span', { class: 'small muted' }, `since ${fmtDate(n.date)}`)),
      h('div', { class: 'pain-bars', role: 'img', 'aria-label': 'pain each day: ' + log.map(e => `${fmtDate(e.date)} ${e.pain}`).join(', ') },
        ...log.map(e => h('div', {}, h('b', {}, String(e.pain)), h('i', { class: band(e.pain), style: { height: Math.max(4, e.pain * 9) + 'px' } }), h('span', {}, e.date === today ? 'Today' : fmtDate(e.date))))),
      log.length < 2 ? h('p', { class: 'small muted', style: { marginBottom: 0 } }, 'Each day, the check-in asks how it is and adds a bar here.') : null),
    list(
      row({ title: 'Where', val: `${cap(n.where)}${n.part ? ` (${n.part.toLowerCase()})` : ''}` }),
      n.kinds?.length ? row({ title: 'Feels', val: n.kinds.map(k => label(KINDS, k)).join(', ') }) : null,
      n.whens?.length ? row({ title: 'Hurts', val: n.whens.map(k => label(WHENS, k).toLowerCase()).join(', ') }) : null,
      row({ title: 'Resting', val: resting.length ? `${resting.length} session${resting.length === 1 ? '' : 's'}, to ${fmtDate(resting[resting.length - 1].date)}` : 'No' }),
      daysBetween(n.date, today) > 10 ? row({ title: 'Over 10 days', meta: 'Get it looked at by a physio or GP.' }) : null),
    easing(st, today)?.list.some(o => o.niggleId === n.id && o.testFrom > today) ? h('p', { class: 'small' }, h('b', {}, 'In your plan: '), easingLine(st, today) || `Hard runs are back. Time trials wait until ${fmtDate(easing(st, today).testFrom)}.`) : null,
    n.spot && n.spot !== 'other' ? section('What it might be', mightBe(n, 2, true), h('p', { class: 'small muted' }, 'Not a diagnosis. Worth naming to a physio or GP.')) : null,
    n.resolved ? h('p', { class: 'small', style: { color: 'var(--good)' } }, `Marked as better on ${fmtDate(n.resolved)}.`) :
      h('div', { class: 'btn-row equal' },
        h('button', { class: 'btn secondary', type: 'button', onclick: () => { s.close(); painSheet({ niggleId: n.id, source: 'niggles' }); } }, 'Update today'),
        h('button', { class: 'btn', type: 'button', onclick: () => {
          let back = 0;
          update(x => {
            const q = x.niggles.find(y => y.id === n.id); if (q) q.resolved = today;
            // Rest days still to come go back into the plan.
            for (const se of planSessions(x.plan)) if (se.niggleId === n.id && se.skipped === 'injured' && se.date > today) { se.skipped = false; delete se.skipReason; back++; }
          });
          haptic('success'); toast(`Marked as better.${back ? ` ${back} rested session${back === 1 ? ' is' : 's are'} back in the plan.` : ''} ${easingLine() || 'Start back with an easy run.'}`); s.refresh();
        } }, icon('check'), 'It\u2019s gone')));
}
