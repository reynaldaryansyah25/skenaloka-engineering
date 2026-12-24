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
bone = "chest"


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
for s, suffix in [(-1,"L"),(1,"R")]:
    bone = "arm"+suffix
    ball(.226*s,1.37,.03,.085,.09,.089,navy)
    loft([(.254*s,1.205,.133,.071,.076),(.25*s,1.235,.121,.073,.077),
          (.239*s,1.325,.059,.087,.084),(.223*s,1.4,.029,.078,.082)], [pocket,navy,navy])
    loft([(.258*s,1.095,.216,.052,.067),(.258*s,1.144,.175,.057,.073),(.25*s,1.25,.115,.061,.064)],skin)
    ball(s*.258,1.116,.207,.054,.057,.059,skin)
    loft([(s*.229,1.022,.441,.039,.052),(s*.249,1.065,.312,.055,.107),
          (s*.256,1.115,.239,.06,.087),(s*.257,1.151,.215,.05,.049)],skin)
    ball(.225*s,1.009,.476,.054,.06,.071,"444F58")
    patch(.225*s,1.037,.439,.052,.023,.049,navy)
    bone="leg"+suffix
    loft([(.103*s,y,z,w,d) for y,z,w,d in [(.448,.023,.074,.085),(.492,.031,.084,.084),
          (.535,.011,.081,.081),(.58,.021,.087,.088),(.787,.004,.108,.113),(.935,0,.099,.111)]],trouser)
    patch(s*.194,.713,.008,.023,.157,.071,pocket)
    patch(s*.201,.768,.008,.024,.037,.08,navy)
    bone="shin"+suffix
    loft([(.103*s,y,z,w,d) for y,z,w,d in [(.103,0,.07,.07),(.17,0,.077,.078),(.2,0,.069,.076),
          (.218,-.009,.08,.079),(.341,-.006,.083,.088),(.45,.021,.072,.084),(.5,.018,.072,.079)]],trouser)
    loft([(.103*s,.03,.044,.087,.151),(.103*s,.067,.044,.087,.152),(.103*s,.111,.038,.084,.14),
          (.103*s,.147,.007,.079,.097),(.103*s,.2,-.009,.074,.086)],["121821",boot,boot,boot])
    for idx in range(3):
        patch(.103*s,.147-.011*idx,.107+.017*idx,.047,.008,.01,pocket)

mesh=bpy.data.meshes.new("Worker")
mesh.from_pydata(vertices,[],faces)
mesh.update()
colors=mesh.color_attributes.new(name="Tint",type="BYTE_COLOR",domain="CORNER")
for poly, shade in zip(mesh.polygons,shades):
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


joint("chest",0,.935)
joint("head",0,1.5,"chest")
for s,suffix in [(-1,"L"),(1,"R")]:
    joint("arm"+suffix,.225*s,1.382,"chest")
    joint("leg"+suffix,.103*s,.917)
    joint("shin"+suffix,.103*s,.47,"leg"+suffix)
bpy.ops.object.mode_set(mode="OBJECT")
for name, vs in weights.items():
    obj.vertex_groups.new(name=name).add(vs,1.0,"REPLACE")
obj.parent=rig
obj.modifiers.new("Bones","ARMATURE").object=rig
bpy.ops.export_scene.gltf(filepath=str(root/"apps/web/public/picker.glb"), export_format="GLB",
                          export_animations=False, export_skins=True, export_yup=True)
