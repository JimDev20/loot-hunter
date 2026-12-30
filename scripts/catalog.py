"""Makes src/data/catalog.json: brand and model names from Wikidata (public domain, CC0) and data/brands.txt (added by hand). No prices, no photos.
Run:  python scripts/catalog.py [--fetch | --more | --famous | --makers]     then  npm run assets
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

# Makers and labels by what they sell: file name, industries, products.
SELLS = {
  'wear': (['Q11828862', 'Q12684', 'Q5915560', 'Q161928', 'Q57262277', 'Q57264543', 'Q768186', 'Q63346664'],
           ['Q11460', 'Q22676', 'Q161928', 'Q645292', 'Q7580001', 'Q1065579', 'Q855691', 'Q217541', 'Q467505', 'Q5843', 'Q80151', 'Q1323314', 'Q5422874', 'Q96141153', 'Q83363', 'Q4388799', 'Q200814', 'Q178794', 'Q26965868', 'Q161439', 'Q2142903']),
  'home': ([], ['Q130693', 'Q32489', 'Q851782', 'Q49013', 'Q875696', 'Q1521410', 'Q1327701', 'Q192401', 'Q1922981', 'Q46335', 'Q81944', 'Q20459', 'Q170544', 'Q102626', 'Q165447', 'Q1054671', 'Q2604618', 'Q1138737', 'Q13422881', 'Q11642', 'Q768186', 'Q15783', 'Q457689', 'Q11442']),
  'sound': ([], ['Q570', 'Q34379', 'Q15190726', 'Q6607', 'Q26674', 'Q15328', 'Q192234']),
  'play': ([], ['Q11422', 'Q1335161', 'Q168658'])}
def fetch_more():
    ids = lambda qs: ' '.join('wd:' + q for q in qs)
    for name, (ind, prod) in SELLS.items():
        for prop, qs in (('P452', ind), ('P1056', prod)):
            if qs: ask(f'{name}_{prop}', f'SELECT ?i ?l ?n (GROUP_CONCAT(DISTINCT ?c; separator=" ") AS ?cs) (GROUP_CONCAT(DISTINCT ?k; separator=" ") AS ?ks) WHERE {{ VALUES ?c {{{ids(qs)}}} ?i wdt:{prop} ?c; rdfs:label ?l; wikibase:sitelinks ?n. {LANG} OPTIONAL{{?i wdt:P31 ?k}} }} GROUP BY ?i ?l ?n')
    things = {'instruments': ['Q29982117', 'Q19716577', 'Q78987'], 'machines': ['Q55990535', 'Q73343954', 'Q29876482', 'Q128493564', 'Q96676757', 'Q127604337'],
        'sewing': ['Q106153893'], 'perfumes': ['Q131746', 'Q15043636'], 'boardgames': ['Q131436'], 'comics': ['Q14406742'], 'manga': ['Q21198342'], 'makers2': ['Q55190325', 'Q117826820', 'Q126041825']}
    for name, qs in things.items():
        low = {'comics': 3, 'manga': 4, 'boardgames': 1}.get(name, 0)
        ask(name, f'SELECT ?i ?l ?n (MIN(YEAR(?d)) AS ?y) WHERE {{ VALUES ?c {{{ids(qs)}}} ?i wdt:P31 ?c; rdfs:label ?l; wikibase:sitelinks ?n. {LANG} FILTER(?n >= {low}) OPTIONAL{{?i wdt:P577|wdt:P571|wdt:P580 ?d}} }} GROUP BY ?i ?l ?n')

# Newer and rarer consoles; only games known in several languages, because most later titles were never sold on a disc.
PLATFORMS2 = ['PlayStation 3', 'PlayStation 4', 'Wii', 'Wii U', 'Nintendo 3DS', 'Nintendo Switch', 'Xbox', 'Xbox 360', 'PlayStation Vita', 'Master System', 'Game Gear', 'Neo Geo', 'Atari 2600', 'TurboGrafx-16', 'WonderSwan', 'Virtual Boy', 'Sega CD', '3DO Interactive Multiplayer', 'Atari Jaguar']
# Well-known works and names: file, kinds, and how many Wikipedia languages must know them.
FAMOUS = {'bands': (['Q215380', 'Q5741069', 'Q9212979', 'Q216337', 'Q641066'], 14), 'books': (['Q7725634', 'Q8261', 'Q277759', 'Q47461344'], 14), 'films': (['Q11424'], 45), 'anime': (['Q63952888', 'Q581714', 'Q117467246'], 10),
    'pokemon': (['Q3966183'], 0), 'magazines': (['Q41298'], 12), 'cars': (['Q786820', 'Q15081030'], 18), 'clubs': (['Q476028'], 55), 'franchise': (['Q196600', 'Q7058673'], 12), 'gpus': (['Q122967152'], 0)}
def fetch_famous():
    names = ' '.join(json.dumps(p) + t for p in PLATFORMS2 for t in ('@en', '@mul'))
    ask('games2', f'SELECT ?i ?l ?pl ?n (MIN(YEAR(?d)) AS ?y) WHERE {{ VALUES ?pl {{{names}}} ?p rdfs:label ?pl. ?i wdt:P400 ?p; wdt:P31 wd:Q7889; wikibase:sitelinks ?n; rdfs:label ?l. {LANG} FILTER(?n >= 4) OPTIONAL{{?i wdt:P577 ?d}} }} GROUP BY ?i ?l ?pl ?n')
    for name, (qs, low) in FAMOUS.items():
        ask(name, f'SELECT DISTINCT ?i ?l ?n WHERE {{ VALUES ?c {{{" ".join("wd:" + q for q in qs)}}} ?i wdt:P31 ?c; wikibase:sitelinks ?n. FILTER(?n >= {low}) ?i rdfs:label ?l. {LANG} }}')
    ask('albums', f'SELECT ?i ?l ?n (SAMPLE(?a) AS ?by) WHERE {{ ?i wdt:P31 wd:Q482994; wikibase:sitelinks ?n. FILTER(?n >= 12) ?i rdfs:label ?l. {LANG} OPTIONAL{{?i wdt:P175 ?p. ?p rdfs:label ?a. FILTER(LANG(?a) IN ("en","mul"))}} }} GROUP BY ?i ?l ?n')

if '--fetch' in sys.argv: fetch(); fetch_more(); fetch_famous()
elif '--famous' in sys.argv: fetch_famous(); sys.exit()
elif '--more' in sys.argv: fetch_more(); sys.exit()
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
lining bestseller zarina zelda eleventy brownie calypso horizon photon sputnik kometa bigshot peanut voyager isaac turntable playmaster parvo arirang redmi bambino megavision'''.split())
ONE_WORD_TOYS = {'furby', 'digivice', 'blythe', 'tamagotchi', 'bakugan', 'beyblade', 'transformers', 'zoids', 'sylvanian'}
LAUNCH = {'Game Boy': 1989, 'Game Boy Color': 1998, 'Game Boy Advance': 2001, 'Nintendo DS': 2004, 'Nintendo 64': 1996, 'Super Nintendo': 1990, 'NES': 1983, 'PlayStation': 1994,
  'PlayStation 2': 2000, 'PSP': 2004, 'GameCube': 2001, 'Sega Saturn': 1994, 'Dreamcast': 1998, 'Mega Drive': 1988}
PHONE = re.compile(r'^(NTT|KDDI|SoftBank|Vodafone|Micromax|QMobile|Lava|HTC|BLU|Huawei|Honor|itel|Tecno|Karbonn|Symphony|Xiaomi|Redmi|Poco|Vivo|Oppo|Realme|OnePlus|Meizu|ZTE|Nokia|Motorola|Moto|BlackBerry|Alcatel|Gionee|Intex|Infinix|Xolo|Spice|Wiko|BQ|Lenovo|Asus|Acer|Sony Ericsson|Sony Xperia|Xperia|iPhone|Palm|Siemens|Pantech|Google|Nexus|Pixel|Condor|Rekam|LG|Samsung (Galaxy|SGH|SCH|SPH|GT|Wave|Focus|Omnia|Star|Corby|Champ|E\d|D\d{3}|C\d{3}|X\d{3}|U\d{3})|Sharp (Aquos|SH|\d)|Apple iPhone)\b', re.I)

rows, names, dropped, hand = {}, set(), collections.Counter(), {}
CLASS = ['DIGICAMS', 'RETRO TECH', 'APPAREL', 'TOYS', 'BOOKS', 'HOME']
# Added by hand first. The 5th value marks an ordinary or very short word ("Guess", "Gap"): it only counts on a tag with little other text.
for line in open('data/brands.txt', encoding='utf8'):
    if line.startswith('#') or not line.strip(): continue
    cls, note, titles = (x.strip() for x in line.split('|'))
    for t in titles.split(','):
        top, t = t.strip().startswith('*'), t.strip().lstrip('*')
        key, w = canon(t), re.findall(r"[a-z0-9]+", t.lower().replace("'", ''))
        if key in hand or len(key) < 2: continue
        easy = len(key) < 5 or t.upper() in PLACES or common[''.join(w)] > 2 or ''.join(w) in ORDINARY or all(common[x] > 2 or x in ORDINARY for x in w)
        hand[key] = ['h-' + '-'.join(re.findall('[a-z0-9]+', unicodedata.normalize('NFD', t.lower()).encode('ascii', 'ignore').decode())), CLASS.index(cls), t, ('Highly s' + note[1:] if note[0] == 'S' else 'Highly sought-after ' + note.lower()) if top else note] + ([1] if easy else [])

# Printed on tags, boxes and buttons, so never a title or a band by themselves.
LABELS = set('''large medium small regular slim stretch original classic vintage new cotton power play stop pause volume open close menu start select reset battery warning stereo digital quartz
automatic water hot cold love peace usa japan size extra free best good star gold silver black white red blue green home world time life fire on off yes help war her him she the one two three
made wash dry iron bleach style fashion quality sport music game video camera live focus zoom flash super mini max pro plus happy smile angel baby girl boy man woman king queen summer winter
spring autumn day night heaven dream dreams magic lucky heart hello welcome thanks sale caution danger fragile exit push pull total number model type series special edition limited europe asia'''.split())
PHRASES = {'new york', 'merry christmas', 'one size fits all', 'greatest hits', 'the end', 'side a', 'side b', 'happy birthday', 'happy new year', 'i love you', 'rock and roll', 'the best of', 'live in concert', 'original soundtrack',
    'made in japan', 'made in usa', 'made in china', 'hand made', 'no smoking', 'do not disturb', 'keep out', 'the collection', 'los angeles', 'hong kong', 'las vegas', 'san francisco', 'new jersey', 'on sale', 'best before', 'first edition'}
def add(r, cls, note, year=None, famous=False):
    i, title = qid(r), re.sub(r'\s+', ' ', re.sub(r'\s*\((?!\d)[^)]*\)$', '', r['l'])).strip()
    brand = note.endswith(' brand') or cls == 2
    if brand: title = re.sub(r"(,? (Inc|Ltd|LLC|GmbH|AG|SA|S\.A|SpA|S\.p\.A|S\.r\.l|SRL|AB|A/S|BV|B\.V|NV|Co|Corp|Corporation|Company|Limited|Group|Holdings?|plc|KG|& Co|International|Oy|K\.K)\.?)+$", '', title, flags=re.I).strip(' ,&')
    mine = hand.get(canon(title))
    if mine:  # keep the hand-made text, take the Wikidata id and year
        if i not in rows and mine[0].startswith('h-') and mine[0] not in rows and cls == mine[1]:
            mine[0] = i; rows[i] = mine
            if year and cls == mine[1] and cls < 2: mine[3] = f'{note}, {year}'; del mine[4:]
        else: dropped['repeat'] += 1
        return
    key, words = canon(title), re.findall(r'[A-Z0-9]+', plain(title).replace("'", ''))
    digits, first = bool(re.search(r'\d', title)), title.split()[0].lower() if title else ''
    why = ('adult' if re.search(r'\b(sex|sexual|slut|hentai|erotic\w*|porn\w*|nude|rape|bitch|fuck\w*|bondage|bdsm|lolita|loli|shota|incest|breast\w*|boobs?|penis|vagina|orgasm|penthouse|hustler|mein kampf|dabiq|rumiyah|al.qaeda|turner diaries|der sturmer|protocols of the elders of zion)\b', title, re.I) else
        'word' if brand and title[:1].islower() and len(words) == 1 else
        'repeat' if i in rows or key in names else
        'form' if not ((3 if famous else 4) <= len(key) and len(title) <= 60 and 1 <= len(words) <= 6) or len(key) < len(re.sub(r'[\W_]', '', title)) * .8 or re.search(r'CnAM|/|list of|prototype', title, re.I) else
        'spec' if re.match(r'[\d.]+ ?(MP?|K|HD|mega\w*|x)\b', title, re.I) or re.fullmatch(r'[\d.,x]*\W*(digital|video|still|compact|mini|disposable|camera|camcorder|phone|zoom|\W|\d)+', title, re.I) else
        'series' if re.search(r'\bseries\b', title, re.I) or brand and re.search(r'\b(factory|fabriek|fabrik|association|museum|school|magazine|industry|industries|store|stores|shop|outlet|holding|manufacturing|trading|\w+\.(com|ru|nl|de|org|pl))\b', title, re.I) else
        # One word: a brand such as "Kenzo". Several: "Golden Sun" could be printed anywhere, so names without a number must be long.
        'label' if famous and (title.lower() in PHRASES or all(w.lower() in LABELS or w in PLACES for w in words) or len(key) < 3) else
        'word' if not famous and not digits and len(words) == 1 and (len(key) < 5 or common[title.lower()] or common[''.join(words).lower()] or title.upper() in PLACES or title.lower() in ORDINARY or cls == 3 and not brand and title.lower() not in ONE_WORD_TOYS or note == 'Perfume') else
        'phrase' if not famous and not digits and cls != 1 and len(words) > 1 and len(key) < (8 if cls in (0, 2, 4) else 11) else
        'plain' if not famous and not digits and cls != 4 and len(words) > 1 and all(common[w.lower()] > 2 or w in PLACES for w in words) else
        'number' if digits and not re.search('[A-Z]{2}', plain(title)) else '')
    easy = famous and (len(words) == 1 or len(key) < 12 or all(common[w.lower()] > 2 for w in words))
    if why: dropped[why] += 1; return
    names.add(key); rows[i] = [i, cls, title, note + (f', {year}' if year and 1850 < int(year) <= 2026 else '')] + ([1] if easy else [])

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

def sells(name, cls, note):
    for r in load(name):
        k = set(re.findall(r'Q\d+', r['ks']))
        if not k & NOT_BRANDS: add(r, cls, 'Designer fashion label' if cls == 2 and k & {'Q1941779', 'Q135409642', 'Q2519376', 'Q124622881'} else note)
        else: dropped['not a brand'] += 1
# People, factories, shops, web pages, trades and associations.
NOT_BRANDS = set('Q5 Q3651087 Q83405 Q213441 Q35127 Q4382945 Q42855995 Q1144447 Q2178147 Q268592 Q28640 Q12737077 Q2207288 Q163740 Q212930 Q3390477 Q200764 Q7397 Q1058914 Q47519813 Q20708021 Q106611381 Q131591194 Q47507911 Q8187769 Q46398483 Q20136634 Q1408259 Q55097243 Q126393583 Q210167 Q1137109 Q2549179 Q216107 Q18127 Q484847'.split())
sells('wear_P452', 2, 'Clothing or shoe brand'); sells('wear_P1056', 2, 'Clothing or shoe brand')
sells('sound_P1056', 1, 'Audio, camera or music brand'); sells('play_P1056', 3, 'Toy brand'); sells('home_P1056', 5, 'Home, tool or sports brand')
for r in load('makers2'): add(r, 1, 'Instrument, toy or bicycle brand')
for r in load('instruments'): add(r, 1, 'Music gear', r.get('y'))
for r in load('machines'): add(r, 1, 'Computer or office machine', r.get('y'))
for r in load('sewing'): add(r, 5, 'Sewing machine', r.get('y'))
# No year here: a title from 1989 may be a copy printed last year.
for r in load('perfumes'): add(r, 5, 'Perfume')
for r in load('boardgames'): add(r, 4, 'Board game')
for r in load('manga'): add(r, 4, 'Manga')
for r in load('comics'): add(r, 4, 'Comic book')
for m in hand.values(): rows.setdefault(m[0], m)
G2 = {}
for r in load('games2'):
    g = G2.setdefault(qid(r), [r, set(), []]); g[1].add(r['pl']); g[2] += [int(r['y'])] if r.get('y') else []
for r, ps, ys in G2.values():
    p = sorted(ps, key=PLATFORMS2.index); p = [x.replace(' Interactive Multiplayer', '') for x in p]
    add(r, 4, 'Game for ' + (p[0] if len(p) == 1 else f'{p[0]} and {p[1]}' if len(p) == 2 else f'{p[0]} and {len(p) - 1} more'), min(ys) if ys else None)
# Best known first, so "Queen" is the band and not a film. No years: a 1975 album may be a CD from 2010.
for name, cls, note in (('bands', 4, 'Band: shirt, record or CD'), ('franchise', 3, 'Film, game or toy series'), ('anime', 3, 'Cartoon or anime: toy, shirt or disc'), ('cars', 5, 'Car or motorcycle brand: shirt, sign or model'),
    ('magazines', 4, 'Magazine'), ('gpus', 1, 'Computer part'), ('clubs', 2, 'Football club: jersey or scarf'), ('films', 4, 'Film: DVD, VHS, poster or shirt'), ('books', 4, 'Book')):
    for r in sorted(load(name), key=lambda r: -int(r['n'])): add(r, cls, note, famous=True)
for r in sorted(load('albums'), key=lambda r: -int(r['n'])): add(r, 4, 'Album by ' + r['by'] if r.get('by') and len(r['by']) < 40 else 'Album', famous=True)

# Core items keep their own entry, with a price.
out = sorted(rows.values(), key=lambda r: (r[1], r[2].lower()))
json.dump(out, open('src/data/catalog.json', 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'items', collections.Counter(CLASS[r[1]] for r in out), 'left out', dict(dropped), os.path.getsize('src/data/catalog.json') // 1024, 'KB')
