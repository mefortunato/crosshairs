// Every domain, axis and chart the game can ask about. Pure data plus formatters.

const sig = (v, n = 3) => Number(v.toPrecision(n));
export const compact = (v) => {
  const a = Math.abs(v);
  if (a >= 1e9) return sig(v / 1e9) + 'B';
  if (a >= 1e6) return sig(v / 1e6) + 'M';
  if (a >= 1e4) return sig(v / 1e3) + 'k';
  if (a >= 1000) return Math.round(v).toLocaleString('en-US');
  return String(sig(v));
};
const yr = (v) => (v < 0 ? `${-v} BC` : String(Math.round(v)));
const money = (v) => '$' + compact(v);
const pct = (v) => sig(v) + '%';
const deg = (pos, neg) => (v) => (Math.abs(v) < 0.05 ? '0°' : `${sig(Math.abs(v))}°${v > 0 ? pos : neg}`);
const mass = (g) => (g >= 1e6 ? `${compact(g / 1e6)} t` : g >= 1000 ? `${sig(g / 1000)} kg` : `${sig(g)} g`);
const unit = (u) => (v) => `${compact(v)} ${u}`;

// delta wording: [when the answer is above the target, when it is below]
const LATE = ['later', 'earlier'];
const Y = (label, lo, hi) => ({ label, lo, hi, fmt: yr, step: 1, d: LATE, unit: 'yr' });

/** axis: lo..hi is the chart edge; log axes compare ratios, linear axes compare differences. */
export const DOMAINS = {
  countries: {
    noun: 'country', a: 'a country', title: 'Countries', source: 'World Bank', tiers: [70, 125, 175],
    axes: {
      pop: { label: 'Population', lo: 1e4, hi: 2e9, log: true, fmt: compact, d: ['too populous', 'too small'] },
      life: { label: 'Life expectancy', lo: 53, hi: 87, fmt: (v) => sig(v) + ' yrs', tick: (v) => v, step: 0.5, d: ['too long-lived', 'too short-lived'], unit: 'yrs' },
      gdp: { label: 'GDP per person', lo: 130, hi: 3e5, log: true, fmt: money, d: ['too rich', 'too poor'] },
      area: { label: 'Land area', lo: 1, hi: 3e7, log: true, fmt: unit('km²'), tick: compact, d: ['too large', 'too small'] },
      density: { label: 'People per km²', lo: 0.1, hi: 3e4, log: true, fmt: unit('per km²'), tick: compact, d: ['too crowded', 'too sparse'] },
      urban: { label: 'Living in towns and cities', lo: 8, hi: 104, fmt: pct, step: 1, d: ['too urban', 'too rural'], unit: 'points' },
      fert: { label: 'Births per woman', lo: 0.4, hi: 6.4, fmt: (v) => v.toFixed(1), step: 0.1, d: ['births too many', 'births too few'], unit: '' },
      forest: { label: 'Land covered by forest', lo: -4, hi: 101, fmt: pct, step: 1, d: ['too wooded', 'too bare'], unit: 'points' },
      old: { label: 'Aged 65 or over', lo: -1, hi: 38, fmt: pct, step: 0.5, d: ['too old', 'too young'], unit: 'points' },
      co2: { label: 'CO₂ per person', lo: 0.02, hi: 60, log: true, fmt: unit('t'), tick: compact, d: ['too much CO₂', 'too little CO₂'] },
      net: { label: 'Using the internet', lo: 5, hi: 104, fmt: pct, step: 1, d: ['too online', 'too offline'], unit: 'points' },
    },
    charts: [['pop', 'life'], ['gdp', 'life'], ['area', 'pop'], ['density', 'gdp'], ['urban', 'gdp'], ['gdp', 'fert'], ['area', 'forest'],
      ['pop', 'old'], ['gdp', 'co2'], ['life', 'fert'], ['forest', 'density'], ['pop', 'urban'], ['old', 'net'], ['pop', 'gdp']],
  },
  films: {
    noun: 'film', a: 'a film', title: 'Films', source: 'Wikidata', tiers: [500, 2000, 6000],
    axes: {
      year: Y('First released', 1920, 2029),
      runtime: { label: 'Running time', lo: 55, hi: 235, fmt: (v) => Math.round(v) + ' min', tick: (v) => v, step: 1, d: ['too long', 'too short'], unit: 'min' },
      gross: { label: 'Worldwide gross', lo: 1e5, hi: 5e9, log: true, fmt: money, d: ['too successful', 'too modest'], note: 'US dollars, not adjusted for inflation' },
      budget: { label: 'Budget', lo: 2e4, hi: 6e8, log: true, fmt: money, d: ['too costly', 'too cheap'], note: 'US dollars, not adjusted for inflation' },
    },
    charts: [['year', 'runtime'], ['year', 'gross'], ['budget', 'gross']],
  },
  people: {
    noun: 'person', a: 'someone from history', title: 'Lives', source: 'Wikidata', tiers: [600, 2400, 6000], hint: 'No one still living',
    axes: {
      born: Y('Year of birth', 1450, 2008),
      age: { label: 'Age at death', lo: 10, hi: 108, fmt: (v) => String(Math.round(v)), step: 1, d: ['too old', 'too young'], unit: 'yrs' },
      birthlat: { label: 'Birthplace latitude', lo: -45, hi: 72, fmt: deg('N', 'S'), step: 1, d: ['too far north', 'too far south'], unit: '°' },
    },
    charts: [['born', 'age'], ['born', 'birthlat']],
  },
  cities: {
    noun: 'city', a: 'a city or town', title: 'Cities', source: 'GeoNames', tiers: [350, 1400, 5000],
    axes: {
      lat: { label: 'Latitude', lo: -57, hi: 72, fmt: deg('N', 'S'), step: 1, d: ['too far north', 'too far south'], unit: '°' },
      lon: { label: 'Longitude', lo: -180, hi: 180, fmt: deg('E', 'W'), step: 1, d: ['too far east', 'too far west'], unit: '°' },
      pop: { label: 'Population', lo: 1.2e4, hi: 5e7, log: true, fmt: compact, d: ['too populous', 'too small'], note: 'the city itself, as GeoNames records it' },
      elev: { label: 'Height above sea level', lo: -200, hi: 4300, fmt: (v) => Math.round(v).toLocaleString('en-US') + ' m', tick: (v) => v.toLocaleString('en-US'), step: 50, d: ['too high up', 'too low down'], unit: 'm' },
    },
    charts: [['lat', 'pop'], ['lat', 'elev'], ['lon', 'pop'], ['pop', 'elev']],
  },
  tv: {
    noun: 'TV series', a: 'a TV series', title: 'Television', source: 'Wikidata', tiers: [300, 1200, 4000],
    axes: {
      year: Y('First aired', 1950, 2029),
      episodes: { label: 'Episodes', lo: 2.5, hi: 6000, log: true, fmt: compact, d: ['too many', 'too few'] },
    },
    charts: [['year', 'episodes']],
  },
  books: {
    noun: 'book', a: 'a book or play', title: 'Books', source: 'Wikidata', tiers: [250, 900, 2400],
    axes: {
      year: Y('First published', 1780, 2032),
      authorage: { label: 'Author’s age at the time', lo: 14, hi: 90, fmt: (v) => String(Math.round(v)), step: 1, d: ['too old', 'too young'], unit: 'yrs' },
    },
    charts: [['year', 'authorage']],
  },
  companies: {
    noun: 'company', a: 'a company', title: 'Companies', source: 'Wikidata', tiers: [250, 900, 2400],
    axes: {
      founded: Y('Founded', 1820, 2030),
      staff: { label: 'Employees', lo: 15, hi: 4e6, log: true, fmt: compact, d: ['too many', 'too few'], note: 'latest dated headcount on record' },
    },
    charts: [['founded', 'staff']],
  },
  animals: {
    noun: 'animal', a: 'an animal', title: 'Animals', source: 'AnAge', tiers: [121, 600, 1500], hint: 'Anything with a backbone',
    axes: {
      weight: { label: 'Adult weight', lo: 2, hi: 3e8, log: true, fmt: mass, d: ['too heavy', 'too light'], note: 'a typical adult' },
      lifespan: { label: 'Longest recorded life', lo: 1, hi: 450, log: true, fmt: (v) => sig(v, 2 + (v >= 100)) + (v === 1 ? ' yr' : ' yrs'), tick: (v) => v, d: ['too long-lived', 'too short-lived'], note: 'the oldest on record, not the average' },
    },
    charts: [['weight', 'lifespan']],
  },
};

export const CORE = ['countries', 'films', 'people', 'cities'];
export const EXTRA = ['tv', 'books', 'companies', 'animals'];
export const TIER_NAMES = ['Well known', 'Uncommon', 'Rare', 'Obscure'];

/** Lower-case a label for mid-sentence use without breaking GDP or CO₂. */
export const lower = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
export const chartId = (d, [x, y]) => `${d}:${x}:${y}`;
export const parseChart = (id) => {
  const [domain, x, y] = id.split(':');
  const D = DOMAINS[domain];
  return { id, domain, D, xk: x, yk: y, x: D.axes[x], y: D.axes[y] };
};

/** Where a value sits along an axis: 0 at lo, 1 at hi. */
export const pos = (ax, v) => (ax.log
  ? (v > 0 ? Math.log(v / ax.lo) / Math.log(ax.hi / ax.lo) : -1)
  : (v - ax.lo) / (ax.hi - ax.lo));
export const inv = (ax, p) => (ax.log ? ax.lo * (ax.hi / ax.lo) ** p : ax.lo + p * (ax.hi - ax.lo));
export const onChart = (c, vx, vy) => {
  if (vx == null || vy == null) return false;
  const a = pos(c.x, vx), b = pos(c.y, vy);
  return a >= 0 && a <= 1 && b >= 0 && b <= 1;
};

export function ticks(ax) {
  if (ax.log) {
    const out = [];
    const dec = Math.log10(ax.hi / ax.lo);
    const every = dec > 6 ? 2 : 1;
    for (let e = Math.ceil(Math.log10(ax.lo)); 10 ** e < ax.hi; e++) if (e % every === 0) out.push(10 ** e);
    if (out.length < 3) for (let e = Math.floor(Math.log10(ax.lo)); 10 ** e < ax.hi; e++) for (const m of [2, 5]) { const v = m * 10 ** e; if (v > ax.lo && v < ax.hi) out.push(v); }
    return out.sort((a, b) => a - b);
  }
  const span = ax.hi - ax.lo;
  const raw = span / 4.2, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const useStep = ax.label.includes('itude') ? (span > 200 ? 90 : 30) : step;
  const out = [];
  for (let v = Math.ceil(ax.lo / useStep) * useStep; v < ax.hi; v += useStep) out.push(sig(v, 6));
  return out;
}

/** "3 yrs earlier", "2.1× too rich". */
export function delta(ax, v, target) {
  if (ax.fmt(v) === ax.fmt(target)) return 'exact';
  const w = ax.d[v > target ? 0 : 1];
  if (ax.log) {
    const r = v > target ? v / target : target / v;
    return r < 1.1 ? `${Math.max(1, Math.round((r - 1) * 100))}% ${w}` : `${r >= 100 ? compact(Math.round(r)) : sig(r, 2)}× ${w}`;
  }
  const m = Math.abs(v - target), n = m < 10 ? Math.max(0.1, Number(m.toFixed(1))) : Math.round(m), u = ax.unit === 'yr' ? (n === 1 ? 'yr' : 'yrs') : ax.unit;
  return `${n.toLocaleString('en-US')}${u === '°' ? '°' : u ? ' ' + u : ''} ${w}`;
}
