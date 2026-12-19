import { expect, it } from "vitest";
import { z } from "zod";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Box3, Mesh, Vector3 } from "three";
import { Scene, SceneDraft } from "../../src/media/types.js";
import { lionPrompt, seatedLion } from "../../src/media/lion.js";
import { encodeGLB } from "../../src/media/glb.js";

it("repairs generated camera and light vectors without weakening explicit input validation", () => {
  const invalid = {
    ...seatedLion(),
    camera: [null, null, null],
    light: [null, null, null],
  };
  expect(Scene.safeParse(invalid).success).toBe(false);
  const p = Scene.parse(SceneDraft.parse(invalid));
  expect(p.camera).toEqual([5, -7, 4]);
  expect(p.light).toEqual([3, -4, 6]);
  expect(
    z.toJSONSchema(SceneDraft, { target: "draft-7" }).properties?.camera,
  ).toMatchObject({ items: { type: "number" }, minItems: 3, maxItems: 3 });
});
it("recognizes a plain model request without consuming custom scenes", () => {
  expect(lionPrompt("Create lion 3d model")).toBe(true);
  expect(lionPrompt("Create a 3D model of a lion")).toBe(true);
  expect(lionPrompt("Create a 3D lion running in snow")).toBe(false);
});
it("loads a self-contained 3D lion with a connected tail", async () => {
  const p = seatedLion(),
    bytes = encodeGLB(p);
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    "",
  );
  scene.updateMatrixWorld();
  const tail: Mesh[] = [];
  let count = 0;
  scene.traverse((n) => {
    if (n instanceof Mesh) {
      count++;
      if (n.name.startsWith("cylinder")) tail.push(n);
    }
  });
  expect(count).toBe(p.objects.length);
  expect(tail).toHaveLength(5);
  for (let i = 1; i < tail.length; i++) {
    const prev = tail[i - 1]!.localToWorld(new Vector3(0, 0, 1));
    const next = tail[i]!.localToWorld(new Vector3(0, 0, -1));
    expect(prev.distanceTo(next)).toBeLessThan(0.19);
  }
  expect(
    new Box3().setFromObject(scene).getSize(new Vector3()).y,
  ).toBeGreaterThan(4);
});
