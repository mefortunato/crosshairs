#!/usr/bin/env python3
"""data-raw/ -> public/data/<domain>.json. Run after fetch.py; then `node tools/targets.mjs`.
`build.py animals` rebuilds only the subjects named and leaves the other files alone.

Each output is columnar and sorted by fame, so an entry's index is its fame rank.
Every rejected record is counted by reason in public/data/build-report.json.
"""
import csv, json, math, os, re, statistics, sys, unicodedata
from collections import defaultdict, Counter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch import TAXON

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
    items.sort(key=lambda i: (not i.get('top'), 2 * math.log(i['r1']) + math.log(i['r2']), i['n']))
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


# Wikidata keeps domestic animals and people apart from the species AnAge lists them under
ANIMAL_Q = {'Canis familiaris': 'Q144', 'Felis catus': 'Q146', 'Bos taurus': 'Q830', 'Equus caballus': 'Q726', 'Equus asinus': 'Q19707',
            'Ovis aries': 'Q7368', 'Capra hircus': 'Q2934', 'Gallus gallus': 'Q780', 'Homo sapiens': 'Q5', 'Iguana iguana': 'Q215376', 'Giraffa camelopardalis': 'Q862089', 'Gorilla gorilla': 'Q36611'}
# weights many times too heavy in both databases, so comparing them cannot catch it
BAD_WEIGHT = {'Dendroaspis polylepis', 'Dispholidus typus'}
ANIMAL_HINT = {'Q780': 'figures for its wild form, the red junglefowl', 'Q58697': 'the wild form of the pig'}
ANIMAL_ALIAS = {'Q830': ['Cow', 'Bull', 'Ox'], 'Q58697': ['Pig', 'Hog', 'Boar'], 'Q780': ['Hen', 'Rooster', 'Cockerel', 'Red junglefowl'], 'Q5': ['Person', 'Man', 'Woman'],
                'Q42326': ['Pigeon'], 'Q28236': ['Seagull'], 'Q61865': ['Peacock', 'Peahen']}
ANIMAL_GROUP = {'Dromedary': 'Camel'}

# Animals almost anyone can name and picture. They rank ahead of the rest and make up the well-known tier in
# domains.js: page views alone would also put birds there that only birdwatchers know.
EVERYDAY = """Cat|Dog|Human|Horse|Cattle|Sheep|Goat|Donkey|Chicken|Wild boar|European rabbit|Guinea pig|Golden hamster|House mouse|Brown rat
Lion|Tiger|Leopard|Cheetah|Jaguar|Cougar|Snow leopard|Wolf|Red fox|Arctic fox|Coyote|Spotted hyena|Polar bear|Brown bear|American black bear|Giant panda|Red panda
African bush elephant|Asian elephant|Giraffe|Hippopotamus|White rhinoceros|Plains zebra|Gorilla|Chimpanzee|Bornean orangutan|Dromedary|Bactrian camel|Llama|Alpaca
Moose|Reindeer|Red deer|White-tailed deer|American bison|Water buffalo|Red kangaroo|Koala|Platypus|Tasmanian devil|Common wombat
Raccoon|European badger|Honey badger|Striped skunk|European hedgehog|Red squirrel|Eastern gray squirrel|North American beaver|Eurasian otter|Meerkat|Common warthog|Capybara|Wolverine|Giant anteater
Blue whale|Humpback whale|Sperm whale|Orca|Beluga whale|Narwhal|Common bottlenose dolphin|Walrus|Grey seal|Great white shark|Whale shark|Tiger shark
Common ostrich|Emu|Emperor penguin|King penguin|Greater flamingo|Mute swan|Canada goose|Mallard|Wild turkey|Indian peafowl|Rock dove|Common raven|Bald eagle|Golden eagle|Snowy owl|Western barn owl
Peregrine falcon|White stork|Atlantic puffin|European herring gull|European robin|American robin|House sparrow|Budgerigar|Cockatiel|Grey parrot|Scarlet macaw
Saltwater crocodile|Nile crocodile|American alligator|King cobra|Green anaconda|Reticulated python|Boa constrictor|Green iguana|Aldabra giant tortoise|Green sea turtle|Leatherback sea turtle|Atlantic salmon"""


def animals():
    """AnAge supplies the figures. Where the Amniote database also has one, a wide disagreement rules the figure out."""
    rej = report.setdefault('animals', Counter())
    rows = lambda f, d: csv.DictReader(open(os.path.join(RAW, f), encoding='utf-8', errors='replace'), delimiter=d)
    num = lambda r, *cs: next((float(r[c]) for c in cs if r.get(c) and float(r[c]) > 0), None)
    amn = {r['genus'] + ' ' + r['species']: r for r in rows('amniote.csv', ',')}
    wd = {}
    for r in load('animals'):
        if r['t'] not in wd or int(r['s']) > int(wd[r['t']]['s']): wd[r['t']] = r
    links = load('animallinks')
    items, used = [], set()
    for a in rows('anage.txt', '\t'):
        if a['Kingdom'] != 'Animalia': continue
        sp = a['Genus'] + ' ' + a['Species']
        w = wd.get(TAXON.get(sp, sp))
        q = ANIMAL_Q.get(sp) or (w and w['f'])
        if not q: rej['not found on Wikidata'] += 1; continue
        if q in used: rej['same animal listed twice'] += 1; continue
        n = name_of(q)
        if n and key(n) in (key(sp), key(TAXON.get(sp, sp))) and a['Common name']:    # some articles sit under the Latin name
            n = re.split(r',? or |, ', a['Common name'])[0]
        if not n: rej['no Latin-script name'] += 1; continue
        m = amn.get(sp, {})
        kg, kg2 = num(a, 'Adult weight (g)', 'Body mass (g)'), num(m, 'adult_body_mass_g')
        age, age2 = num(a, 'Maximum longevity (yrs)'), max(num(m, 'maximum_longevity_y') or 0, num(m, 'longevity_y') or 0) or None
        far = lambda x, y, k: x and y and not 1 / k <= x / y <= k
        if sp in BAD_WEIGHT: rej['no figure: weight wrong in both sources'] += 1; kg = kg2 = None
        if far(kg, kg2, 3): rej['no figure: the two sources disagree on weight'] += 1; kg = kg2 = None
        if a['Data quality'] == 'low' or a['Sample size'] == 'tiny': rej['no lifespan from AnAge: too few records'] += 1; age = None
        elif a['Data quality'] == 'questionable' and (not age2 or far(age, age2, 1.5)): rej['no lifespan: record questionable and unconfirmed'] += 1; age = age2 = None
        elif far(age, age2, 3): rej['no figure: the two sources disagree on lifespan'] += 1; age = age2 = None
        kg, age = kg or kg2, age or age2
        s = links.get(q) or int(w['s'])
        if not (kg and age) and s < 15: rej['obscure and without figures'] += 1; continue
        used.add(q)
        items.append(dict(q=q, s=s, n=n, h=ANIMAL_HINT.get(q) or desc(q), weight=kg and float(f'{kg:.3g}'), lifespan=age and float(f'{age:.3g}')))
    # "eagle" should ask which eagle, but "lion" means the lion and never a sea lion
    names = Counter(key(i['n']) for i in items)
    for it in items:
        al = ANIMAL_ALIAS.get(it['q'], []) + [x for x in aliases(it['q'], it['n']).split('|') if x]
        last = ANIMAL_GROUP.get(it['n']) or re.split(r'[\s-]', it['n'])[-1]
        if last != it['n']: al.append(last.capitalize())
        seen = {key(it['n'])}
        it['a'] = '|'.join(x for x in al if key(x) not in names and not (key(x) in seen or seen.add(key(x))))
    top = re.split(r'[|\n]', EVERYDAY)
    lost = set(top) - {i['n'] for i in items if i['weight'] and i['lifespan']}
    if lost: sys.exit(f'everyday animals without figures: {lost}')
    for it in items: it['top'] = it['n'] in top
    write('animals', items, ['weight', 'lifespan'], 'AnAge')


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
ALL = {f.__name__: f for f in (films, people, tv, books, companies, animals, cities, countries)}
for n in sys.argv[1:] or ALL: ALL[n]()
p = os.path.join(OUT, 'build-report.json')
old = json.load(open(p))['domains'] if sys.argv[1:] and os.path.exists(p) else {}
json.dump({'date': DATE, 'domains': {k: dict(report.get(k) or old[k]) for k in ALL if k in report or k in old}}, open(p, 'w'), indent=1)
