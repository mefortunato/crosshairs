#!/usr/bin/env python3
"""Compare a random sample of shipped values with English Wikipedia infoboxes (written independently of the
Wikidata / GeoNames values in most cases). Usage: spotcheck.py [per-domain, default 60] ; spotcheck.py deaths | countries | animals
Half of each sample comes from the well-known tier, half from the rest. Prints every disagreement."""
import html, json, os, random, re, sys, urllib.parse
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch import get, RAW, ROOT
TEXT = json.load(open(os.path.join(RAW, 'text.json')))
TIER = {'films': 500, 'people': 600, 'cities': 350, 'tv': 300, 'books': 250, 'companies': 250}


def page(q):
    w = TEXT.get(q, {}).get('w')
    if not w: return None
    try: t = get('https://en.wikipedia.org/w/index.php?action=raw&title=' + urllib.parse.quote(w[0].replace(' ', '_')), timeout=25, tries=3).decode()
    except Exception: return None
    return re.sub(r'<ref[^>]*/>|<ref.*?</ref>|<!--.*?-->', '', html.unescape(t), flags=re.S)


def field(t, *names):
    for n in names:
        m = re.search(r'^\s*\|\s*' + n + r'\s*=[ \t]*(.*?)(?=^\s*\|\s*[\w ]+=|^\}\})', t, re.S | re.M | re.I)
        if m and m[1].strip(): return m[1]
    return ''


years = lambda s: [int(y) for y in re.findall(r'(?<!\d)(1\d{3}|20[0-2]\d)(?!\d)', s)]
nums = lambda s: [float(x.replace(',', '')) for x in re.findall(r'\d[\d,]*(?:\.\d+)?', s)]


def dollars(s):
    out = []
    for a, b, u in re.findall(r'(\d[\d,.]*)\s*(?:[–-]\s*\$?(\d[\d,.]*))?(?:\s|&nbsp;|\{\{nbsp\}\})*(billion|million)?', s):
        for x in (a, b):
            try:
                if x: out.append(float(x.strip(',.').replace(',', '')) * {'billion': 1e9, 'million': 1e6}.get(u, 1))
            except ValueError: pass
    return out


def dates(t, f):
    s = field(t, f)
    m = re.search(r'\{\{\s*(?:birth|death)[^|}]*\|(?:\s*(?:df|mf)\s*=\s*\w+\s*\|)*\s*(\d{3,4})', s, re.I)
    return [int(m[1])] if m else years(s)


near = lambda tol: lambda v, xs: any(abs(v - x) <= tol * max(abs(x), 1) for x in xs)
within = lambda k: lambda v, xs: any(abs(v - x) <= k for x in xs)
CHECK = {
    'films': [('year', lambda t: years(field(t, 'released', 'release_date')), within(0)), ('runtime', lambda t: nums(field(t, 'runtime')), within(5)),
              ('gross', lambda t: dollars(field(t, 'gross')), near(.1)), ('budget', lambda t: dollars(field(t, 'budget')), near(.15))],
    'people': [('born', lambda t: dates(t, 'birth_date'), within(1)), ('died', lambda t: dates(t, 'death_date'), within(1))],
    'tv': [('year', lambda t: years(field(t, 'first_aired', 'released')), within(0)), ('episodes', lambda t: nums(field(t, 'num_episodes')), near(.15))],
    'books': [('year', lambda t: years(field(t, 'pub_date', 'release_date', 'published', 'publication_date', 'premiere_date')), within(1))],
    'companies': [('founded', lambda t: years(field(t, 'founded', 'foundation')), within(1)), ('staff', lambda t: nums(field(t, 'num_employees')), near(.35))],
    'cities': [('pop', lambda t: nums(' '.join(field(t, f) for f in ('population_total', 'population', 'population_urban', 'population_est', 'pop_est', 'population_metro', 'population_blank1'))), near(.25)),
               ('elev', lambda t: [y for f, k in (('elevation_m', 1), ('elevation_ft', .3048)) for x in nums(field(t, f)) for y in (x * k,)], within(60))],
}


def run(domain, n):
    D = json.load(open(os.path.join(ROOT, 'public/data', domain + '.json')))
    ids = json.load(open(os.path.join(RAW, f'ids-{domain}.json')))
    r = random.Random('spot/' + domain)
    k = TIER[domain]
    pick = r.sample(range(k), n // 2) + r.sample(range(k, len(ids)), n - n // 2)
    with ThreadPoolExecutor(3) as ex: pages = list(ex.map(lambda i: page(ids[i]), pick))
    for col, read, ok in CHECK[domain]:
        good, bad = 0, []
        for i, t in zip(pick, pages):
            v = (D['v']['born'][i] or 0) + (D['v']['age'][i] or 0) if col == 'died' and D['v']['born'][i] is not None else D['v'].get(col, [None] * len(ids))[i]
            if not t or v is None: continue
            xs = read(t)
            if not xs: continue
            if ok(v, xs) or (col == 'died' and ok(v + 1, xs)): good += 1
            else: bad.append((D['n'][i], v, xs[:4]))
        print(f'{domain}.{col}: {good}/{good+len(bad)} agree', *('\n     ' + str(b) for b in bad), flush=True)


def countries():
    from fetch import sparql
    D = json.load(open(os.path.join(ROOT, 'public/data/countries.json')))
    ids = json.load(open(os.path.join(RAW, 'ids-countries.json')))
    for col, p, tol in (('pop', 'P1082', .06), ('area', 'P2046', .06), ('life', 'P2250', .04)):
        got = {}
        for r in sparql('SELECT ?f ?v WHERE { VALUES ?f {%s} ?f wdt:%s ?v }' % (' '.join('wd:' + i for i in ids if i), p)): got.setdefault(r['f'], []).append(float(r['v']))
        bad = [(D['n'][i], D['v'][col][i], got[q][:3]) for i, q in enumerate(ids) if q in got and D['v'][col][i] and not near(tol)(D['v'][col][i], got[q])]
        n = sum(q in got and D['v'][col][i] is not None for i, q in enumerate(ids))
        print(f'countries.{col} against Wikidata: {n - len(bad)}/{n} within {tol:.0%}', bad[:12])


def animals():
    """Every shipped animal figure against the Amniote database, where it has one of its own."""
    import csv
    D = json.load(open(os.path.join(ROOT, 'public/data/animals.json')))
    ids = json.load(open(os.path.join(RAW, 'ids-animals.json')))
    amn = {r['genus'] + ' ' + r['species']: r for r in csv.DictReader(open(os.path.join(RAW, 'amniote.csv'), encoding='utf-8', errors='replace'))}
    sci = {}
    for r in json.load(open(os.path.join(RAW, 'animals.json'))): sci.setdefault(r['f'], r['t'])
    for col, cs in (('weight', ['adult_body_mass_g']), ('lifespan', ['maximum_longevity_y', 'longevity_y'])):
        xs = [(D['n'][i], D['v'][col][i], max(float(amn[sci[q]][c]) for c in cs)) for i, q in enumerate(ids) if sci.get(q) in amn and D['v'][col][i]]
        xs = [x for x in xs if x[2] > 0]
        for part, rows in (('all', xs), ('best known 200', [x for x in xs if x[0] in set(D['n'][:200])])):
            print(f'animals.{col} {part}:', len(rows), {t: f'{sum(1 / t <= v / o <= t for _, v, o in rows) / len(rows):.0%}' for t in (1.25, 1.5, 2)}, [x for x in rows if not 1 / 1.5 <= x[1] / x[2] <= 1.5][:12])


def deaths():
    D = json.load(open(os.path.join(ROOT, 'public/data/people.json')))
    ids = json.load(open(os.path.join(RAW, 'ids-people.json')))
    pick = [i for i in range(len(ids)) if D['v']['born'][i] and D['v']['born'][i] + D['v']['age'][i] >= 2025]
    with ThreadPoolExecutor(4) as ex: pages = list(ex.map(lambda i: page(ids[i]) or page(ids[i]), pick))
    print('recent deaths', len(pick), 'pages', sum(p is not None for p in pages))
    for i, t in zip(pick, pages):
        if t is None: print('  no page', D['n'][i])
        elif not re.search(r'\[\[\s*Category:\s*20\d\d deaths', t, re.I) or re.search(r'Category:\s*Living people', t, re.I): print('  NOT CONFIRMED', ids[i], D['n'][i], D['v']['born'][i], D['v']['age'][i])


if __name__ == '__main__':
    a = sys.argv[1:] or ['60']
    if a[0] == 'deaths': deaths()
    elif a[0] == 'countries': countries()
    elif a[0] == 'animals': animals()
    else:
        for d in a[1:] or CHECK: run(d, int(a[0]))
