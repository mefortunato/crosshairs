// Turns what the player typed into an entry, or into a question. It never guesses on their behalf:
// only an exact, unique name (after normalising case, accents, punctuation, numerals) resolves by itself.

const SPECIAL = { ß: 'ss', ø: 'o', æ: 'ae', œ: 'oe', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ə: 'a', ħ: 'h', '&': ' and ', '×': 'x' };
const WORDS = {
  ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9', xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15', xvi: '16',
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12',
  saint: 'st', mount: 'mt', part: 'pt', versus: 'vs', doctor: 'dr', mister: 'mr',
};

const ASCII = /^[a-z0-9 ]*$/;
export function normalize(s) {
  s = s.toLowerCase();
  if (!ASCII.test(s)) {
    s = s.replace(/[ßøæœłđðþıəħ&×]/g, (c) => SPECIAL[c]).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/['’‘ʻʼʿʾ`.]/g, '').replace(/[^a-z0-9]+/g, ' ');
  }
  const t = s.trim().split(/ +/);
  if (t.length > 1 && (t[0] === 'the' || t[0] === 'a' || t[0] === 'an')) t.shift();
  for (let i = 0; i < t.length; i++) if (Object.hasOwn(WORDS, t[i])) t[i] = WORDS[t[i]];
  return t.join(' ').replace(/\b([a-z0-9]) (?=[a-z0-9]\b)/g, (m, c, at, s) => (/[a-z]/.test(c) && /[a-z]/.test(s[at + 2]) ? c : m)); // J. R. R. = JRR
}

/** Damerau-Levenshtein (adjacent swaps count once), giving up above max. */
export function edits(a, b, max) {
  const n = a.length, m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  let p2 = [], p = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const c = [i]; let best = i;
    for (let j = 1; j <= m; j++) {
      const k = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + k);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      c[j] = v; if (v < best) best = v;
    }
    if (best > max) return max + 1;
    p2 = p; p = c;
  }
  return p[m];
}

const slack = (len) => (len < 4 ? 0 : len < 8 ? 1 : len < 14 ? 2 : 3);

export class Index {
  /** data: {n: names, a: 'alias|alias' strings}, already sorted by fame */
  constructor(data) {
    this.data = data;
    this.keys = []; this.own = []; this.isName = []; this.map = new Map();
    const add = (k, i, name) => {
      if (!k) return;
      const at = this.map.get(k);
      if (at) { if (at.includes(i)) return; at.push(i); } else this.map.set(k, [i]);
      this.keys.push(k); this.own.push(i); this.isName.push(name);
    };
    for (let i = 0; i < data.n.length; i++) {
      add(normalize(data.n[i]), i, true);
      if (data.a[i]) for (const a of data.a[i].split('|')) add(normalize(a), i, false);
    }
  }

  exact(q) { return this.map.get(normalize(q)) ?? []; }

  /** Completions, best known first: whole-name matches, then names starting with the text, then words starting with it. */
  suggest(q, limit = 8) {
    const k = normalize(q);
    const hit = this.exact(q).slice(0, limit);
    if (k.length < 3) return hit;
    const start = new Set(), word = new Set(), w = ' ' + k;
    for (let j = 0; j < this.keys.length; j++) {
      const s = this.keys[j];
      if (s.startsWith(k)) start.add(this.own[j]);
      else if (word.size < 200 && this.isName[j] && s.includes(w)) word.add(this.own[j]);
    }
    const asc = (set) => [...set].sort((a, b) => a - b);
    return [...new Set([...hit, ...asc(start), ...asc(word)])].slice(0, limit);
  }

  near(q, limit = 4) {
    const k = normalize(q), max = slack(k.length);
    if (!max) return [];
    const best = new Map();
    for (let j = 0; j < this.keys.length; j++) {
      const s = this.keys[j];
      if (Math.abs(s.length - k.length) > max) continue;
      const e = edits(k, s, max);
      if (e <= max && !(best.get(this.own[j]) <= e)) best.set(this.own[j], e);
    }
    return [...best].sort((a, b) => a[1] - b[1] || a[0] - b[0]).slice(0, limit).map((x) => x[0]);
  }

  /** {kind: 'match', i} | {kind: 'choose', list} | {kind: 'near', list} | {kind: 'none'} */
  resolve(q) {
    const hit = this.exact(q);
    if (hit.length === 1) return { kind: 'match', i: hit[0] };
    if (hit.length > 1) return { kind: 'choose', list: hit.slice(0, 12) };
    const list = [...new Set([...this.near(q), ...this.suggest(q, 4)])].slice(0, 6);
    return list.length ? { kind: 'near', list } : { kind: 'none' };
  }
}
