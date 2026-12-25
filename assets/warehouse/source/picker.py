"""Build an original skinned, vertex-coloured worker with Blender 4.3 in background mode."""
import math
from pathlib import Path

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
root = Path(__file__).resolve().parents[3]
vertices, faces, shades, weights = [], [], [], {}
navy = "23324A"
trouser = "2E394A"
pocket = "3D4A5B"
skin = "AE6C47"
orange = "FF671C"
silver = "E9ECD6"
boot = "24252A"
helmet = "FFB513"
bone = "pelvis"


def paint(face, color):
    faces.append(face)
    shades.append(color)


def loft(rings, color, n=16):
    base = len(vertices)
    for i, (x, y, z, w, d) in enumerate(rings):
        for j in range(n):
            a = math.tau * j / n
            weights.setdefault(bone, []).append(len(vertices))
            vertices.append((x + w * math.cos(a), -z + d * math.sin(a), y))
        if i:
            k = base + (i-1)*n
            for j in range(n):
                a, b = k+j, k+(j+1)%n
                paint((a,b,b+n,a+n), color if isinstance(color,str) else color[i-1])
    paint(tuple(reversed(range(base,base+n))), color if isinstance(color,str) else color[0])
    paint(tuple(range(len(vertices)-n,len(vertices))), color if isinstance(color,str) else color[-1])


def ball(x, y, z, w, h, d, color, n=12):
    rings = []
    for i in range(9):
        a = (i/8-.5)*3.10
        rings.append((x,y+math.sin(a)*h,z,math.cos(a)*w,math.cos(a)*d))
    loft(rings,color,n)


def patch(x, y, z, w, h, d, color):
    loft([(x,y-h/2,z,w,d),(x,y+h/2,z,w,d)],color,8)


loft([(0,.817,0,.17,.129),(0,.94,0,.192,.127),(0,1.06,0,.17,.123)],trouser)
bone = "chest"
loft([(0,y,z,w,d) for y,z,w,d in [
    (.94,0,.203,.151),(.963,0,.205,.153),(1.006,0,.197,.145),(1.02,0,.195,.145),
    (1.076,0,.19,.14),(1.16,.003,.187,.14),(1.21,.006,.2,.144),(1.26,.011,.21,.148),
    (1.36,.022,.228,.144),(1.437,.014,.212,.126),(1.468,.01,.117,.097)]],
    [navy,orange,orange,silver,orange,orange,silver,orange,orange,orange],24)
for side in (-1,1):
    for front in (-1,1):
        loft([(side*x,y,z+front*d,.024,.014) for x,y,z,d in
              [(.105,1.235,.01,.129),(.117,1.36,.022,.127),(.114,1.431,.012,.111),(.085,1.467,.01,.073)]],silver,10)
    patch(.14*side,1.117,.116,.051,.066,.015,"E35C16")
    patch(.14*side,1.15,.123,.053,.018,.016,orange)
patch(-.058,1.326,.17,.035,.048,.01,silver)
patch(-.058,1.334,.18,.022,.017,.003,navy)
patch(0,1.145,.151,.006,.179,.012,navy)
patch(0,1.475,.018,.08,.154,.078,skin)
ball(0,1.46,.015,.096,.05,.095,navy)
bone = "head"
loft([(0,1.517,.067,.056,.059),(0,1.56,.031,.096,.112),(0,1.655,.022,.113,.12),
      (0,1.744,.014,.112,.109),(0,1.776,.014,.07,.073)],skin)
ball(0,1.679,-.038,.114,.129,.099,"29232A")
ball(0,1.615,.146,.02,.026,.02,skin)
patch(0,1.565,.138,.021,.005,.004,"663E32")
for s in (-1,1):
    ball(.11*s,1.618,.017,.016,.03,.021,skin)
    ball(.045*s,1.648,.134,.012,.006,.005,"302127")
    patch(.046*s,1.666,.135,.023,.007,.006,"462A20")
loft([(0,1.696,.016,.142,.16),(0,1.735,.016,.138,.152),(0,1.795,.01,.113,.123),
      (0,1.828,.007,.073,.084),(0,1.84,.006,.023,.026)],helmet,24)
loft([(0,1.694,.052,.159,.2),(0,1.709,.051,.158,.197)],helmet,24)
for s in [-1,0,1]:
    ball(.05*s,1.773,.012,.019,.071-.006*abs(s),.119,helmet)
# Reflective trims, clipped radio and safety glasses share the vertex palette.
for s in (-1, 1):
    patch(.049*s, 1.65, .137, .048, .043, .011, "21374B")
    patch(.05*s, 1.655, .147, .038, .012, .002, "516D81")
    patch(.099*s, 1.657, .082, .009, .012, .065, "1A2936")
    patch(.119*s, 1.724, .057, .012, .015, .054, navy)
patch(0, 1.653, .147, .016, .008, .006, navy)
patch(0, 1.742, .163, .039, .036, .005, silver)
patch(0, 1.742, .168, .026, .012, .003, "097BA7")
bone = "chest"
patch(.077, 1.339, .161, .036, .091, .021, navy)
patch(.09, 1.401, .162, .004, .054, .006, boot)
for i in range(3):
    patch(.076, 1.316+i*.011, .182, .022, .004, .003, "708195")
patch(.076, 1.36, .182, .02, .01, .002, "3FD3C4")
patch(0, 1.289, -.132, .079, .043, .007, navy)
for i, length in enumerate((.038, .059)):
    patch(0, 1.28+i*.017, -.139, length, .007, .003, silver)

# The bind pose has vertical limbs. The browser uses the same segment lengths
# for the analytic elbow and knee solvers. Hand pivots sit at the grip centre.
for s, suffix in [(-1,"L"), (1,"R")]:
    bone = "arm"+suffix
    x = s*.218
    ball(x,1.395,.006,.084,.085,.089,navy)
    loft([(x,y,0,w,d) for y,w,d in [
        (1.185,.074,.074),(1.198,.077,.078),(1.233,.072,.077),
        (1.252,.076,.08),(1.332,.085,.089),(1.405,.078,.083)]],
        [navy,pocket,navy,navy,navy],12)
    loft([(x,1.059,0,.052,.056),(x,1.142,.001,.064,.069),(x,1.213,0,.066,.069)],skin,12)
    bone = "fore"+suffix
    ball(x,1.076,0,.055,.058,.057,skin)
    loft([(x,y,0,w,d) for y,w,d in [
        (.788,.039,.041),(.848,.038,.044),(.965,.055,.056),
        (1.015,.058,.059),(1.077,.051,.052)]],skin,12)
    loft([(x,y,0,r,r) for y,r in [(.771,.048),(.81,.047),(.82,.046),(.827,.044)]],
         [navy,orange,navy],12)
    bone = "palm"+suffix
    ball(x,.75,0,.055,.073,.057,"303E4B",10)
    for i in range(4):
        z=(i-1.5)*.023
        loft([(x-s*.031,.68,z,.018,.011),(x,.693,z,.029,.012),
              (x+s*.011,.734,z,.036,.013)],"192938",7)
    ball(x-s*.039,.742,.044,.024,.043,.021,"253849",8)
    patch(x+s*.049,.759,0,.007,.026,.031,pocket)
    patch(x+s*.055,.759,0,.003,.008,.023,"FDA93D")

    bone = "leg"+suffix
    x = .103*s
    loft([(x,y,z,w,d) for y,z,w,d in [
        (.465,.008,.074,.082),(.51,.012,.086,.088),(.56,.002,.081,.084),
        (.594,.005,.088,.09),(.793,0,.103,.111),(.941,0,.099,.112)]],
        [trouser,trouser,pocket,trouser,trouser],14)
    patch(s*.194,.718,.008,.023,.157,.071,pocket)
    patch(s*.201,.769,.008,.024,.037,.08,navy)
    patch(s*.225,.77,.008,.002,.009,.035,silver)
    bone="shin"+suffix
    ball(x,.51,0,.083,.094,.085,trouser,10)
    loft([(x,y,z,w,d) for y,z,w,d in [
        (.123,0,.068,.069),(.176,0,.074,.078),(.198,0,.073,.077),(.223,0,.075,.08),
        (.243,0,.071,.076),(.336,-.008,.082,.088),(.459,.007,.073,.076),(.514,0,.074,.079)]],
        [trouser,pocket,silver,trouser,trouser,trouser,trouser],12)
    patch(x,.484,.077,.06,.112,.018,navy)
    bone = "boot"+suffix
    loft([(x,y,z,w,d) for y,z,w,d in [
          (.003,.044,.084,.146),(.024,.044,.088,.153),(.034,.044,.088,.153),
          (.052,.044,.086,.15),(.092,.043,.082,.143),(.133,.012,.075,.106),(.18,-.006,.073,.086)]],
          ["141C24",pocket,"121821",boot,boot,boot],16)
    for idx in range(3):
        patch(x,.138-.012*idx,.108+.017*idx,.047,.008,.01,pocket)
    patch(x,.071,.18,.056,.024,.01,"121921")

mesh=bpy.data.meshes.new("Worker")
mesh.from_pydata(vertices,[],faces)
mesh.update()
colors=mesh.color_attributes.new(name="Tint",type="BYTE_COLOR",domain="CORNER")
for poly, shade in zip(mesh.polygons, shades, strict=True):
    poly.use_smooth=len(poly.vertices)==4
    rgb=tuple(int(shade[i:i+2],16)/255 for i in (0,2,4))
    for index in poly.loop_indices:
        colors.data[index].color_srgb=(*rgb,1.0)
obj=bpy.data.objects.new("Picker",mesh)
bpy.context.collection.objects.link(obj)
material=bpy.data.materials.new("Workwear")
material.use_nodes=True
nodes=material.node_tree.nodes
tint=nodes.new("ShaderNodeVertexColor")
tint.layer_name="Tint"
shader=nodes.get("Principled BSDF")
shader.inputs["Roughness"].default_value=.69
material.node_tree.links.new(tint.outputs["Color"],shader.inputs["Base Color"])
mesh.materials.append(material)
arm=bpy.data.armatures.new("Skeleton")
rig=bpy.data.objects.new("Rig",arm)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig
bpy.ops.object.mode_set(mode="EDIT")


def joint(name,x,z,parent=None):
    obj_bone=arm.edit_bones.new(name)
    obj_bone.head=(x,0,z)
    obj_bone.tail=(x,0,z+.16)
    if parent:
        obj_bone.parent=arm.edit_bones[parent]


joint("pelvis",0,.935)
joint("chest",0,.955,"pelvis")
joint("head",0,1.5,"chest")
for s,suffix in [(-1,"L"),(1,"R")]:
    joint("arm"+suffix,.218*s,1.408,"chest")
    joint("fore"+suffix,.218*s,1.076,"arm"+suffix)
    joint("palm"+suffix,.218*s,.744,"fore"+suffix)
    joint("leg"+suffix,.103*s,.935,"pelvis")
    joint("shin"+suffix,.103*s,.514,"leg"+suffix)
    joint("boot"+suffix,.103*s,.093,"shin"+suffix)
bpy.ops.object.mode_set(mode="OBJECT")
for name, vs in weights.items():
    obj.vertex_groups.new(name=name).add(vs,1.0,"REPLACE")
obj.parent=rig
obj.modifiers.new("Bones","ARMATURE").object=rig
bpy.ops.export_scene.gltf(filepath=str(root/"apps/web/public/picker.glb"), export_format="GLB",
                          export_animations=False, export_skins=True, export_yup=True)
