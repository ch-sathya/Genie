import { Scene } from "./types.js";

export function lionPrompt(text: string) {
  return (
    /^(?:(?:please\s+)?(?:create|make|build|generate|design|model)\s+)?(?:an?\s+)?(?:(?:low[- ]poly|stylized|seated)\s+)?(?:(?:3d\s+)?(?:model\s+of\s+(?:a\s+)?)?lion(?:\s+3d)?(?:\s+model)?)(?:\s+(?:as\s+)?glb)?[.!?]*$/i.test(
      text.trim(),
    ) && /\b(3d|glb|model)\b/i.test(text)
  );
}

// Blender coordinates. The lion faces -Y with the paws on Z=0.
export function seatedLion() {
  const parts: object[] = [];
  const gold = "#e99a38",
    oat = "#ffda91",
    fur = "#d7812f",
    dark = "#3d201c",
    mane = "#873621";
  function part(
    color: string,
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    ry = 0,
    rx = 0,
    shape = "sphere",
  ) {
    parts.push({
      shape,
      color,
      location: [x, y, z],
      scale: [a, b, c],
      rotation: [rx, ry, 0],
      metallic: 0,
      roughness: 0.79,
      spin: 0,
    });
  }
  part(fur, 0, 0.4, 1.22, 0.9, 1.03, 1.2, 0, 19);
  part(gold, 0, 0.04, 1.76, 0.86, 0.83, 1.08, 0, 18);
  part(oat, 0, -0.61, 1.38, 0.49, 0.27, 0.8);
  for (const s of [-1, 1]) {
    part(gold, s * 0.76, 0.6, 0.79, 0.59, 0.73, 0.76);
    part(fur, s * 0.91, 0.14, 0.25, 0.39, 0.61, 0.25);
    part(gold, s * 0.46, -0.58, 0.9, 0.326, 0.37, 0.89, s * -4, 4);
    part(gold, s * 0.49, -0.82, 0.255, 0.414, 0.55, 0.255);
    for (const j of [-1, 0, 1])
      part(
        "#f4af52",
        s * 0.49 + j * 0.21,
        -1.19 + Math.abs(j) * 0.055,
        0.178,
        0.164,
        0.218,
        0.166,
      );
  }
  // A curved tail that rests beside the right haunch.
  const curve = [
    [0.45, 1.1, 0.54],
    [1.13, 1.28, 0.27],
    [1.65, 1.06, 0.17],
    [1.83, 0.58, 0.15],
    [1.82, 0.12, 0.21],
    [1.69, -0.27, 0.48],
  ];
  for (let i = 1; i < curve.length; i++) {
    const [x = 0, y = 0, z = 0] = curve[i - 1]!,
      [u = 0, v = 0, w = 0] = curve[i]!;
    const dx = u - x,
      dy = v - y,
      dz = w - z;
    part(
      gold,
      (x + u) / 2,
      (y + v) / 2,
      (z + w) / 2,
      0.105,
      0.105,
      Math.hypot(dx, dy, dz) / 2 + 0.09,
      (Math.atan2(dx, dz) * 180) / Math.PI,
      (Math.atan2(-dy, Math.hypot(dx, dz)) * 180) / Math.PI,
      "cylinder",
    );
  }
  part(mane, 1.65, -0.35, 0.59, 0.186, 0.22, 0.34, -14, 34);
  part("#722b20", 0, -0.28, 2.83, 1.33, 0.93, 1.4);
  for (let i = 0; i < 14; i++) {
    const t = (i * 2 * Math.PI) / 14;
    part(
      ["#9d4121", "#b55222", "#8d341d"][i % 3]!,
      1.05 * Math.sin(t),
      -0.685,
      2.85 + 1.11 * Math.cos(t),
      0.39,
      0.52,
      0.51 + 0.08 * Math.cos(3 * t),
      (t * 180) / Math.PI + 13,
    );
  }
  part(gold, 0, -1.02, 2.99, 0.986, 0.713, 0.98);
  part("#f7b44c", 0, -1.46, 2.98, 0.36, 0.325, 0.6);
  part(oat, 0, -1.555, 2.36, 0.445, 0.267, 0.254);
  part(dark, 0, -1.786, 2.468, 0.34, 0.066, 0.1);
  for (const s of [-1, 1]) {
    part(fur, s * 0.921, -0.91, 3.725, 0.348, 0.2, 0.36, 19 * s);
    part("#602a23", s * 0.944, -1.087, 3.732, 0.222, 0.077, 0.24, 19 * s);
    part("#703321", s * 0.435, -1.633, 3.132, 0.176, 0.084, 0.206);
    part("#301d21", s * 0.435, -1.678, 3.142, 0.145, 0.07, 0.172);
    part("#fff5d9", s * 0.435 - 0.042, -1.742, 3.205, 0.044, 0.023, 0.048);
    part("#ae5424", s * 0.474, -1.58, 3.42, 0.216, 0.069, 0.06, 10 * s);
    part(oat, s * 0.243, -1.727, 2.661, 0.34, 0.279, 0.278);
    for (const j of [-1, 1])
      part(
        "#985631",
        s * (0.322 + j * 0.063),
        -1.977,
        2.665 + j * 0.043,
        0.025,
        0.018,
        0.024,
      );
  }
  part(dark, 0, -1.948, 2.84, 0.237, 0.127, 0.137);
  part("#63342b", 0, -2.031, 2.884, 0.156, 0.052, 0.055);
  return Scene.parse({
    kind: "scene",
    version: 1,
    format: "glb",
    width: 1280,
    height: 1280,
    camera: [3, -9, 4],
    light: [3, -4, 7],
    objects: parts,
  });
}
