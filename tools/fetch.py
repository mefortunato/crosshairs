#!/usr/bin/env python3
"""Download raw data into data-raw/ (gitignored). Stdlib only.

    python3 tools/fetch.py            fetch whatever is missing
    python3 tools/fetch.py --fresh    refetch everything
    python3 tools/fetch.py films tv   only the named steps
    python3 tools/fetch.py anage animals text views && python3 tools/build.py animals   one subject alone

Sources: Wikidata Query Service (CC0), GeoNames (CC BY 4.0), World Bank WDI (CC BY 4.0),
AnAge (CC BY 3.0), Amniote Life History Database (no copyright restrictions), Wikimedia pageview dumps (CC0). At most 4 concurrent requests go to any host.
"""
import csv, gzip, io, json, os, sys, time, zipfile, datetime
import urllib.request, urllib.parse, urllib.error
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data-raw')
UA = 'CrosshairsDataBuild/1.0'
FRESH = '--fresh' in sys.argv
csv.field_size_limit(10**9)


def get(url, data=None, headers=None, timeout=100, tries=6):
    wait = 3
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={'User-Agent': UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 500 and b'TimeoutException' in e.read(4000):
                raise RuntimeError('query timed out')
            if e.code not in (429, 500, 502, 503, 504) or i == tries - 1:
                raise
            ra = e.headers.get('Retry-After', '')
            time.sleep(max(wait, int(ra) if ra.isdigit() else 0))
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(wait)
        wait *= 2


def sparql(q):
    body = urllib.parse.urlencode({'query': q}).encode()
    txt = get('https://query.wikidata.org/sparql', body, {'Accept': 'text/csv'}).decode()
    return [{k: v.replace('http://www.wikidata.org/entity/', '') for k, v in r.items()}
            for r in csv.DictReader(io.StringIO(txt))]


def save(name, rows):
    with open(os.path.join(RAW, name), 'w') as f:
        json.dump(rows, f, ensure_ascii=False)
    print(f'  {name}: {len(rows)}', flush=True)


def have(name):
    return not FRESH and os.path.exists(os.path.join(RAW, name))


def pmap(fn, items):
    with ThreadPoolExecutor(4) as ex:
        return [r for part in ex.map(fn, items) for r in part]


def links(lo, hi):
    return f'?f wikibase:sitelinks ?s . hint:Prior hint:rangeSafe true . FILTER(?s>={lo} && ?s<{hi})'


# ---- core queries: one row per value; build.py resolves conflicts -------------------------
CORE = {
    'films': dict(ranges=[(12, 15), (15, 19), (19, 25), (25, 35), (35, 60), (60, 999)], q='''
SELECT ?f ?s ?d ?r ?ru WHERE { %s
 VALUES ?c {wd:Q11424 wd:Q202866 wd:Q29168811 wd:Q24862 wd:Q506240 wd:Q93204 wd:Q20650540}
 ?f wdt:P31 ?c ; wdt:P577 ?d .
 OPTIONAL { ?f p:P2047/psv:P2047 [ wikibase:quantityAmount ?r ; wikibase:quantityUnit ?ru ] } }'''),
    'filmgross': dict(ranges=[(0, 999)], q='''
SELECT ?f ?v ?u ?pl ?rank WHERE { # %s
 ?f p:P2142 ?st . ?st psv:P2142 [wikibase:quantityAmount ?v; wikibase:quantityUnit ?u] ; wikibase:rank ?rank . OPTIONAL{?st pq:P3005 ?pl} }'''),
    'filmbudget': dict(ranges=[(0, 999)], q='''
SELECT ?f ?v ?u ?rank WHERE { # %s
 ?f p:P2130 ?st . ?st psv:P2130 [wikibase:quantityAmount ?v; wikibase:quantityUnit ?u] ; wikibase:rank ?rank . }'''),
    'filmdir': dict(ranges=[(12, 15), (15, 19), (19, 25), (25, 35), (35, 60), (60, 999)], q='''
SELECT ?f (MIN(?dl) AS ?dir) WHERE { %s ?f wdt:P31 wd:Q11424 ; wdt:P57 ?x . ?x rdfs:label ?dl FILTER(LANG(?dl)="en") } GROUP BY ?f'''),
    'people': dict(ranges=[(36, 39), (39, 42), (42, 46), (46, 51), (51, 58), (58, 70), (70, 95), (95, 999)], q='''
SELECT ?f ?s ?b ?bp ?d ?dp WHERE { %s
 ?f wdt:P31 wd:Q5 ; p:P569 ?bs ; p:P570 ?ds .
 ?bs a wikibase:BestRank ; psv:P569 [wikibase:timeValue ?b; wikibase:timePrecision ?bp] .
 ?ds a wikibase:BestRank ; psv:P570 [wikibase:timeValue ?d; wikibase:timePrecision ?dp] . }'''),
    'tv': dict(ranges=[(6, 10), (10, 20), (20, 999)], q='''
SELECT ?f ?s ?d ?e WHERE { %s
 VALUES ?c {wd:Q5398426 wd:Q581714 wd:Q63952888 wd:Q1259759 wd:Q117467246 wd:Q526877 wd:Q15416 wd:Q1366112 wd:Q2431196}
 ?f wdt:P31 ?c ; wdt:P1113 ?e . { ?f wdt:P580 ?d } UNION { ?f wdt:P577 ?d } UNION { ?f wdt:P571 ?d } }'''),
    'books': dict(ranges=['wd:Q7725634', 'wd:Q8261 wd:Q149537', 'wd:Q571', 'wd:Q47461344 wd:Q277759 wd:Q25379 wd:Q1238720 wd:Q12106333'], q='''
SELECT ?f ?s ?d ?a WHERE { hint:Query hint:optimizer "None" .
 VALUES ?c {%s} ?f wdt:P31 ?c . ?f wdt:P50 ?a . ?f wikibase:sitelinks ?s FILTER(?s>=6) ?f wdt:P577 ?d }'''),
    'companies': dict(ranges=[(6, 10), (10, 16), (16, 30), (30, 999)], q='''
SELECT ?f ?s ?i ?ip ?e ?t ?rank WHERE { %s
 ?f p:P1128 ?st . ?st ps:P1128 ?e ; wikibase:rank ?rank . OPTIONAL{?st pq:P585 ?t}
 ?f p:P571 ?is . ?is a wikibase:BestRank ; psv:P571 [wikibase:timeValue ?i; wikibase:timePrecision ?ip] .
 }'''),
}


def core(name):
    if have(name + '.json'): return
    c = CORE[name]
    def one(r):
        try:
            return sparql(c['q'] % (r if isinstance(r, str) else links(*r)))
        except RuntimeError:            # split a range that is too heavy
            if isinstance(r, str): raise
            lo, hi = r
            if hi - lo < 2: raise
            mid = lo + 1 if hi >= 999 and lo < 20 else (lo * 2 if hi >= 999 else (lo + hi) // 2)
            return one((lo, mid)) + one((mid, hi))
    save(name + '.json', pmap(one, c['ranges']))


# ---- follow-ups looked up in batches of ids -------------------------------------------------
TYPES = 'SELECT ?f ?c ?cl WHERE { VALUES ?f {%s} ?f wdt:P31 ?c . OPTIONAL{?f wdt:P17 ?co . ?co rdfs:label ?cl FILTER(LANG(?cl)="en")} }'
FOLLOW = {
    'companytype': ('companies', 'f', TYPES),
    'birthplace': ('people', 'f', 'SELECT ?f ?p ?pt WHERE { VALUES ?f {%s} ?f wdt:P19 ?p . ?p p:P625 ?st . ?st a wikibase:BestRank ; psv:P625/wikibase:geoLatitude ?pt }'),
    'authors': ('books', 'a', '''SELECT ?a ?al ?b ?bp ?dd WHERE { VALUES ?a {%s} ?a p:P569 ?bs . ?bs a wikibase:BestRank ; psv:P569 [wikibase:timeValue ?b; wikibase:timePrecision ?bp] .
 OPTIONAL{?a wdt:P570 ?dd} OPTIONAL{?a rdfs:label ?al FILTER(LANG(?al)="en")} }'''),
}


def follow(name):
    if have(name + '.json'): return
    src, key, q = FOLLOW[name]
    ids = sorted({r[key] for r in json.load(open(os.path.join(RAW, src + '.json'))) if r[key].startswith('Q')})
    save(name + '.json', pmap(lambda c: sparql(q % ' '.join('wd:' + i for i in c)), [ids[i:i + 300] for i in range(0, len(ids), 300)]))


def classes():
    """Subclass trees, so class membership is decided locally instead of by a slow path query."""
    if have('classes.json'): return
    out = {n: [r['c'] for r in sparql('SELECT ?c WHERE { ?c wdt:P279* wd:%s }' % q)]
           for n, q in (('company', 'Q4830453'),)}
    save('classes.json', out)


def anage():
    """Two life-history databases: AnAge supplies the figures, the Amniote database checks them."""
    if not have('anage.txt'):
        own = os.path.join(RAW, 'anage.zip')
        b = open(own, 'rb').read() if os.path.exists(own) else get('https://genomics.senescence.info/species/dataset.zip')
        if b[:2] != b'PK':      # the site may ask unfamiliar clients to pass a browser check
            sys.exit('  AnAge wants a browser: get the AnAge dataset from https://genomics.senescence.info/download.html, save it as data-raw/anage.zip and run this again')
        z = zipfile.ZipFile(io.BytesIO(b))
        with open(os.path.join(RAW, 'anage.txt'), 'wb') as f: f.write(z.read('anage_data.txt'))
    if not have('amniote.csv'):
        with open(os.path.join(RAW, 'amniote.csv'), 'wb') as f: f.write(get('https://esapubs.org/archive/ecol/E096/269/Data_Files/Amniote_Database_Aug_2015.csv'))


# AnAge species whose everyday Wikidata item goes by another scientific name
TAXON = {'Uncia uncia': 'Panthera uncia', 'Macropus rufus': 'Osphranter rufus', 'Proteles cristata': 'Proteles cristatus', 'Neovison vison': 'Neogale vison', 'Python reticulatus': 'Malayopython reticulatus',
         'Leptoptilos crumeniferus': 'Leptoptilos crumenifer', 'Tapirella bairdii': 'Tapirus bairdii', 'Oceanodroma leucorhoa': 'Hydrobates leucorhous'}
# domestic animals, people, and species best known by a wider or different name, whose items carry another or no species name
BY_ID = ['Q215376', 'Q862089', 'Q36611', 'Q144', 'Q146', 'Q830', 'Q726', 'Q19707', 'Q7368', 'Q2934', 'Q780', 'Q5']


def animals():
    """Match AnAge species to Wikidata by scientific name."""
    if have('animals.json') and have('animallinks.json'): return
    sp = {r['Genus'] + ' ' + r['Species'] for r in csv.DictReader(open(os.path.join(RAW, 'anage.txt'), encoding='utf-8', errors='replace'), delimiter='\t') if r['Kingdom'] == 'Animalia'}
    names = sorted(sp | set(TAXON.values()))
    save('animals.json', pmap(lambda c: sparql('SELECT ?f ?s ?t WHERE { VALUES ?t {%s} ?f wdt:P225 ?t ; wikibase:sitelinks ?s }' % ' '.join(json.dumps(n) for n in c)),
                              [names[i:i + 300] for i in range(0, len(names), 300)]))
    rows = sparql('SELECT ?f ?s WHERE { VALUES ?f {%s} ?f wikibase:sitelinks ?s }' % ' '.join('wd:' + q for q in BY_ID))
    save('animallinks.json', {r['f']: int(r['s']) for r in rows})


def cities():
    if not have('cities15000.txt'):
        z = zipfile.ZipFile(io.BytesIO(get('https://download.geonames.org/export/dump/cities15000.zip')))
        for n in ('cities15000.txt',):
            with open(os.path.join(RAW, n), 'wb') as f: f.write(z.read(n))
        for n in ('admin1CodesASCII.txt', 'countryInfo.txt'):
            with open(os.path.join(RAW, n), 'wb') as f: f.write(get('https://download.geonames.org/export/dump/' + n))
    if have('citywd.json'): return
    ids = [l.split('\t')[0] for l in open(os.path.join(RAW, 'cities15000.txt'), encoding='utf-8')]
    chunks = [ids[i:i + 900] for i in range(0, len(ids), 900)]
    def one(c):
        v = ' '.join(f'"{i}"' for i in c)
        return sparql('SELECT ?g ?f ?s WHERE { VALUES ?g {%s} ?f wdt:P1566 ?g ; wikibase:sitelinks ?s }' % v)
    save('citywd.json', pmap(one, chunks))


WB = ['SP.POP.TOTL', 'SP.DYN.LE00.IN', 'NY.GDP.PCAP.CD', 'AG.LND.TOTL.K2', 'EN.POP.DNST', 'SP.URB.TOTL.IN.ZS',
      'SP.DYN.TFRT.IN', 'AG.LND.FRST.ZS', 'IT.NET.USER.ZS', 'SP.POP.65UP.TO.ZS', 'EN.GHG.CO2.PC.CE.AR5']


def countries():
    if have('worldbank.json'): return
    out = {'countries': json.loads(get('https://api.worldbank.org/v2/country?format=json&per_page=400'))[1]}
    def one(i):
        rows = json.loads(get(f'https://api.worldbank.org/v2/country/all/indicator/{i}?format=json&per_page=20000&date=2015:2026'))[1]
        return [(i, [{'c': r['countryiso3code'], 'y': r['date'], 'v': r['value'], 'n': r['indicator']['value']} for r in rows if r['value'] is not None])]
    out['ind'] = dict(pmap(one, WB))
    out['wd'] = sparql('SELECT ?iso ?f ?s WHERE { ?f wdt:P298 ?iso ; wikibase:sitelinks ?s }')
    with open(os.path.join(RAW, 'worldbank.json'), 'w') as f: json.dump(out, f)
    print('  worldbank:', {k: len(v) for k, v in out['ind'].items()})


def ids_of(name):
    p = os.path.join(RAW, name + '.json')
    return {r['f'] for r in json.load(open(p))}


def text():
    """English labels, aliases, descriptions and English Wikipedia titles for every entity not yet looked up."""
    ids = set()
    for n in ('films', 'people', 'tv', 'books', 'companies', 'animals', 'citywd'):
        if os.path.exists(os.path.join(RAW, n + '.json')): ids |= ids_of(n)
        else: print('  no', n, 'fetched: skipped')
    if os.path.exists(os.path.join(RAW, 'animals.json')): ids |= set(BY_ID)
    if os.path.exists(os.path.join(RAW, 'worldbank.json')): ids |= {r['f'] for r in json.load(open(os.path.join(RAW, 'worldbank.json')))['wd']}
    out = json.load(open(os.path.join(RAW, 'text.json'))) if have('text.json') else {}
    ids = sorted(ids - set(out))
    if not ids: return
    if os.path.exists(os.path.join(RAW, 'views.json')): os.remove(os.path.join(RAW, 'views.json'))   # counted for the old set of titles
    print('  entities needing text:', len(ids), flush=True)
    def one(c):
        v = ' '.join('wd:' + i for i in c)
        return sparql('''SELECT ?f ?k ?t WHERE { VALUES ?f {%s}
 { ?f rdfs:label ?t FILTER(LANG(?t)="en") BIND("l" AS ?k) } UNION { ?f rdfs:label ?t FILTER(LANG(?t)="mul") BIND("m" AS ?k) }
 UNION { ?f skos:altLabel ?t FILTER(LANG(?t)="en") BIND("a" AS ?k) } UNION { ?f schema:description ?t FILTER(LANG(?t)="en") BIND("d" AS ?k) }
 UNION { ?w schema:about ?f ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?t BIND("w" AS ?k) } }''' % v)
    for r in pmap(one, [ids[i:i + 700] for i in range(0, len(ids), 700)]):
        out.setdefault(r['f'], {}).setdefault(r['k'], []).append(r['t'])
    save('text.json', out)


def views():
    """English Wikipedia pageviews summed over sampled hours: the fame measure behind the obscurity bonus."""
    if have('views.json'): return
    want = {t.replace(' ', '_') for v in json.load(open(os.path.join(RAW, 'text.json'))).values() for t in v.get('w', [])}
    today = datetime.date.today()
    # 12 samples: different weekdays, hours and months over the past year
    stamps = []
    for i in range(12):
        d = today - datetime.timedelta(days=5 + i * 29)
        stamps.append((d, (i * 7) % 24))
    def one(s):
        d, h = s
        u = f'https://dumps.wikimedia.org/other/pageviews/{d:%Y}/{d:%Y-%m}/pageviews-{d:%Y%m%d}-{h:02d}0000.gz'
        out = {}
        for line in gzip.decompress(get(u, timeout=300)).split(b'\n'):
            if line.startswith(b'en ') or line.startswith(b'en.m '):
                p = line.decode('utf-8', 'replace').split(' ')
                if len(p) >= 3 and p[1] in want: out[p[1]] = out.get(p[1], 0) + int(p[2])
        return [out]
    tot = {}
    with ThreadPoolExecutor(2) as ex:       # the dumps host asks for few connections
        for part in ex.map(one, stamps):
            for o in part:
                for k, v in o.items(): tot[k] = tot.get(k, 0) + v
    save('views.json', tot)


if __name__ == '__main__':
    os.makedirs(RAW, exist_ok=True)
    steps = {**{n: (lambda n=n: core(n)) for n in CORE}, 'classes': classes, **{n: (lambda n=n: follow(n)) for n in FOLLOW}, 'anage': anage, 'animals': animals, 'cities': cities, 'countries': countries, 'text': text, 'views': views}
    names = [a for a in sys.argv[1:] if not a.startswith('-')] or list(steps)
    for n in names:
        t = time.time(); print(n, flush=True); steps[n](); print(f'  {time.time()-t:.0f}s', flush=True)
    with open(os.path.join(RAW, 'fetched.json'), 'w') as f: json.dump({'date': str(datetime.date.today())}, f)
