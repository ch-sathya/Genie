# Security and trust boundaries

Use Genie only with owned or authorized inputs. Keep the workspace, templates, local model, Docker daemon, installed toolchain, MCP client and operator account trusted. Anyone able to modify local approval records or run arbitrary shell commands as the operator can bypass local policy. The operator remains responsible for confirming legal rights.

## Model endpoints and agent access

GGUF is the offline default. Setting GENIE_PROVIDER to an API protocol explicitly enables inference requests to the selected endpoint. The model may receive prompts, approval-derived observations, generated source, media metadata and diagnostic excerpts. Confirm authorization to share those materials and review the provider's retention policy before use. A trusted MCP client can invoke inference and incur costs. The restricted builder has no assistant tool or general investigation access.

Set credentials in the launching environment, never in tracked JSON. The configured server receives the supplied key even on loopback. Use a fresh environment when switching providers. [Provider configuration](docs/providers.md) describes transport rules and approval changes.

## Native inference

Native mode loads a trusted GGUF and native libraries into the host process without container isolation. Setup checks the published Qwen digest. The model manager checks the header and offers an inference test. A header check alone cannot authenticate a custom file. Python AST analysis runs a fixed helper in isolated mode with bounded input, timeout and output. Use a trusted Python installation. Review exported investigation reports before sharing them.

## Protect private material

- Keep references outside tracked source and never commit `.genie/`, model files or secrets. Review captures and remove sensitive information before approval. Redaction is best effort.
- Treat extracted text, model responses and generated code as untrusted. Avoid running generated programs on a host until reviewed.
- Use a local rootless Docker socket with seccomp and delegated cgroup v2 controllers. Confirm CPU, memory and process limits on the deployment host. Rootless daemons without controller delegation may ignore Docker resource flags.
- Build and scan containers receive no network access, host credentials, Docker socket or writable host sources. Temporary PostgreSQL uses trust authentication only in the disposable loopback namespace. Never use those settings in production.
- Prepare dependencies in a trusted checkout. Keep scanners and databases current. Missing or stale advisory coverage blocks publication. A successful scan reflects only installed rules and available advisory data.

## Release review

Inspect the evidence and specification for missing behavior, brand substitutions, unapproved intellectual property, sensitive information and inaccurate assumptions. Genie excludes reference assets and blocks configured terms, detected names and contiguous normalized overlaps of twelve words. These heuristics can miss short or transformed copies and flag ordinary shared terminology. Review third-party licenses, including transitive dependencies and required notices.

The bundled Semgrep rules focus on dangerous execution, dynamic SQL, process APIs and unsafe rendering. Gitleaks checks the candidate tree. OSV scans lockfiles against local npm and PyPI databases. The package policy rejects unknown or unapproved declarations. These checks cannot guarantee that generated software is secure, original or ready for a specific production environment.

Report suspected vulnerabilities privately to the repository owner with a minimal synthetic reproduction. Exclude credentials, real captures, proprietary source and model weights.

## Studio and native tools

Use Studio only on a single-user machine with a trusted browser profile and trusted loopback services. Never forward the port, share the login link or log its fragment. Studio and the portable editor bind to IPv4 loopback and authenticate with random session cookies. Mutating requests require a matching origin and a custom header. Stop the process to revoke access. The session cookie is scoped to the loopback host. Cookies do not provide port isolation. The timeline draft remains in browser storage until cleared.

A wish snapshots its approved files in `.genie-requests/`. Its receipt, manifest, progress and verified file hashes stay in `.genie/wishes/`. Skill definitions and fictitious test fixtures live in `.genie/skills/`. Treat all three locations and the local output directory as private. Follow-ups receive new approvals. A local operator with write access can change the records. Archive delivery deliberately omits workspace credentials and model files. Review project JSON, visual previews, captured metadata, logs and media for personal information before sharing any artifacts.

Direct media editing requires permission to reuse the footage, audio, text and images, including embedded logos. The renderer cannot detect or remove all proprietary material in media. Keep third-party references in the separate engineering analysis workflow. Software boundary checks apply there. The model does not receive raw media or generated shell privileges.

Keep FFmpeg, Blender, Python, Inkscape and the kernel patched. Native jobs use unprivileged Bubblewrap namespaces with a private network, read-only system libraries, an empty temporary home, a disposable work directory and process limits. Studio preview uses browser codecs. Browser media parsing still relies on browser security. Native limits are per process and per file. Use host quotas for aggregate disk, RAM and process controls, and run on a dedicated user account. Limit concurrent clients. Never replace a missing sandbox with unsandboxed execution.
