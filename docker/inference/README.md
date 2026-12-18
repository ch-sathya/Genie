# Local inference

Genie launches the pinned CPU server image in the sandbox catalog directly. Place an instruction-tuned GGUF at the configured workspace path. Confirm that the model license permits the intended use and that the container user can read the file. The server accepts schema-constrained chat completions on a per-call Unix socket. Each invocation has its own process and context. No TCP port is published.
