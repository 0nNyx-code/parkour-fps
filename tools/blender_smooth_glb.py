#!/usr/bin/env python3
"""
Blender 4.5+ headless smoothing pass for GLB decor assets.

What it does per mesh:
  1. Smooth-by-angle (keeps hard edges sharp, smooths curved surfaces).
  2. Bevel modifier on angle edges (small chamfer so edges catch light).
  3. Weighted Normal modifier (area-weighted custom normals, keeps sharp).
  4. Applies modifiers and exports glTF 2.0 GLB.

Usage:
  blender -b --python tools/blender_smooth_glb.py -- \
    --input public/decor-pp --output /tmp/asset-upgraded \
    --angle 35 --segments 2

This is a visual-shading/edge upgrade, not a high-poly bake. It does not add
new sculpt detail; use it before a retopo+bake pass if you have a high-poly source.
"""
import argparse
import math
import os
import sys

import bpy


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    p = argparse.ArgumentParser(description="Smooth/bevel/weighted-normal GLB pass")
    p.add_argument("--input", required=True, help="input file or directory")
    p.add_argument("--output", required=True, help="output directory (mirrors structure)")
    p.add_argument("--angle", type=float, default=35.0, help="smooth-by-angle / bevel angle in degrees")
    p.add_argument("--segments", type=int, default=2, help="bevel segments")
    p.add_argument("--bevel-min", type=float, default=0.004, help="minimum bevel width in meters")
    p.add_argument("--bevel-max", type=float, default=0.06, help="maximum bevel width in meters")
    p.add_argument("--bevel-ratio", type=float, default=0.002, help="bevel width = max_dim * ratio (clamped)")
    p.add_argument("--no-bevel", action="store_true", help="skip bevel; smooth by angle + weighted normals only")
    return p.parse_args(argv)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def process_file(src, dst, args):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    bpy.context.view_layer.update()

    if any(o.type == "ARMATURE" for o in bpy.context.scene.objects):
        print(f"SKIP armature {src}")
        return

    processed = 0

    # Group by mesh datablock so shared meshes stay shared; otherwise glTF export
    # emits one primitive per object and draw calls multiply.
    groups = {}
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        if obj.data.shape_keys:
            print(f"SKIP shape-keys {obj.name}")
            continue
        groups.setdefault(obj.data, []).append(obj)

    for data, objs in groups.items():
        base = objs[0]
        if len(objs) > 1:
            # One private copy for the group; all objects share it again.
            working = data.copy()
            base.data = working
        else:
            working = data

        for o in bpy.context.selected_objects:
            o.select_set(False)
        base.select_set(True)
        bpy.context.view_layer.objects.active = base

        max_dim = max(base.dimensions) if base.dimensions.length else 1.0
        width = min(args.bevel_max, max(args.bevel_min, max_dim * args.bevel_ratio))

        if not args.no_bevel:
            bevel = base.modifiers.new("SoftEdges", "BEVEL")
            bevel.width = width
            bevel.segments = args.segments
            bevel.limit_method = "ANGLE"
            bevel.angle_limit = math.radians(args.angle)
            bevel.harden_normals = True

        wn = base.modifiers.new("WeightedNormals", "WEIGHTED_NORMAL")
        wn.keep_sharp = True
        wn.weight = 50
        wn.thresh = 0.01

        try:
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(args.angle))
        except Exception as exc:
            print(f"SMOOTH_BY_ANGLE_FALLBACK {base.name}: {exc}")
            bpy.ops.object.shade_smooth()

        for modifier in list(base.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=modifier.name)
            except Exception as exc:
                print(f"APPLY_FAILED {base.name}/{modifier.name}: {exc}")

        for o in objs:
            o.data = working
        processed += 1

    os.makedirs(os.path.dirname(dst) or ".", exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_extras=True,
        use_selection=False,
    )
    print(f"PROCESSED {src} -> {dst} meshes={processed}")


def main():
    args = parse_args()
    if os.path.isdir(args.input):
        files = []
        for root, _, names in os.walk(args.input):
            for name in sorted(names):
                if name.lower().endswith(".glb"):
                    files.append(os.path.join(root, name))
    else:
        files = [args.input]

    for src in files:
        rel = os.path.relpath(src, args.input if os.path.isdir(args.input) else os.path.dirname(args.input))
        dst = os.path.join(args.output, rel)
        process_file(src, dst, args)


if __name__ == "__main__":
    main()