#!/usr/bin/env python3
"""data-raw/ -> public/data/<domain>.json. Run after fetch.py; then `node tools/targets.mjs`.

Each output is columnar and sorted by fame, so an entry's index is its fame rank.
Every rejected record is counted by reason in public/data/build-report.json.
"""
import json, math, os, re, statistics, unicodedata
from collections import defaultdict, Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, OUT = os.path.join(ROOT, 'data-raw'), os.path.join(ROOT, 'public', 'data')
load = lambda n: json.load(open(os.path.join(RAW, n + '.json')))
TEXT, VIEWS, DATE = load('text'), load('views'), load('fetched')['date']
THIS_YEAR = int(DATE[:4])
report = {}
SHORT = {"People's Republic of China": 'China', 'United States of America': 'United States', 'Kingdom of the Netherlands': 'Netherlands'}


def year(t):
    m = re.match(r'(-?\d+)-(\d\d)-(\d\d)', t or '')
    return int(m[1]) if m else None


def ymd(t):
    m = re.match(r'(-?\d+)-(\d\d)-(\d\d)', t)
    return int(m[1]), int(m[2]), int(m[3])


def latin(s):
    return all(not c.isalpha() or 'LATIN' in unicodedata.name(c, '') for c in s)


def key(s):
    s = ''.join(c for c in unicodedata.normalize('NFKD', s.lower()) if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def label(q):
    t = TEXT.get(q, {})
    n = (t.get('l') or t.get('m') or [None])[0]
    return n if n and latin(n) and key(n) else None


def name_of(q):
    """The English Wikipedia title, which is the common name, without its bracketed qualifier; else the label."""
    w = TEXT.get(q, {}).get('w')
    w = re.sub(r'\s*\([^()]*\)$', '', w[0]) if w else None
    return w if w and latin(w) and key(w) else label(q)


def desc(q):
    """Wikidata description with dates removed, so a hint never gives away an axis value."""
    d = (TEXT.get(q, {}).get('d') or [''])[0]
    d = re.sub(r'\s*\([^)]*\d[^)]*\)?', '', d)
    d = re.sub(r"\b(c\.\s*)?\d{3,4}s?(\s*[–-]\s*(\d{2,4}|present))?\b", '', d)
    d = re.sub(r'\b(from|in|since|between|of|by|to|born|died)\s*(?=[,.;]|$)', '', d)
    d = re.sub(r'\s+', ' ', d).strip(' ,;-–')
    if re.search(r'\d', d): d = ''
    cut = d if len(d) <= 46 else d[:45].rsplit(' ', 1)[0]
    cut = re.sub(r'([\s,]+(and|the|of|from|in|by|a|an|to|for|or|as|with|at|until))+$', '', cut).rstrip(' ,')
    return cut + ('…' if len(d) > 46 and cut else '')


def aliases(q, name, cap=8):
    seen, out = {key(name)}, []
    t = TEXT.get(q, {})
    extra = {'John F. Kennedy': ['JFK'], 'Franklin D. Roosevelt': ['FDR'], 'Martin Luther King Jr.': ['MLK', 'Martin Luther King'], 'Lyndon B. Johnson': ['LBJ']}.get(name, [])
    wiki = [re.sub(r'\s*\(.*\)$', '', w) for w in t.get('w', [])]
    for a in extra + t.get('l', []) + wiki + t.get('m', []) + sorted(t.get('a', []), key=len):
        k = key(a)
        if len(k) < 2 or k in seen or len(a) > 60 or not latin(a) or '|' in a: continue
        seen.add(k); out.append(a)
        if len(out) == cap: break
    return '|'.join(out)


def write(domain, items, cols, source, min_views=None):
    """items: dicts with q, s (sitelinks), n, h (hint) and the numeric columns."""
    rej = report.setdefault(domain, Counter())
    for it in items:
        it['pv'] = sum(VIEWS.get(w.replace(' ', '_'), 0) for w in TEXT.get(it.get('q'), {}).get('w', []))
    # fame: mean of the rank by English Wikipedia views and the rank by number of language editions
    for f, r in (('pv', 'r1'), ('s', 'r2')):
        for i, it in enumerate(sorted(items, key=lambda i: (-i[f], i['n']))): it[r] = i + 1
    items.sort(key=lambda i: (2 * math.log(i['r1']) + math.log(i['r2']), i['n']))
    seen, keep = set(), []
    for it in items:                       # same name and same hint cannot be told apart: keep the better known
        k = (key(it['n']), key(it['h']))
        if k in seen: rej['indistinguishable duplicate'] += 1; continue
        seen.add(k); keep.append(it)
    out = {'domain': domain, 'date': DATE, 'source': source, 'n': [i['n'] for i in keep], 'h': [i['h'] for i in keep],
           'a': [i.get('a') if 'a' in i else aliases(i['q'], i['n']) for i in keep],
           'v': {c: [i.get(c) for i in keep] for c in cols}}
    with open(os.path.join(OUT, domain + '.json'), 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    json.dump([i.get('q', '') for i in keep], open(os.path.join(RAW, f'ids-{domain}.json'), 'w'))
    rej['KEPT'] = len(keep)
    print(domain, dict(rej), {c: sum(v is not None for v in out['v'][c]) for c in cols}, '| top:', ', '.join(out['n'][:12]))


def group(rows, k='f'):
    g = defaultdict(list)
    for r in rows: g[r[k]].append(r)
    return g


def films():
    rej = report.setdefault('films', Counter())
    money = {}
    for col, src in (('gross', 'filmgross'), ('budget', 'filmbudget')):
        m = money[col] = {}
        for q, rs in group(load(src)).items():
            rs = [r for r in rs if r['u'] == 'Q4917' and not r['rank'].endswith('Deprecated' + 'Rank')]
            if col == 'gross':             # only a worldwide figure will do: drop anything tied to one country
                ww = [r for r in rs if r['pl'] == 'Q13780930']
                rs = ww or [r for r in rs if not r['pl']]
            pref = [r for r in rs if r['rank'].endswith('PreferredRank')]
            v = [float(r['v']) for r in pref or rs]
            if not v: continue
            x = max(v)
            if col == 'gross' and not ww and len(v) > 1 and x > 3 * min(v): rej['conflicting gross'] += 1; continue
            if col == 'budget' and x > 1.6 * min(v): rej['conflicting budget'] += 1; continue
            if x < 1000: rej[f'{col} below $1,000'] += 1; continue
            if x > (3.2e9 if col == 'gross' else 5e8): rej[f'{col} implausible'] += 1; continue
            m[q] = int(float(f'{x:.4g}'))
    dirs = {r['f']: r['dir'] for r in load('filmdir')}
    unit = {'Q7727': 1, 'Q25235': 60, 'Q11574': 1 / 60}
    items = []
    for q, rs in group(load('films')).items():
        n = name_of(q)
        if not n: rej['no Latin-script name'] += 1; continue
        y = min(year(r['d']) for r in rs if year(r['d']) is not None) if any(year(r['d']) for r in rs) else None
        if not y or y < 1888 or y > THIS_YEAR: rej['bad or future year'] += 1; continue
        t = sorted({round(float(r['r']) * unit[r['ru']]) for r in rs if r['r'] and r['ru'] in unit})
        run = None
        if t:
            if t[-1] > 1.3 * t[0]: rej['conflicting runtime'] += 1
            elif not 1 <= t[0] <= 900: rej['implausible runtime'] += 1
            else: run = t[(len(t) - 1) // 2]
        g, b = money['gross'].get(q), money['budget'].get(q)
        if g and (y < 1910 or y >= THIS_YEAR - 1): g = None; rej['gross ignored: still in or near release'] += 1
        d = dirs.get(q, '')
        items.append(dict(q=q, s=int(rs[0]['s']), n=n, h=('dir. ' + d) if d and latin(d) else desc(q), year=y, runtime=run, gross=g, budget=b))
    write('films', items, ['year', 'runtime', 'gross', 'budget'], 'Wikidata')


def people():
    rej = report.setdefault('people', Counter())
    lat = group(load('birthplace'))
    items = []
    for q, rs in group(load('people')).items():
        n = name_of(q)
        if not n: rej['no Latin-script name'] += 1; continue
        good = [r for r in rs if int(r['bp']) >= 9 and int(r['dp']) >= 9]
        b, d = {year(r['b']) for r in good}, {year(r['d']) for r in good}
        if not good or max(b) - min(b) > 2 or max(d) - min(d) > 2:
            rej['name kept, no figure: dates disputed or only roughly known'] += 1
            items.append(dict(q=q, s=int(rs[0]['s']), n=n, h=desc(q))); continue
        r = max(good, key=lambda r: (int(r['bp']) + int(r['dp']), r['b'], r['d']))
        (by, bm, bd), (dy, dm, dd) = ymd(r['b']), ymd(r['d'])
        age = dy - by
        if int(r['bp']) == 11 and int(r['dp']) == 11 and (dm, dd) < (bm, bd): age -= 1
        if by < 0 < dy: age -= 1
        if not 0 < age <= 122: rej['implausible age'] += 1; continue
        ls = {round(float(x['pt']), 1) for x in lat.get(q, []) if x['pt']}
        bl = ls.pop() if len(ls) == 1 else None
        items.append(dict(q=q, s=int(r['s']), n=n, h=desc(q), born=by, age=age, birthlat=bl))
    write('people', items, ['born', 'age', 'birthlat'], 'Wikidata')


def tv():
    rej = report.setdefault('tv', Counter())
    items = []
    for q, rs in group(load('tv')).items():
        n = name_of(q)
        if not n: rej['no Latin-script name'] += 1; continue
        ys = [year(r['d']) for r in rs if year(r['d'])]
        if not ys or min(ys) < 1936 or min(ys) > THIS_YEAR: rej['bad or future year'] += 1; continue
        e = {float(r['e']) for r in rs if r['e'].replace('.', '').isdigit()}
        e = {x for x in e if x >= 1}
        if not e or max(e) > 25000: rej['no usable episode count'] += 1; continue
        if max(e) > 3 * min(e) and max(e) - min(e) > 30: rej['conflicting episode counts'] += 1; continue
        items.append(dict(q=q, s=int(rs[0]['s']), n=n, h=desc(q), year=min(ys), episodes=int(max(e))))
    write('tv', items, ['year', 'episodes'], 'Wikidata')


def books():
    rej = report.setdefault('books', Counter())
    au = group(load('authors'), 'a')
    items = []
    for q, rs in group(load('books')).items():
        n = name_of(q)
        if not n: rej['no Latin-script name'] += 1; continue
        ws = {r['a'] for r in rs}
        def blank(why, h=''):
            rej['name kept, no figure: ' + why] += 1
            items.append(dict(q=q, s=int(rs[0]['s']), n=n, h=h or desc(q)))
        if len(ws) > 1: blank('several authors'); continue
        a = au.get(ws.pop(), [])
        a = [r for r in a if int(r['bp']) >= 9]
        births = {year(r['b']) for r in a}
        if len(births) != 1: blank('author birth year unknown or disputed'); continue
        y = min((year(r['d']) for r in rs if year(r['d'])), default=None)
        if not y or y > THIS_YEAR: rej['bad year'] += 1; continue
        age, dead = y - births.pop(), min((year(r['dd']) for r in a if year(r['dd'])), default=None)
        if dead and y > dead: blank('published after the author died', 'by ' + a[0]['al'] if a[0]['al'] else ''); continue
        if not 9 <= age <= 100: rej['implausible author age'] += 1; continue
        al = a[0]['al']
        items.append(dict(q=q, s=int(rs[0]['s']), n=n, h=('by ' + al) if al and latin(al) else desc(q), year=y, authorage=age))
    write('books', items, ['year', 'authorage'], 'Wikidata')


def companies():
    rej = report.setdefault('companies', Counter())
    biz = set(load('classes')['company'])
    # classes that Wikidata files under "business" but nobody would call a company
    notco = {'Q3918', 'Q875538', 'Q16917', 'Q33506', 'Q327333', 'Q476028', 'Q847017', 'Q15936437', 'Q38723', 'Q902104', 'Q43229', 'Q163740', 'Q157031', 'Q2385804'}
    ty = group(load('companytype'))
    items = []
    for q, rs in group(load('companies')).items():
        c = {r['c'] for r in ty.get(q, [])}
        if not c & biz or c & notco: rej['not a company'] += 1; continue
        n = name_of(q)
        if not n: rej['no Latin-script name'] += 1; continue
        if re.search(r'universit|college|school|non-?profit|international organi|government agency|museum|hospital|charit|football club|sports club|orchestra', desc(q) + ' ' + n, re.I): rej['not a company'] += 1; continue
        ys = {year(r['i']) for r in rs if int(r['ip']) >= 9}
        cl = min((r['cl'] for r in ty.get(q, []) if r['cl']), default='')
        def blank(why):
            rej['name kept, no figure: ' + why] += 1
            items.append(dict(q=q, s=int(rs0[0]['s']), n=n, h=desc(q) or cl))
        rs0 = rs
        if not ys or min(ys) < 1000 or max(ys) > THIS_YEAR: blank('founding year unknown or disputed'); continue
        rs = [r for r in rs if not r['rank'].endswith('DeprecatedRank') and re.fullmatch(r'[\d.]+', r['e']) and 1 <= float(r['e']) <= 3e6]
        dated = [r for r in rs if year(r['t'])]
        if not dated: blank('headcount undated'); continue
        last = max(dated, key=lambda r: (r['t'], float(r['e'])))
        if year(last['t']) < 2016: blank('headcount older than 2016'); continue
        items.append(dict(q=q, s=int(last['s']), n=n, h=desc(q) or cl, founded=min(ys), staff=int(float(last['e'])), staffyear=year(last['t'])))
    write('companies', items, ['founded', 'staff', 'staffyear'], 'Wikidata')


def buildings():
    rej = report.setdefault('buildings', Counter())
    h, ty, yr, city = (group(load('building' + k)) for k in ('height', 'type', 'year', 'city'))
    unit = {'Q11573': 1, 'Q3710': .3048}
    items = []
    for q, rs in group(load('buildings')).items():
        n = name_of(q)
        if not n: rej['no Latin-script name'] += 1; continue
        hs = [float(r['h']) * unit[r['hu']] for r in h.get(q, []) if r['hu'] in unit]
        def blank(why):
            rej['name kept, no figure: ' + why] += 1
            items.append(dict(q=q, s=int(rs[0]['s']), n=n, h=min((r['cl'] for r in ty.get(q, []) if r['cl']), default='')))
        if not hs: rej['no height in metres or feet'] += 1; continue
        if max(hs) > 1.25 * min(hs): blank('conflicting heights'); continue
        if not 3 <= max(hs) <= 830: rej['implausible height'] += 1; continue
        ys = defaultdict(list)
        for r in yr.get(q, []):
            if int(r['dp']) >= 9: ys[r['k']].append(year(r['d']))
        o, i = ys['o'] + ys['s'], ys['i']
        y = min(o) if o else min(i) if i else None
        if y is None: blank('no opening or completion year'); continue
        if i and not o and max(i) - min(i) > 5: blank('conflicting years'); continue
        if y > THIS_YEAR: rej['not finished'] += 1; continue
        c = sorted((r['ll'] for r in city.get(q, []) if latin(r['ll'])), key=len)
        cl = min((r['cl'] for r in ty.get(q, []) if r['cl']), default='')
        cl = SHORT.get(cl, cl)
        items.append(dict(q=q, s=int(rs[0]['s']), n=n, h=', '.join(x for x in (c[0] if c else '', cl) if x), year=y, height=round(max(hs))))
    write('buildings', items, ['year', 'height'], 'Wikidata')


def cities():
    rej = report.setdefault('cities', Counter())
    adm = dict(l.rstrip('\n').split('\t')[:2] for l in open(os.path.join(RAW, 'admin1CodesASCII.txt'), encoding='utf-8'))
    ctry = {p[0]: p[4] for p in (l.split('\t') for l in open(os.path.join(RAW, 'countryInfo.txt'), encoding='utf-8') if l[0] != '#')}
    wd = {}
    for r in load('citywd'):
        if r['g'] not in wd or int(r['s']) > int(wd[r['g']]['s']): wd[r['g']] = r
    items = []
    for l in open(os.path.join(RAW, 'cities15000.txt'), encoding='utf-8'):
        p = l.rstrip('\n').split('\t')
        if p[7] in ('PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH'): rej['section of a city, or no longer inhabited'] += 1; continue
        pop = int(p[14])
        if pop < 15000: rej['population under 15,000'] += 1; continue
        w = wd.get(p[0])
        q = w['f'] if w else ''
        wn = label(q) if q else None
        if wn and ',' in wn: wn = None
        n, al = wn or p[1], []
        if q: al = aliases(q, n).split('|')
        al = [a for a in al if a]
        ks = {key(n)} | {key(a) for a in al}
        for a in (p[1], p[2]):
            if key(a) and key(a) not in ks: al.append(a); ks.add(key(a))
        c = ctry.get(p[8], p[8])
        a1 = adm.get(p[8] + '.' + p[10], '')
        elev = int(p[16]) if p[16] not in ('', '-9999') else None
        items.append(dict(q=q, s=int(w['s']) if w else 0, n=n, h=', '.join(x for x in (a1 if a1 != n else '', c) if x), a='|'.join(al),
                          lat=round(float(p[4]), 1), lon=round(float(p[5]), 1), pop=pop, elev=elev))
    write('cities', items, ['lat', 'lon', 'pop', 'elev'], 'GeoNames')


COUNTRY = {'pop': 'SP.POP.TOTL', 'life': 'SP.DYN.LE00.IN', 'gdp': 'NY.GDP.PCAP.CD', 'area': 'AG.LND.TOTL.K2', 'density': 'EN.POP.DNST',
           'urban': 'SP.URB.TOTL.IN.ZS', 'fert': 'SP.DYN.TFRT.IN', 'forest': 'AG.LND.FRST.ZS', 'net': 'IT.NET.USER.ZS',
           'old': 'SP.POP.65UP.TO.ZS', 'co2': 'EN.GHG.CO2.PC.CE.AR5'}
# World Bank formal names -> what people type
CNAME = {'Egypt, Arab Rep.': 'Egypt', 'Iran, Islamic Rep.': 'Iran', 'Korea, Rep.': 'South Korea', "Korea, Dem. People's Rep.": 'North Korea', 'Russian Federation': 'Russia',
         'Syrian Arab Republic': 'Syria', 'Turkiye': 'Türkiye', 'Venezuela, RB': 'Venezuela', 'Viet Nam': 'Vietnam', 'Yemen, Rep.': 'Yemen', 'Lao PDR': 'Laos', 'Kyrgyz Republic': 'Kyrgyzstan',
         'Slovak Republic': 'Slovakia', 'Congo, Dem. Rep.': 'DR Congo', 'Congo, Rep.': 'Republic of the Congo', 'Gambia, The': 'The Gambia', 'Bahamas, The': 'The Bahamas',
         'Hong Kong SAR, China': 'Hong Kong', 'Macao SAR, China': 'Macau', 'Brunei Darussalam': 'Brunei', 'Micronesia, Fed. Sts.': 'Micronesia', 'St. Lucia': 'Saint Lucia',
         'St. Vincent and the Grenadines': 'Saint Vincent and the Grenadines', 'St. Kitts and Nevis': 'Saint Kitts and Nevis', 'Virgin Islands (U.S.)': 'US Virgin Islands',
         'St. Martin (French part)': 'Saint Martin', 'Sint Maarten (Dutch part)': 'Sint Maarten', 'Puerto Rico (US)': 'Puerto Rico', 'Somalia, Fed. Rep.': 'Somalia', 'West Bank and Gaza': 'Palestine'}
CALIAS = {'Türkiye': ['Turkey'], 'DR Congo': ['DRC', 'Zaire', 'Democratic Republic of the Congo'], 'Republic of the Congo': ['Congo', 'Congo-Brazzaville'], 'Czechia': ['Czech Republic'],
          'United States': ['USA', 'US', 'America', 'United States of America'], 'United Kingdom': ['UK', 'Britain', 'Great Britain'], 'Myanmar': ['Burma'], 'Eswatini': ['Swaziland'],
          "Cote d'Ivoire": ['Ivory Coast'], 'Cabo Verde': ['Cape Verde'], 'North Macedonia': ['Macedonia'], 'Netherlands': ['Holland', 'The Netherlands'], 'Timor-Leste': ['East Timor'],
          'United Arab Emirates': ['UAE', 'Emirates'], 'Palestine': ['West Bank and Gaza', 'Gaza', 'West Bank'], 'Bosnia and Herzegovina': ['Bosnia'], 'South Korea': ['Korea'],
          'Saudi Arabia': ['KSA'], 'Papua New Guinea': ['PNG'], 'Trinidad and Tobago': ['Trinidad'], 'Russia': ['Russian Federation'], 'China': ['PRC'], 'Macau': ['Macao']}


def countries():
    W = load('worldbank')
    wd = {}
    for r in W['wd']:
        if r['iso'] not in wd or int(r['s']) > int(wd[r['iso']]['s']): wd[r['iso']] = r
    latest = {k: {} for k in COUNTRY}
    for k, code in COUNTRY.items():
        for r in W['ind'][code]:
            if r['c'] not in latest[k] or r['y'] > latest[k][r['c']][0]: latest[k][r['c']] = (r['y'], r['v'])
    rnd = {'pop': 0, 'life': 1, 'gdp': 0, 'area': 0, 'density': 1, 'urban': 0, 'fert': 2, 'forest': 1, 'net': 0, 'old': 1, 'co2': 2}
    items, years = [], {}
    for k in COUNTRY: years[k] = Counter(y for y, _ in latest[k].values()).most_common(1)[0][0]
    for c in W['countries']:
        if c['region']['value'] == 'Aggregates': continue
        n = CNAME.get(c['name'], c['name']); w = wd.get(c['id'], {'f': '', 's': 0})
        it = dict(q=w['f'], s=int(w['s']), n=n, h='', a='|'.join(CALIAS.get(n, [])))
        if key(c['name']) != key(n) and ',' not in c['name'] and '(' not in c['name']: it['a'] = '|'.join(filter(None, [it['a'], c['name']]))
        for k in COUNTRY:
            y, v = latest[k].get(c['id'], (None, None))
            it[k] = None if v is None or int(y) < int(years[k]) - 5 else (round(v, rnd[k]) if rnd[k] else round(v))
        items.append(it)
    write('countries', items, list(COUNTRY), 'World Bank')
    p = os.path.join(OUT, 'countries.json'); d = json.load(open(p)); d['years'] = years
    json.dump(d, open(p, 'w'), ensure_ascii=False, separators=(',', ':'))


os.makedirs(OUT, exist_ok=True)
for f in (films, people, tv, books, companies, buildings, cities, countries): f()
json.dump({'date': DATE, 'domains': {k: dict(v) for k, v in report.items()}}, open(os.path.join(OUT, 'build-report.json'), 'w'), indent=1)
