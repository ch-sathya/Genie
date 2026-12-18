import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as api from "./dist/index.js";
for (const q of JSON.parse(readFileSync("checks.json", "utf8"))) {
  if (q.kind === "function") {
    assert(Object.hasOwn(api, q.action));
    assert.deepEqual(
      await api[q.action](...JSON.parse(q.input)),
      JSON.parse(q.expected),
    );
  } else {
    const res = await api.app.inject({
      method: q.action,
      url: q.target,
      ...(q.input ? { payload: JSON.parse(q.input) } : {}),
    });
    assert.equal(res.statusCode, q.status, q.target + " " + res.body);
    assert(res.body.includes(q.expected), "Missing expected response");
  }
}
if (api.app) await api.app.close();
console.log("Acceptance checks passed");
