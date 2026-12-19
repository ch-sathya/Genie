import { Game } from "../dist/games/index.js";
import { Recipe } from "../dist/media/types.js";
import { Definition } from "../dist/skills/index.js";
import { Request } from "../dist/wishes/types.js";
import { z } from "zod";
import { writeFileSync } from "node:fs";
import { Config, Manifest } from "../dist/domain/types.js";
import { Specification } from "../dist/cleanroom/index.js";
import { contracts } from "../dist/contracts/index.js";
for (const [name, schema] of Object.entries({
  config: Config,
  recipe: Recipe,
  game: Game,
  skill: Definition,
  wish: Request,
  manifest: Manifest,
  specification: Specification,
})) {
  writeFileSync(
    "configs/schemas/" + name + ".json",
    JSON.stringify(z.toJSONSchema(schema), null, 2) + "\n",
  );
}
const tools = Object.entries(contracts).map(
  ([name, { description, input, output }]) => ({
    name: "genie_" + name,
    description,
    inputSchema: z.toJSONSchema(input),
    outputSchema: z.toJSONSchema(output),
  }),
);
writeFileSync(
  "configs/schemas/tools.json",
  JSON.stringify(tools, null, 2) + "\n",
);
