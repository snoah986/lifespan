"""Packs the free MakeHuman body (CC0) into src/render/people/body.json. Needs numpy.

    python3 -I tools/people/pack.py <folder holding 3dobjs/, targets/ and rigs/ of the MPFB2 data>

Only what the game draws goes in: head, neck, forearms, hands and lower legs as skin, and the shells clothes are cut from.
The skin of the body underneath the clothes is left out on purpose. Everything is little-endian, gzipped, base64.
"""
import base64, gzip, json, os, sys
import numpy as np

SRC = os.path.join(sys.argv[1], '')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/render/people/body.json')
V, T, F, g = [], [], {}, None
for line in open(SRC + '3dobjs/base.obj'):
    s = line.split()
    if not s: continue
    if s[0] == 'v': V.append([float(x) for x in s[1:4]])
    elif s[0] == 'vt': T.append([float(x) for x in s[1:3]])
    elif s[0] == 'g': g = s[1]
    elif s[0] == 'f': F.setdefault(g, []).append([tuple(int(y) - 1 for y in x.split('/')[:2]) for x in s[1:]])
V = np.array(V); T = np.array(T)
tris = lambda g: np.array([[f[0], f[i], f[i + 1]] for f in F[g] for i in range(1, len(f) - 1)])

weights = json.load(open(SRC + 'rigs/standard/weights.game_engine.json'))['weights']
rig = json.load(open(SRC + 'rigs/standard/rig.game_engine.json'))
# Fingers move as one: nobody plays the piano on the pavement.
BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head'] + [b + s for s in ('_l', '_r') for b in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'fingers', 'curl', 'thigh', 'calf', 'foot')]
PARENT = {'pelvis': None, 'spine_01': 'pelvis', 'spine_02': 'spine_01', 'spine_03': 'spine_02', 'neck_01': 'spine_03', 'head': 'neck_01'}
for s in ('_l', '_r'): PARENT.update({'clavicle' + s: 'spine_03', 'upperarm' + s: 'clavicle' + s, 'lowerarm' + s: 'upperarm' + s, 'hand' + s: 'lowerarm' + s, 'fingers' + s: 'hand' + s, 'curl' + s: 'fingers' + s, 'thigh' + s: 'pelvis', 'calf' + s: 'thigh' + s, 'foot' + s: 'calf' + s})
def home(b):
    n, s = b[:-2], b[-2:]
    if b == 'Root': return 'pelvis'
    if n == 'ball': return 'foot' + s
    if n.startswith('thumb'): return 'hand' + s
    if n.split('_')[0] in ('index', 'middle', 'ring', 'pinky'): return ('fingers' if n.endswith('01') else 'curl') + s
    return b
W = np.zeros((len(V), len(BONES)))
for b, l in weights.items():
    for i, w in l: W[i, BONES.index(home(b))] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
AT = {'fingers': 'middle_01', 'curl': 'middle_02'}
cubes = {g: np.unique([v for f in F[g] for v, _ in f]) for g in F if g.startswith('joint')}
def joint(P, b):
    if b[:-2] in AT: b = AT[b[:-2]] + b[-2:]
    return P[cubes[rig[b]['head']['cube_name']]].mean(0)

is_ = lambda *n: W[:, [BONES.index(b) for b in n]].sum(1)
head = is_('head', 'neck_01'); neckY = joint(V, 'neck_01')[1]; hip = joint(V, 'thigh_l')[1]
arm = is_(*[b + s for s in ('_l', '_r') for b in ('lowerarm', 'hand', 'fingers', 'curl')])
upper = is_('upperarm_l', 'upperarm_r')
leg = is_(*[b + s for s in ('_l', '_r') for b in ('calf',)]); foot = is_('foot_l', 'foot_r'); knee = joint(V, 'calf_l')[1]
B = tris('body'); vi = B[:, :, 0]
bust = (head[vi].min(1) > .02) | ((V[vi][:, :, 1].min(1) > neckY - 1.0) & (np.abs(V[vi][:, :, 0]).max(1) < 1.5) & (upper[vi].max(1) < .2))
arms = (arm[vi].max(1) > .5) | ((upper[vi].max(1) > .5) & (V[vi][:, :, 1].min(1) < 4.35))
legs = (V[vi][:, :, 1].max(1) < knee + 1.0) & (foot[vi].min(1) < .7)
parts = {'bust': vi[bust & ~arms], 'arms': vi[arms], 'legs': vi[legs & ~arms & ~bust], 'suit': tris('helper-tights')[:, :, 0], 'skirt': tris('helper-skirt')[:, :, 0],
         'eyes': np.concatenate([tris('helper-l-eye'), tris('helper-r-eye')])[:, :, 0], 'lashes': np.concatenate([tris(f'helper-{s}-eyelashes-{k}') for s in 'lr' for k in '12'])[:, :, 0]}
keep = np.unique(np.concatenate([p.ravel() for p in parts.values()])); new = -np.ones(len(V), int); new[keep] = np.arange(len(keep)); nJ = len(BONES)
squash = lambda P: np.concatenate([P[keep], np.array([joint(P, b) for b in BONES])])

def target(names):
    o = np.zeros_like(V)
    for n in names:
        for l in gzip.open(SRC + 'targets/' + n + '.target.gz', 'rt'):
            s = l.split()
            if len(s) == 4 and s[0][0] != '#': o[int(s[0])] += [float(x) for x in s[1:]]
    return squash(o)
names = {}
AGES = ('baby', 'child', 'young', 'old')
for sx in ('female', 'male'):
    for a in AGES:
        for r in ('caucasian', 'african', 'asian'): names[f'{r}-{sx}-{a}'] = [f'macrodetails/{r}-{sx}-{a}']
        for w in ('min', 'average', 'max') if a != 'baby' else ('average',):
            names[f'{sx}-{a}-{w}'] = [f'macrodetails/universal-{sx}-{a}-averagemuscle-{w}weight']
        if a in ('young', 'old'): names[f'{sx}-{a}-strong'] = [f'macrodetails/universal-{sx}-{a}-maxmuscle-averageweight']
        if a != 'baby':
            for h in ('min', 'max'): names[f'{sx}-{a}-{h}height'] = [f'macrodetails/height/{sx}-{a}-averagemuscle-averageweight-{h}height']
        if a == 'young': names[f'{sx}-ideal'] = [f'macrodetails/proportions/{sx}-{a}-averagemuscle-averageweight-idealproportions']
both = lambda d, n: [f'{d}/l-{n}', f'{d}/r-{n}']
FACE = {
    'oval': ['head/head-oval'], 'round': ['head/head-round'], 'square': ['head/head-square'], 'long': ['head/head-rectangular'], 'heart': ['head/head-invertedtriangular'],
    'fat': ['head/head-fat-incr'], 'gaunt': ['head/head-fat-decr'], 'lined': ['head/head-age-incr'], 'wide': ['head/head-scale-horiz-incr'], 'narrow': ['head/head-scale-horiz-decr'], 'tall': ['head/head-scale-vert-incr'], 'small': ['head/head-scale-vert-decr'],
    'nose-big': ['nose/nose-scale-horiz-incr', 'nose/nose-volume-incr'], 'nose-small': ['nose/nose-scale-horiz-decr', 'nose/nose-volume-decr'], 'nose-long': ['nose/nose-scale-vert-incr'], 'nose-short': ['nose/nose-scale-vert-decr'], 'nose-hump': ['nose/nose-hump-incr'], 'nose-dip': ['nose/nose-curve-concave'], 'nose-up': ['nose/nose-point-up'], 'nose-down': ['nose/nose-point-down'], 'nose-out': ['nose/nose-scale-depth-incr'], 'nose-flat': ['nose/nose-scale-depth-decr'], 'nostrils': ['nose/nose-nostrils-width-incr'],
    'chin-pointed': ['chin/chin-width-decr'], 'chin-square': ['chin/chin-width-incr', 'chin/chin-bones-incr'], 'chin-out': ['chin/chin-prominent-incr'], 'chin-in': ['chin/chin-prominent-decr'], 'chin-long': ['chin/chin-height-incr'], 'chin-short': ['chin/chin-height-decr'], 'cleft': ['chin/chin-cleft-incr'], 'jaw-drop': ['chin/chin-jaw-drop-incr'], 'double': ['neck/neck-double-incr'],
    'mouth-wide': ['mouth/mouth-scale-horiz-incr'], 'mouth-narrow': ['mouth/mouth-scale-horiz-decr'], 'lips-full': ['mouth/mouth-upperlip-volume-incr', 'mouth/mouth-lowerlip-volume-incr', 'mouth/mouth-lowerlip-height-incr'], 'lips-thin': ['mouth/mouth-upperlip-height-decr', 'mouth/mouth-lowerlip-height-decr'], 'smile': ['mouth/mouth-angles-up'], 'frown': ['mouth/mouth-angles-down'], 'bow': ['mouth/mouth-cupidsbow-incr'],
    'laugh-lines': ['mouth/mouth-laugh-lines-in'],
    'bones-high': both('cheek', 'cheek-bones-incr'), 'bones-low': both('cheek', 'cheek-bones-decr'), 'cheeks-full': both('cheek', 'cheek-volume-incr'), 'cheeks-hollow': both('cheek', 'cheek-inner-decr'),
    'eyes-big': both('eyes', 'eye-scale-incr'), 'eyes-small': both('eyes', 'eye-scale-decr'), 'eyes-round': both('eyes', 'eye-height2-incr'), 'eyes-narrow': both('eyes', 'eye-height2-decr'), 'eyes-up': both('eyes', 'eye-corner1-up'), 'eyes-down': both('eyes', 'eye-corner1-down'), 'eyes-apart': both('eyes', 'eye-trans-out'), 'eyes-close': both('eyes', 'eye-trans-in'), 'eyes-hooded': both('eyes', 'eye-eyefold-down'), 'eyes-fold': both('eyes', 'eye-epicanthus-in'), 'bags': both('eyes', 'eye-bag-incr'),
    'brow-heavy': ['forehead/forehead-nubian-decr', 'eyebrows/eyebrows-trans-forward'], 'brow-up': ['eyebrows/eyebrows-trans-up'], 'brow-down': ['eyebrows/eyebrows-trans-down'], 'brow-soft': ['eyebrows/eyebrows-angle-up'], 'forehead-high': ['forehead/forehead-scale-vert-incr'], 'temples': ['forehead/forehead-temple-decr'],
    'ears-big': both('ears', 'ear-scale-incr'), 'ears-out': both('ears', 'ear-wing-incr'),
    'neck-thick': ['neck/neck-scale-horiz-incr', 'neck/neck-scale-depth-incr'], 'neck-thin': ['neck/neck-scale-horiz-decr', 'neck/neck-scale-depth-decr'], 'neck-long': ['neck/neck-scale-vert-incr'],
    'belly': ['stomach/stomach-pregnant-incr'], 'shoulders-narrow': ['torso/measure-shoulder-dist-decr'], 'shoulders-wide': ['torso/measure-shoulder-dist-incr'],
}
U = 'expression/units/caucasian/'
FACE.update({'grin': [U + 'mouth-corner-puller'], 'open': [U + 'mouth-open'], 'blink': [U + 'eye-left-closure', U + 'eye-right-closure'], 'brows-lift': [U + 'eyebrows-left-inner-up', U + 'eyebrows-right-inner-up'], 'brows-knit': [U + 'eyebrows-left-down', U + 'eyebrows-right-down'], 'squint': [U + 'eye-left-slit', U + 'eye-right-slit']})
names.update(FACE)

# How much of a lip each point is, read off the free mask.
from PIL import Image
lip = np.zeros(len(V)); cnt = np.zeros(len(V)); im = np.asarray(Image.open(SRC + 'textures/mpfb_lips.jpg').convert('L')).astype(float) / 255; S = im.shape[0]
for t in B:
    for v, u in t: lip[v] += im[min(S - 1, int((1 - T[u][1]) * S)), min(S - 1, int(T[u][0] * S))]; cnt[v] += 1
lip /= np.maximum(cnt, 1)

UNIT = 2000
blob = bytearray(); table = {}
def put(name, a, kind):
    a = np.asarray(a).astype(kind)
    while len(blob) % 4: blob.append(0)
    table[name] = [len(blob), int(a.size), kind]; blob.extend(a.tobytes())
put('rest', np.round(squash(V) * UNIT).ravel(), '<i2')
top = np.argsort(-W[keep], 1)[:, :4]; tw = np.take_along_axis(W[keep], top, 1); tw /= tw.sum(1, keepdims=True); q = np.round(tw * 255).astype(int); q[:, 0] += 255 - q.sum(1)
put('bone', top.ravel(), 'u1'); put('weight', q.ravel(), 'u1'); put('lip', np.round(lip[keep] * 255), 'u1')
for n, p in parts.items(): put(n, new[p].ravel(), '<u2')
order = []; N = len(keep) + nJ
for n, l in names.items():
    d = np.round(target(l) * UNIT).astype(int); hit = np.where(np.abs(d).max(1) > 0)[0]
    order.append(n); put('m:' + n, hit, '<u2'); put('d:' + n, d[hit].T.ravel(), '<i2')
raw = gzip.compress(bytes(blob), 9, mtime=0)
json.dump({'credit': 'MakeHuman / MPFB2 body, CC0 1.0', 'unit': UNIT, 'points': len(keep), 'bones': BONES, 'parents': [BONES.index(PARENT[b]) if PARENT[b] else -1 for b in BONES], 'shapes': order, 'table': table, 'data': base64.b64encode(raw).decode()}, open(OUT, 'w'), separators=(',', ':'))
print(len(keep), 'points', {k: len(v) for k, v in parts.items()}, len(order), 'shapes', round(len(blob) / 1e6, 1), 'MB raw', round(os.path.getsize(OUT) / 1e6, 2), 'MB packed')
P = V; f = is_('head') > .9
print('head box', V[keep][is_('head')[keep] > .9].min(0), V[keep][is_('head')[keep] > .9].max(0), 'lip', V[lip > .5].min(0), V[lip > .5].max(0)); fr = (np.abs(V[:13380, 0]) < .02) & (V[:13380, 1] > 6) & (V[:13380, 2] > .8); o = V[:13380][fr]; print(o[np.argsort(-o[:, 1])][::3].round(2).tolist())
for b in BONES: print(b, joint(V, b).round(2).tolist(), end=' ')
