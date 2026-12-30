"""Makes src/data/catalog.json: brand and model names from Wikidata (public domain, CC0). No prices, no photos.
Run:  python scripts/catalog.py [--fetch]     then  npm run assets
--fetch downloads again (about 2 minutes, slow on purpose: Wikidata limits fast clients)."""
import collections, glob, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
CACHE = 'node_modules/.collect/'
os.makedirs(CACHE, exist_ok=True)
PLATFORMS = {'Q186437': 'Game Boy', 'Q203992': 'Game Boy Color', 'Q188642': 'Game Boy Advance', 'Q170323': 'Nintendo DS', 'Q184839': 'Nintendo 64',
  'Q183259': 'Super Nintendo', 'Q172742': 'NES', 'Q10677': 'PlayStation', 'Q10680': 'PlayStation 2', 'Q170325': 'PSP', 'Q182172': 'GameCube',
  'Q200912': 'Sega Saturn', 'Q184198': 'Dreamcast', 'Q10676': 'Mega Drive'}
MAKERS = ['Nokia', 'Sony', 'Sony Ericsson', 'Motorola', 'Siemens', 'Ericsson', 'BlackBerry', 'Casio', 'Seiko', 'Citizen', 'Nintendo', 'Sega', 'Atari', 'Bandai', 'Tomy', 'Takara', 'Hasbro',
  'Mattel', 'Lego', 'Aiwa', 'Panasonic', 'Sharp', 'Sanyo', 'JVC', 'Philips', 'Pioneer', 'Kenwood', 'Technics', 'Apple', 'Apple Inc.', 'Palm', 'Yashica', 'Konica', 'Minolta', 'Polaroid', 'Polaroid Corporation',
  'Lomography', 'Bose', 'Bose Corporation', 'Roland', 'Roland Corporation', 'Korg', 'Yamaha', 'Yamaha Corporation', 'Texas Instruments', 'Creative Technology', 'iriver', 'Tiger Electronics', 'VTech', 'Epson', 'Swatch', 'Timex', 'Fossil', 'Bang & Olufsen', 'Grundig', 'Braun']
LANG = 'FILTER(LANG(?l) IN ("en","mul"))'

def ask(name, sparql):
    for _ in range(3):
        try:
            req = urllib.request.Request('https://query.wikidata.org/sparql', data=urllib.parse.urlencode({'query': sparql, 'format': 'json'}).encode(),
                headers={'User-Agent': 'LootCatalogBuilder/1.0 (one-time public data import; python-urllib)', 'Accept': 'application/sparql-results+json'})
            rows = [{k: v['value'] for k, v in b.items()} for b in json.load(urllib.request.urlopen(req, timeout=60))['results']['bindings']]
            break
        except Exception as e: print(name, e); time.sleep(25)
    else: sys.exit('Wikidata did not answer. Try again later.')
    json.dump(rows, open(CACHE + name + '.json', 'w', encoding='utf8'), ensure_ascii=False); print(name, len(rows)); time.sleep(6)
    return rows

def fetch_makers():
    ask('makers', f'SELECT ?i ?l (SAMPLE(?k) AS ?kind) (MIN(YEAR(?d)) AS ?y) WHERE {{ VALUES ?ml {{{" ".join(json.dumps(m) + t for m in MAKERS for t in ("@en", "@mul"))}}} ?m rdfs:label ?ml. ?i wdt:P176 ?m; wdt:P31 ?c; rdfs:label ?l. {LANG} ?c rdfs:label ?k. FILTER(LANG(?k)="en") OPTIONAL{{?i wdt:P577|wdt:P571|wdt:P729 ?d}} }} GROUP BY ?i ?l')

def fetch():
    ids = lambda qs: ' '.join('wd:' + q for q in qs)
    def models(name, roots):
        cs = [x['c'].split('/')[-1] for x in ask('sub_' + roots[0], f'SELECT DISTINCT ?c WHERE {{ VALUES ?r {{{ids(roots)}}} ?c wdt:P279* ?r }}')][:400]
        ask(name, f'SELECT ?i ?l ?c WHERE {{ VALUES ?c {{{ids(cs)}}} ?i wdt:P31 ?c; rdfs:label ?l. {LANG} }}')
        ask(name + '_dates', f'SELECT ?i (MIN(YEAR(?d)) AS ?y) WHERE {{ VALUES ?c {{{ids(cs)}}} ?i wdt:P31 ?c; wdt:P577|wdt:P571|wdt:P729 ?d }} GROUP BY ?i')
    def kinds(name, cs):
        ask(name, f'SELECT ?i ?l ?c ?y WHERE {{ VALUES ?c {{{ids(cs)}}} ?i wdt:P31 ?c; rdfs:label ?l. {LANG} OPTIONAL{{?i wdt:P577|wdt:P571|wdt:P729 ?d. BIND(YEAR(?d) AS ?y)}} }}')
    models('cameras', ['Q20888659', 'Q20741022', 'Q20679033'])
    models('consoles', ['Q56682555', 'Q115187350', 'Q67387549', 'Q941818', 'Q17589470'])
    models('players', ['Q10872571', 'Q697434'])
    kinds('phones', ['Q19723451', 'Q17517'])
    kinds('fashion', ['Q1618899', 'Q1941779', 'Q133459332', 'Q135409642'])
    kinds('toys', ['Q343566', 'Q168658', 'Q15654425'])
    kinds('calcs', ['Q19799634', 'Q31087', 'Q162768'])
    kinds('cards', ['Q734698'])
    ask('games', f'SELECT ?i ?l ?p (MIN(YEAR(?d)) AS ?y) WHERE {{ VALUES ?p {{{ids(PLATFORMS)}}} ?i wdt:P400 ?p; wdt:P31 wd:Q7889; rdfs:label ?l. {LANG} OPTIONAL{{?i wdt:P577 ?d}} }} GROUP BY ?i ?l ?p')
    fetch_makers()

if '--fetch' in sys.argv: fetch()
elif '--makers' in sys.argv: fetch_makers()
load = lambda n: json.load(open(CACHE + n + '.json', encoding='utf8'))
qid = lambda r: r['i'].split('/')[-1].lower()
plain = lambda s: unicodedata.normalize('NFD', s.upper())
canon = lambda s: re.sub('[^A-Z0-9]', '', plain(s)).replace('0', 'O').replace('1', 'I').replace('5', 'S')

# Ordinary words make bad brand names for a text reader. These come from documentation on this computer.
common = collections.Counter()
for f in glob.glob('node_modules/**/*.md', recursive=True)[:4000] + glob.glob(sys.base_prefix + '/Lib/**/*.py', recursive=True)[:2500]:
    try: common.update(re.findall(r'\b[a-z]{3,}\b', open(f, encoding='utf8', errors='ignore').read()))
    except OSError: pass
PLACES = set('''PARIS LONDON MILANO MILAN TOKYO JAPAN CHINA KOREA ITALY FRANCE SPAIN PORTUGAL TURKEY INDIA MANILA PHILIPPINES VIETNAM INDONESIA THAILAND CAMBODIA
BANGLADESH PAKISTAN MEXICO CANADA AMERICA AMERICAN ENGLAND BRITISH GERMANY EUROPE CALIFORNIA BOSTON CHICAGO BERLIN COTTON COTONE POLYESTER ELASTANE SPANDEX VISCOSE NYLON
LYCRA GORETEX CASHMERE LEATHER MEDIUM LARGE SMALL ESSENTIALS COLLECTION PREMIUM ORIGINAL CLASSIC SPORT SPORTS DENIM JEANS WOMAN WOMEN LADIES KIDS JUNIOR SIZE'''.split())
# Checked by hand: also ordinary words or first names.
ORDINARY = set('''andrea australian aurelia billionaire blanka bloom bushman calliope camilla equipment figura foolhardy guacamole intimo joseph lover mascotte mochi modzart
motivi natan neighborhood paraphernalia primadonna prova rains ramsey savvy seraphine shrimps spazio starfish stems subsurface supreme turnover undefeated villages vince youthquake
zarina zelda eleventy brownie calypso horizon photon sputnik kometa bigshot peanut voyager isaac turntable playmaster parvo arirang redmi bambino megavision'''.split())
ONE_WORD_TOYS = {'furby', 'digivice', 'blythe', 'tamagotchi', 'bakugan', 'beyblade', 'transformers', 'zoids', 'sylvanian'}
LAUNCH = {'Game Boy': 1989, 'Game Boy Color': 1998, 'Game Boy Advance': 2001, 'Nintendo DS': 2004, 'Nintendo 64': 1996, 'Super Nintendo': 1990, 'NES': 1983, 'PlayStation': 1994,
  'PlayStation 2': 2000, 'PSP': 2004, 'GameCube': 2001, 'Sega Saturn': 1994, 'Dreamcast': 1998, 'Mega Drive': 1988}
PHONE = re.compile(r'^(NTT|KDDI|SoftBank|Vodafone|Micromax|QMobile|Lava|HTC|BLU|Huawei|Honor|itel|Tecno|Karbonn|Symphony|Xiaomi|Redmi|Poco|Vivo|Oppo|Realme|OnePlus|Meizu|ZTE|Nokia|Motorola|Moto|BlackBerry|Alcatel|Gionee|Intex|Infinix|Xolo|Spice|Wiko|BQ|Lenovo|Asus|Acer|Sony Ericsson|Sony Xperia|Xperia|iPhone|Palm|Siemens|Pantech|Google|Nexus|Pixel|Condor|Rekam|LG|Samsung (Galaxy|SGH|SCH|SPH|GT|Wave|Focus|Omnia|Star|Corby|Champ|E\d|D\d{3}|C\d{3}|X\d{3}|U\d{3})|Sharp (Aquos|SH|\d)|Apple iPhone)\b', re.I)

rows, names, dropped = {}, set(), collections.Counter()
def add(r, cls, note, year=None):
    i, title = qid(r), re.sub(r'\s+', ' ', re.sub(r'\s*\((?!\d)[^)]*\)$', '', r['l'])).strip()
    key, words = canon(title), re.findall(r'[A-Z0-9]+', plain(title).replace("'", ''))
    digits, first = bool(re.search(r'\d', title)), title.split()[0].lower() if title else ''
    why = ('repeat' if i in rows or key in names else
        'form' if not (4 <= len(key) and len(title) <= 60 and 1 <= len(words) <= 6) or len(key) < len(re.sub(r'[\W_]', '', title)) * .8 or re.search(r'CnAM|/|list of|prototype', title, re.I) else
        'spec' if re.match(r'[\d.]+ ?(MP?|K|HD|mega\w*|x)\b', title, re.I) or re.fullmatch(r'[\d.,x]*\W*(digital|video|still|compact|mini|disposable|camera|camcorder|phone|zoom|\W|\d)+', title, re.I) else
        'series' if re.search(r'\bseries\b', title, re.I) else
        # One word: a brand such as "Kenzo". Several: "Golden Sun" could be printed anywhere, so names without a number must be long.
        'word' if not digits and len(words) == 1 and (len(key) < 5 or common[title.lower()] or title.upper() in PLACES or title.lower() in ORDINARY or cls == 3 and title.lower() not in ONE_WORD_TOYS) else
        'phrase' if not digits and cls != 1 and len(words) > 1 and len(key) < (8 if cls in (0, 2, 4) else 11) else
        'plain' if not digits and cls != 4 and len(words) > 1 and all(common[w.lower()] > 2 or w in PLACES for w in words) else
        'number' if digits and not re.search('[A-Z]{2}', plain(title)) else '')
    if why: dropped[why] += 1; return
    names.add(key); rows[i] = [i, cls, title, note + (f', {year}' if year and 1850 < int(year) <= 2026 else '')]

phones = {qid(r) for r in load('phones')}
year = {qid(r): r['y'] for n in ('cameras', 'consoles', 'players') for r in load(n + '_dates') if r.get('y')}
webcam = 'Q136353329'
for r in load('cameras'):
    i, phone = qid(r), qid(r) in phones or PHONE.match(r['l'])
    if webcam not in r['c']: add(r, 1 if phone else 0, 'Mobile phone' if phone else 'Camera', year.get(i))
for r in load('consoles'): add(r, 1, 'Game console', year.get(qid(r)))
for r in load('players'): add(r, 1, 'Music player', year.get(qid(r)))
for r in load('phones'): add(r, 1, 'Mobile phone', r.get('y'))
for r in load('calcs'): add(r, 1, 'Calculator', r.get('y'))
for r in load('fashion'): add(r, 2, 'Designer fashion label' if 'Q1941779' in r['c'] else 'Clothing label')
for r in load('cards'): add(r, 3, 'Trading card game', r.get('y'))
for r in load('toys'): add(r, 3, 'Toy or figure', r.get('y'))
KINDS = [(r'cell phone|smartphone model$|mobile phone$', 1, 'Mobile phone'), (r'lens model', 0, 'Camera lens'), (r'camera model|camcorder', 0, 'Camera'),
  (r'synthesizer|instrument|digital piano|keyboard|keytar|sound module|music workstation', 1, 'Music gear'), (r'cassette|tape recorder|portable audio', 1, 'Tape player'),
  (r'headphones', 1, 'Headphones'), (r'game controller|game accessory', 1, 'Game accessory'), (r'console', 1, 'Game console'), (r'calculator', 1, 'Calculator'), (r'watch', 1, 'Watch'),
  (r'digital pet|action figure|toyline|^toy|doll|electronic toy|playset|play vehicle', 3, 'Toy or figure'), (r'^(product|electronic device) model$', 1, 'Electronics')]
for r in load('makers'):
    kind = next((k for k in KINDS if re.search(k[0], r['kind'])), None)
    if kind and not re.search('smart speaker|virtual', r['kind']): add(r, kind[1], 'Mobile phone' if PHONE.match(r['l']) else kind[2], r.get('y'))
first = {}
for r in load('games'):
    k = qid(r); old = first.get(k)
    if not old or (r.get('y') or '9999') < (old.get('y') or '9999'): first[k] = r
on = collections.defaultdict(set)
for r in load('games'): on[qid(r)].add(PLATFORMS[r['p'].split('/')[-1]])
for k, r in first.items():
    p = sorted(on[k], key=list(PLATFORMS.values()).index)
    add(r, 4, 'Game for ' + (p[0] if len(p) == 1 else f'{p[0]} and {p[1]}' if len(p) == 2 else f'{p[0]} and {len(p) - 1} more'), max(int(r['y']), min(LAUNCH[x] for x in p)) if r.get('y') else None)  # an arcade year is not the cartridge's year

# Core items keep their own entry, with a price.
out = sorted(rows.values(), key=lambda r: (r[1], r[2].lower()))
json.dump(out, open('src/data/catalog.json', 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'items', collections.Counter(['DIGICAMS', 'RETRO TECH', 'APPAREL', 'TOYS', 'BOOKS'][r[1]] for r in out), 'left out', dict(dropped), os.path.getsize('src/data/catalog.json') // 1024, 'KB')
