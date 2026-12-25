# Workflows

A workflow is a folder:

```
workflows/<id>/workflow.json   a ComfyUI graph exported with "Save (API Format)"
workflows/<id>/manifest.json   the few inputs people may change
```

The folder name must equal the manifest `id` (lowercase letters, digits, dashes). The server reads
the folder at startup and on `POST /api/workflows/refresh` (the **Re-check workflows** button).

Browsers never send a graph. They send `{ workflowId, values }`; the server writes each value into
the node input the manifest names and runs the result. Everything the manifest does not list is
locked exactly as exported.

## Exporting from ComfyUI

Enable dev mode in ComfyUI's settings, then use **Save (API Format)**. The ordinary **Save** writes
a different format that the server cannot run.

Keep exactly the outputs you want people to receive (a `SaveImage`, or a video save node). Preview
nodes also produce temporary files, and by default those are returned too. Delete previews,
comparers and sound notifiers from the exported graph, or add `"previews": false` to the manifest to
return only the files the workflow saved (previews are still used if it saved nothing).
To return just one step of a graph that previews several (the final image, not every upscale),
name its output node: `"outputNodes": ["914"]` returns only the files that node produced.

## Automatic choice and quick drafts

When prompt help is set up (see [configuration](configuration.md#prompt-help)), Create picks the
workflow itself: the language model chooses among the workflows that have a routing line, and the
person only chooses Images or Videos. Four optional manifest fields take part:

- `"enables": [{ "nodeId": "7", "input": "enabled" }]` on an `image` parameter: inputs set to
  `true` when a picture is given, for a graph whose reference or edit stage is switched off.
- `"useWhen": "product photos on a plain background"`: one line (up to 200 characters) saying when
  to use this workflow. Without it a workflow is never picked automatically (a workflow with no prompt
  is never picked either, except an `upscale` one, for a request such as "upscale this"). Only
  this line and the id are shown to the model.
- `"routeDefault": true`: the workflow used for its mode when the model is slow, off or unsure.
  Mark one per mode.
- `"draftOf": "<id of the full workflow>"`: marks a quicker, rougher variant of that workflow. It is
  never picked on its own; the **Quick draft** switch makes Auto use it instead of the full one. A
  full workflow and its draft should offer the same LoRA ids (the server logs a warning when they
  differ).
- `"nsfwVariant": "<id of the NSFW workflow>"`: the NSFW counterpart. When the model picks this
  workflow and the prompt contains an explicit word (the list is in
  `server/src/prompt/explicitTerms.ts`), the counterpart is used instead. Set it only where the look
  matches, so a drawing prompt is never sent to a photographic workflow.

An NSFW workflow is offered only to someone who has switched NSFW on, and the model's pick of one
stands only if the prompt contains an explicit term. Pictures attached next to the prompt narrow the
choice to workflows that take that many pictures. Edit, Full quality, a style preset or Reuse
settings pin their workflow for the next Create, so the router leaves it alone.

## Manifest

```json
{
  "id": "krea2-turbo",
  "name": "Krea 2 Turbo",
  "description": "Shown on the Workflows page.",
  "kind": "txt2img",
  "params": [
    {
      "id": "prompt",
      "label": "Prompt",
      "type": "text",
      "default": "",
      "multiline": true,
      "target": { "nodeId": "90", "input": "text" }
    }
  ]
}
```

`kind` is one of `txt2img`, `img2img`, `upscale`, `i2v`, `t2v`, `t2a` (a spoken line). Add
`"nsfw": true` to hide a workflow unless a person turns NSFW content on.

Every param has `id`, `label`, `type`, and (except `modifiers` and optional booleans) a `target`.
`group`, `description` and `advanced` are optional; advanced params sit under "Advanced".

| `type`         | Extra fields                                                                                                 | The app shows                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `text`         | `default`, `multiline`, `maxLength`                                                                          | The param with id `prompt` (or the first multiline text) becomes the prompt bar.                                             |
| `int`, `float` | `default`, `min`, `max`, `step`                                                                              | A slider. A `width`/`height` pair becomes aspect-ratio chips; `batch` becomes the image count.                               |
| `enum`         | `default`, `choices: [{ value, label }]`                                                                     | Chips.                                                                                                                       |
| `seed`         | `default` (`-1` = random every run)                                                                          | A number box with a Random button.                                                                                           |
| `boolean`      | `default`, optional `target`, optional `removeWhenOff` / `removeWhenOn` (node ids deleted when false / true) | A switch. Use `removeWhenOff` for an optional branch, `removeWhenOn` for the output it replaces.                             |
| `image`        | `required`                                                                                                   | An upload. The server hands the image to ComfyUI itself.                                                                     |
| `images`       | `minCount`, `maxCount`, `encoder`, `uploadSubfolder`                                                         | Several uploads.                                                                                                             |
| `audio`        | `encoder`, `uploadSubfolder`                                                                                 | An optional voice clip (WAV, MP3, FLAC, OGG or M4A).                                                                         |
| `modifiers`    | `choices`, `maxCount`, `strength`, `chain`                                                                   | Add-ons (LoRAs) chosen from a menu, each with a strength. The graph is stored without LoRA loaders; the server inserts them. |

`images` and `audio` params may share one `target`: the server writes a single media list, so a
graph with a media loader takes pictures and voice clips through the same input. With several
`audio` params, the first filled one is `<Audio 1>` in the prompt. At most the first 45 seconds of a
clip are used. Upload into the `comfy` subfolder so the `job_cleanup` extension can delete the staged
copy afterwards.

A workflow shows **Needs attention** on the Workflows page when ComfyUI is missing one of its nodes
or model files.

### LoRA choices and trigger words

Each `modifiers` choice is `{ value, label, file }` plus optional `description`, `triggerWords`,
`strength`, `tips` and `nsfw`. `value` is the slug the browser sends; `file` is the LoRA file name, which never leaves the
server. `nsfw: true` marks an add-on for nsfw workflows only: it is dropped from any workflow
that is not itself `"nsfw": true`, hidden unless NSFW content is on, and removed everywhere when
`ALLOW_NSFW_WORKFLOWS=false`.

```json
{
  "value": "alpha-style",
  "label": "Alpha Style",
  "description": "Soft light and muted colour.",
  "triggerWords": ["vivid", "soft glow"],
  "strength": 0.7,
  "tips": "Lower it if faces look burnt; clashes with the detail slider.",
  "file": "alpha-style.safetensors"
}
```

`strength` is the strength the LoRA works best at, kept within the workflow's strength range. It is
used instead of the workflow's default whenever the LoRA is added by a trigger word, by the prompt
router or from the picker, and the router returns it with each LoRA it picks. While several LoRAs
are on, each one still at its recommended strength is lowered to that divided by the square root of
how many are on (0.7 becomes about 0.5 with two); a strength the person set is never changed.
`tips` (up to 300 characters) are read by the router when it chooses LoRAs, and by
[prompt enhancement](#prompt-enhancement).

`triggerWords` (up to 20, each up to 80 characters) are the words the LoRA was trained on. The
settings sheet shows them as a hint, and **typing one in the prompt adds the LoRA automatically**
at `strength.default`, about half a second after typing pauses. Matching ignores case and needs the
whole word or phrase (`vivid` does not match "vividly"); words under 3 characters never
match. It only adds: it respects `maxCount`, never changes a LoRA already on, and a LoRA the person
removes in the settings sheet stays off until the prompt is cleared, sent
or replaced. Leave `triggerWords` out for a LoRA that should only be picked by hand.

When a language model is configured (`LLM_URL`), pressing Create also lets it add LoRAs that fit the
prompt, on top of the workflow's defaults: it sees each visible choice's `value`, `label`,
`description` and `triggerWords` (never `file`). A good `description` makes those picks better.

### Prompt enhancement

Add `promptGuide` to let a person rewrite their prompt for the model behind the workflow:

```json
"promptGuide": { "guide": "video-shots", "medium": "cinematic photograph", "durationParam": "seconds" }
```

- `guide` is required: `krea2` (for image workflows) or `video-shots` (for video workflows).
- `medium` (optional, image guides) is the look used when the prompt names none.
- `durationParam` (optional, video guides) is the id of the `int` or `float` param that holds the
  clip's length in seconds; without it the guide assumes five seconds.

A workflow with a guide shows an **Enhance prompt** toggle on Create (when `LLM_URL` is set). With it
on, the rewrite happens inside the job, once the GPU is taken and just before ComfyUI starts, so the
prompt is shaped for the exact model and settings the job uses. The rewrite is also given the
`triggerWords` and `tips` of the chosen add-ons, so it can put a word where it belongs; say in a tip
what each extra trigger word is for. A rewrite that drops a name or quoted
text, or adds explicit words to a workflow that is not `"nsfw": true`, is thrown away and the prompt
runs as typed; so does any model failure. The toggle is unavailable when a reference picture is
attached, and the manifest field is never sent to the browser.

The text the person typed is kept: a result made with an enhanced prompt has the rewrite in its
`prompt` value and the original beside it in its params, so it can be reused or compared.

## Voice

A workflow with `kind` `t2a` turns a line of dialogue (its `prompt` param) into sound. End the graph
in an audio save node such as `SaveAudio`; only a `t2a` workflow keeps sound files. It is never
picked automatically. When one is installed, a video workflow with an `audio` param offers **Make a
voice line**, and each line has **Use as voice**, which attaches it to that video workflow.

With a voice clip attached, the video prompt guide tells the rewrite to give the first speaker
`<Audio 1>`. Without enhancement, name it in the prompt yourself. Only use a voice you have
permission to copy.

## Video

Workflows whose output is a video work like image workflows: use `kind` `t2v` or `i2v` and end the
graph in a video save node. Clips appear in the feed and library with a duration badge, play
silently on hover, and open in a player. `workflows/wan22-video` is a complete example: text to video with Wan 2.2 (5B), core nodes only. It needs
`wan2.2_ti2v_5B_fp16` (diffusion models), `umt5_xxl_fp8_e4m3fn_scaled` (text encoders) and `wan2.2_vae` (VAE) from
ComfyUI's Wan 2.2 templates. A 17-frame clip at 480 by 480 took about five minutes on a 16 GB card, most of it
loading the model the first time.

Keep clips short: results are stored whole, and a disk store serves them with range requests so
players can seek.

What is kept: files that ComfyUI lists under any output key (`images`, `gifs` from the VHS video
nodes, `videos`) and whose name ends in `.mp4`, `.webm`, `.mkv` or `.mov`, plus `.png`, `.jpg`,
`.webp` and `.gif` for pictures. Sound files are kept only for `t2a` workflows, and anything else
(text) is ignored. Clips do not get a generated poster image yet.
