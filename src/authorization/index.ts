import { endpoint } from "../inference/endpoint.js";
import { existsSync } from "node:fs";
import { userInfo } from "node:os";
import { Config, Manifest, type Asset } from "../domain/types.js";
import {
  local,
  ensure,
  privateFile,
  readBounded,
  hash,
  save,
  json,
} from "../domain/fs.js";

export function settings() {
  const config = Config.parse(
    JSON.parse(readBounded(local("genie.config.json"), 65536).toString()),
  );
  return { ...config, endpoint: endpoint() };
}
function input(path: string) {
  ensure(
    !/^(?:\.genie|\.git|models|node_modules|output)(?:\/|$)/i.test(path),
    "Reserved input root",
  );
  return local(path);
}
function load(path: string, approve: boolean) {
  const file = privateFile("approvals/" + hash(path) + ".json");
  ensure(approve || existsSync(file), "Operator approval required");
  const stored = approve
    ? undefined
    : json<{ digest: string; manifestHash: string; configHash: string }>(file);
  const bytes = readBounded(input(path), 65536),
    config = settings();
  const manifestHash = hash(bytes),
    configHash = hash(JSON.stringify(config));
  ensure(
    !stored ||
      (stored.manifestHash === manifestHash &&
        stored.configHash === configHash),
    "Manifest or configuration changed. Reauthorize",
  );
  const manifest = Manifest.parse(JSON.parse(bytes.toString()));
  let total = 0;
  const assets: Asset[] = manifest.inputs.map((a) => {
    const bytes = readBounded(input(a.path));
    total += bytes.length;
    ensure(total <= 32 * 1024 * 1024, "Input budget exceeded");
    return { ...a, bytes, hash: hash(bytes) };
  });
  const logos = assets.filter((a) => a.role === "logo");
  ensure(
    config.branding.logo === null
      ? logos.length === 0
      : logos.length === 1 && logos[0]?.path === config.branding.logo,
    "Brand logo must be separately authorized",
  );
  const items = assets.map(({ path, role, hash }) => ({ path, role, hash }));
  const digest = hash(
    JSON.stringify({ path, manifestHash, configHash, items }),
  );
  ensure(!stored || stored.digest === digest, "Input changed. Reauthorize");
  if (approve)
    save(file, {
      digest,
      manifestHash,
      configHash,
      items,
      operator: userInfo().username,
      approvedAt: new Date().toISOString(),
    });
  return { digest, config, assets };
}
export function authorize(path: string) {
  return { approval: load(path, true).digest };
}
export function approved(path: string) {
  return load(path, false);
}
