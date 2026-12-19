# Security and trust boundaries

Use Genie only with owned or authorized inputs. Keep the workspace, templates, local model, Docker daemon, installed toolchain, MCP client and operator account trusted. Anyone able to modify local approval records or run arbitrary shell commands as the operator can bypass local policy. The operator remains responsible for confirming legal rights.

## Internet-facing Studio

Use the [Render profile](DEPLOYMENT.md) behind an HTTPS reverse proxy. Public binding requires a configured HTTPS origin and strong independent login secret. Keep proxy request headers and credentials out of access logs. The app validates the configured Host, checks Origin on writes, requires X-Genie, keeps the existing content security policy and limits cloud actions on the server. Proxy forwarding headers are ignored. A public health check returns status only.

The server hashes both authorization values before timing-safe comparison. HTTPS sessions use host-only Secure, HttpOnly, SameSite=Strict cookies, with idle and absolute expiry, a bounded session table and an eight-failure per-minute login limit shared by this single-user service. Protect the origin with additional edge controls for sustained traffic. The [OWASP session guide](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) explains cookie protection.

Chat records are private plaintext. Grant disk access only to the operator. A temporary chat still sends the prompt to the selected provider. Deletion removes workspace records without secure media erasure. Logs, backups, independent runs and provider retention require separate management.

## Inspection and game delivery

Header readers report declarations from approved files. They do not load executable modules, deserialize model objects or run package code. Package names, counts and dimensions can be misleading. Treat them as unverified observations.

The game builder accepts a strict configuration and a trusted local engine. Only the two named game downloads are eligible for in-page play after artifact checks. Preview frames use script-only sandbox permissions without same-origin access, external resources or form submission. Downloaded HTML runs outside Studio. Review any modified downloads before opening them.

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

## Desktop Studio and native tools

Use local Studio only on a single-user machine with a trusted browser profile and trusted loopback services. Never forward the port, share the login link or log its fragment. Local Studio and the portable editor bind to IPv4 loopback and authenticate with random session cookies. Mutating requests require a matching origin and a custom header. Stop the process to revoke access. The session cookie is scoped to the loopback host. Cookies do not provide port isolation. The timeline draft remains in browser storage until cleared.

A wish snapshots its approved files in `.genie-requests/`. Its receipt, manifest, progress and verified file hashes stay in `.genie/wishes/`. Skill definitions and fictitious test fixtures live in `.genie/skills/`. Treat all three locations and the local output directory as private. Follow-ups receive new approvals. A local operator with write access can change the records. Archive delivery deliberately omits workspace credentials and model files. Review project JSON, visual previews, captured metadata, logs and media for personal information before sharing any artifacts.

Direct media editing requires permission to reuse the footage, audio, text and images, including embedded logos. The renderer cannot detect or remove all proprietary material in media. Keep third-party references in the separate engineering analysis workflow. Software boundary checks apply there. The model does not receive raw media or generated shell privileges.

Keep FFmpeg, Blender, Python, Inkscape and the kernel patched. Native jobs use unprivileged Bubblewrap namespaces with a private network, read-only system libraries, an empty temporary home, a disposable work directory and process limits. Studio preview uses browser codecs. Browser media parsing still relies on browser security. Native limits are per process and per file. Use host quotas for aggregate disk, RAM and process controls, and run on a dedicated user account. Limit concurrent clients. Never replace a missing sandbox with unsandboxed execution.

## Analysis Lab

Only submit trusted development fixtures. Ghidra, JADX, ILSpy, ADB, Python and .NET diagnostics run as the signed-in user. They parse data outside the build sandbox. Local file size, output and time limits do not bound every provider's temporary disk or memory use. Stop analysis if the machine becomes unresponsive. Use the monitor with your own debug apps. Logs, metadata and recovered source may contain sensitive information. Review reports before sharing or sending excerpts to a configured model. Switching models changes configuration approval. Keep .tools, .cache, models, and local reports private.
