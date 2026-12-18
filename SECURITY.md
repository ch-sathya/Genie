# Security and trust boundaries

Use Genie only with owned or authorized inputs. Keep the workspace, templates, local model, Docker daemon, installed toolchain, MCP client and operator account trusted. Anyone able to modify local approval records or run arbitrary shell commands as the operator can bypass local policy. The operator remains responsible for confirming legal rights.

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
