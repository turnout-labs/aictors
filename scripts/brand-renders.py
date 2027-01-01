"""The pictures on aictors.app: an object for each of the six personas, the six on stage, the
cursor that stands for an actor at work, and the sample shop's mug. An actor is not a person, so
none of them looks like one. Modelled and lit here, so that a seventh can join them.

    pip install bpy pillow numpy
    python scripts/brand-renders.py              # everything, about ten minutes on a laptop
    python scripts/brand-renders.py draft cursor  # one, small and rough

Saves WebP to site/img (drafts go to the system's temporary folder). Run `pnpm brand:social`
afterwards: the social cards use the same pictures.
"""

import math, os, sys, tempfile
import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.mkdtemp(prefix='aictors-')
DRAFT = 'draft' in sys.argv


def reset(w, h, spp=96, transparent=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = spp
    s.cycles.use_denoising = True
    s.cycles.use_adaptive_sampling = True
    s.render.resolution_x = w
    s.render.resolution_y = h
    s.render.film_transparent = transparent
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    wd = bpy.data.worlds.new('w')
    s.world = wd
    wd.use_nodes = True
    return s


def world(c, strength):
    b = bpy.context.scene.world.node_tree.nodes['Background']
    b.inputs[0].default_value = (*c, 1)
    b.inputs[1].default_value = strength


def mat(name, color, metal=0, rough=0.5, coat=0, aniso=0, bump=0, scale=60, stretch=(1, 1, 1)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = 0.08
    if bump:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = stretch
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = 6
        b = nt.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = bump
        b.inputs['Distance'].default_value = 0.02
        nt.links.new(tc.outputs['Object'], mp.inputs[0])
        nt.links.new(mp.outputs[0], n.inputs[0])
        nt.links.new(n.outputs[0], b.inputs['Height'])
        nt.links.new(b.outputs[0], p.inputs['Normal'])
    return m


def obj(name, verts, faces, m, smooth=True, parent=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(m)
    for f in me.polygons:
        f.use_smooth = smooth
    if parent:
        o.parent = parent
    return o


def lathe(name, prof, m, pleats=0, amp=0, seg=512, parent=None, smooth=True, sharp=False):
    """prof: [(r,z)] ; pleated like folded sheet when amp is set"""
    V = []
    F = []
    n = len(prof)
    for r, z in prof:
        for i in range(seg):
            a = 2 * math.pi * i / seg
            k = 0
            if pleats:
                ph = (i * pleats / seg) % 1
                k = (abs(ph - 0.5) * 4 - 1) if sharp else math.cos(2 * math.pi * ph)
            R = r * (1 + amp * k)
            V.append((R * math.cos(a), R * math.sin(a), z))
    for j in range(n - 1):
        for i in range(seg):
            b = (i + 1) % seg
            F.append((j * seg + i, j * seg + b, (j + 1) * seg + b, (j + 1) * seg + i))
    return obj(name, V, F, m, smooth, parent)


def curve(pts, n=40):
    """Catmull-Rom through (r,z)"""
    P = [pts[0]] + pts + [pts[-1]]
    o = []
    for i in range(1, len(P) - 2):
        for s in range(n):
            t = s / n
            a, b, c, d = P[i - 1 : i + 3]
            o.append(
                tuple(
                    0.5
                    * (
                        (2 * b[k])
                        + (-a[k] + c[k]) * t
                        + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
                        + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t**3
                    )
                    for k in (0, 1)
                )
            )
    return o + [pts[-1]]


def sphere(r, loc, m, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=r, location=loc)
    o = bpy.context.object
    o.data.materials.append(m)
    for f in o.data.polygons:
        f.use_smooth = True
    if parent:
        o.parent = parent
    return o


def box(sz, loc, m, bevel=0.02, rot=(0, 0, 0), parent=None, seg=5):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = sz
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    b = o.modifiers.new('b', 'BEVEL')
    b.width = bevel
    b.segments = seg
    for f in o.data.polygons:
        f.use_smooth = True
    if parent:
        o.parent = parent
    return o


def tube(pts, r, m, closed=False, parent=None):
    c = bpy.data.curves.new('t', 'CURVE')
    c.dimensions = '3D'
    c.bevel_depth = r
    c.bevel_resolution = 8
    c.resolution_u = 24
    sp = c.splines.new('NURBS')
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (*q, 1)
    sp.use_endpoint_u = not closed
    sp.use_cyclic_u = closed
    sp.order_u = 4 if len(pts) > 3 else 3
    c.use_fill_caps = True
    o = bpy.data.objects.new('t', c)
    bpy.context.collection.objects.link(o)
    c.materials.append(m)
    if parent:
        o.parent = parent
    return o


def torus(R, r, loc, rot, m, parent=None):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=R,
        minor_radius=r,
        major_segments=128,
        minor_segments=32,
        location=loc,
        rotation=rot,
    )
    o = bpy.context.object
    o.data.materials.append(m)
    for f in o.data.polygons:
        f.use_smooth = True
    if parent:
        o.parent = parent
    return o


def area(loc, target, size, power, color=(1, 1, 1), sy=None):
    l = bpy.data.lights.new('a', 'AREA')
    l.energy = power
    l.color = color
    l.size = size
    if sy:
        l.shape = 'RECTANGLE'
        l.size_y = sy
    o = bpy.data.objects.new('a', l)
    o.location = loc
    bpy.context.collection.objects.link(o)
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def cam(loc, target, lens=70, shift_y=0):
    c = bpy.data.cameras.new('c')
    c.lens = lens
    c.shift_y = shift_y
    o = bpy.data.objects.new('c', c)
    o.location = loc
    bpy.context.collection.objects.link(o)
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = o
    return o


def empty(loc=(0, 0, 0), rz=0, s=1):
    o = bpy.data.objects.new('e', None)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (0, 0, rz)
    o.scale = (s, s, s)
    return o


def text(body, size, loc, rot, m, ext=0.004, parent=None):
    c = bpy.data.curves.new('x', 'FONT')
    c.body = body
    c.size = size
    c.extrude = ext
    c.align_x = 'CENTER'
    c.align_y = 'CENTER'
    o = bpy.data.objects.new('x', c)
    o.location = loc
    o.rotation_euler = rot
    bpy.context.collection.objects.link(o)
    c.materials.append(m)
    if parent:
        o.parent = parent
    return o


def render(name):
    path = os.path.join(TMP, name + '.png')
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def mats():
    return dict(
        alu=mat('alu', (0.78, 0.8, 0.79), 1, 0.28, bump=0.08, scale=40, stretch=(1, 1, 0.03)),
        white=mat('white', (0.6, 0.61, 0.605), 0, 0.36, coat=0.4),
        dark=mat(
            'dark', (0.045, 0.05, 0.048), 0.85, 0.34, bump=0.08, scale=40, stretch=(1, 1, 0.03)
        ),
        steel=mat('steel', (0.2, 0.215, 0.21), 1, 0.3, bump=0.08, scale=40, stretch=(1, 1, 0.03)),
        chrome=mat('chrome', (0.88, 0.89, 0.89), 1, 0.1),
        black=mat('black', (0.02, 0.022, 0.021), 0, 0.28, coat=0.6),
        paper=mat('paper', (0.5, 0.515, 0.51), 0, 0.7),
        coffee=mat('coffee', (0.03, 0.015, 0.008), 0, 0.1),
    )


def plinth(M, parent):
    """A low drum of folded steel: everything on show stands on one."""
    lathe('p', [(0.97, 0), (0.97, 0.28)], M['steel'], 48, 0.022, parent=parent)
    lathe('top', [(0, 0.28), (0.95, 0.28), (0.985, 0.285), (0.985, 0.25)], M['dark'], parent=parent)


def handle(x, y, z, w, h, r, m, parent):
    """A strap in the shape of an upturned U."""
    tube([(x - w, y, z), (x - w, y, z + h), (x + w, y, z + h), (x + w, y, z)], r, m, parent=parent)


def piece(kind, M, loc=(0, 0, 0), rz=0, stand=True):
    """What stands for a persona: the thing it turns on. Always an object, never a person."""
    e = empty(loc, rz)
    u = empty((0, 0, 0.285 if stand else 0))
    u.parent = e
    if stand:
        plinth(M, e)
    if kind == 'visitor':  # new here: a ribbed aluminium suitcase
        box((1.0, 0.42, 1.34), (0, 0, 0.76), M['alu'], 0.1, parent=u, seg=10)
        for i in range(9):
            box((0.045, 0.45, 1.2), (-0.4 + i * 0.1, 0, 0.76), M['alu'], 0.018, parent=u)
        for x in (-0.38, 0.38):
            box((0.13, 0.15, 0.1), (x, 0, 0.05), M['black'], 0.03, parent=u)
        box((1.03, 0.03, 1.37), (0, 0, 0.76), M['black'], 0.01, parent=u)
        handle(0, 0, 1.4, 0.2, 0.32, 0.03, M['black'], u)
    if kind == 'shopper':  # comparing two: one dark bag, one light
        for x, y, w, h, m, r in (
            (-0.3, 0.16, 0.86, 1.34, M['dark'], 0.16),
            (0.4, -0.26, 0.66, 0.96, M['white'], -0.16),
        ):
            g = empty((x, y, 0), r)
            g.parent = u
            box((w, 0.36, h), (0, 0, h / 2), m, 0.012, parent=g, seg=2)
            handle(0, -0.14, h - 0.02, w * 0.2, 0.36, 0.02, M['chrome'], g)
    if kind == 'returning':  # has an account: a key, standing on its tip
        c = M['chrome']
        k = empty((-0.1, 0, 0), 0.12)
        k.parent = u
        torus(0.33, 0.085, (0, 0, 1.58), (math.pi / 2, 0, 0), c, k)
        tube([(0, 0, 1.26), (0, 0, 0.8), (0, 0, 0.4), (0, 0, 0.02)], 0.085, c, parent=k)
        torus(0.11, 0.035, (0, 0, 1.2), (0, 0, 0), c, k)
        box((0.4, 0.1, 0.13), (0.22, 0, 0.14), c, 0.015, parent=k)
        box((0.28, 0.1, 0.13), (0.17, 0, 0.42), c, 0.015, parent=k)
    if kind == 'manager':  # short of time: a stopwatch
        w = empty((0, 0, 0.74), 0.1)
        w.parent = u
        flat = (math.pi / 2, 0, 0)
        d = lathe(
            'case', [(0, -0.14), (0.66, -0.14), (0.72, -0.08), (0.72, 0.1)], M['dark'], parent=w
        )
        d.rotation_euler = flat
        torus(0.68, 0.06, (0, -0.1, 0), flat, M['chrome'], w)
        f = lathe('face', [(0, 0.115), (0.66, 0.115)], M['white'], parent=w)
        f.rotation_euler = flat
        for i in range(12):
            t = i * math.pi / 6
            long = i % 3 == 0
            box(
                (0.035 if long else 0.018, 0.012, 0.13 if long else 0.08),
                (0.55 * math.sin(t), -0.122, 0.55 * math.cos(t)),
                M['black'],
                0.002,
                (0, t, 0),
                w,
                1,
            )
        t = 0.95
        box(
            (0.03, 0.014, 0.52),
            (0.2 * math.sin(t), -0.15, 0.2 * math.cos(t)),
            M['black'],
            0.003,
            (0, t, 0),
            w,
            1,
        )
        hub = lathe('hub', [(0.055, 0.1), (0.055, 0.17), (0, 0.17)], M['black'], parent=w)
        hub.rotation_euler = flat
        lathe('stem', [(0.09, 0.7), (0.09, 0.84)], M['chrome'], parent=w)
        lathe(
            'crown',
            [(0, 0.82), (0.15, 0.82), (0.16, 0.84), (0.16, 0.98), (0.14, 1.0), (0, 1.0)],
            M['chrome'],
            24,
            0.03,
            parent=w,
        )
    if kind == 'beginner':  # unsure: a question mark of bent tube
        q = empty((0.02, 0, 0), 0.1)
        q.parent = u
        tube(
            [
                (-0.36, 0, 1.3),
                (-0.38, 0, 1.68),
                (-0.02, 0, 1.94),
                (0.4, 0, 1.72),
                (0.4, 0, 1.3),
                (0.02, 0, 1.08),
                (0, 0, 0.82),
                (0, 0, 0.52),
            ],
            0.115,
            M['white'],
            parent=q,
        )
        lathe(
            'dot',
            [(0, 0), (0.15, 0), (0.16, 0.01), (0.16, 0.27), (0.15, 0.28), (0, 0.28)],
            M['white'],
            parent=q,
        )
    if kind == 'keyboard':  # no mouse: the Tab key
        k = empty((0, 0.1, 0.74), 0.0)
        k.parent = u
        k.rotation_euler = (0.82, 0, 0.1)
        box((1.5, 1.2, 0.36), (0, 0, 0), M['black'], 0.12, parent=k, seg=10)
        box((1.24, 0.95, 0.06), (0, 0.02, 0.165), M['dark'], 0.05, parent=k, seg=8)
        text('tab', 0.36, (-0.26, 0.18, 0.197), (0, 0, 0), M['white'], 0.002, parent=k)
        box((1.0, 0.14, 0.5), (0, 0.42, 0.24), M['dark'], 0.02, (-0.55, 0, 0), u)
    return e


def cursor():
    """The actor at work: a pointer, cut from the same steel."""
    c = bpy.data.curves.new('arrow', 'CURVE')
    c.dimensions = '2D'
    c.fill_mode = 'BOTH'
    c.extrude = 0.13
    c.bevel_depth = 0.05
    c.bevel_resolution = 6
    sp = c.splines.new('POLY')
    pts = [(3, 1), (3, 13), (6.2, 10), (8.3, 15), (10.3, 14.1), (8.2, 9.2), (13, 9.2)]
    sp.points.add(len(pts) - 1)
    for p, (x, y) in zip(sp.points, pts):
        p.co = ((x - 7.5) * 0.16, (8 - y) * 0.16, 0, 1)
    sp.use_cyclic_u = True
    o = bpy.data.objects.new('arrow', c)
    bpy.context.collection.objects.link(o)
    c.materials.append(mat('arrow', (0.2, 0.215, 0.21), 1, 0.3))
    o.location = (0, 0, 1.25)
    o.rotation_euler = (math.pi / 2 - 0.22, 0, 0.42)


def stage_lights(k=1):
    world((0.5, 0.52, 0.52), 0.12 * k)
    area((-4.2, -2.2, 4.2), (0, 0, 1.1), 1.4, 460 * k)
    area((3.6, 1.6, 3.2), (0, 0, 1.2), 1.2, 520 * k, sy=3)
    area((-3.0, 2.4, 2.6), (0, 0, 1.3), 0.8, 260 * k, sy=3)
    area((2.4, -4, 1.2), (0, 0, 1), 2.5, 26 * k)


KINDS = ['visitor', 'shopper', 'returning', 'manager', 'beginner', 'keyboard']


def cut_out(name):
    """One piece on a clear ground, with a shadow that fades before the edge of the picture."""
    w, h, spp = (320, 320, 24) if DRAFT else (760, 760, 80)
    reset(w, h, spp)
    M = mats()
    stage_lights()
    if name == 'cursor':
        cursor()
        area((2.5, -6, 5), (0, 0, 1.25), 3, 420)
        cam((0, -10.5, 1.25), (0, 0, 1.25), lens=130)
        save(Image.open(render(name)).convert('RGBA'), name, 84)
        return
    piece(name, M, rz=-0.14)
    bpy.ops.mesh.primitive_plane_add(size=30)
    bpy.context.object.is_shadow_catcher = True
    cam((0, -10.5, 2.3), (0, 0, 1.08), lens=134)
    a = np.asarray(Image.open(render(name)).convert('RGBA')).astype(float)
    x = np.arange(w) / w
    y = np.arange(h) / h
    shadow = (a[..., :3].max(-1) < 6) & (a[..., 3] < 250)
    soft = np.clip(x / 0.18, 0, 1) * np.clip((1 - x) / 0.18, 0, 1)
    fade = soft[None, :] * np.clip((1 - y) / 0.1, 0, 1)[:, None]
    a[..., 3] *= np.where(shadow, fade, 1)
    save(Image.fromarray(a.astype('uint8')), f'persona-{name}', 82)


def mug():
    spp = 24 if DRAFT else 140
    reset(900, 720, spp, False)
    world((1, 0.96, 0.9), 0.55)
    s = bpy.context.scene
    s.view_settings.look = 'None'
    s.view_settings.view_transform = 'Standard'
    g = mat('glaze', (0.035, 0.13, 0.135), 0, 0.3, coat=0.8, bump=0.12, scale=7)
    inn = mat('in', (0.78, 0.72, 0.6), 0, 0.35, coat=0.5)
    cl = mat('clay', (0.42, 0.27, 0.17), 0, 0.85, bump=0.3, scale=90)
    bg = mat('bg', (0.78, 0.66, 0.48), 0, 0.95)
    V = []
    F = []
    pr = (
        [(-8, 0)]
        + [
            (3 + 1.6 * math.sin(a), 1.6 - 1.6 * math.cos(a))
            for a in [i * math.pi / 2 / 24 for i in range(25)]
        ]
        + [(4.6, 9)]
    )
    for y, z in pr:
        V += [(-12, y, z), (12, y, z)]
    F = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(pr) - 1)]
    obj('bg', V, F, bg)
    lathe('base', curve([(0, 0), (0.66, 0), (0.7, 0.04), (0.71, 0.16)], 12), cl)
    lathe('out', curve([(0.71, 0.16), (0.8, 0.3), (0.83, 0.8), (0.82, 1.4), (0.81, 1.62)], 24), g)
    lathe('rim', curve([(0.81, 1.62), (0.795, 1.66), (0.765, 1.66), (0.75, 1.62)], 12), cl)
    lathe('in', curve([(0.75, 1.62), (0.755, 1.3), (0.74, 0.5), (0.55, 0.2), (0, 0.18)], 20), inn)
    t = tube(
        [
            (0.74, 0, 1.34),
            (1.05, 0, 1.45),
            (1.42, 0, 1.25),
            (1.42, 0, 0.72),
            (1.1, 0, 0.4),
            (0.74, 0, 0.44),
        ],
        0.105,
        g,
    )
    area((-4, -2.5, 5), (0, 0, 0.7), 1.3, 520, (1, 0.95, 0.87))
    area((4, -3, 2.5), (0, 0, 0.8), 4, 90, (1, 0.97, 0.93))
    cam((1.1, -7.4, 3.3), (0.22, 0, 0.78), lens=72)
    save(Image.open(render('mug')).convert('RGB').resize((640, 512)), 'mug', 82)


def stage():
    w, h, spp = (600, 300, 24) if DRAFT else (2000, 1000, 48)
    reset(w, h, spp, False)
    M = mats()
    world((0.5, 0.52, 0.52), 0.05)
    fl = mat('floor', (0.02, 0.021, 0.02), 0.3, 0.22)
    bpy.ops.mesh.primitive_plane_add(size=60)
    bpy.context.object.data.materials.append(fl)
    # a curtain of folded steel
    cur = mat(
        'curtain', (0.022, 0.024, 0.023), 0.9, 0.42, bump=0.05, scale=30, stretch=(1, 1, 0.03)
    )
    V = []
    N = 2400
    for z in (0, 9):
        for i in range(N):
            x = -14 + 28 * i / (N - 1)
            V.append(
                (
                    x,
                    3.4
                    + 0.2 * math.sin(x * 6.3 + 0.7 * math.sin(x * 1.1))
                    + 0.05 * math.sin(x * 17),
                    z,
                )
            )
    obj('cur', V, [(i, i + 1, N + i + 1, N + i) for i in range(N - 1)], cur)
    for i, kind in enumerate(
        ['returning', 'beginner', 'visitor', 'keyboard', 'shopper', 'manager']
    ):
        x = (i - 2.5) * 2.06
        piece(kind, M, (x, 0.3 if i % 2 else -0.2, 0), -0.035 * x)
    area((-5, -5.5, 7), (-0.5, 0, 1), 1.4, 1500)
    area((7, -1, 5), (1, 0, 1.2), 1.2, 800, sy=3)
    area((0, 2.6, 8.5), (0, 3.6, 0), 9, 260, sy=0.6)
    area((0, -7, 2), (0, 0, 1), 5, 60)
    cam((0, -16, 2.7), (0, 0, 2.3), lens=46)
    save(Image.open(render('stage')).convert('RGB'), 'stage', 80)


def save(image, name, quality):
    path = os.path.join(TMP if DRAFT else os.path.join(ROOT, 'site', 'img'), name + '.webp')
    image.save(path, quality=quality, alpha_quality=85, method=6)
    print('saved', path)


if __name__ == '__main__':
    chosen = [a for a in sys.argv[1:] if a != 'draft'] or ['cursor', *KINDS, 'mug', 'stage']
    for name in chosen:
        {'mug': mug, 'stage': stage}.get(name, lambda: cut_out(name))()
