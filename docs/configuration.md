# Configuration

Settings come from environment variables. The server reads a `.env` file in the repository root
(copy `.env.example`); relative paths in it are resolved against that folder. Real environment
variables win over the file.

| Variable                | Default                 | Meaning                                                                                                          |
| ----------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `HOST`                  | `127.0.0.1`             | Address to listen on. Loopback keeps the app private to this machine.                                            |
| `PORT`                  | `3000`                  | Port to listen on.                                                                                               |
| `COMFYUI_URL`           | `http://127.0.0.1:8188` | Your ComfyUI. Server-side only; never sent to a browser.                                                         |
| `DATA_DIR`              | `./data`                | Database, images, thumbnails and backups.                                                                        |
| `WORKFLOWS_DIR`         | `./workflows`           | Folder of workflow folders (see [workflows](workflows.md)).                                                      |
| `ALLOW_NSFW_WORKFLOWS`  | `true`                  | Workflows marked `nsfw` are hidden for everyone when `false`.                                                    |
| `COMFYUI_CLEANUP_TOKEN` | unset                   | Enables deleting finished jobs' files from ComfyUI; needs the `job_cleanup` extension from `comfyui-extension/`. |
| `GPU_GATE_MODULE`       | unset                   | A file exporting a GPU gate factory, to share one GPU with other software. Default is an in-process gate.        |

## Media storage

By default images, videos and thumbnails live under `DATA_DIR`. Set `MEDIA_STORE=s3` to keep them
in an S3-compatible bucket instead (AWS S3, R2, MinIO, Backblaze B2). The database always
stays local.

| Variable                                   | Default     | Meaning                                                |
| ------------------------------------------ | ----------- | ------------------------------------------------------ |
| `S3_BUCKET`                                | —           | Required.                                              |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | —           | Required. Needs read, write and delete on the bucket.  |
| `S3_REGION`                                | `us-east-1` | Use `auto` for R2.                                     |
| `S3_ENDPOINT`                              | unset (AWS) | Set for any non-AWS service; addressing is path-style. |
| `S3_PREFIX`                                | `comfy`     | Folder inside the bucket.                              |

The bucket does not need to be public. The app checks who owns a file, then redirects the browser to
a signed link that works for two hours. Object names are the same on disk and in a bucket, so you can
move existing media with any sync tool, e.g. `aws s3 sync data/media s3://BUCKET/comfy/media` and the
same for `data/thumbs`. The daily sweep of orphaned files only looks at local disk; with a bucket,
files left behind by a crash stay until removed by hand.

## Prompt help

The Create screen can offer an **Enhance** action that asks a language model to rewrite a short
prompt into a richer one, shown as a suggestion to accept or discard. It is off unless `LLM_URL`
is set, and works with any OpenAI-compatible chat API (Unsloth Studio, llama.cpp server,
LM Studio, Ollama, a hosted service). The server calls `${LLM_URL}/chat/completions`; the browser
never talks to the model.

| Variable      | Default | Meaning                                                                                     |
| ------------- | ------- | ------------------------------------------------------------------------------------------- |
| `LLM_URL`     | unset   | Base URL of the API, including its version path, e.g. `http://127.0.0.1:8888/v1`.           |
| `LLM_MODEL`   | unset   | Required when `LLM_URL` is set: the model name the API expects.                             |
| `LLM_API_KEY` | unset   | Sent as `Authorization: Bearer <key>`. Server-side only; never sent to a browser or logged. |

The same model powers the automatic choice of workflow, and the LoRAs added with it, when Create is
pressed (see [workflows](workflows.md#automatic-choice-and-quick-drafts)).

Each person may make 10 such requests a minute (rewrites and suggestions together), and one that
takes longer than 60 seconds is abandoned. Choosing a workflow has its own limit of 30 a minute and
gives up after 15 seconds, using the mode's default workflow instead.

Workflows with a `promptGuide` ([workflows](workflows.md#prompt-enhancement)) also offer an
**Enhance prompt** toggle that rewrites the prompt for that workflow. Two optional variables pick a
different model for it:

| Variable                  | Default     | Meaning                                          |
| ------------------------- | ----------- | ------------------------------------------------ |
| `LLM_IMAGE_ENHANCE_MODEL` | `LLM_MODEL` | Model that rewrites prompts for image workflows. |
| `LLM_VIDEO_ENHANCE_MODEL` | `LLM_MODEL` | Model that rewrites prompts for video workflows. |

The rewrite runs inside the job, after it has taken the GPU. The original prompt is kept in the
result's params, and a failed or rejected rewrite never fails the job: it runs with the prompt as
typed.

The language model and ComfyUI share the GPU, so before ComfyUI starts each job the server asks the
model server to unload every model it uses (`POST ${LLM_URL}/unload`, as Unsloth Studio provides),
including the two above. It is best effort: a server without that route, or a model that is busy,
is simply left alone, and the next request loads the model again, which takes several seconds.

Saved prompts, prompt history and style presets are kept in the browser, not on the server.

## Authentication

Choose one with `AUTH_MODE`. Every mode fails closed: a request with no identity gets `401`.

| Mode           | Use when                                                                                                               | Settings                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `none`         | One person on one machine. The server refuses to start on a non-loopback `HOST` unless `AUTH_NONE_ALLOW_NETWORK=true`. | —                                                                                                                  |
| `token`        | A few people, no reverse proxy. People sign in once with their token (an HttpOnly cookie is set).                      | `AUTH_TOKENS=alice=<16+ chars>,bob=<16+ chars>`                                                                    |
| `proxy-header` | A reverse proxy you control authenticates people and sets a header.                                                    | `AUTH_HEADER` (default `x-forwarded-user`), `TRUSTED_PROXIES` (peer addresses allowed to set it; default loopback) |
| `module`       | Anything else, e.g. a single sign-on provider.                                                                         | `AUTH_MODULE=/path/to/provider.js`, whose default export builds an `AuthProvider` (see [plugins.md](plugins.md)).  |

Behind `proxy-header`, make sure the proxy strips the header from incoming requests and that the
app is only reachable through the proxy.
