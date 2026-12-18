# Studio and local wishes

## Install and run

Use a current Node 22 or 24 release in a trusted Linux checkout. Install dependencies once with `npm ci --ignore-scripts`, run `npm run build` and optionally `npm link --ignore-scripts`. Replace `genie` with `node dist/cli/index.js` from the repository if you skip linking.

On a Debian 13 workstation the following system packages provide the creative tools. The command downloads software and requires system administrator privileges. Genie never runs it automatically.

```sh
sudo apt-get install bubblewrap util-linux ffmpeg inkscape blender python3 fonts-dejavu-core
genie serve
```

The default address is IPv4 loopback on port 4317. Open the private link printed by the CLI. Keep the URL private. The browser removes the secret from the address after login. Stop with Ctrl+C. An installer or administrator must enable unprivileged Linux user namespaces for Bubblewrap. The toolchain expects a merged `/usr` layout, FFmpeg 7 with libx264, VP9, AAC, Opus, drawtext and fontconfig support, Inkscape 1.4 and Blender 4.3 with Cycles and glTF export. No Docker or model is needed to open Studio, edit footage, run a saved transform or render an explicit project.

1. Select **Design a poster** or **Render a scene** and leave its sample prompt unchanged to run a built-in project. Editing the prompt switches to local generation. Use **Video editor** to open the timeline directly.
2. In the composer, type a wish, optionally select a capability and attach files in the required order. Confirm authorization for the complete set and submit. Local settings select a GGUF file from `models/` and can lower the token and runtime caps. Use `genie.config.json` for stack, trademark, brand and system defaults.
3. Each wish displays its milestones, progress, result or blocking check. The sidebar shows up to 100 recent wishes. Open an older wish with `genie preview --run WISH_ID`. The follow-up field starts a newly approved run using the previous prompt and the requested change. Reattach inputs explicitly. Earlier outputs stay unchanged.

Natural-language design, nontrivial routing and automated synthesis require the [local inference setup](../README.md#generate-a-project). The model uses a Unix socket to an offline llama.cpp server. The model receives structured metadata for media and field names for table skills. It cannot see what happens in a video or transcribe speech. Provide timestamps and caption text. Studio uses the same workspace as the CLI, including its security and resource configuration.

## CLI examples

Run these from the checkout. The operator must have rights to every attached item, including reuse rights for media. The bundled demonstration files are original fixtures. Each `--approve` binds one input set and the current configuration.

```sh
genie wish "Make a poster" --recipe examples/wishes/poster.json --approve
genie wish "Render the rotating cube" --recipe examples/wishes/scene.json --approve
genie wish "Composite a clip, overlay and caption" --recipe examples/wishes/edit.json --file clip.mp4 poster.png --approve
genie wish "Mix two narrations with a short fade" --mode audio --file a.wav b.wav --approve
genie wish "Build a professional video editor" --approve
genie wish "Build a searchable inventory web app" --mode software --file requirements.md --approve
```

The edit example expects a video at least one second long followed by a PNG. The audio and software examples need local inference. The editor request packages an existing implementation after offline security and Chromium checks. Use `--mode software` for custom applications. A built-in editor package requires the prepared Docker tools and advisory cache even when no model is used. The normal software pipeline and its [scoped MCP workflow](large-projects.md) remain available. For source manifests with complex permissions or an owned logo, use `genie authorize` and `genie run`.

```sh
genie wish "Design a poster" --recipe examples/wishes/poster.json --approve --prepare-only
genie wish-resume --run WISH_ID
genie wish-status --run WISH_ID
genie wish-cancel --run WISH_ID
genie artifacts --run WISH_ID
genie preview --run WISH_ID
```

`--seconds` and `--tokens` lower limits. `--model local.gguf` chooses a file in `models/`. An explicit recipe or skill determines its own mode. Each receipt records the local operator, configuration and manifest hashes, input hashes and authorization time. Altered snapshots or changed configuration require a new approval. Studio and the CLI can create approvals. MCP cannot. Avoid granting untrusted clients shell access.

## Projects and artifacts

| Type | Authoring controls | Verified outputs |
| --- | --- | --- |
| Graphic | Rectangles, lines, ellipses, typography, rotation, color and transparent backgrounds | SVG and PNG, optional JPEG or MP4 push-in |
| Scene | Mesh primitives, position, rotation, scale, spin, material, camera, point light and world color | Blender project, self-contained GLB, PNG and optional JPEG or MP4 |
| Video | Up to 16 numbered tracks, 48 clips and 100 timed text items | MP4 or WebM, MP4 proxy, project JSON and sampled frame hashes |
| Audio | Up to 32 clips, trims, fades and volume mixing | MP3 or WAV and project JSON |
| Software | Configured JS, TS and Python stack | Source repository, archive, gates and browser snapshot for eligible web runs |
| Editor | Local branded editor, Node launcher and selected source modules | `editor.zip` with bundle, licenses, SBOM, lockfile and manual workflow |

Open `editor.zip`, enter its `editor/` directory, then run `npm start`. Open the printed loopback link on port 4318. No package install is needed for the bundled build. For the integrated editor use `genie serve`. Authorize media, import files and use the plus button on each item. Drag clips to position them across tracks or set precise start, in-point and duration values. The inspector supports crop, scale, opacity, brightness, saturation, gain, fades and time-position keyframes. Overlap layers and fade in the upper layer for a dissolve. Audio-only clips mix independently. Captions and titles have separate timing, size, color and position. Autosave stores timeline JSON in the browser. Reimport original media in the same order after reload. Save the exported project JSON for portability.

Preview plays local browser media with CSS compositing. Codec support, color, gain and timing can differ from the final FFmpeg render. Check the exported proxy and master for exact playback. Files with browser-incompatible codecs may need local conversion. Scene rendering uses CPU Cycles. The GPU path is unavailable in this release. The renderers handle bounded scenes and explicit edits. They cannot synthesize arbitrary photographic footage from text.

The [recipe schema](../configs/schemas/recipe.json) describes all fields. Asset indices start at zero. Times are seconds. Video positions are pixel offsets from center. Graphic text height is font size. Video bitrates use kb/s. The maximum combined attachment size is 128 MiB over 32 files. Software references retain their tighter limits. Timelines run up to ten minutes and use even dimensions, up to 3840 on either side. The total pixel budget is 80 million for a scene and nine billion for other visual jobs. A single output file can be at most 256 MiB. Native calls have a ten-minute ceiling, process limits and the overall wish deadline. Stage data is disposable. A failed delivery can resume from an engineering checkpoint or regenerate the creative project. Media encoding restarts from the beginning.

## Skills

```sh
genie skills list
genie skills create revenue "Sum sales by region" --definition examples/wishes/revenue.json --file examples/wishes/sales.json --approve
genie skills verify revenue@SHA256
genie wish "Apply regional rollup" --skill revenue@SHA256 --file examples/wishes/sales.json --approve
```

Replace the entire `revenue@SHA256` value with the returned `skill`. Omit `--definition` to request synthesis by the configured model. The planner may also select an existing compatible table skill or design one when handling an ordinary wish. Generated skills use a [closed set of data operators](../configs/schemas/skill.json) for JSON rows. These include sort, select, rename, filtering, arithmetic and grouped count or sum. Skills cannot request shell access, install dependencies or add arbitrary executable plugins.

A separate model request creates regression fixtures before implementation. Genie holds those examples fixed through repairs. A trusted Python interpreter runs the steps over fixtures and the input under Bubblewrap. Registration requires distinct cases including a nontrivial output, matching results and a valid schema. Reuse checks the version hash and reruns the fixtures. These checks provide regression evidence. Review the expected results before relying on a skill for important decisions. Unsupported tasks need an approved tool implementation.

## MCP and verification

The stdio server exposes `genie_wish`, `genie_wish_status`, `genie_wish_cancel`, `genie_artifacts`, `genie_skills_list`, `genie_skills_create` and `genie_skills_verify`. Pass `{"run":"WISH_ID"}` for a wish prepared in the CLI. Skill verification takes `{"skill":"name@SHA256"}`. Creation requires a skill creation approval. Keep the process running for background jobs and poll status. Delivery returns checksum-verified local paths. Builder-scoped servers retain their original narrow permissions.

```sh
npm run verify
npm run security
npm run test:wishes
```

The wish suite requires the prepared Docker toolchain, local creative tools and Chromium at `/usr/bin/chromium` or `CHROMIUM`. It runs fixture-driven generation, skill repair and reuse, real media transforms, Studio and standalone editor interactions, authorization failures, offline scanners and a full-stack build. `node scripts/wishes.mjs --media-only` skips Docker-dependent releases. Run tests in a disposable checkout. They write synthetic records into workspace history. The browser harness uses Chromium with its sandbox disabled for these local fixtures.

For acceptance with a real model, configure the GGUF and run `genie doctor`. Run the following without supplying a recipe or scripted responses.

```sh
genie wish "Build a web app to greet by name. Reject blank names in the API and show a readable error." --mode software --approve
genie wish "Make a 320 by 180 rotating orange cube animation for two seconds at 12 fps" --mode scene --approve
genie skills create real-rollup "Sum amount by region as total and sort descending" --file examples/wishes/sales.json --approve
```

Inspect the resulting source and gates, play the animation and check the rollup for north 135 and west 100. Validate model quality on your own workloads, review third-party rights and perform deployment-specific load and security testing before using the results in production.
