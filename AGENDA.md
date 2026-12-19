# Genie project agenda

[Windows Analysis Lab](docs/analysis-lab.md) covers Ghidra, JADX, ILSpy, UEFI, debug diagnostics and the optional 3B Instruct benchmark.

Genie helps developers document behavior they have permission to study, design an independent implementation and check what it actually does. The unit of progress is an observable behavior with evidence and a reproducible test.

## Deployment priorities

The desktop remains the engineering workspace. Render provides private chat and planning from desktop and phone browsers. Future work includes externally verified hosted deployments, provider quality measurements and session isolation before any multi-user rollout.

## Available now

- Manage saved conversations and temporary chats. Remove individual messages and wishes or clear history with explicit export controls.
- Deploy the single-user Studio profile using [the Render guide](DEPLOYMENT.md).

- Run Studio and the CLI from a checkout or connect an MCP client over stdio.
- Inspect supported source, API descriptions, recordings and logs. Search observations, compare two snapshots and export reports.
- Use local GGUF inference or a compatible model endpoint. Bind the provider choice to the approval record.
- Plan modules, hand bounded tasks to a coding agent and verify generated applications in a prepared Linux environment.
- Edit a timeline, render explicit projects and reuse tested table transforms with the appropriate local tools.

## Next milestones

| Priority | Outcome | Acceptance check |
| --- | --- | --- |
| 1. Provider reliability | Document model-specific behavior and context limits | Publish opt-in live results for chat, specification, module planning and repair by model version |
| 2. Investigation depth | Expand framework and dependency coverage | Each new extractor includes original fixtures, locations and explicit unsupported cases |
| 3. Project comparison | Extend Studio snapshot comparison | Filter changes by extractor and jump to cited observations |
| 4. Distribution | Simplify installation across platforms | Reproduce a clean install and smoke test on Windows, macOS and Linux runners |

These are proposed milestones. Native executable decompilation, unrestricted plugins and automatic deployment are outside the current release. See the [capability matrix](CAPABILITIES.md) and [contribution guide](CONTRIBUTING.md).
