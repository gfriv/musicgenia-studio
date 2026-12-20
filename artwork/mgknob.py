"""Blender 5.2. Run with blender --background --factory-startup --threads 2 --python mgknob.py"""
from pathlib import Path
from math import cos, sin, pi, radians
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().with_suffix(".png")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.render.threads_mode = "FIXED"
scene.render.threads = 2
scene.cycles.device = "CPU"
scene.cycles.samples = 13
scene.cycles.time_limit = 20.0
scene.cycles.seed = 13
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.cycles.max_bounces = 2
scene.cycles.diffuse_bounces = 1
scene.cycles.glossy_bounces = 2
scene.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
scene.cycles.filter_width = 1.15
scene.render.resolution_x = scene.render.resolution_y = 400
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "8"
scene.render.image_settings.compression = 50
scene.render.filepath = str(OUT)
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = -0.35


def grey(v):
    return (0.968*v, 0.985*v, v, 1)


def shader(tree, name, **props):
    node = tree.nodes.new("ShaderNode"+name)
    for k,v in props.items():
        setattr(node, k, v)
    return node


def metal(name, value, rough, radial=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    link = tree.links.new
    bsdf = tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = grey(value)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.985
    if not radial:
        return mat
    tangent = shader(tree, "Tangent", direction_type='RADIAL', axis='Z')
    link(tangent.outputs[0], bsdf.inputs["Tangent"])
    bsdf.inputs["Anisotropic"].default_value = 0.84
    bsdf.inputs["Anisotropic Rotation"].default_value = .25
    coords = shader(tree, "TexCoord")
    plane = shader(tree, "VectorMath", operation='MULTIPLY')
    link(coords.outputs["Object"],plane.inputs[0])
    plane.inputs[1].default_value=(1,1,0)
    radius = shader(tree,"VectorMath",operation="LENGTH")
    link(plane.outputs[0], radius.inputs[0])

    def op(name, x, y=None):
        node=shader(tree,"Math",operation=name)
        for i,k in enumerate([x,y]):
            if k is None:
                continue
            if isinstance(k,(int,float)):
                node.inputs[i].default_value=k
            else:
                link(k,node.inputs[i])
        return node.outputs[0]

    r=radius.outputs["Value"]
    a=op('SINE',op('MULTIPLY',r,2*pi*57))
    b=op('SINE',op('MULTIPLY',r,2*pi*82.3))
    milling=op('ADD',a,op('MULTIPLY',b,.28))
    bump=shader(tree,'Bump')
    bump.inputs['Strength'].default_value=.13
    bump.inputs['Distance'].default_value=.00017
    link(milling,bump.inputs['Height'])
    link(bump.outputs['Normal'],bsdf.inputs['Normal'])
    link(op('ADD',rough,op('MULTIPLY',milling,.007)),bsdf.inputs["Roughness"])
    link(op('ADD',value,op('MULTIPLY',milling,.073)),bsdf.inputs["Base Color"])
    return mat


face = metal("Circular satin cut",.81,.36,True)
polish = metal("Diamond turned rim",.91,.145)
satin = metal("Shoulder",.65,.23)
dark = metal("Shadow line",.17,.23)
flank = metal("Straight fluting",.65,.29)
base = metal("Lower bevel",.45,.22)


def turn(name, profile, segments, flutes=0):
    # Each ring is radius, elevation, groove depth and material towards the next ring.
    verts,faces,indices,slots = [],[],[],[]
    for radius,z,depth,mat in profile:
        if mat not in slots:
            slots.append(mat)
        for j in range(segments):
            theta = 2*pi*j/segments
            rr = radius - depth * (.5-.5*cos(theta*flutes))**.81
            verts.append((rr*cos(theta),rr*sin(theta),z))
    for k,(_,_,_,mat) in enumerate(profile[:-1]):
        for j in range(segments):
            p=k*segments+j
            q=k*segments+(j+1)%segments
            faces.append((p,p+segments,q+segments,q))
            indices.append(slots.index(mat))
    faces.append(tuple(range(segments)))
    indices.append(0)
    bottom=(len(profile)-1)*segments
    faces.append(tuple(range(bottom+segments-1,bottom-1,-1)))
    indices.append(slots.index(profile[-1][3]))
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    for mat in slots:
        mesh.materials.append(mat)
    for p,i in zip(mesh.polygons,indices):
        p.material_index=i
        p.use_smooth=True


turn("Machined dial",[
    (.008, .330,0,face),
    (.884, .330,0,face),
    (.892, .330,0,polish),
    (.898, .329,0,polish),
    (.902, .323,0,dark),
    (.906, .319,0,dark),
    (.909, .319,0,polish),
    (.914, .325,0,polish),
    (.917, .327,0,satin),
    (.925, .327,0,satin),
    (.944, .327,0,polish),
    (.952, .325,0,polish),
    (.961, .319,0,polish),
    (.990, .290,0,polish),
    (.996, .281,0,satin),
    (.998, .276,0,satin),
    (.998, .263,0,dark),
    (.993, .258,0,dark),
    (.988, .251,0,dark),
    (.988, .235,0,dark),
],384)
turn("Precision grip",[
    (.985, .255,0,polish),
    (.997, .247,.005,flank),
    (1.0, .234,.017,flank),
    (1.0, .220,.018,flank),
    (1.0,-.249,.018,flank),
    (1.0,-.267,.017,flank),
    (.997,-.276,.006,polish),
    (.989,-.283,0,base),
    (.988,-.291,0,dark),
    (.984,-.296,0,base),
    (.982,-.304,0,polish),
    (.970,-.317,0,base),
    (.953,-.325,0,base)
], 117*8,117)


def aim(obj, location, target=(0,0,0)):
    obj.location = location
    obj.rotation_euler = (Vector(target)-Vector(location)).to_track_quat('-Z','Y').to_euler()


cam=bpy.data.cameras.new("Product orthographic")
camera=bpy.data.objects.new("Camera",cam)
scene.collection.objects.link(camera)
angle=radians(11.5)
aim(camera,(0,-10*sin(angle),10*cos(angle)),(0,0,.022))
cam.type='ORTHO'
cam.ortho_scale=2.28
scene.camera=camera
world=bpy.data.worlds.new("Charcoal cyclorama")
scene.world=world
world.use_nodes=True
bg=world.node_tree.nodes.get('Background')
bg.inputs["Color"].default_value=(.165,.176,.19,1)
bg.inputs["Strength"].default_value=.65


def panel(name,pos,watts,width,height,color=(1,1,1),roll=0):
    light=bpy.data.lights.new(name,'AREA')
    light.shape='RECTANGLE'
    light.size=width
    light.size_y=height
    light.energy=watts
    light.color=color
    obj=bpy.data.objects.new(name,light)
    scene.collection.objects.link(obj)
    aim(obj,pos)
    obj.rotation_euler.rotate_axis("Z",radians(roll))


panel("Broad key",(-3.2,3.8,5.6),610,3.15,4.1,(1,.965,.91),18)
panel("Right strip",(4.1,-.8,3.2),290,1.3,4.0,(.84,.91,1),-13)
panel("Lower bounce",(-1.3,-4.7,.1),170,3.0,2.4,(.93,.958,1))
panel("Low strip",(2.7,-3.1,-2.5),116,1.2,3.6,(.9,.94,1))
panel("Left kicker",(-2.8,-1.7,-3.0),96,1.5,2.8,(1,.96,.91))
panel("Ceiling blade",(.7,4.0,1.0),235,4.6,.8,(1,.966,.9))
panel("Axial fill",(.4,.1,6.7),19,2.4,1.3)
bpy.ops.render.render(write_still=True)
