// ============================================================
// Grabby's Brain — a free, offline card maker (no AI service, no internet).
//
// How it thinks:
//  1. Cleans the text: joins lines that wrap, fixes "interac-\ntion",
//     drops page numbers, and remembers headings.
//  2. Splits sentences carefully (keeps "Dr.", "e.g.", "No.", "R.A." together).
//  3. Works out the KEY TERMS of your notes (words that repeat, names,
//     headings, defined terms, technical words like "-tion", "-sis", "-ism").
//  4. Reads each sentence with ~15 question patterns:
//       definitions, acronyms, "also known as", lists & stages, who-did-what,
//       when (years), what-does-X-do, cause → effect, and smart fill-in-the-blank.
//  5. Replaces "It / He / This" with what the sentence is about.
//  6. Scores every card, removes near-duplicates and weak ones.
//  7. For quizzes it picks believable wrong answers of the SAME kind
//     (a year for a year, a name for a name, a list for a list).
// ============================================================

const STOP = new Set(('a an the and or but nor of to in on at for with by from as into onto about over under after before during ' +
  'is are was were be been being am do does did has have had having will would can could may might must shall should ' +
  'this that these those it its it\'s they them their there here he she his her him we our you your i me my ' +
  'which who whom whose what when where why how than then so such very more most less least also too only just not no yes ' +
  'all any each every some many much few other another same both either neither own up down out off again further once ' +
  'one two three four five six seven eight nine ten first second third new old good bad').split(' '));

// Words that make poor answers when blanked out
const GENERIC = new Set(('thing things activity activities way ways part parts kind kinds type types area areas people person ' +
  'example examples lot lots number numbers amount level levels form forms case cases fact facts idea ideas time times ' +
  'year years day days group groups place places point points use uses world life end side result results stage stages ' +
  'role roles help work works make made makes making same different important certain several various others ' +
  'high low large small big little long short able ability based given known called using used').split(' '));

const NUMWORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const LIST_NOUNS = 'types|kinds|stages|levels|parts|principles|steps|phases|components|elements|domains|characteristics|features|functions|examples|factors|categories|forms|classes|methods|strategies|theories|laws|rules|goals|objectives|branches|layers|organs|properties|advantages|disadvantages|benefits|causes|effects|qualities|roles|skills|areas|dimensions|modes|styles|approaches|models|pillars|values|rights|duties|functions|uses';

// Common past-tense verbs → base form, for "When did X discover …?"
const BASE = { proposed: 'propose', developed: 'develop', introduced: 'introduce', created: 'create', formulated: 'formulate',
  founded: 'found', wrote: 'write', coined: 'coin', believed: 'believe', stated: 'state', emphasized: 'emphasize',
  emphasised: 'emphasise', identified: 'identify', discovered: 'discover', invented: 'invent', designed: 'design',
  established: 'establish', described: 'describe', explained: 'explain', suggested: 'suggest', argued: 'argue',
  defined: 'define', published: 'publish', observed: 'observe', studied: 'study', theorized: 'theorize', named: 'name',
  classified: 'classify', proved: 'prove', built: 'build', led: 'lead', started: 'start', advocated: 'advocate',
  pioneered: 'pioneer', authored: 'author', conceptualized: 'conceptualize', presented: 'present', said: 'say', taught: 'teach',
  seized: 'seize', ruled: 'rule', won: 'win', defeated: 'defeat', invaded: 'invade', conquered: 'conquer', became: 'become',
  declared: 'declare', abolished: 'abolish', painted: 'paint', composed: 'compose', signed: 'sign', united: 'unite',
  sailed: 'sail', reached: 'reach', explored: 'explore', killed: 'kill', assassinated: 'assassinate', launched: 'launch',
  organized: 'organize', ordered: 'order', captured: 'capture', proclaimed: 'proclaim' };
const PERSON_VERBS = Object.keys(BASE).join('|');

const FUNC_VERBS = 'produces|produce|contains|contain|controls|control|carries|carry|stores|store|makes|make|transports|transport|' +
  'regulates|regulate|protects|protect|converts|convert|breaks down|break down|absorbs|absorb|releases|release|pumps|pump|' +
  'filters|filter|supports|support|provides|provide|holds|hold|connects|connect|sends|send|receives|receive|measures|measure|' +
  'determines|determine|helps|help|allows|allow|prevents|prevent|digests|digest|synthesizes|synthesize|generates|generate|' +
  'is responsible for|are responsible for|is used to|are used to|is used for|are used for';
const CAUSE_VERBS = 'causes|cause|caused|leads to|lead to|led to|results in|result in|resulted in|produces|triggers|trigger|brings about';

// ---------- 1. cleaning ----------
const isBullet = l => /^\s*([-•*▪●◦►✓➢]|\(?\d{1,2}[.)]|\(?[a-hA-H][.)])\s+/.test(l);
const unbullet = l => l.replace(/^\s*([-•*▪●◦►✓➢]|\(?\d{1,2}[.)]|\(?[a-hA-H][.)])\s+/, '').trim();
const isPageJunk = l => /^\s*(page\s*\d+(\s*of\s*\d+)?|p\.?\s*\d+|-?\s*\d{1,3}\s*-?|\d+\s*\/\s*\d+)\s*$/i.test(l);
const endsSentence = l => /[.!?:;]["')\]]?\s*$/.test(l);
function isHeading(l, next) {
  const t = l.trim();
  if (t.length < 3 || t.length > 70 || endsSentence(t) || isBullet(t)) return false;
  const words = t.split(/\s+/);
  if (words.length > 9) return false;
  const caps = words.filter(w => /^[A-Z0-9(]/.test(w)).length;
  const allCaps = t === t.toUpperCase() && /[A-Z]/.test(t);
  return allCaps || caps >= Math.ceil(words.length * 0.6) || (next !== undefined && next.trim() === '');
}

export function cleanText(text) {
  let t = String(text || '').replace(/\r/g, '').replace(/\t/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/­/g, '')
    // Repair common OCR glitches: pipe for 'I' at word start, stray space before punctuation
    .replace(/(^|\s)\|(?=[a-z'])/g, '$1I').replace(/\s+([.,;:!?])/g, '$1');
  t = t.replace(/(\w)-\n\s*([a-z])/g, '$1$2');                    // interac-\ntion → interaction
  const raw = t.split('\n').map(l => l.replace(/\s+$/, '')).filter(l => !isPageJunk(l));
  const lines = [];
  for (let i = 0; i < raw.length; i++) {
    const l = raw[i].trim();
    if (!l) { lines.push(''); continue; }
    const prev = lines.length ? lines[lines.length - 1] : '';
    // join a soft-wrapped line onto the previous one
    if (prev && !endsSentence(prev) && !isBullet(l) && !isHeading(prev, l) &&
        (/^[a-z(]/.test(l) || (prev.length > 45 && !isHeading(l, raw[i + 1])))) {
      lines[lines.length - 1] = prev + ' ' + l;
    } else if (prev && isBullet(prev) && !isBullet(l) && /^[a-z]/.test(l)) {
      lines[lines.length - 1] = prev + ' ' + l;                    // wrapped bullet
    } else lines.push(l);
  }
  return lines;
}

// ---------- 2. sentences ----------
const ABBR = /\b(Dr|Mr|Mrs|Ms|Prof|Sr|Jr|St|vs|etc|No|Nos|Vol|Fig|Sec|Art|Inc|Ltd|Co|Gen|Gov|Sen|Rep|approx|ca|cf|al|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\./g;
function sentences(line) {
  let s = line.replace(ABBR, '$1§').replace(/\b(e\.g|i\.e|a\.m|p\.m|U\.S|R\.A|P\.D|D\.O)\./gi, m => m.replace(/\./g, '§'))
    .replace(/\b([A-Z])\.(?=\s?[A-Z])/g, '$1§');                     // initials: J. Piaget, R.A.
  return s.split(/(?<=[.!?])\s+(?=["'(]?[A-Z0-9])/)
    .flatMap(x => {                                                      // "A is …, while B is …" → two facts
      const parts = x.split(/,\s(?:while|whereas)\s/);
      return parts.length === 2 && parts.every(p => p.split(' ').length >= 4) ? [parts[0], cap(parts[1])] : [x];
    })
    .map(x => x.replace(/§/g, '.').trim()).filter(x => x.length > 3);
}

// ---------- helpers ----------
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const lc1 = s => s && !/^[A-Z]{2}|^[A-Z][a-z]*[A-Z]/.test(s) && !/^(I|[A-Z][a-z]+(?:\s[A-Z][a-z]+)+)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
const tidy = s => String(s || '').replace(/\s+/g, ' ').replace(/^[\s,;:–—-]+|[\s,;:.–—-]+$/g, '').trim();
const words = s => s.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) || [];
const isPerson = s => /^(?:(?:Dr|Prof|Sir|St)\.?\s)?[A-Z][a-zé'-]+(?:\s(?:de|van|von|da|del|la)?\s?[A-Z][a-zé'.-]+){0,3}$/.test(s.trim()) && s.trim().split(/\s+/).length <= 4;
const PRONOUN = /^(It|This|That|He|She|They|These|Those|His|Her|Its|Their)\b/;
const shortAnswer = (s, max = 28) => {
  s = tidy(s);
  const w = s.split(' ');
  if (w.length <= max) return s;
  const cut = s.search(/,\s(which|that|while|whereas|and so|so that)\b|;\s/);
  if (cut > 30) return tidy(s.slice(0, cut));
  return w.slice(0, max).join(' ') + '…';
};
function numberOf(w) { w = (w || '').toLowerCase(); return NUMWORDS[w] || (/^\d+$/.test(w) ? +w : 0); }
function nounPhraseOK(np) {
  const w = np.trim().split(/\s+/);
  if (!np || w.length > 7 || w.length === 0) return false;
  if (/^(there|here|it|this|that|they|he|she|we|you|i|one|some|many|most|each|all)$/i.test(w[0]) && w.length === 1) return false;
  if (/\b(has|have|had|will|can|could|should|would|did|does|do|was|were|is|are)\b/i.test(np)) return false;
  return /[a-z]/i.test(np);
}
function initialsMatch(acr, name) {
  const a = acr.toLowerCase().replace(/[^a-z]/g, ''), n = name.toLowerCase();
  if (!a || a[0] !== n[0]) return false;
  const firsts = name.split(/[\s-]+/).filter(w => !/^(of|the|and|for|in|on|to|a|an|&)$/i.test(w)).map(w => w[0].toLowerCase()).join('');
  if (firsts === a || firsts.startsWith(a)) return true;
  let i = 0; for (const ch of n) if (ch === a[i]) i++;               // letters appear in order (DNA ← deoxyribonucleic acid)
  return i === a.length && a.length >= 2;
}

// ---------- 3. key terms ----------
function keyTerms(lines) {
  const freq = new Map(), bump = (k, v) => freq.set(k, (freq.get(k) || 0) + v);
  for (const l of lines) {
    const ws = words(l).filter(w => w.length > 2 && !STOP.has(w));
    ws.forEach(w => bump(w, 1));
    for (let i = 0; i < ws.length - 1; i++) bump(ws[i] + ' ' + ws[i + 1], 0.6);
    (l.match(/\b[A-Z][a-z]+(?:\s(?:of\s|the\s)?[A-Z][a-z]+)+\b/g) || []).forEach(p => bump(p.toLowerCase(), 1.5));
    if (isHeading(l)) words(l).forEach(w => !STOP.has(w) && bump(w, 2));
  }
  let top = 0; freq.forEach((v, k) => { if (!k.includes(' ') && v > top) top = v; });
  freq.__top = top;
  return freq;
}
function importance(term, freq) {
  const t = tidy(term), low = t.toLowerCase();
  if (!t || t.length < 2) return -9;
  const ws = words(low);
  if (!ws.length || ws.every(w => STOP.has(w))) return -9;
  let s = 0;
  if (/^\d{4}s?$/.test(t)) s += 2.6;                                       // year
  else if (/^\d+(\.\d+)?\s?%$/.test(t)) s += 2.4;                           // percent
  else if (/^(RA|R\.A\.|Republic Act|DO|CMO|PD|EO|BP)\b.*\d/i.test(t)) s += 3.6;  // laws & orders (with their number)
  else if (/^(RA|R\.A\.|Republic Act|DO|CMO|PD|EO|BP)$/i.test(t)) s -= 3;
  else if (/^\d+(\.\d+)?$/.test(t)) s += 1.2;
  if (/^[A-Z]{2,6}s?$/.test(t) && !/^(RA|DO|PD|EO|BP|CMO)$/.test(t)) s += 2.2;                                   // acronym
  if (/^[A-Z]/.test(t) && ws.length >= 2) s += 1.6;                         // proper name
  if (/(tion|sion|sis|ism|ology|ity|ance|ence|ment|osis|ase|ide|cyte|plast|plasts|some|somes|phyll|gen|ive|ist|ics|ids|ism|isms|oid|oids)$/i.test(ws[ws.length - 1])) s += 1;
  const f = freq.get(low) || 0, top = freq.__top || 1;
  s += Math.min(3, f * 0.55);
  if (ws.length === 1 && f >= top * 0.8 && f >= 5) s -= 2.5;             // the topic of the whole page ("cells") is too obvious
  if (ws.length === 1 && GENERIC.has(low)) s -= 3;
  if (ws.length === 1 && low.length <= 4 && !/^\d/.test(low) && !/^[A-Z]{2,}$/.test(t)) s -= 1.2;
  if (ws.length > 5) s -= 1.5;
  return s;
}

// ---------- 4–6. the card maker ----------
export function makeCards(text, { max = 60 } = {}) {
  const lines = cleanText(text);
  const freq = keyTerms(lines);
  const cards = [];
  let pos = 0, src = 0;
  const add = (front, back, kind, score, extra = {}) => {
    front = tidy(front).replace(/\s+\?$/, '?'); back = cap(shortAnswer(back));
    if (!/[?:]$/.test(front) && !/_____/.test(front)) front += '?';
    if (front.length < 8 || !back || back.length > 260 || front.toLowerCase().includes(back.toLowerCase()) && back.length > 3 && kind !== 'cloze') return;
    cards.push({ front: cap(front), back, kind, score, pos: pos++, src, ...extra });
  };

  let heading = '', lastTerm = '', lastPerson = '';
  const resolve = s => {                                                   // "It develops …" → "Object permanence develops …"
    const m = s.match(PRONOUN); if (!m) return s;
    const p = m[1];
    if (/^(He|She)$/.test(p) && lastPerson) return lastPerson + s.slice(p.length);
    if (/^(His|Her)$/.test(p) && lastPerson) return lastPerson + "'s" + s.slice(p.length);
    if (/^(It|This|That)$/.test(p) && lastTerm) return cap(lastTerm) + s.slice(p.length);
    if (/^Its$/.test(p) && lastTerm) return cap(lastTerm) + "'s" + s.slice(p.length);
    return null;                                                           // unresolved pronoun → not a good card
  };

  // --- lists: header line followed by bullet lines ---
  const usedLine = new Set();
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i];
    if (!h || !/:\s*$/.test(h) || isBullet(h)) continue;
    const items = [], details = [];
    let j = i + 1;
    while (j < lines.length && isBullet(lines[j])) {
      const it = unbullet(lines[j]);
      const m = it.match(/^(.{2,60}?)(?:\s[-–—:]\s|:\s|\s\()(.*)$/);
      items.push(tidy(m ? m[1] : it.split(/[.;]/)[0]));
      details.push(m ? { term: tidy(m[1]), info: tidy(m[2].replace(/\)$/, '')) } : null);
      usedLine.add(j); j++;
    }
    if (items.length < 2) continue;
    usedLine.add(i);
    const head = sentences(h.replace(/:\s*$/, '')).pop() || h;
    let topic = (head.match(new RegExp(`((?:\\w+\\s+)?(?:${LIST_NOUNS})\\s+of\\s+.+)$`, 'i')) || [])[1] ||
                (head.match(new RegExp(`(?:the|these|following|are|has|have|identified|include[sd]?)\\s+((?:\\w+\\s+)?(?:${LIST_NOUNS}).*)$`, 'i')) || [])[1] || head;
    topic = tidy(topic).replace(/^(the|these|following)\s+/i, '');
    if (/^(examples?|types?|parts?|notes?|summary|remember)$/i.test(topic) && heading) topic = `${topic.toLowerCase()} of ${heading}`;
    const n = items.length;
    const isFilList = /^(mga\s+(uri|bahagi|hakbang|halimbawa|antas|katangian|anyo|elemento|salik|layunin|dahilan|epekto))/i.test(topic);
    add(isFilList ? `Ano-ano ang ${topic.toLowerCase()}?` : `What are the ${lc1(topic)}?`, items.join(', '), 'list', 3.4, { items });
    if (n >= 3 && n <= 10 && /stage|step|phase|level/i.test(topic)) {
      const k = 1 + Math.floor(n / 2);
      add(`In order, what is the ${ORD[k - 1] || k + 'th'} of the ${lc1(topic.replace(/^(\w+)\s+(?=(?:${LIST_NOUNS}))/i, ''))}?`, items[k - 1], 'order', 2.4);
    }
    details.forEach(d => {
      if (!d || !d.info || d.info.split(' ').length < 2 && !/\d/.test(d.info)) return;
      const ageish = /\d/.test(d.info) && d.info.split(' ').length <= 5 && /year|month|age|old|up|\d\s*-\s*\d/i.test(d.info);
      if (ageish) add(`What ages does the ${d.term} ${/stage|phase|period/i.test(topic) ? 'stage' : 'level'} cover?`, d.info, 'def', 2.7);
      else add(`In the ${lc1(topic.replace(/^\w+\s+(?=types|kinds|stages|levels|parts)/i, ''))}, what is "${d.term}"?`, d.info, 'def', 2.7);
      lastTerm = d.term;
    });
  }

  // --- sentence patterns ---
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || usedLine.has(i)) continue;
    if (isHeading(line, lines[i + 1])) { heading = tidy(line.replace(/[:]$/, '')); if (!/[a-z]/.test(heading)) heading = heading.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()); continue; }
    const body = isBullet(line) ? unbullet(line) : line;
    for (let s0 of sentences(body)) {
      src++;
      const s = resolve(s0);
      if (!s) continue;
      const S = s.replace(/[.!?]+$/, '');
      if (S.split(/\s+/).length < 3) continue;
      let hit = false, m;

      const past = /\b(was|were|had|did)\b/.test(S);
      const subjOK = x => x && nounPhraseOK(x) && !STOP.has(x.split(/\s+/).pop().toLowerCase()) && !PRONOUN.test(x);
      const nice0 = x => tidy(x).replace(/^(The|A|An)\s/, w => w.toLowerCase());

      // Formulas & Equations: "Force = mass * acceleration" / "Ohm's Law: V = IR" / "Area of a circle = pi * r^2"
      if (!hit && (m = S.match(/^([A-Za-z][A-Za-z0-9\s'()-]{1,42}?)\s*=\s*([A-Za-z0-9\s()+\-*/×÷^².√%π]{2,55})$/)) && !/\b(is|are|was|were|that|which)\b/i.test(m[1])) {
        const lhs = tidy(m[1]), rhs = tidy(m[2]);
        if (lhs.length >= 1 && rhs.length >= 2 && /[A-Za-z0-9]/.test(rhs)) {
          add(`What is the formula for ${lc1(lhs)}?`, `${lhs} = ${rhs}`, 'formula', 3.5);
          if (lhs.length > 2) add(`Which quantity is calculated by the formula "${rhs}"?`, lhs, 'rev', 2.4);
          lastTerm = lhs; hit = true;
        }
      }
      // Filipino / Taglish notes:
      //  - "Si Jose Rizal ang nagsulat ng Noli Me Tangere" → "Sino ang nagsulat ng Noli Me Tangere?"
      //  - "Ang pangngalan ay tumutukoy sa / nangangahulugang / salitang …" → "Ano ang pangngalan?"
      if (!hit && (m = S.match(/^(Si|Sina)\s+([A-Z][\w'.ñ-]+(?:\s+[A-Z][\w'.ñ-]+){0,3})\s+ang\s+(nag\w+|naka\w+|ama|ina|may-akda|nagtatag|tagapagtatag|bayani|pangulo)\s+(.{3,})$/i))) {
        add(`Sino ang ${m[3].toLowerCase()} ${tidy(m[4])}?`, tidy(m[2]), 'who', 3.4);
        lastPerson = tidy(m[2]); hit = true;
      }
      if (!hit && (m = S.match(/^(Ang mga|Ang|Si|Sina)\s+(.{2,55}?)\s+ay\s+(?:tumutukoy sa\s+|nangangahulugang\s+|tinatawag na\s+)?(.{4,})$/i))) {
        const who = /^Si/i.test(m[1]);
        const what = m[2].replace(/,.*$/, '');
        if (what.split(/\s+/).length <= 6) {
          add(`${who ? 'Sino' : 'Ano'} ${m[1].toLowerCase()} ${what}?`, cap(tidy(m[3])), 'def', 3.3, { term: what });
          if (!who && m[3].split(/\s+/).length <= 14) add(`Ano ang tinutukoy ng "${lc1(tidy(m[3]))}"?`, cap(what), 'rev', 2.2);
          lastTerm = what; hit = true;
        }
      }
      // Parenthetical definitions: "Mitosis (cell division that produces two identical cells) occurs in..."
      for (const pd of S.matchAll(/\b([A-Za-z][A-Za-z0-9'-]{2,}(?:\s[A-Za-z][A-Za-z0-9'-]{1,}){0,2})\s*\(([^()]{12,95})\)/g)) {
        const term = tidy(pd[1]), info = tidy(pd[2]);
        if (!initialsMatch(info, term) && !initialsMatch(term, info) && !/^\d/.test(info) && info.split(/\s+/).length >= 3 && nounPhraseOK(term) && !STOP.has(term.toLowerCase())) {
          add(`What is ${lc1(term)}?`, cap(info), 'def', 3.0, { term });
          lastTerm = term;
        }
      }
      // contrast: "Photosynthesis stores energy, while respiration releases energy" → how do they differ?
      if (!hit && (m = S.match(/^((?:The\s+)?[\w'-]+(?:\s[\w'-]+){0,3}?)\s+((?:is|are|was|were|has|have|can|occurs?|happens?|takes?|uses?|needs?|\w+s|\w+ed)\b.{3,}?),\s*(?:while|whereas|but)\s+((?:the\s+)?[\w'-]+(?:\s[\w'-]+){0,3}?)\s+((?:is|are|was|were|has|have|can|occurs?|happens?|takes?|uses?|needs?|\w+s|\w+ed)\b.{3,})$/i))
          && subjOK(m[1]) && subjOK(m[3]) && m[1].toLowerCase() !== m[3].toLowerCase()) {
        add(`How ${past ? 'did' : 'does'} ${lc1(nice0(m[1]))} differ from ${lc1(nice0(m[3]))}?`, `${cap(tidy(m[1]))} ${tidy(m[2])}; ${lc1(tidy(m[3]))} ${tidy(m[4])}`, 'diff', 3.3);
        lastTerm = tidy(m[1]); hit = true;
      }
      // "Unlike photosynthesis, respiration happens in both plants and animals"
      if (!hit && (m = S.match(/^Unlike\s+((?:the\s+)?[^,]{2,50}),\s*((?:the\s+)?[\w'-]+(?:\s[\w'-]+){0,3}?)\s+((?:is|are|was|were|has|have|can|\w+s|\w+ed)\b.{3,})$/i)) && subjOK(m[2])) {
        add(`How ${past ? 'was' : 'is'} ${lc1(nice0(m[2]))} different from ${lc1(nice0(m[1]))}?`, `${cap(tidy(m[2]))} ${tidy(m[3])}`, 'diff', 3.1);
        lastTerm = tidy(m[2]); hit = true;
      }
      // "The law of demand states that …" → what does it state?
      if (!hit && (m = S.match(/^(.{3,60}?)\s+(states|says|explains|suggests|holds|posits|asserts|argues|maintains|proposes|claims)\s+that\s+(.{6,})$/i)) && subjOK(tidy(m[1]))) {
        const v = m[2].toLowerCase().replace(/s$/, '');
        add(`What does ${lc1(nice0(m[1]))} ${v}?`, cap(tidy(m[3])), 'def', 3.3);
        lastTerm = tidy(m[1]); hit = true;
      }
      // "It was caused by A, B, and C" → what caused it?
      if (!hit && (m = S.match(/^(.{3,80}?)\s+(?:was|were|is|are)\s+(?:mainly\s+|largely\s+|mostly\s+|partly\s+)?caused by\s+(.{3,})$/i)) && subjOK(tidy(m[1]))) {
        const items = m[2].split(/,\s*(?:and\s+)?|\s+and\s+/).map(tidy).filter(Boolean);
        add(`What ${/^(were|was)$/i.test(S.match(/\s(was|were|is|are)\s/i)[1]) ? 'caused' : 'causes'} ${lc1(nice0(m[1]))}?`, items.join(', '), 'cause', 3.2, items.length > 1 ? { items } : {});
        lastTerm = tidy(m[1]); hit = true;
      }
      // "X was a period of … that began in 1789 and ended in 1799" → when did it begin (and end)?
      {
        const mm = S.match(/^((?:The\s+)?[A-Z][\w'-]*(?:\s(?:of\s|the\s|and\s)?[\w'-]+){0,5}?)\s+(?:was|were|is|are)\s+.*?\b(?:began|started|begun)\s+in\s+((?:\w+\s)?\d{3,4})(?:\s+and\s+ended\s+in\s+((?:\w+\s)?\d{3,4}))?/);
        if (mm && subjOK(tidy(mm[1]))) {
          const subj = nice0(mm[1]);
          if (mm[3]) add(`When did ${lc1(subj)} begin and end?`, `${mm[2]} to ${mm[3]}`, 'when', 3.0);
          else add(`When did ${lc1(subj)} begin?`, mm[2], 'when', 2.9);
        }
      }
      // appositive: "… stormed the Bastille, a royal fortress and prison in Paris" → what was the Bastille?
      for (const ap of S.matchAll(/(?:^|\s)((?:the\s+)?[A-Z][\w'-]+(?:\s(?:of\s|the\s)?[A-Z][\w'-]+){0,4}),\s+((?:a|an)\s+[^,;]{6,90}?)(?=,|;|$)/g)) {
        const t = tidy(ap[1]); if (!subjOK(t) || isPerson(t) && !/^the\s/i.test(t)) continue;
        if (ap.index === 0 && /\s(is|are|was|were)\s/.test(ap[2])) continue;
        add(`What ${past || /\b\w{3,}ed\b/.test(S) ? 'was' : 'is'} ${lc1(t)}?`, cap(tidy(ap[2])), 'def', 2.8, { term: t });
      }

      // acronyms: "Zone of Proximal Development (ZPD)" / "DNA (deoxyribonucleic acid)"
      for (const a of S.matchAll(/((?:[A-Za-z][\w'-]*\s+){0,7}?[A-Za-z][\w'-]*)\s*\(([A-Z][A-Za-z]{1,7}|[A-Z]{2,8}s?)\)/g)) {
        const ws = a[1].split(/\s+/);
        for (let k = 0; k < ws.length; k++) {
          const name = ws.slice(k).join(' ');
          if (initialsMatch(a[2], name) && !STOP.has(ws[k].toLowerCase())) { add(`What does ${a[2]} stand for?`, name.replace(/^(the|a|an)\s+/i, ''), 'acro', 3.2); break; }
        }
      }
      for (const a of S.matchAll(/\b([A-Z]{2,8})\s*\(([^)]{6,80})\)/g)) if (initialsMatch(a[1], a[2])) add(`What does ${a[1]} stand for?`, a[2], 'acro', 3.2);

      // "X, also known as Y, …"
      if ((m = S.match(/^(.{3,80}?),?\s+(?:also known as|otherwise known as|also called|or simply)\s+(?:the\s+)?([^,]{3,80})/i))) {
        add(`What is ${tidy(m[1]).replace(/^(The)\s/, 'the ')} also known as?`, m[2], 'aka', 3.1);
        lastTerm = tidy(m[2]);
      }

      // counted inline list: "Bloom's Taxonomy has six levels: a, b, and c"
      if ((m = S.match(new RegExp(`^(.{2,60}?)\\s+(?:has|have|consists of|is made up of|is composed of|includes|include|comprises)\\s+(\\w+)\\s+(${LIST_NOUNS})\\s*[:\\-–—]?\\s*(.+,.+)$`, 'i')))) {
        const items = m[4].split(/,\s*(?:and\s+|or\s+)?|\s+and\s+/).map(tidy).filter(Boolean);
        const n = numberOf(m[2]) || items.length;
        add(`What are the ${n} ${m[3].toLowerCase()} of ${tidy(m[1]).replace(/^(The)\s/, 'the ')}?`, items.join(', '), 'list', 3.4, { items });
        add(`How many ${m[3].toLowerCase()} does ${tidy(m[1]).replace(/^(The)\s/, 'the ')} have?`, String(n), 'count', 2.2);
        lastTerm = tidy(m[1]); hit = true;
      } else if ((m = S.match(new RegExp(`^((?:types|kinds|stages|levels|parts|principles|steps|phases|components|elements|domains|characteristics|examples|functions|factors) of .{2,60}?)\\s*(?:are|include|:|-|–)\\s*(.+,.+)$`, 'i')))) {
        const items = m[2].split(/,\s*(?:and\s+|or\s+)?|\s+and\s+/).map(tidy).filter(Boolean);
        add(`What are the ${m[1].toLowerCase()}?`, items.join(', '), 'list', 3.3, { items }); hit = true;
      } else if ((m = S.match(new RegExp(`^(.{2,60}?)\\s+(?:has|have|had)\\s+(two|three|four|five|six|seven|eight|nine|ten|\\d+)\\s+(${LIST_NOUNS})$`, 'i')))) {
        add(`How many ${m[3].toLowerCase()} does ${tidy(m[1]).replace(/^(The)\s/, 'the ')} have?`, String(numberOf(m[2])), 'count', 2.4); hit = true;
      }

      // "Term – meaning" / "Term: meaning"
      if (!hit && (m = S.match(/^(.{2,60}?)\s*(?:\s[-–—]\s|:\s)\s*(.{4,})$/)) && nounPhraseOK(m[1]) && !/\b(the following|note|remember|example)\b/i.test(m[1])) {
        const term = tidy(m[1]), def = tidy(m[2]);
        if (isPerson(term) && /\b(theory|proposed|developed|stages?|father|believed|known)\b/i.test(def)) { add(`What is ${term} known for?`, def, 'def', 3.0); lastPerson = term; }
        else { const tq = /^[A-Z][a-z]+$/.test(term) && new RegExp(`\\b${term.toLowerCase()}\\b`).test(text) ? term.toLowerCase() : term;
          add(`What is ${tq}?`, def, 'def', 3.5, { term }); if (def.split(' ').length <= 16) add(`Which term is defined as "${lc1(def)}"?`, term, 'rev', 2.3); lastTerm = term; }
        hit = true;
      }

      // "X is (known as / considered) the father of Y"
      if (!hit && (m = S.match(/^(.{3,50}?)\s+(?:is|was)\s+(?:known as\s+|considered\s+|called\s+|regarded as\s+)?the\s+(father|mother|founder|proponent|pioneer|author|inventor|creator)\s+of\s+(.{3,})$/i))) {
        add(`Who is the ${m[2].toLowerCase()} of ${tidy(m[3])}?`, m[1], 'who', 3.3);
        if (isPerson(m[1])) lastPerson = tidy(m[1]); hit = true;
      }

      // "Robert Hooke discovered cells in 1665 …" → who + when
      if (!hit && (m = S.match(new RegExp(`^((?:(?:Dr|Prof|Sir)\\.?\\s)?[A-Z][\\w'.é-]+(?:\\s(?:de|van|von|da)?\\s?[A-Z][\\w'.é-]+){0,3})\\s+(${PERSON_VERBS})\\s+(?:that\\s+)?(.{6,})$`)))) {
        const who = tidy(m[1]), verb = m[2], rest = tidy(m[3]);
        if (isPerson(who) || /^(The|A)\s/.test(who) === false) {
          add(`Who ${verb} ${lc1(rest)}?`, who, 'who', 3.0);
          const yr = rest.match(/\b(?:in|on|during)\s+((?:\w+\s)?\d{4})\b/);
          if (yr && BASE[verb]) add(`When did ${who} ${BASE[verb]} ${lc1(rest.replace(yr[0], '').replace(/\s{2,}/g, ' '))}?`, yr[1], 'when', 2.8);
          lastPerson = isPerson(who) ? who : lastPerson; hit = true;
        }
      }

      // "The Magna Carta … was signed in 1966" → when
      if (!hit && (m = S.match(/^(.{4,90}?)\s+(was|were)\s+(signed|enacted|established|founded|passed|discovered|invented|created|approved|ratified|declared|published|implemented|launched|built|introduced|adopted|formed|opened|started)\s+(?:.*?\s)?(?:in|on|during)\s+((?:\w+\s)?\d{4})\b/i))) {
        add(`When ${m[2]} ${tidy(m[1]).replace(/^(The|A|An)\s/, w => w.toLowerCase())} ${m[3]}?`, m[4], 'when', 3.0);
        if ((m = S.match(/\b(?:Republic Act|RA|R\.A\.)\s*(?:No\.?\s*)?\d+/i))) add(`Which law is this: ${S.replace(m[0], '_____')}?`, m[0], 'law', 2.9);
        hit = true;
      }

      // "Photosynthesis takes place in the chloroplasts" → where
      if (!hit && (m = S.match(/^((?:The|A|An)\s+)?(.{2,50}?)\s+(takes place|take place|occurs|occur|is found|are found|is located|are located|happens|happen|lives|live|is produced|are produced|is stored|are stored)\s+in\s+(.{3,})$/i)) && nounPhraseOK(m[2])) {
        const subj = tidy((m[1] || '') + m[2]), sing = !/(are|occur|happen|take|live)\b/.test(m[3].split(' ')[0]) ;
        const v = m[3].toLowerCase().replace(/^(takes|take) place$/, 'take place').replace(/^(occurs|occur)$/, 'occur').replace(/^(happens|happen)$/, 'happen').replace(/^(lives|live)$/, 'live');
        const q = /^(is|are) /.test(v) ? `Where ${v.split(' ')[0]} ${lc1(subj)} ${v.split(' ')[1]}?` : `Where ${sing ? 'does' : 'do'} ${lc1(subj)} ${v}?`;
        add(q, m[4], 'where', 3.0);
        lastTerm = subj; hit = true;
      }

      // "Diffusion happens when …" → when does
      if (!hit && (m = S.match(/^((?:The|A|An)\s+)?(.{2,50}?)\s+(happens|occurs|takes place|begins|starts|ends|develops)\s+(when|if|during|after|before)\s+(.{4,})$/i)) && nounPhraseOK(m[2])) {
        const subj = tidy((m[1] || '') + m[2]);
        const base = m[3].toLowerCase().replace(/s$/, '').replace(/^takes place$/, 'take place');
        add(`When does ${lc1(subj)} ${base}?`, `${cap(m[4])} ${m[5]}`, 'when', 2.9);
        lastTerm = subj; hit = true;
      }

      // "Summative assessment is given at the end of a unit to measure achievement" → when + purpose
      if (!hit && (m = S.match(/^((?:The|A|An)\s+)?(.{2,50}?)\s+(is|are)\s+(done|given|administered|conducted|used|taken|performed|applied|held)\s+((?:during|at|after|before|in|on)\s.+?)(?:\s+(?:to|in order to|so that)\s+(.{4,}))?$/i)) && nounPhraseOK(m[2])) {
        const subj = tidy((m[1] || '') + m[2]).replace(/^(The|A|An)\s/, w => w.toLowerCase());
        add(`When ${m[3]} ${lc1(subj)} ${m[4]}?`, m[5], 'when', 2.9);
        if (m[6]) add(`What is the purpose of ${lc1(subj)}?`, 'To ' + m[6], 'func', 3.0);
        lastTerm = subj; hit = true;
      }

      // "A causes B" / "A leads to B" / "which leads to B"
      if (!hit && (m = S.match(new RegExp(`^(.{4,80}?)\\s+(${CAUSE_VERBS})\\s+(.{3,})$`, 'i'))) && nounPhraseOK(m[1].replace(/^(too much|too little|lack of|a lack of)\s+/i, 'x '))) {
        const a = tidy(m[1]), b = tidy(m[3]);
        const fin = b.match(/,?\s*which\s+(?:leads to|results in|causes)\s+(.+)$/i);
        add(`What does ${lc1(a)} ${/s$/.test(m[2]) || /ed$|led/.test(m[2]) ? 'cause' : 'cause'}?`, fin ? b.replace(fin[0], '') + ' → ' + fin[1] : b, 'cause', 2.7);
        if (fin) add(`What can ${lc1(a)} eventually lead to?`, fin[1], 'cause', 2.8);
        else if (b.split(' ').length <= 8) add(`What can cause ${lc1(b)}?`, a, 'cause', 2.5);
        hit = true;
      }

      // "The mitochondria produce energy …" → role + reverse
      if (!hit && (m = S.match(new RegExp(`^((?:The|A|An)\\s+)?(.{2,50}?)\\s+(${FUNC_VERBS})\\s+(.{4,})$`, 'i'))) && nounPhraseOK(m[2])) {
        const subj = tidy((m[1] || '') + m[2]), verb = m[3].toLowerCase(), obj = tidy(m[4]);
        if (!PRONOUN.test(subj) && importance(m[2], freq) > -1) {
          add(`What is the role of ${lc1(subj)}?`, `${cap(verb.replace(/^(is|are) /, ''))} ${obj}`, 'func', 2.9);
          const v3 = /^(is|are) /.test(verb) ? verb.replace(/^are /, 'is ') : verb.replace(/^(\w+?)(?<!s)$/, w => w.endsWith('y') ? w.slice(0, -1) + 'ies' : /(sh|ch|ss|x)$/.test(w) ? w + 'es' : w + 's').replace(/^break down$/, 'breaks down');
          add(`What ${v3} ${obj}?`, subj, 'rev', 2.5);
          lastTerm = subj; hit = true;
        }
      }

      // "X is/are/refers to/means/is defined as Y"
      if (!hit && (m = S.match(/^(.{2,70}?)\s+(was|were)\s+(a|an|the)\s+(.{4,})$/)) && nounPhraseOK(tidy(m[1])) && !PRONOUN.test(m[1]) && /^[A-Z]/.test(m[1])) {
        const subj = tidy(m[1]), nice = subj.replace(/^(The|A|An)\s/, w => w.toLowerCase());
        const back = m[3] + ' ' + tidy(m[4]);
        add(`What ${m[2]} ${lc1(nice)}?`, back, 'def', 3.4, { term: subj });
        if (back.split(' ').length <= 14 && importance(subj, freq) > 0.5) add(`Which term is described as "${lc1(back)}"?`, cap(nice), 'rev', 2.2);
        lastTerm = subj; hit = true;
      }
      if (!hit && (m = S.match(/^(.{2,70}?)\s+(is defined as|are defined as|is called|are called|is known as|are known as|refers to|refer to|means|is|are)\s+((?:a|an|the)\s+)?(.{4,})$/i))) {
        let subj = tidy(m[1]), verb = m[2].toLowerCase(), art = m[3] || '', pred = tidy(m[4]);
        const passive = /^(is|are)$/.test(verb) && /^(\w+ed|\w+en|made|found|seen|done|located|used|based|given|known|considered|taught|built)\b/i.test(pred) && !art;
        const adjOnly = /^(is|are)$/.test(verb) && !art && pred.split(' ').length <= 2;
        if (nounPhraseOK(subj) && !passive && !adjOnly && !PRONOUN.test(subj)) {
          const plural = /^(are|refer to|are called|are known as|are defined as)$/.test(verb);
          const nice = subj.replace(/^(The|A|An)\s/, s => s.toLowerCase());
          if (/called|known as/.test(verb)) { add(`What is the term for ${lc1(nice)}?`, pred, 'def', 3.2); add(`What does "${pred}" refer to?`, nice, 'rev', 2.4); lastTerm = pred; }
          else {
            const back = (art && /^(is|are)$/.test(verb) ? art : '') + pred;
            add(`What ${plural ? 'are' : 'is'} ${lc1(nice)}?`, back, 'def', 3.4, { term: subj });
            if (back.split(' ').length <= 14 && importance(subj, freq) > 0.5) add(`Which term is defined as "${lc1(back)}"?`, cap(nice), 'rev', 2.2);
            lastTerm = subj;
          }
          hit = true;
        }
      }

      if (!hit && /^(Lev|Jean|Erik|John|B\.|Albert|Maria|Howard|Lawrence|Abraham|Benjamin|Jerome|Ivan|Edward|Sigmund|Carl|David|Paulo)\b/.test(S)) {
        const nm = (S.match(/^((?:[A-Z][\w.'-]+\s?){1,3})/) || [])[1]; if (nm && isPerson(tidy(nm))) lastPerson = tidy(nm);
      }

      // smart fill-in-the-blank for everything else (and as a bonus card for short facts)
      cloze(S, hit);
      const subj0 = (S.match(/^((?:The\s)?[A-Z]?[a-z]+(?:\s[a-z]+)?)\s+(?:is|are|was|were|has|have|can|will|develops|happens|occurs|takes)/) || [])[1];
      if (subj0 && importance(subj0, freq) > 0.5) lastTerm = tidy(subj0.replace(/^The\s/, ''));
    }
  }

  function cloze(S, alreadyHit) {
    const w = S.split(/\s+/);
    if (w.length < 6 || w.length > 45) return;
    const cands = new Set();
    (S.match(/\b(?:Republic Act|RA|R\.A\.|DO|D\.O\.|CMO|PD|EO|BP)\s*(?:No\.?\s*)?\d[\d-]*/gi) || []).forEach(x => cands.add(x));
    (S.match(/\b\d{4}s?\b|\b\d+(?:\.\d+)?\s?%|\b\d+(?:\.\d+)?\b/g) || []).forEach(x => cands.add(x));
    (S.match(/\b[A-Z]{2,6}s?\b/g) || []).forEach(x => cands.add(x));
    (S.slice(1).match(/\b[A-Z][a-z]+(?:\s(?:of\s|the\s|and\s)?[A-Z][a-z]+)+\b/g) || []).forEach(x => cands.add(x));
    const ws = S.match(/[A-Za-z][A-Za-z'-]+/g) || [];
    ws.forEach((x, k) => { if (x.length > 3 && !STOP.has(x.toLowerCase())) { cands.add(x); const bg = ws[k + 1] && x + ' ' + ws[k + 1]; if (bg && !STOP.has(ws[k + 1].toLowerCase()) && (freq.get(bg.toLowerCase()) || 0) >= 1.2) cands.add(bg); } });
    let best = null, bestS = -9;
    for (const c of cands) {
      const occurrences = S.split(c).length - 1;
      if (occurrences !== 1) continue;
      let sc = importance(c, freq);
      if (/^\d+$/.test(c) && /\b(to|K)\s*$/.test(S.slice(0, S.indexOf(c)))) sc -= 2;   // "K to 12", "0-2"
      if (/\(\s*$/.test(S.slice(0, S.indexOf(c))) && /^\d/.test(c)) sc -= 1.5;
      if (sc > bestS) { bestS = sc; best = c; }
    }
    const need = alreadyHit ? 3.2 : 1.6;                                   // extra blanks only when the term really matters
    if (!best || bestS < need) return;
    add(`Fill in the blank: ${S.replace(best, '_____')}.`, best, 'cloze', Math.min(2.9, 1.3 + bestS * 0.3), { answerType: typeOf(best) });
  }

  // ---------- 6. rank, de-duplicate, keep the best ----------
  const sig = c => new Set(words(c.front + ' ' + c.back).filter(x => !STOP.has(x) && x !== 'fill' && x !== 'blank'));
  const sim = (a, b) => { let n = 0; a.forEach(x => b.has(x) && n++); return n / Math.max(1, Math.min(a.size, b.size)); };
  cards.forEach(c => {
    const bw = c.back.split(' ').length;
    if (bw > 22) c.score -= 0.8;
    if (c.front.length > 170) c.score -= 0.6;
    if (/…$/.test(c.back)) c.score -= 0.5;
    c.sig = sig(c);
  });
  const kept = [];
  for (const c of [...cards].sort((a, b) => b.score - a.score)) {
    const dupe = kept.find(k => (k.front.toLowerCase() === c.front.toLowerCase()) ||
      (k.back.toLowerCase() === c.back.toLowerCase() && sim(k.sig, c.sig) > 0.6 && k.kind !== 'rev' && c.kind !== 'rev') ||
      (sim(k.sig, c.sig) > 0.85 && (k.kind === c.kind || k.back.toLowerCase() === c.back.toLowerCase())));
    // a fill-in is only a bonus: skip it when another card already tests that answer or that sentence
    const sameAns = c.kind === 'cloze' && kept.some(k => k.back.toLowerCase() === c.back.toLowerCase() || k.src === c.src && k.kind !== 'cloze' && (k.front + ' ' + k.back).toLowerCase().includes(c.back.toLowerCase()));
    if (!dupe && !sameAns && c.score >= 1.9) kept.push(c);
    if (kept.length >= max * 2 + 20) break;                               // long notes: the best ones are already in
  }
  // reverse cards are a bonus: at most 1 for every 3 normal cards
  const normal = kept.filter(c => c.kind !== 'rev'), rev = kept.filter(c => c.kind === 'rev').slice(0, Math.ceil(normal.length / 3));
  return [...normal, ...rev].slice(0, max).sort((a, b) => a.pos - b.pos)
    .map(({ front, back, kind }) => ({ front, back, kind }));
}

// ---------- 7. believable wrong answers for quizzes ----------
export function typeOf(a) {
  a = String(a || '').trim();
  if (/^\d{4}s?$/.test(a) || /^(?:[A-Z][a-z]+\s)?\d{4}$/.test(a)) return 'year';
  if (/^\d+(\.\d+)?\s?%$/.test(a)) return 'percent';
  if (/^\d+(\.\d+)?$/.test(a)) return 'number';
  if (/^(Republic Act|RA|R\.A\.|DO|CMO|PD|EO|BP)\b/i.test(a)) return 'law';
  if (/^[A-Z]{2,6}s?$/.test(a)) return 'acronym';
  if (/\d/.test(a) && a.split(/\s+/).length <= 5) return 'numeric';     // "2-7 years", "12 years and up"
  if ((a.match(/,/g) || []).length >= 2) return 'list';
  if (isPerson(a) && a.split(' ').length >= 2) return 'person';
  const n = a.split(/\s+/).length;
  return n <= 4 ? 'term' : n <= 12 ? 'phrase' : 'long';
}
function fakeNumbers(a, type) {
  const n = parseFloat(a), out = new Set();
  const steps = type === 'year' ? [-12, -5, 3, 8, 15, -21, 26] : type === 'percent' ? [-15, -10, 10, 20, 5] : [-2, -1, 1, 2, 3, 5, 10];
  for (const d of steps) {
    const v = type === 'number' && n > 20 ? Math.round(n * (1 + d / 10)) : n + d;
    if (v > 0 && v !== n) out.add(type === 'percent' ? `${v}%` : String(v));
  }
  return [...out];
}
export function pickDistractors(card, pool, n = 3) {
  const ans = String(card.back).trim(), t = typeOf(ans), al = ans.toLowerCase();
  const aw = new Set(words(ans).filter(w => !STOP.has(w)));
  const aLen = ans.length;
  const qw = new Set(words(card.front || '').filter(w => !STOP.has(w) && !/^(what|which|who|when|where|how|does|fill|blank|term|defined)$/.test(w)));
  const wh = f => (String(f || '').match(/^(fill in the blank|what (?:is|are|was|were|does|do|did)|which term|who|when|where|how many|how|in order)/i) || [''])[0].toLowerCase();
  const myWh = wh(card.front);
  const scored = [];
  const seen = new Set([al]);
  const fl = String(card.front || '').toLowerCase();
  for (const c of pool) {
    const b = String(c.back || '').trim(), bl = b.toLowerCase();
    if (!b || seen.has(bl)) continue;
    // Skip distractors whose text is already leaked verbatim inside the question
    if (bl.length > 3 && fl.includes(bl)) continue;
    seen.add(bl);
    const bt = typeOf(b);
    let s = 0;
    if (bt === t) s += 5;
    else if ((t === 'term' && bt === 'phrase') || (t === 'phrase' && (bt === 'term' || bt === 'long')) || (t === 'long' && bt === 'phrase')) s += 2;
    else if ((t === 'person') !== (bt === 'person') || (['year', 'number', 'percent'].includes(t) !== ['year', 'number', 'percent'].includes(bt))) s -= 4;
    s -= Math.abs(Math.log((b.length + 5) / (aLen + 5))) * 2;            // similar length
    if (/\d/.test(ans) !== /\d/.test(b)) s -= 3;                          // don't mix "2-7 years" with "Conservation"
    const bw = words(b).filter(w => !STOP.has(w));
    const shared = bw.filter(w => aw.has(w)).length;
    if (shared && shared < Math.max(aw.size, 1)) s += 0.6;               // related, not identical
    if (c.kind && card.kind && c.kind === card.kind) s += 0.8;
    if (card.deck_id && c.deck_id === card.deck_id) s += 1.5;            // same subject: harder to guess
    if (myWh && wh(c.front) === myWh) s += 1.2;                           // same kind of question: "What is validity?" vs "What is reliability?"
    const near = words(c.front || '').filter(w => qw.has(w)).length;    // the questions talk about the same thing
    s += Math.min(1.5, near * 0.5);
    const f1 = (ans.split(' ')[0] || '').toLowerCase(), f2 = (b.split(' ')[0] || '').toLowerCase();
    if (f1 === f2 && /^(the|a|an|to|during|at|in|on|when|after|before|by|from)$/.test(f1)) s += 1.2;   // same shape: "During …" vs "At …"
    if (/^(during|at|in|on|when|after|before)$/.test(f1) && /^(during|at|in|on|when|after|before)$/.test(f2)) s += 0.8;
    s += Math.random() * 0.9;                                            // keep quizzes fresh
    scored.push([s, b]);
  }
  let picks = scored.sort((x, y) => y[0] - x[0]).map(x => x[1]);
  if (['year', 'number', 'percent'].includes(t)) {
    const same = picks.filter(p => typeOf(p) === t);
    picks = [...same, ...fakeNumbers(ans, t).filter(f => !seen.has(f.toLowerCase())), ...picks];
  }
  if (t === 'list' && picks.filter(p => typeOf(p) === 'list').length < n) {
    // build believable fake lists: swap one or two items with items from other lists (or other short answers)
    const items = ans.split(/,\s*/);
    const near = pool.filter(c => c.back !== ans && (!card.deck_id || c.deck_id === card.deck_id));
    const foreign = (near.some(c => typeOf(c.back) === 'list' || typeOf(c.back) === 'term') ? near : pool.filter(c => c.back !== ans)).flatMap(c => typeOf(c.back) === 'list' ? String(c.back).split(/,\s*/) : typeOf(c.back) === 'term' ? [String(c.back)] : [])
      .filter(x => x && !items.some(i => i.toLowerCase() === x.toLowerCase()));
    const fakes = [];
    for (let k = 0; k < 6 && foreign.length && items.length >= 2; k++) {
      const f = [...items], swaps = 1 + (k % 2);
      for (let z = 0; z < swaps; z++) f[Math.floor(Math.random() * f.length)] = foreign[Math.floor(Math.random() * foreign.length)];
      const str = f.join(', ');
      if (str.toLowerCase() !== al && !fakes.includes(str)) fakes.push(str);
    }
    picks = [...picks.filter(p => typeOf(p) === 'list'), ...fakes, ...picks];
  }
  return [...new Set(picks)].slice(0, n);
}

// Parse "Question - Answer" lines pasted by the student (bulk add).
// Splits on the first dash separator ( - , – , — ) or a tab.
export function parseBulkNotes(text) {
  const out = []; const seen = new Set();
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim().replace(/^\s*\d+[.)]\s+/, '').replace(/^[\s•*\-–—]+(?=[A-Za-z0-9"'(])/, ''); // drop leading number/bullet
    if (!line) continue;
    const m = line.match(/^(.+?)\s+[-–—]\s+(.+)$/) || line.match(/^(.+?)\t+(.+)$/) || line.match(/^(.+?)\s+-\s*(.+)$/) || line.match(/^(.+?)\s*:\s+(.+)$/);
    if (!m) continue;
    const front = tidy(m[1]).replace(/[:\-–—\s]+$/, '').trim();
    const back = tidy(m[2]).replace(/^[:\-–—\s]+/, '').trim();
    if (front.length < 2 || !back) continue;
    const key = front.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ front, back });
  }
  return out;
}

// Builds multiple-choice questions from a list of cards
export function buildQuiz(pool, n = 10) {
  const backs = new Set(pool.map(c => String(c.back).trim().toLowerCase()));
  const numeric = pool.some(c => ['year', 'number', 'percent'].includes(typeOf(c.back)));
  if (backs.size < 4 && !numeric) return null;
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const out = [];
  for (const c of shuffle(pool)) {
    if (out.length >= n) break;
    const wrong = pickDistractors(c, pool.filter(x => x !== c), 3);
    if (wrong.length < 3) continue;
    const opts = shuffle([c.back, ...wrong]);
    out.push({ q: c.front, opts, ans: opts.indexOf(c.back), card: c });
  }
  return out.length ? out : null;
}
