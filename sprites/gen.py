# Génère sprites/ren-dance-<famille>.svg à partir des images de ren-idle.svg et ren-dance.svg (dessin de Luc).
import sys
from parse import frames, png
I = frames('/home/lucho/ZAZA/sprites/ren-idle.svg'); D = frames('/home/lucho/ZAZA/sprites/ren-dance.svg')
B, SKIN, RED, MOUTH = '#1a1c2c', '#ffe2cc', '#b2465a', '#8a3c1c'

def anchor(g):  # pointe de l'antenne : repère de la tête
    top = min(y for _, y in g); return min(x for x, y in g if y == top), top
def shift(g, dx=0, dy=0):
    return {(x + dx, y + dy): c for (x, y), c in g.items() if 0 <= x + dx < 26 and 0 <= y + dy < 28}
def nod(g, k=1, dx=0, cut=16):
    """Tête (lignes au-dessus de cut, relatives à l'antenne) décalée de k vers le bas, par-dessus le corps."""
    ax, ay = anchor(g)
    out = {p: c for p, c in g.items() if p[1] >= ay + cut}
    out.update({(x + dx, y + k): c for (x, y), c in g.items() if y < ay + cut and 0 <= x + dx < 26})
    return out
def eyes(g, src):
    """Remplace les yeux de g par ceux de src (zone relative à l'antenne)."""
    (ax, ay), (sx, sy) = anchor(g), anchor(src)
    out = dict(g)
    for ry in range(9, 12):
        for rx in range(-7, 5):
            c = src.get((sx + rx, sy + ry))
            if c: out[(ax + rx, ay + ry)] = c
    return out
def put(g, pixels, rel=True):
    ax, ay = anchor(g) if rel else (0, 0)
    out = dict(g)
    for (x, y), c in pixels.items():
        if 0 <= ax + x < 26 and 0 <= ay + y < 28: out[(ax + x, ay + y)] = c
    return out
def art(rows, palette, ox, oy):
    """Petit dessin en texte -> pixels relatifs (ox, oy = position du coin haut-gauche)."""
    return {(ox + x, oy + y): palette[ch] for y, row in enumerate(rows) for x, ch in enumerate(row) if ch in palette}

HAPPY, OPEN, SHUT = D[3], I[0], I[7]

# ---------- Accessoires, coordonnées relatives à l'antenne (x 14, y 0 au repos) ----------
SUNGLASSES = art(['bbbbb..bbbbb', '.kkkb..bkkkb'.replace('k', 'g'), '.bgw.bb.bgw.'.replace('w', 'w')][:2] + ['..bb....bb..'],
                 {'b': B, 'g': '#2b2d42', 'w': '#f4f4f8'}, -7, 9)
SUNGLASSES = art(['bbbbbbbbbbbb', '.bgwgbbgwgb.', '.bbbb..bbbb.'], {'b': B, 'g': '#2b2d42', 'w': '#6c6f93'}, -6, 9)
def chain(glint): return art(['g.....g', '.g...g.', '..gGg..'], {'g': '#ffd166', 'G': '#ffffff' if glint else '#ffd166'}, -4, 17)
BAND = '#6c6f93'
PHONES = {**art(['..bbbbbbbb..', 'bb........bb'], {'b': BAND}, -7, 2),
          **{(-8, 4): BAND, (5, 4): BAND}, **{(x, y): BAND for y in (5, 6, 7) for x in (-9, 6)},
          **art(['bb', 'pp', 'pp', 'bb'], {'b': B, 'p': '#ff94a8'}, -10, 8), **art(['bb', 'pp', 'pp', 'bb'], {'b': B, 'p': '#ff94a8'}, 5, 8)}
OPEN_MOUTH = art(['mm'], {'m': MOUTH}, -2, 12)
def sticks(g, color):
    """Bâtons lumineux tenus dans les mains (pixels de peau hors du visage, sur les côtés)."""
    hands = [(x, y) for (x, y), c in g.items() if c == SKIN and (x < 5 or x > 20)]
    out = dict(g)
    for side in (min, max):
        if not hands: break
        hx = side(x for x, _ in hands); hy = min(y for x, y in hands if x == hx)
        for k in range(1, 4): out[(hx, hy - k)] = color
        out[(hx, hy - 4)] = '#ffffff'
    return out

# ---------- Les danses : (images, durée du cycle, décor animé) ----------
def techno():
    """Techno ~130 BPM, 8 temps : headbang, poing levé, shuffle des jambes, puis les deux bras en l'air.
    Visière LED qui balaie en continu. 2 images par temps."""
    SLEEVE, HAIR = '#6c6f93', '#f4f4f8'
    def visor(p, flash=False):
        px = {(x, 9): B for x in range(-6, 6)} | {(x, 11): B for x in range(-6, 6)}
        px |= {(x, 10): ('#3ce0c8' if flash else '#123a36') for x in range(-6, 6)}
        if not flash:
            for d, c in ((-1, '#1e8f80'), (1, '#1e8f80'), (0, '#3ce0c8')):
                if -6 <= p + d < 6: px[(p + d, 10)] = c
        return px
    # Bras levé (côté droit de l'image) : sort de derrière les cheveux, manche lavande comme au repos, poing serré.
    ARM = art(['.bbb.',    # y 6
               'bcccb',    # poing
               'bcccb',
               '.bjb.',    # pouce / poignet (ombre de peau)
               '.bgb.',    # manche
               '.bgb.', '.bgb.', '.bgb.', '.bgb.',
               'bgb..',    # le coude rentre vers l'épaule, derrière les cheveux
               'bb...'], {'b': B, 'c': SKIN, 'j': '#f2b8a0', 'g': SLEEVE}, 6, 6)
    def raise_arm(g, left=False):
        ax, ay = anchor(g)
        out = dict(g)
        x0 = ax - 7 if left else ax + 4          # bras au repos (x 7 ou 18) : laissé aux cheveux
        for y in range(ay + 17, ay + 21): out[(x0, y)] = HAIR
        arm = {((-1 - x) if left else x, y): c for (x, y), c in ARM.items()}  # miroir autour du centre (x 12,5)
        return put(out, arm)
    scan = [-5, -3, -1, 1, 3, 5, 3, 1, -1, -3] * 4
    f = []
    for i in range(32):                          # 16 temps, 2 images par temps
        beat, half = divmod(i, 2)
        flash = beat in (6, 7, 15) and half == 0
        g = put(I[0], visor(scan[i], flash))
        if beat in (0, 1):                       # headbang, sur le temps
            if half == 0: g = nod(g, 1)
        elif beat in (2, 3):                     # poing levé sur le temps
            if half == 0: g = raise_arm(g)
        elif beat in (4, 5):                     # shuffle gauche / droite
            if half == 0: g = shift(lift_leg(g, beat == 4), -1 if beat == 4 else 1)
        elif beat in (6, 7):                     # les deux bras en l'air, la tête cogne
            g = raise_arm(raise_arm(g), left=True)
            if half == 0: g = nod(g, 1)
        elif beat in (8, 9):                     # DJ : main sur le casque, il écoute le mix et hoche la tête
            g = arm(g, 7, 10)
            if half == 0: g = nod(g, 1)
        elif beat in (10, 11):                   # il pointe la foule à droite puis à gauche, le bras remonte
            g = arm(g, 11, 14 if half == 0 else 11, left=beat == 11)
        elif beat in (12, 13):                   # running man : un genou monte, le bras opposé part devant
            if half == 0: g = arm(lift_leg(g, beat == 12, up=2), 10, 15, left=beat != 12)
            else: g = squat(g)
        else:                                    # le drop : il se ramasse... puis explose, bras au ciel
            if beat == 14: g = squat(arm(arm(g, 9, 20), 9, 20, left=True), 2 if half else 1)
            else: g = raise_arm(raise_arm(g), left=True) if half == 0 else squat(raise_arm(raise_arm(g), left=True))
        f.append(g)
    return f, 60 / 130 * 16, LASERS()

# ---------- Bras, chapeaux et objets, pour les danses suivantes ----------
SLEEVE, HAIR_C = '#6c6f93', '#f4f4f8'
def line(x0, y0, x1, y1):
    pts, n = [], max(abs(x1 - x0), abs(y1 - y0), 1)
    for k in range(n + 1):
        pts.append((round(x0 + (x1 - x0) * k / n), round(y0 + (y1 - y0) * k / n)))
    return list(dict.fromkeys(pts))
def arm(g, hx, hy, left=False, item=None):
    """Bras qui sort de derrière les cheveux (épaule en (7, 16), repère de l'antenne) jusqu'à la main en (hx, hy).
    Coordonnées pour le côté droit de l'image ; left : miroir. item : objet tenu ('horns', 'maraca', 'baton', 'snap')."""
    ax, ay = anchor(g)
    out = dict(g)
    x_rest = ax - 7 if left else ax + 4                     # le bras au repos disparaît derrière les cheveux
    for y in range(ay + 17, ay + 21): out[(x_rest, y)] = HAIR_C
    m = (lambda x: -1 - x) if left else (lambda x: x)       # miroir autour du centre (x 12,5)
    px = {}
    for x, y in line(7, 16, hx, hy)[:-1]: px[(x, y)] = SLEEVE
    for dx in ((0, 1, 2) if item == 'horns' else (0, 1)):
        for dy in (-1, 0): px[(hx + dx, hy + dy)] = SKIN    # main 2 × 2 (3 de large pour les cornes)
    if item == 'horns':   px.update({(hx, hy - 2): SKIN, (hx, hy - 3): SKIN, (hx + 2, hy - 2): SKIN, (hx + 2, hy - 3): SKIN})  # index + auriculaire
    if item == 'maraca':  px.update({(hx, hy - 2): '#8a3c1c', (hx, hy - 3): '#ff5c7a', (hx + 1, hy - 3): '#ffd166', (hx, hy - 4): '#ff5c7a', (hx + 1, hy - 4): '#ff5c7a'})
    if item == 'baton':   px.update({(hx + 2, hy - 2): '#ffffff', (hx + 3, hy - 3): '#ffffff', (hx + 1, hy - 2): '#e6e6f2'})
    if item == 'stick':   px.update({(hx, hy - k): '#3ce0c8' for k in (2, 3, 4)} | {(hx, hy - 5): '#ffffff'})
    if item == 'heart':   px.update({(hx, hy - 4): '#ff5c7a', (hx + 2, hy - 4): '#ff5c7a', (hx, hy - 3): '#ff5c7a', (hx + 1, hy - 3): '#ff5c7a', (hx + 2, hy - 3): '#ff5c7a', (hx + 1, hy - 2): '#ff5c7a'})
    if item == 'mug':     px.update({(hx - 1, hy - 2): '#e6e6f2', (hx, hy - 2): '#e6e6f2', (hx - 1, hy - 3): '#d64545', (hx, hy - 3): '#d64545', (hx - 1, hy - 5): '#c3c6e6', (hx, hy - 6): '#c3c6e6'})
    if item == 'jazzhand': px.update({(hx, hy - 2): SKIN, (hx + 2, hy - 2): SKIN, (hx + 1, hy - 3): SKIN, (hx + 2, hy): SKIN})
    if item == 'snap':    px.update({(hx - 1, hy - 3): '#ffd166', (hx + 2, hy - 3): '#ffd166', (hx, hy - 4): '#ffd166', (hx + 1, hy - 4): '#ffd166'})
    # contour sombre là où le bras touche le fond (pas sur les cheveux ni le corps)
    body = {(x - ax, y - ay) for (x, y) in g}
    edge = {}
    for (x, y) in px:
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if (nx, ny) not in px and (m(nx), ny) not in body: edge[(nx, ny)] = B
    pix = {**edge, **px}
    return put(out, {(m(x), y): c for (x, y), c in pix.items()})
def hat(rows, palette, ox):
    return art(rows, palette, ox, 0)
RASTA = hat(['.....bbbbbb.....', '....brrrrrrb....', '..bbrrrrrrrrbb..', '.byyyyyyyyyyyyb.', 'bggggggggggggggb', 'bggggggggggggggb'],
            {'b': B, 'r': '#d64545', 'y': '#ffd166', 'g': '#3c9a5f'}, -9)
FEDORA = hat(['......bbbbbb......', '.....bddddddb.....', '....bddddddddb....', '....brrrrrrrrb....', 'bddddddddddddddddb', '.bbbbbbbbbbbbbbbb.'],
             {'b': B, 'd': '#2b2d42', 'r': '#b2465a'}, -10)
FLOWER = art(['.r.', 'ryr', '.r.'], {'r': '#ff5c7a', 'y': '#ffd166'}, 4, 3)
BOWTIE = art(['r.r', 'rRr', 'r.r'], {'r': '#d64545', 'R': '#8a2c2c'}, -2, 16)

# ---------- Mouvements communs ----------
def squat(g, k=1):      return nod(g, k, cut=21)          # genoux pliés : tout le haut descend
def lean(g, dx):        return nod(g, 0, dx, cut=21)      # buste penché, pieds au sol
def mirror(g):          return {(25 - x, y): c for (x, y), c in g.items() if 0 <= 25 - x < 26}
def lift_leg(g, left, up=2):
    ax, ay = anchor(g)
    xs = range(ax - 5, ax - 2) if left else range(ax, ax + 3)
    leg = {(x, y): c for (x, y), c in g.items() if x in xs and y >= ay + 21}
    out = {p: c for p, c in g.items() if p not in leg}
    out.update({(x + (-1 if left else 1), y - up): c for (x, y), c in leg.items()})
    return out
def wink(g):
    """Œil gauche ouvert (joyeux), œil droit fermé."""
    ax, ay = anchor(g); out = eyes(g, HAPPY)
    shut = eyes(g, SHUT)
    for (x, y), c in shut.items():
        if x >= ax and ay + 9 <= y <= ay + 11: out[(x, y)] = c
    return out
def beats(*frames_per_beat):
    return [f for pair in frames_per_beat for f in pair]

GUITAR = {**art(['.bbb..', 'brrrb.', 'brkrrb', 'brrrrb', '.bbbb.'], {'b': B, 'r': '#d64545', 'k': B}, -5, 17),
          **{(x, y): '#c8a070' for x, y in line(0, 19, 8, 13)}, (9, 12): '#5a3c28', (9, 11): '#5a3c28'}
def guitar(g, strum_y, fret=(8, 13), neck_up=False):
    gt = GUITAR if not neck_up else {**art(['.bbb..', 'brrrb.', 'brkrrb', 'brrrrb', '.bbbb.'], {'b': B, 'r': '#d64545', 'k': B}, -5, 17),
                                      **{(x, y): '#c8a070' for x, y in line(0, 18, 6, 9)}, (7, 8): '#5a3c28', (7, 7): '#5a3c28'}
    g = put(g, gt)
    g = arm(g, *fret)                                       # main sur le manche
    return arm(g, 1, strum_y, left=True)                    # main qui gratte, devant la caisse

# ---------- Les danses : 2 images par temps, 4 temps, un mouvement différent à chaque temps ----------
def rap():
    """Boom bap : hoche la tête en penchant le buste, gestes de la main vers le public, chaîne qui brille."""
    base = put(eyes(I[0], OPEN), SUNGLASSES)
    c = lambda g, glint=False: put(g, chain(glint))
    f = beats((c(nod(lean(base, -1), 1)), c(lean(base, -1))),
              (c(nod(lean(base, 1), 1)), c(lean(base, 1), True)),
              (arm(c(nod(base, 1)), 10, 15), arm(c(base), 10, 13)),                     # la main ponctue le flow
              (arm(c(nod(squat(base), 1)), 10, 15, left=True), c(base, True)))
    return f, 2.0, NOTES('#ffd166', '$')
def electro():
    """Rave : sauts, bâtons lumineux en l'air, les deux bras qui montent sur le temps fort."""
    col = ['#3ce0c8', '#ff5ca8', '#ffd166', '#3ce0c8', '#ff5ca8', '#ffd166', '#3ce0c8', '#ff5ca8']
    st = lambda g, i: sticks(g, col[i])
    both = lambda g, y: arm(arm(g, 9, y, item='stick'), 9, y, left=True, item='stick')
    base = eyes(I[0], HAPPY)
    f = beats((st(D[3], 0), st(shift(D[1], 0, -1), 1)),
              (st(squat(D[3]), 2), st(shift(D[1], 0, -1), 3)),
              (both(base, 7), both(squat(base), 11)),                                     # bras au ciel
              (arm(lean(base, -1), 10, 7, item='stick'), arm(lean(base, 1), 10, 7, left=True, item='stick')))
    return f, 60 / 128 * 4, SPARKS()
def rock():
    """Air guitar : gratte sur chaque temps, headbang, manche levé vers le ciel, coup de pied."""
    a = put(eyes(I[0], SHUT), OPEN_MOUTH); b = eyes(I[0], SHUT)
    f = beats((guitar(nod(b, 1, -1), 20), guitar(b, 17)),
              (guitar(nod(b, 1, 1), 20), guitar(a, 17)),
              (guitar(a, 20, fret=(7, 9), neck_up=True), guitar(a, 17, fret=(7, 9), neck_up=True)),   # manche au ciel, il crie
              (guitar(lift_leg(b, False), 20), guitar(b, 17)))
    return f, 60 / 140 * 4, BOLT()
def pop():
    """Chorégraphie pop : pas de côté, bras qui saluent, clin d'œil et main vers le public, cœurs."""
    hap = eyes(I[0], HAPPY)
    f = beats((shift(D[0], -1), D[1]),
              (shift(D[2], 1), D[3]),
              (arm(arm(hap, 8, 8), 8, 8, left=True), arm(arm(hap, 10, 10), 10, 10, left=True)),        # bras en l'air
              (arm(wink(I[0]), 10, 13, item='heart'), lean(wink(I[0]), 1)))                             # clin d'œil + cœur
    return f, 2.0, NOTES('#ff94a8', 'heart')
def chill():
    """Lofi : casque, balancement lent, une gorgée de café fumant, petit bâillement."""
    ph = lambda g: put(eyes(g, SHUT), PHONES)
    mug = lambda g, y: arm(g, 3, y, item='mug')
    f = [ph(I[0]), ph(lean(I[1], 1)), mug(ph(I[2]), 17), mug(ph(nod(I[3], 1)), 14),               # il boit
         ph(lean(I[4], -1)), ph(I[5]), put(ph(I[6]), OPEN_MOUTH), ph(nod(I[7], 1))]                # bâille, hoche la tête
    return f, 4.0, NOTES('#c3c6e6', 'note', slow=True)
def metal():
    """Headbang à gauche / à droite cornes levées, cri, les deux mains en cornes, moulinet de cheveux."""
    sh = eyes(I[0], SHUT); scream = put(sh, OPEN_MOUTH)
    horns = lambda g, y=7: arm(g, 8, y, item='horns')
    both = lambda g: arm(arm(g, 8, 7, item='horns'), 8, 7, left=True, item='horns')
    f = beats((horns(nod(sh, 2, -2), 9), horns(scream)),
              (horns(nod(sh, 2, 2), 9), horns(scream)),
              (both(scream), both(squat(scream))),                                         # les deux mains en cornes
              (nod(sh, 2, -2), nod(sh, 2, 2)))                                              # moulinet de cheveux
    return f, 60 / 160 * 4, FLAMES()
def reggae():
    """Skank : genoux qui plient sur le contretemps, bras qui balancent, mains levées, bonnet rasta."""
    # Le bonnet se pose en dernier : posé avant, il deviendrait le point le plus haut et fausserait le repère de la tête
    b = eyes(I[0], SHUT)
    f = beats((arm(b, 10, 19), squat(lean(b, -1))),
              (arm(b, 10, 19, left=True), squat(lean(b, 1))),
              (arm(arm(b, 9, 9), 9, 9, left=True), squat(arm(arm(b, 9, 10), 9, 10, left=True))),  # mains au ciel
              (arm(lean(b, 1), 10, 6), squat(b)))                                                # doigt levé : « one love »
    f = [put(g, RASTA) for g in f]
    return f, 60 / 75 * 4, NOTES('#3c9a5f', 'note', slow=True)
def jazz():
    """Claquements de doigts, coup de chapeau, jazz hands, balancement."""
    # Chapeau posé en dernier (voir reggae) ; soulevé d'un pixel pour le coup de chapeau, la main juste dessous
    b = eyes(I[0], SHUT)
    hat = lambda g, up=0: put(g, {(x, y - up): c for (x, y), c in FEDORA.items()})
    f = beats((hat(arm(b, 9, 12, item='snap')), hat(shift(b, 1))),
              (hat(arm(b, 9, 12, left=True, item='snap')), hat(shift(b, -1))),
              (hat(arm(eyes(I[0], HAPPY), 8, 5), 1), hat(arm(eyes(I[0], HAPPY), 8, 6))),          # coup de chapeau
              (hat(arm(arm(b, 10, 11, item='jazzhand'), 10, 11, left=True, item='jazzhand')), hat(lean(b, 1))))
    return f, 2.0, ('', [])
def latino():
    """Maracas qui montent et descendent, hanches, une haut une bas, petit tour sur soi."""
    b = put(eyes(I[0], HAPPY), FLOWER)
    m = lambda g, yr, yl: arm(arm(g, 9, yr, item='maraca'), 9, yl, left=True, item='maraca')
    f = beats((m(lean(b, -1), 9, 10), m(lean(b, -1), 12, 13)),
              (m(lean(b, 1), 9, 10), m(lean(b, 1), 12, 13)),
              (m(b, 6, 17), m(b, 17, 6)),                                                        # une en haut, une en bas
              (mirror(m(lean(b, 1), 9, 12)), m(squat(b), 10, 10)))                               # demi-tour
    return f, 60 / 95 * 4, ('', [])
def funk():
    """Disco : doigt au ciel puis en travers, mains sur les hanches avec le « bump », pas de côté."""
    b = eyes(I[0], HAPPY)
    hips = lambda g: arm(arm(g, 8, 19), 8, 19, left=True)
    f = beats((arm(b, 10, 6), shift(arm(b, 9, 20), 1)),
              (arm(b, 10, 6, left=True), shift(arm(b, 9, 20, left=True), -1)),
              (hips(lean(b, -2)), hips(lean(b, 2))),                                             # le bump
              (lift_leg(arm(b, 10, 6), True), squat(hips(b))))
    return f, 60 / 115 * 4, DISCO()
def classique():
    """Chef d'orchestre : la baguette dessine la mesure à 4 temps, avec les gestes intermédiaires ;
    la main gauche s'élève pour le crescendo, salut à la fin."""
    b = put(eyes(I[0], SHUT), BOWTIE)
    bt = lambda g, x, y: arm(g, x, y, item='baton')
    f = [bt(nod(b, 1), 10, 18), bt(b, 9, 15),                    # 1 : en bas
         bt(b, 7, 12), bt(b, 8, 12),                             # 2 : à gauche
         bt(b, 11, 13), bt(b, 10, 10),                           # 3 : à droite
         arm(bt(b, 9, 7), 8, 9, left=True), arm(bt(b, 9, 10), 8, 11, left=True)]   # 4 : en haut, crescendo
    return f, 60 / 80 * 4, NOTES('#c3c6e6', 'note', slow=True)

# ---------- Décors (animés en CSS dans le SVG, comme les notes de ren-dance.svg) ----------
GLYPHS = {'note': ['.##', '.#.', '.#.', '##.', '##.'], '$': ['.#.', '###', '#..', '###', '..#', '###', '.#.'], 'heart': ['#.#', '###', '.#.']}
def NOTES(color, glyph, slow=False):
    css = (f'@keyframes up{{0%{{transform:translate(0,3px);opacity:0}}25%{{opacity:1}}100%{{transform:translate(0,-5px);opacity:0}}}}'
           f'.n1{{animation:up {"3s" if slow else "1.8s"} steps({6 if slow else 4}) infinite}}.n2{{animation:up {"3s" if slow else "1.8s"} steps({6 if slow else 4}) {"-1.5s" if slow else "-.9s"} infinite}}')
    g = GLYPHS[glyph]
    return css, [('n1', {(22 + x, 5 + y): color for y, r in enumerate(g) for x, ch in enumerate(r) if ch == '#'}),
                 ('n2', {(1 + x, 7 + y): color for y, r in enumerate(g) for x, ch in enumerate(r) if ch == '#'})]
def SPARKS():
    css = '@keyframes tw{0%,49%{opacity:1}50%,100%{opacity:0}}.s1{animation:tw .5s steps(1) infinite}.s2{animation:tw .5s steps(1) -.25s infinite}'
    plus = lambda x, y, c: {(x, y): c, (x - 1, y + 1): c, (x + 1, y + 1): c, (x, y + 2): c, (x, y + 1): '#ffffff'}
    return css, [('s1', {**plus(1, 3, '#3ce0c8'), **plus(23, 9, '#ff5ca8')}), ('s2', {**plus(23, 2, '#ffd166'), **plus(2, 11, '#ff5ca8')})]
def LASERS():
    css = '@keyframes tw{0%,49%{opacity:.55}50%,100%{opacity:0}}.s1{animation:tw .6s steps(1) infinite}.s2{animation:tw .6s steps(1) -.3s infinite}'
    beam = lambda x0, dx, c: {(x0 + dx * k, k): c for k in range(0, 7) if 0 <= x0 + dx * k < 26}
    return css + 'BEHIND', [('s1', {**beam(-2, 1, '#3ce0c8'), **beam(27, -1, '#3ce0c8')}), ('s2', {**beam(2, 1, '#ff5ca8'), **beam(23, -1, '#ff5ca8')})]
def FLAMES():
    css = '@keyframes tw{0%,49%{opacity:1}50%,100%{opacity:0}}.s1{animation:tw .6s steps(1) infinite}.s2{animation:tw .6s steps(1) -.3s infinite}'
    fl = lambda ox, rows: {(ox + x, 21 + y): {'r': '#d64545', 'o': '#ff8c42', 'y': '#ffd166'}[c] for y, r in enumerate(rows) for x, c in enumerate(r) if c != '.'}
    a, b = ['..y.', '.oy.', '.oyo', 'rooo', 'rror', 'rrrr', 'rrrr'], ['.y..', '.yo.', 'oyo.', 'oorr', 'roor', 'rrrr', 'rrrr']
    return css, [('s1', {**fl(0, a), **fl(22, b)}), ('s2', {**fl(0, b), **fl(22, a)})]
def DISCO():
    css = '@keyframes tw{0%,49%{opacity:1}50%,100%{opacity:0}}.s1{animation:tw .6s steps(1) infinite}.s2{animation:tw .6s steps(1) -.3s infinite}'
    ball = {(x, y): ('#e6e6f2' if (x + y) % 2 else '#a0a4c8') for x in range(1, 5) for y in range(1, 5) if not ((x in (1, 4)) and (y in (1, 4)))}
    ball[(2, 0)] = '#6c6f93'
    return css, [('s1', {**ball, (5, 4): '#ffffff', (0, 6): '#ff5ca8', (24, 3): '#3ce0c8', (22, 12): '#ffd166'}), ('s2', {**ball, (2, 2): '#ffffff', (4, 6): '#3ce0c8', (23, 7): '#ff5ca8', (1, 12): '#ffd166'})]
def BOLT():
    css = '@keyframes tw{0%,49%{opacity:1}50%,100%{opacity:0}}.s1{animation:tw .5s steps(1) infinite}.s2{animation:tw .5s steps(1) -.25s infinite}'
    bolt = lambda ox, oy: {(ox + x, oy + y): '#ffd166' for y, r in enumerate(['..#', '.#.', '###', '.#.', '#..']) for x, ch in enumerate(r) if ch == '#'}
    return css, [('s1', bolt(1, 4)), ('s2', bolt(22, 6))]

# ---------- Écriture SVG (même format que les tiens : une image visible à la fois) ----------
def rects(g):
    out = []
    for y in range(28):
        x = 0
        while x < 26:
            c = g.get((x, y))
            if not c: x += 1; continue
            w = 1
            while g.get((x + w, y)) == c: w += 1
            out.append(f'<rect x="{x}" y="{y}" width="{w}" height="1" fill="{c}"/>'); x += w
    return ''.join(out)
# Tempo d'origine de chaque danse (BPM) et instant d'un temps dans le cycle (s) : l'app accélère / ralentit
# la danse au tempo du titre et la recale sur les temps. 0 BPM : pas de synchro (chill reste lent).
TEMPO = {'techno': (100, 0), 'metal': (90, 0), 'rock': (90, 0), 'electro': (100, 0), 'rap': (90, 0), 'pop': (100, 0),
         'funk': (100, 0), 'latino': (95, 0), 'jazz': (100, 0), 'reggae': (75, 0), 'classique': (80, 0), 'chill': (0, 0)}
# Tempo « de confort » : à vitesse normale, une image toutes les ~0,3 s. Le cycle en découle (2 images par temps).

def svg(fs, dur, deco, tempo=(120, 0)):
    n = len(fs); step = dur / n
    css = (f'@keyframes show{{0%{{opacity:1}}{100 / n:.4f}%{{opacity:0}}100%{{opacity:0}}}}.f{{opacity:0;animation:show {dur}s step-end infinite}}'
           + ''.join(f'.f{i}{{animation-delay:{-(dur - i * step) % dur:.4f}s}}' for i in range(n))
           + '@media (prefers-reduced-motion:reduce){.f,.n1,.n2,.s1,.s2{animation:none}.f0{opacity:1}.n1,.n2,.s1,.s2{opacity:0}}' + deco[0])
    body = ''.join(f'<g class="f f{i}">{rects(g)}</g>' for i, g in enumerate(fs))
    decor = ''.join(f'<g class="{cls}">{rects(px)}</g>' for cls, px in deco[1])
    behind = deco[0].endswith('BEHIND')  # lasers : derrière Ren
    css = css.removesuffix('BEHIND')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 28" shape-rendering="crispEdges" data-bpm="{tempo[0]}" data-beat="{tempo[1]}"><style>{css}</style>'
            '<rect x="8" y="25" width="10" height="1" fill="#000" opacity=".3"/><rect x="9" y="26" width="8" height="1" fill="#000" opacity=".15"/>'
            f'{decor if behind else ""}{body}{"" if behind else decor}</svg>')

if __name__ == '__main__':
    out = sys.argv[1]
    for name, make in [('metal', metal), ('reggae', reggae), ('jazz', jazz), ('latino', latino), ('funk', funk), ('classique', classique), ('techno', techno), ('rap', rap), ('electro', electro), ('rock', rock), ('pop', pop), ('chill', chill)]:
        fs, dur, deco = make()
        if TEMPO[name][0]: dur = len(fs) / 2 * 60 / TEMPO[name][0]   # 2 images par temps au tempo de confort
        open(f'{out}/ren-dance-{name}.svg', 'w').write(svg(fs, dur, deco, TEMPO[name]))
        allpx = {}
        for _, px in deco[1]: allpx.update(px)
        for i, g in enumerate(fs): png({**allpx, **g} if deco[0].endswith('BEHIND') else {**g, **allpx}, f'prev-{name}-{i}.png', 8)
        print(name, len(fs), 'images', dur, 's')
