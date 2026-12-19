# Contributing

Read the [project agenda](AGENDA.md) and use Node 24 in a clean shell with provider overrides unset. Install with `npm ci --ignore-scripts` and run `npm run verify`. Run `npm run schemas` after changing contracts. Keep the CLI and stdio MCP surfaces consistent and reserve authorization for the operator.

Add small, original fixtures for each parser, with provenance, malformed input and unsupported coverage cases. For new targets, provide a frozen build catalog, acceptance runner, security coverage and a test in `scripts/containers.mjs`. Recheck license mappings and image digests on catalog updates.

Run `npm run security`, `npm run test:containers` and `npm run test:repair` on a prepared Linux runner. Distinguish scripted model tests from real GGUF validation. Never attach local run records or private inputs to contributions.
