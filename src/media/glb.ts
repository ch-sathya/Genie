import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  IcosahedronGeometry,
  PlaneGeometry,
  Quaternion,
  TorusGeometry,
  Vector3,
} from "three";
import type { Recipe } from "./types.js";
import { ensure } from "../domain/fs.js";

// Shared unit geometry in Blender axes. Rotate the scene root to glTF Y-up.
export function encodeGLB(scene: Extract<Recipe, { kind: "scene" }>) {
  const nodes: object[] = [],
    meshes: object[] = [],
    materials: object[] = [],
    accessors: object[] = [],
    bufferViews: object[] = [],
    chunks: Buffer[] = [];
  const known = new Map<string, { POSITION: number; NORMAL: number }>(),
    palette = new Map<string, number>();
  let offset = 0;
  const unit = {
    sphere: () => new IcosahedronGeometry(1, 2),
    cone: () => new ConeGeometry(1, 2, 24).rotateX(Math.PI / 2),
    cylinder: () => new CylinderGeometry(1, 1, 2, 24).rotateX(Math.PI / 2),
    torus: () => new TorusGeometry(1, 0.25, 16, 48),
    plane: () => new PlaneGeometry(2, 2),
    cube: () => new BoxGeometry(2, 2, 2),
  };
  for (const o of scene.objects) {
    let attributes = known.get(o.shape);
    if (!attributes) {
      const raw = unit[o.shape](),
        g = raw.index ? raw.toNonIndexed() : raw;
      g.computeVertexNormals();
      g.computeBoundingBox();
      const bounds = g.boundingBox!;
      function add(name: string) {
        const attr = g.getAttribute(name),
          data = Buffer.from(
            attr.array.buffer,
            attr.array.byteOffset,
            attr.array.byteLength,
          );
        const bufferView =
          bufferViews.push({
            buffer: 0,
            byteOffset: offset,
            byteLength: data.length,
            target: 34962,
          }) - 1;
        chunks.push(data);
        offset += data.length;
        return (
          accessors.push({
            bufferView,
            componentType: 5126,
            count: attr.count,
            type: "VEC3",
            ...(name === "position"
              ? { min: bounds.min.toArray(), max: bounds.max.toArray() }
              : {}),
          }) - 1
        );
      }
      attributes = { POSITION: add("position"), NORMAL: add("normal") };
      known.set(o.shape, attributes);
    }
    const key = [o.color, o.metallic, o.roughness].join("/");
    let material = palette.get(key);
    if (material === undefined) {
      material =
        materials.push({
          pbrMetallicRoughness: {
            baseColorFactor: [...new Color(o.color).toArray(), 1],
            metallicFactor: o.metallic,
            roughnessFactor: o.roughness,
          },
          doubleSided: true,
        }) - 1;
      palette.set(key, material);
    }
    const mesh = meshes.push({ primitives: [{ attributes, material }] }) - 1;
    const [x, y, z] = o.rotation,
      rad = Math.PI / 180;
    const rotation = new Quaternion().setFromEuler(
      new Euler(x * rad, y * rad, z * rad, "ZYX"),
    );
    nodes.push({
      name: o.shape + " " + (mesh + 1),
      mesh,
      translation: o.location,
      rotation: rotation.toArray(),
      scale: o.scale,
    });
  }
  const root = nodes.length;
  nodes.push({
    name: "Genie",
    children: nodes.map((_, i) => i),
    rotation: new Quaternion()
      .setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)
      .toArray(),
    extras: { camera: scene.camera, light: scene.light },
  });
  const json = Buffer.from(
    JSON.stringify({
      asset: { version: "2.0", generator: "Genie" },
      scene: 0,
      scenes: [{ nodes: [root] }],
      nodes,
      meshes,
      materials,
      accessors,
      bufferViews,
      buffers: [{ byteLength: offset }],
    }),
  );
  const padding = Buffer.alloc((4 - (json.length % 4)) % 4, 32),
    size = json.length + padding.length;
  const header = Buffer.alloc(20),
    bin = Buffer.alloc(8);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + size + offset, 8);
  header.writeUInt32LE(size, 12);
  header.write("JSON", 16);
  bin.writeUInt32LE(offset);
  bin.write("BIN\0", 4);
  const bytes = Buffer.concat([header, json, padding, bin, ...chunks]);
  ensure(
    bytes.length === bytes.readUInt32LE(8) &&
      offset > 0 &&
      meshes.length === scene.objects.length,
    "Invalid scene encoding",
  );
  return bytes;
}
