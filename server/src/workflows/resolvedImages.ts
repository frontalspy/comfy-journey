import { z } from "zod";

/**
 * A reference image after the worker uploaded it to ComfyUI. `file` is "<subfolder>/<filename>" as
 * ComfyUI addresses it; `name` is the original display name; dimensions are null when unknown.
 */
export interface ResolvedImage {
  file: string;
  name: string;
  width: number | null;
  height: number | null;
}

export const resolvedImageSchema = z
  .object({
    file: z.string().min(1).max(300),
    name: z.string().min(1).max(300),
    width: z.number().int().positive().nullable(),
    height: z.number().int().positive().nullable(),
  })
  .strict();

const UID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

function freshUid(random: () => number): string {
  let uid = "mm";
  for (let i = 0; i < 8; i += 1) uid += UID_ALPHABET[Math.floor(random() * UID_ALPHABET.length)];
  return uid;
}

/** The most of a voice clip the model is given. */
const MAX_VOICE_SECONDS = 45;

/** Entries for the JSON list the H3 media loader keeps in its `media_state` input. */
export function h3MediaItems(
  kind: "picture" | "audio",
  files: readonly ResolvedImage[],
  random: () => number,
): object[] {
  const sound = kind === "audio";
  return files.map((file) => ({
    kind,
    file: `${file.file} [input]`,
    name: file.name,
    duration: null,
    width: file.width,
    height: file.height,
    has_audio: sound,
    audio_mode: sound ? "standalone" : "off",
    ...(sound ? { trim: { start: 0, end: MAX_VOICE_SECONDS } } : {}),
    uid: freshUid(random),
  }));
}
