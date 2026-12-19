# Deploy Genie Studio on Render

This deployment is for **one trusted operator**. Anyone who knows the Studio secret shares the same conversations and provider quota. Use the desktop launcher for project execution, uploads, local inference, diagnostics, media, MCP or Analysis Lab.

## Deploy a Blueprint

1. Push a reviewed checkout including `render.yaml`, `genie.config.json`, the lockfile, scripts, sources and Studio assets to your repository. Keep model weights, requests, reports and keys out of Git. If Genie is nested inside a larger repository, point Render at the Blueprint and set the service root to the folder containing package.json.
2. Create a Blueprint from that repository, review the proposed service plan and cost, and deploy the single Node web service. See [Render Blueprints](https://render.com/docs/blueprint-spec).
3. In the service's Environment panel, retrieve the generated **GENIE_AUTH_SECRET** privately. Save it in a password manager. Visit the public HTTPS URL and enter this value in the Studio secret field. The secret is separate from your provider key.
4. Check `/healthz` for HTTP 200 and `{"status":"ok"}`. Open the app in a private browser window and check that sign-in is required. Configure inference below to enable Send and Draft plan.
5. To access the same session data from a phone, visit the HTTPS address and sign in separately. Keep the desktop server on loopback.

## Manual service settings

| Setting | Value |
|---|---|
| Runtime | Node 24, one instance |
| Build | `npm ci --ignore-scripts --include=dev && npm run build` |
| Start | `npm start` |
| Health check | `/healthz` |

The build needs TypeScript and esbuild from the dev dependencies. It never downloads a GGUF or runs the Windows installer. [Render web services](https://render.com/docs/web-services) use the assigned port and terminate HTTPS at their proxy.

| Environment variable | Value and ownership |
|---|---|
| `NODE_VERSION` | `24` in the Blueprint |
| `NODE_ENV` | `production` |
| `GENIE_DEPLOYMENT` | `cloud` |
| `HOST` | `0.0.0.0` |
| `GENIE_AUTH_SECRET` | Blueprint generates 256 random bits. For a manual setup supply 32 random bytes encoded as 64 hex characters or base64. Never commit it. |
| `PORT` | Render supplies this. Leave its default in place. |
| `RENDER_EXTERNAL_URL` | [Render supplies the HTTPS URL](https://render.com/docs/environment-variables). |
| `PUBLIC_URL` | Optional exact HTTPS origin for a custom domain, e.g. `https://studio.example.com`. Overrides the Render URL. No path, query, credentials, wildcard or fragment. |
| `GENIE_DATA_DIR` | Optional absolute private mount directory, e.g. `/var/data`. Omit for ephemeral storage. |

Only one public origin is accepted. Configure a single verified custom domain when using PUBLIC_URL. Render's [health checks](https://render.com/docs/health-checks) can send a verified domain as Host. A mismatch returns 403. Keep the Host and Origin checks enabled. Forwarded headers do not select the origin.

## Enable chat and planning

Use Render's Environment panel and redeploy. Choose a model your account can use. API billing is separate from hosting. Never put keys in browser code, URLs, screenshots or the Blueprint.

| Variable | OpenAI-compatible | Anthropic | Hosted Ollama |
|---|---|---|---|
| `GENIE_PROVIDER` | `openai` | `anthropic` | `ollama` |
| `GENIE_MODEL` | Served chat model ID | Served model ID | Installed model tag |
| `GENIE_API_KEY` | Private provider key | Private provider key | Private authenticated gateway key |
| `GENIE_ENDPOINT` | Defaults to `https://api.openai.com/v1/chat/completions` | Defaults to `https://api.anthropic.com/v1/messages` | Required full HTTPS endpoint ending in `/api/chat` |
| `GENIE_CONTEXT` | Optional token allowance, defaults to 32768 | Same | Same |

Leave the provider variables unset for a UI-only deployment. Missing credentials disable inference. Remote inference is configured by the operator and requires HTTPS. Explicitly choose a provider and a matching model together. Never expose a laptop's unauthenticated Ollama port to the internet. No cloud request can switch providers, upload files or execute tools.

## Storage and operation

- Render's [default filesystem is ephemeral](https://render.com/docs/disks). Restarts and deploys may erase saved chat. To retain chats, attach a private persistent disk mounted at `/var/data` on a supported paid plan, set `GENIE_DATA_DIR=/var/data` and redeploy. Setting a path alone does not provision a disk. Back up the private directory before migrations.
- Genie saves plaintext chat records in conversations.json, up to 100 threads, 200 messages per thread and 4 MiB total. Temporary chats bypass this store. Provider-side retention is independent. Deleting chats cannot remove provider logs or external backups.
- Sessions expire after 30 idle minutes or 12 hours total. Restarting clears all sessions. Rotate the Studio secret and redeploy if exposed. Sign out on shared devices. After eight failed logins per minute, wait a minute before retrying.
- One active inference request, 90-second cloud timeout, 128 KiB JSON limit, 1 MiB provider response limit. Health checks skip model and disk access. Monitor HTTP status, latency, memory and provider usage separately.
- Use `npm run test:cloud` and `npm run test:cloud:browser` before deploying. The browser check uses a simulated HTTPS origin and short-lived listener. Follow up with a real Render smoke test after deployment. Roll back to a reviewed release with the same security controls if the smoke test fails.
