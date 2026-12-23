import bpy, math, random, sys, time
import numpy as np
from mathutils import Vector, noise
sky, tod, out, res, spp = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
night = tod == "night"; wet = sky == "rain"; snowy = sky == "snow"
random.seed(7); rng = np.random.default_rng(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; C = S.collection

def mat(name, col, rough=.6, noise_amt=.12, scale=12, bump=.15, metal=0, trans=0, emit=0, sss=0, coat=0, snow=True, detail=6):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links
    b = next(n for n in N if n.type == "BSDF_PRINCIPLED")
    tc = N.new("ShaderNodeTexCoord"); nz = N.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = scale; nz.inputs["Detail"].default_value = detail
    L.new(tc.outputs["Object"], nz.inputs["Vector"])
    ramp = N.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].position = .3; ramp.color_ramp.elements[1].position = .7
    c = np.array(col); ramp.color_ramp.elements[0].color = (*np.clip(c*(1-noise_amt*2), 0, 1), 1); ramp.color_ramp.elements[1].color = (*np.clip(c*(1+noise_amt), 0, 1), 1)
    L.new(nz.outputs["Fac"], ramp.inputs["Fac"]); colour = ramp.outputs["Color"]
    b.inputs["Roughness"].default_value = max(.12, rough*(.45 if wet else 1)); b.inputs["Metallic"].default_value = metal
    b.inputs["Transmission Weight"].default_value = trans; b.inputs["Coat Weight"].default_value = coat
    if sss: b.inputs["Subsurface Weight"].default_value = sss; b.inputs["Subsurface Scale"].default_value = .05
    if emit: b.inputs["Emission Color"].default_value = (*col, 1); b.inputs["Emission Strength"].default_value = emit
    if snowy and snow:
        g = N.new("ShaderNodeNewGeometry"); sp = N.new("ShaderNodeSeparateXYZ"); L.new(g.outputs["Normal"], sp.inputs[0])
        n2 = N.new("ShaderNodeTexNoise"); n2.inputs["Scale"].default_value = 5; L.new(g.outputs["Position"], n2.inputs["Vector"])
        ad = N.new("ShaderNodeMath"); ad.operation = "MULTIPLY_ADD"; L.new(n2.outputs["Fac"], ad.inputs[0]); ad.inputs[1].default_value = .5; L.new(sp.outputs["Z"], ad.inputs[2])
        mr = N.new("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = .72; mr.inputs["From Max"].default_value = .86; L.new(ad.outputs[0], mr.inputs["Value"])
        mx = N.new("ShaderNodeMixRGB"); L.new(mr.outputs[0], mx.inputs[0]); L.new(colour, mx.inputs[1]); mx.inputs[2].default_value = (.9, .93, .97, 1); colour = mx.outputs[0]
    L.new(colour, b.inputs["Base Color"])
    if bump:
        bp = N.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = .02
        n3 = N.new("ShaderNodeTexNoise"); n3.inputs["Scale"].default_value = scale*5; n3.inputs["Detail"].default_value = 4; L.new(tc.outputs["Object"], n3.inputs["Vector"])
        L.new(n3.outputs["Fac"], bp.inputs["Height"]); L.new(bp.outputs[0], b.inputs["Normal"])
    return m

def wood():
    m = mat("wood", (.23, .11, .05), .38, coat=.3, snow=False); nt = m.node_tree; N, L = nt.nodes, nt.links
    b = next(n for n in N if n.type == "BSDF_PRINCIPLED"); tc = N.new("ShaderNodeTexCoord"); mp = N.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (.8, 9, 9)
    L.new(tc.outputs["Object"], mp.inputs[0]); n = N.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 3; n.inputs["Detail"].default_value = 9; n.inputs["Distortion"].default_value = .8; L.new(mp.outputs[0], n.inputs["Vector"])
    r = N.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].position = .32; r.color_ramp.elements[1].position = .68; r.color_ramp.elements[0].color = (.09, .038, .015, 1); r.color_ramp.elements[1].color = (.38, .19, .085, 1)
    L.new(n.outputs["Fac"], r.inputs[0]); L.new(r.outputs[0], b.inputs["Base Color"]); return m

def obj(name, verts, faces, m, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update(); o = bpy.data.objects.new(name, me); C.objects.link(o)
    if m: me.materials.append(m)
    if smooth: me.shade_smooth()
    return o
def box(x, y, z, w, d, h, m, r=.012, rot=0, seg=3):   # x, y: centre. z: bottom
    v = [(sx*w/2, sy*d/2, sz*h/2) for sz in (-1, 1) for sx, sy in ((-1,-1),(1,-1),(1,1),(-1,1))]
    o = obj("box", v, [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], m); o.location = (x, y, z+h/2); o.rotation_euler[2] = rot
    if r: b = o.modifiers.new("b", "BEVEL"); b.width = min(r, w/2.2, d/2.2, h/2.2); b.segments = seg; o.data.shade_smooth(); wn = o.modifiers.new("n", "WEIGHTED_NORMAL"); wn.keep_sharp = False
    return o
def ball(x, y, z, r, m, sub=4, sc=(1,1,1)):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=(x, y, z)); o = bpy.context.object; o.scale = sc; o.data.materials.append(m); o.data.shade_smooth(); return o
def rod(p, q, r, m, r2=None, n=16):
    p, q = Vector(p), Vector(q); bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if r2 is None else r2, depth=(q-p).length, location=(p+q)/2); o = bpy.context.object
    o.rotation_euler = (q-p).to_track_quat("Z", "Y").to_euler(); o.data.materials.append(m); o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=.6); return o
def blades(pts, nrm, length, width, m, lean=.5):      # many thin triangles in one mesh: turf, cotton
    n = len(pts); l = length*rng.uniform(.5, 1.25, n)[:, None]; d = nrm + rng.normal(0, lean, (n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]
    s = np.cross(d, rng.normal(0, 1, (n, 3))); s /= np.linalg.norm(s, axis=1)[:, None]
    v = np.stack([pts-s*width/2, pts+s*width/2, pts+d*l], 1).reshape(-1, 3); me = bpy.data.meshes.new("blades"); me.vertices.add(3*n); me.vertices.foreach_set("co", v.ravel()); me.loops.add(3*n); me.loops.foreach_set("vertex_index", np.arange(3*n)); me.polygons.add(n); me.polygons.foreach_set("loop_start", np.arange(n)*3)
    me.update(calc_edges=True); me.materials.append(m); o = bpy.data.objects.new("blades", me); C.objects.link(o); return o

# ---- paint
W_ = wood(); soil = mat("soil", (.13, .08, .045), .95, .3, 20, .6, snow=False)
grass = mat("grass", (.17, .30, .055), .8, .35, 6, 0); grass2 = mat("grass2", (.27, .36, .09), .8, .3, 6, 0)
asph = mat("asphalt", (.085, .087, .092), .85, .22, 45, .6); walk = mat("walk", (.46, .44, .40), .85, .12, 25, .4); paint = mat("paint", (.82, .81, .76), .6, .15, 30, .2)
plaster = mat("plaster", (.80, .72, .58), .85, .07, 9, .45); plaster2 = mat("plaster2", (.62, .74, .74), .8, .07, 9, .4); timber = mat("timber", (.20, .10, .05), .6, .25, 14, .3)
tile = mat("tile", (.10, .15, .22), .42, .22, 7, .25); tile2 = mat("tile2", (.52, .13, .07), .5, .2, 7, .25); red = mat("red", (.62, .045, .03), .28, .05, 10, .05, coat=.6); cream = mat("cream", (.85, .80, .68), .35, .05, 10, .05, coat=.4)
white = mat("whitep", (.86, .86, .84), .4, .04, 10, .1); black = mat("black", (.025, .025, .028), .5, .1, 10, .1); steel = mat("steel", (.5, .5, .5), .35, .1, 20, .1, metal=1); concrete = mat("conc", (.42, .41, .39), .9, .14, 20, .4)
skin = mat("skin", (.75, .47, .32), .5, .03, 5, 0, sss=.2); blue = mat("blue", (.05, .16, .45), .5, .08); yellow = mat("yellow", (.85, .50, .04), .4, .05, 10, .05, coat=.3)
glass = mat("glass", (1, .66, .30) if night else (.10, .15, .18), .08, .05, 6, 0, emit=5 if night else 0, coat=1, snow=False)
leafs = [mat("leaf%d" % i, c, .7, .3, 8, 0) for i, c in enumerate([(.10, .24, .05), (.16, .30, .06), (.07, .18, .06)])]; cotton = mat("cotton", (.90, .91, .93) if not wet else (.22, .25, .31), 1, .03, 4, 0, sss=.3, snow=False); snowm = mat("snow", (.90, .93, .97), .7, .02, 8, .25, sss=.3, snow=False)

# ---- base
box(0, 0, -.42, 4.3, 4.3, .30, W_, .05); box(0, 0, -.12, 4.06, 4.06, .10, soil, .03)
G = 90; xs = np.linspace(-2, 2, G); road = lambda x, y: abs(y+.95) < .42
def ground(x, y):
    h = .015*noise.noise((x*2, y*2, 0)) + .008*noise.noise((x*7, y*7, 3)); flat = abs(y+.95) < .72
    return 0 if flat else h + .09*max(0, (y-.9))*max(0, min(1, (x+.2)*.8))
v = [(x, y, ground(x, y)) for y in xs for x in xs]; f = [(j*G+i, j*G+i+1, (j+1)*G+i+1, (j+1)*G+i) for j in range(G-1) for i in range(G-1)]
obj("ground", v, f, snowm if snowy else soil, True)
box(0, -.95, -.02, 4.0, .84, .035, asph, .004); box(0, -.44, -.02, 4.0, .18, .065, walk, .012); box(0, -1.46, -.02, 4.0, .18, .065, walk, .012)
for i in range(7): box(-1.74+i*.58, -.95, .0155, .27, .035, .002, paint, 0)
for i in range(5): box(.62, -1.27+i*.16, .0158, .34, .075, .002, paint, 0)
p = rng.uniform(-2, 2, (150000, 2)); keep = (np.abs(p[:, 1]+.95) > .61) & ~((p[:, 0] > -1.35) & (p[:, 0] < 1.72) & (p[:, 1] > -.30) & (p[:, 1] < 1.15) & ~((p[:, 0] > .18) & (p[:, 0] < .52)))
p = p[keep]; z = np.array([ground(*q) for q in p]); P3 = np.column_stack([p, z]); up = np.tile([0, 0, 1.], (len(p), 1)); k = len(p)//(12 if snowy else 1); h = k//2
blades(P3[:h], up[:h], .065, .011, grass); blades(P3[h:k], up[h:k], .055, .011, grass2)
box(.18, .42, -.03, 3.05, 1.43, .045, walk, .01)

def window(x, y, z, w, h, ax):   # ax "y": on a front, "x": on a side
    if ax == "y": box(x, y, z, w, .03, h, white, .006); box(x, y-.012, z+.02, w-.045, .02, h-.04, glass, .002); box(x, y-.024, z, .014, .012, h, white, .002); box(x, y-.024, z+h/2, w, .012, .014, white, .002); box(x, y-.03, z-.02, w+.05, .05, .02, timber, .004)
    else: box(x, y, z, .03, w, h, white, .006); box(x+.012, y, z+.02, .02, w-.045, h-.04, glass, .002); box(x+.024, y, z, .012, .014, h, white, .002); box(x+.024, y, z+h/2, .012, w, .014, white, .002)
def gable(x, y, z, w, d, h, m, over=.1):   # ridge along x, with rows of round tiles
    a = math.atan2(h, d/2); L_ = math.hypot(h, d/2)+over*1.2
    for s in (-1, 1):
        c = Vector((x, y+s*(d/2+over)/2*1.0, z+h/2-over*.22)); o = box(0, 0, 0, w+2*over, L_, .035, m, .006); o.location = c; o.rotation_euler = (-s*a, 0, 0); n = int((w+2*over)/.062)
        for i in range(n):
            t = rod((0, -L_/2, .02), (0, L_/2, .02), .021, m, n=10); t.parent = o; t.location = (-(w+2*over)/2+.031+i*.062, 0, .02)
    rod((x-w/2-over, y, z+h+.045), (x+w/2+over, y, z+h+.045), .036, m)
def prism(x, y, z, w, d, h, m): obj("prism", [(x-w/2, y-d/2, z), (x-w/2, y+d/2, z), (x-w/2, y, z+h), (x+w/2, y-d/2, z), (x+w/2, y+d/2, z), (x+w/2, y, z+h)], [(0, 2, 1), (3, 4, 5), (0, 3, 5, 2), (1, 2, 5, 4)], m)

# house, two floors
hx, hy = -.62, .48; box(hx, hy, .0, 1.22, .98, .06, concrete); box(hx, hy, .05, 1.16, .92, .62, plaster); box(hx, hy, .64, 1.2, .96, .035, timber); box(hx, hy+.02, .67, 1.12, .86, .50, plaster); prism(hx, hy+.02, 1.17, 1.12, .86, .40, plaster); gable(hx, hy+.02, 1.17, 1.12, .86, .40, tile)
for q in (-.58, 0, .58): box(hx+q, hy-.462, .05, .035, .02, .6, timber, .004)
window(hx-.29, hy-.465, .22, .34, .28, "y"); window(hx-.28, hy-.415, .80, .30, .26, "y"); window(hx+.28, hy-.415, .80, .30, .26, "y"); window(hx+.585, hy, .24, .34, .26, "x"); window(hx+.565, hy, .82, .30, .24, "x")
box(hx+.29, hy-.468, .06, .24, .03, .42, timber, .006); box(hx+.29, hy-.484, .26, .14, .012, .17, glass, .002); ball(hx+.37, hy-.49, .24, .012, steel, 2); box(hx+.29, hy-.55, .54, .42, .22, .025, tile, .006); box(hx+.29, hy-.55, .0, .3, .18, .05, concrete)
# shop
sx, sy = .98, .50; box(sx, sy, 0, 1.12, .92, .05, concrete); box(sx, sy, .04, 1.08, .88, .72, plaster2); box(sx, sy, .75, 1.16, .96, .06, white); box(sx, sy, .80, 1.04, .84, .03, concrete); box(sx+.25, sy+.15, .82, .24, .2, .16, white); box(sx-.22, sy+.2, .82, .16, .16, .1, steel)
box(sx-.12, sy-.445, .10, .72, .03, .40, white); box(sx-.12, sy-.46, .12, .67, .02, .36, glass, .002)
for q in (-.34, -.12, .1): box(sx+q, sy-.474, .1, .018, .012, .4, white, .002)
box(sx+.38, sy-.445, .05, .24, .03, .46, red, .006); box(sx+.38, sy-.462, .22, .16, .012, .24, glass, .002); window(sx+.545, sy, .28, .42, .26, "x")
for i in range(12):
    o = box(sx-.48+i*.0875, sy-.57, .56, .0875, .30, .016, red if i % 2 else cream, .002); o.rotation_euler[0] = .42; box(sx-.48+i*.0875, sy-.706, .455, .0875, .012, .055, red if i % 2 else cream, .004)
# vending machine, bench, post box, planters
box(1.66, -.17, .02, .17, .15, .36, red, .014, 0); box(1.655, -.25, .17, .13, .012, .16, glass, .003)
for i in range(3): box(1.615+i*.04, -.258, .2, .022, .012, .05, [cream, blue, yellow][i], .005)
for i in range(3): box(-1.25, -.17+i*.035-.03, .12, .36, .028, .014, timber, .004)
for q in (-1.38, -1.12): box(q, -.17, .02, .02, .1, .1, steel, .004)
rod((.27, -.30, 0), (.27, -.30, .20), .038, red); ball(.27, -.30, .20, .042, red, 3, (1, 1, .5))
for q in (-.98, -.76): box(q, -.09, .02, .17, .09, .08, timber, .006); [ball(q-.055+j*.037, -.09+rng.uniform(-.02, .02), .125, .028, leafs[j % 3], 2) for j in range(4)]
# poles with wires
def pole(x, y, h=1.72):
    rod((x, y, 0), (x, y, h), .032, concrete, .022); box(x, y, h-.16, .025, .44, .025, steel, .004); box(x, y, h-.32, .02, .32, .02, steel, .004); rod((x+.055, y, h-.62), (x+.055, y, h-.44), .045, steel)
    [rod((x, y+q, h-.135), (x, y+q, h-.09), .012, white) for q in (-.19, 0, .19)]
pole(-1.80, -.42); pole(1.84, -.42)
for q in (-.19, 0, .19):
    pts = [(x, -.42+q, 1.63-.13*(1-(x/1.82)**2)) for x in np.linspace(-1.80, 1.84, 15)]; [rod(a, b, .0045, black, n=6) for a, b in zip(pts, pts[1:])]
# street lamp
rod((-.10, -1.46, 0), (-.10, -1.46, .92), .016, black); rod((-.10, -1.46, .90), (-.10, -1.30, .97), .012, black); lampm = mat("lamp", (1, .72, .38), .3, 0, 5, 0, emit=30 if night else 0, snow=False); ball(-.10, -1.29, .945, .036, lampm, 3)

def tree(x, y, h, r, i=0):
    z0 = ground(x, y); rod((x, y, z0), (x+.02, y, z0+h*.6), .04, timber, .022); cs = [(x, y, z0+h*.78, r)] + [(x+math.cos(a)*r*.62, y+math.sin(a)*r*.62, z0+h*(.62+.12*(j % 3)), r*.66) for j, a in enumerate(np.linspace(0, 6.28, 7)[:-1])]
    for cx, cy, cz, cr in cs:
        ball(cx, cy, cz, cr*.86, leafs[2], 3); n = int(5200*(cr/.3)**2); d = rng.normal(0, 1, (n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; q = d*cr*rng.uniform(.84, 1.06, n)[:, None]+(cx, cy, cz); a = n//2
        blades(q[:a], d[:a], .05, .034, leafs[i % 3], 1.2); blades(q[a:], d[a:], .05, .034, leafs[(i+1) % 3], 1.2)
        if snowy: m = d[:, 2] > .35; blades(q[m][:n//3], d[m][:n//3], .045, .045, snowm, .9)
tree(-1.62, 1.32, 1.15, .32); tree(-.62, 1.55, .95, .27, 1); tree(.62, 1.55, 1.10, .30, 2); tree(1.52, 1.52, 1.35, .33); tree(-1.66, .42, .62, .19, 1)
tree(-1.45, -1.75, .42, .13, 1); tree(1.60, -1.76, .48, .15, 0)
# fence
for i in range(10): box(-1.93+.0, 1.0-i*.11, .0, .018, .028, .2, white, .003)
box(-1.93, .5, .13, .012, 1.05, .022, white, .003)

def car(x, y, m, rot=0):
    e = bpy.data.objects.new("car", None); C.objects.link(e); e.location = (x, y, .017); e.rotation_euler[2] = rot; parts = [box(0, 0, .05, .56, .27, .13, m, .045, seg=6), box(-.02, 0, .16, .36, .245, .125, m, .05, seg=6), box(-.02, 0, .185, .368, .20, .072, glass if not night else black, .02), box(-.02, 0, .185, .27, .252, .072, glass if not night else black, .02), box(0, 0, .055, .585, .22, .03, steel, .01)]
    lm = mat("head", (1, .85, .6), .2, 0, 5, 0, emit=12 if night else .3, snow=False); tm = mat("tail", (.8, .03, .02), .2, 0, 5, 0, emit=4 if night else 0, snow=False)
    for s in (-1, 1): parts += [ball(.272, s*.09, .125, .022, lm, 3, (.5, 1, 1)), ball(-.272, s*.09, .125, .018, tm, 3, (.5, 1, 1))] + [rod((q, s*.115, .052), (q, s*.145, .052), .052, black, n=28) for q in (-.17, .17)] + [rod((q, s*.14, .052), (q, s*.149, .052), .028, steel, n=20) for q in (-.17, .17)]
    for o in parts: o.parent = e
car(-.82, -1.15, red); car(1.28, -.76, cream, math.pi)

def person(x, y, m, m2, umb=None):
    for s in (-1, 1): rod((x+s*.017, y, .045), (x+s*.017, y, .13), .015, m2)
    rod((x, y, .12), (x, y, .225), .036, m, .026); ball(x, y, .225, .027, m, 3); ball(x, y, .272, .029, skin, 3); ball(x, y+.005, .281, .029, black, 3, (1.03, 1, .8)); [rod((x+s*.03, y, .21), (x+s*.047, y-.01, .135), .010, m) for s in (-1, 1)]
    if umb: rod((x+.045, y-.01, .15), (x+.03, y, .40), .004, steel); o = rod((x+.03, y, .345), (x+.03, y, .42), .135, umb, .004, 8)
person(-.30, -.42, blue, black, yellow if wet or snowy else None); person(.02, -.47, yellow, blue, red if wet or snowy else None); person(.80, -.40, white, timber, blue if wet else None)
if snowy: ball(-1.62, -.05, .09, .095, snowm); ball(-1.62, -.05, .235, .066, snowm); [ball(-1.62+s*.02, -.112, .255, .008, black, 2) for s in (-1, 1)]; rod((-1.62, -.11, .235), (-1.62, -.165, .232), .010, yellow, .002)

# ---- sky props on brass wires
brass = mat("brass", (.75, .52, .22), .25, .05, 10, 0, metal=1, snow=False)
def cloud(x, y, z, s):
    parts = [(0, 0, 0, .40), (-.42, .02, -.07, .29), (.42, 0, -.06, .31), (-.18, .03, .20, .30), (.20, .02, .18, .27), (-.70, 0, -.13, .18), (.70, 0, -.13, .19), (.05, -.16, -.06, .29), (-.3, -.12, -.1, .23), (.32, -.12, -.1, .23)]
    for a, b, c, r in parts:
        r *= s; o = ball(x+a*s, y+b*s, z+c*s, r, cotton, 5)
        for q in o.data.vertices: q.co *= 1+.10*noise.noise(q.co*9/s+Vector((a*9, b*9, c*9)))+.05*noise.noise(q.co*26/s)
        n = int(26000*(r/.35)**2); d = rng.normal(0, 1, (n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; blades(d*r*rng.uniform(.96, 1.05, n)[:, None]+(x+a*s, y+b*s, z+c*s), d, .055*s, .0045, cotton, 1.3)
def orb(x, y, z, r):
    ball(x, y, z, r, mat("orb", (1, .86, .58) if night else (1, .25, .0), .5, .05, 7, .12, emit=2.6 if night else .0, snow=False), 5)
if sky == "clear": orb(.75, .9, 2.35, .36); rod((.75, .9, .8), (.75, .9, 2.05), .010, brass)
if sky == "partly": orb(.78, 1.0, 2.42, .36); rod((.78, 1.0, .8), (.78, 1.0, 2.1), .010, brass); cloud(.18, .55, 2.10, .78); rod((.2, .7, .8), (.2, .6, 2.0), .010, brass)
if sky in ("cloudy", "rain", "snow"):
    cloud(-.35, .35, 2.18, 1.12); cloud(.95, .75, 2.36, .74); rod((.2, .7, .8), (.1, .5, 2.05), .010, brass)
if wet:
    drop = mat("drop", (.16, .42, .85), .06, 0, 5, 0, trans=.35, snow=False)
    for i in range(120):
        x, y, z = rng.uniform(-1.25, 1.55), rng.uniform(-.75, 1.1), rng.uniform(.25, 1.9); l = rng.uniform(.16, .27); rod((x, y, z), (x+.012, y, z+l), .017, drop, .004, 10)
    pud = mat("puddle", (.05, .06, .07), .03, 0, 3, 0, coat=1); [ball(x, y, .0165, r, pud, 4, (1.5, .8, .02)) for x, y, r in ((-.1, -1.05, .2), (1.1, -1.15, .15), (-1.5, -.8, .13), (.55, -.8, .1))]
if snowy: [ball(rng.uniform(-1.6, 1.7), rng.uniform(-1.4, 1.3), rng.uniform(.2, 1.9), rng.uniform(.014, .028), snowm, 2) for _ in range(170)]

# ---- studio
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -.42)); fl = bpy.context.object; fl.is_shadow_catcher = True
def light(kind, loc, e, col, size=1, aim=(0, 0, .5)):
    d = bpy.data.lights.new("l", kind); d.energy = e; d.color = col; o = bpy.data.objects.new("l", d); C.objects.link(o); o.location = loc; o.rotation_euler = (Vector(aim)-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    if kind == "AREA": d.size = size
    if kind == "SUN": d.angle = size
    if kind == "POINT": d.shadow_soft_size = size
w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
dull = sky in ("cloudy", "rain", "snow")
if night:
    bg.inputs[0].default_value = (.10, .16, .34, 1); bg.inputs[1].default_value = .55; light("AREA", (-5, -3, 7), 330, (.45, .60, 1), 3); light("AREA", (5, 4, 5), 220, (.5, .6, 1), 2)
    light("POINT", (-.10, -1.27, .88), 7, (1, .66, .32), .04); light("POINT", (.85, -.25, .42), 3, (1, .7, .4), .05); light("POINT", (-.35, -.2, .45), 2.5, (1, .7, .4), .05)
elif dull: bg.inputs[0].default_value = (.80, .88, 1, 1); bg.inputs[1].default_value = .75; light("AREA", (-4, -4, 7), 620, (1, .98, .95), 5); light("AREA", (5, 3, 5), 200, (.8, .9, 1), 3)
else: bg.inputs[0].default_value = (.70, .84, 1, 1); bg.inputs[1].default_value = .62; light("SUN", (-5, -4.5, 6.5), 3.9, (1, .90, .74), .03); light("AREA", (5, 3, 5), 160, (.8, .9, 1), 3)
cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); C.objects.link(co); S.camera = co; cam.lens = 100
aim = Vector((0, 0, .72)); a = math.radians(-62); el = math.radians(25); D = 17.6; co.location = aim+Vector((math.cos(a)*math.cos(el), math.sin(a)*math.cos(el), math.sin(el)))*D
co.rotation_euler = (aim-co.location).to_track_quat("-Z", "Y").to_euler(); cam.dof.use_dof = True; cam.dof.focus_distance = (co.location-Vector((.1, -.35, .4))).length; cam.dof.aperture_fstop = .19
R = S.render; R.engine = "CYCLES"; R.resolution_x = R.resolution_y = res; R.film_transparent = True; R.use_border = True; R.use_crop_to_border = True; R.border_min_x = 0; R.border_max_x = 1; R.border_min_y = .08; R.border_max_y = .86; R.filepath = out; R.image_settings.file_format = "PNG"; R.image_settings.color_mode = "RGBA"
S.cycles.samples = spp; S.cycles.use_denoising = True; S.cycles.device = "CPU"; S.cycles.sample_clamp_indirect = 4; S.view_settings.view_transform = "AgX"; S.view_settings.look = "AgX - Medium High Contrast"; S.view_settings.exposure = .55 if night else .5
t = time.time(); bpy.ops.render.render(write_still=True); print("DONE", sky, tod, round(time.time()-t))
