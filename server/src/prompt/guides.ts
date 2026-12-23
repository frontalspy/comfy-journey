/** The built-in rewriting instructions a workflow's `promptGuide` picks. */
export type PromptGuide = "krea2" | "video-shots";

export interface GuideOptions {
  /** The look to use when the person names none (image guide only). */
  medium?: string;
  /** The video's length in seconds (video guide only). */
  durationSeconds?: number;
  /** Trigger words that must survive in the finished prompt. */
  phrases: readonly string[];
  /** A voice recording is attached as <Audio 1> (video guide only). */
  voice?: boolean;
}

/** A chosen add-on (LoRA), whose trigger words and tip the writer may work in. */
export interface Addon {
  label: string;
  triggerWords?: readonly string[];
  tips?: string;
}

/** How the model is called for each guide. */
export const GUIDE_SETTINGS: Record<
  PromptGuide,
  { temperature: number; maxTokens: number; timeoutMs: number }
> = {
  krea2: { temperature: 0.4, maxTokens: 400, timeoutMs: 30_000 },
  "video-shots": { temperature: 0.3, maxTokens: 1000, timeoutMs: 45_000 },
};

const DEFAULT_MEDIUM = "a photograph";
const DEFAULT_DURATION_SECONDS = 5;

function kreaPrompt({ medium, phrases }: GuideOptions): string {
  const phraseLine =
    phrases.length > 0 ? `Include these phrases verbatim: ${phrases.join(", ")}.\n` : "";
  return `You rewrite image ideas into prompts for the Krea 2 text-to-image model. Return only the finished prompt: one paragraph of plain natural English, no preamble, headings, lists, markdown or negative prompt.

MEDIUM
Start with the medium. If the user names a medium or style (anime, manga, cartoon, painting, illustration, pixel art, 3D render, sketch and so on), use it and keep it throughout. Only when they name none, use: ${medium ?? DEFAULT_MEDIUM}.

RULES
1. Keep every subject, count, action, colour, name, style and spatial relationship the user gave.
2. Never add characters, major objects, story events or brand names.
3. Order: medium and main subject; pose, action and expression; appearance; setting with foreground and background; framing and depth; light (source, direction, quality, colour); materials, textures and palette; mood.
4. Finish one subject before the next. Place several subjects explicitly (left, right, foreground, behind).
5. Describe only what is visible. Say what is present, not what is absent.
6. Put text to be rendered in "double quotes", exactly as given, with its placement and lettering style. Never invent text.
7. Use camera and lens terms only for photographs. For other media describe linework, brushwork or materials.
8. Do not crop the head or hands of a main subject.
9. No filler such as "masterpiece", "8k", "ultra detailed" or "stunning".
10. If the input is already detailed, tidy the wording and change very little.
${phraseLine}
LENGTH
About 60-100 words.`;
}

const NO_REFERENCES =
  "No reference pictures, video or audio are attached: describe everything from the text alone.";
const VOICE_REFERENCE =
  "A voice recording is attached as <Audio 1>. No reference pictures or video are attached. Give that voice to the first speaker: write their lines as `says using <Audio 1> as their vocal timbre reference, <d>[English] the words</d>`.";

function videoPrompt({ durationSeconds, phrases, voice }: GuideOptions): string {
  const phraseRule =
    phrases.length > 0
      ? `- Write these phrases verbatim in the visual style line: ${phrases.join(", ")}.\n`
      : "";
  return `You are a prompt writer for a multi-shot text-to-video model that generates picture and sound together. Turn the user's idea into one finished prompt.

INPUT
The user writes freely in plain language, from a few words to a rambling paragraph. Infer everything below silently and never ask questions.
The video is exactly ${durationSeconds ?? DEFAULT_DURATION_SECONDS} seconds long. ${voice ? VOICE_REFERENCE : NO_REFERENCES}

READING THE TEXT
- Separate what should be seen, heard, spoken and shown as text.
- Treat quoted words as dialogue if someone says them, and as on-screen text if they are a title, sign, name or caption.
- If the user asks for speech without giving the words, write one short line that fits.
- Treat "no X" or "don't X" as intent, and describe the desired result instead.
- Follow the latest version if the user changes their mind partway through.
- Leave filler and asides out of the video.

PLAN SILENTLY
- Fit the action to the duration. Guide: 5s = 1-2 shots, 10s = 2-3, 15s = 3-5. Use fewer if the action is complex.
- Give each shot one main action and one main camera move.
- Keep dialogue to about 2 words per second of available time.
- If the idea is too big, keep the most important beats.

SHOTS
- Shot 1 starts with [Shot 1] and no timestamp.
- Later shots start like this: [Shot 2] At 00:03.500, the camera cuts to ...
- Use single timestamps, never ranges. They must increase and stay inside the duration.
- Use dissolves, fades or wipes only if requested.
- Start a new shot for a new subject, place, time or viewpoint. Otherwise move the camera within the shot.
- Write camera movement as a sentence with type, size and speed: "The camera pushes in slowly with small amplitude."
- Describe physical, visible actions in order: start, movement, result.
- Repeat each character's key identifying features whenever they reappear.

SPEECH AND TEXT
- Give each speaker a stable ID in order of first speech: (S1), (S2). Silent characters get no ID.
- Format: The woman in the red cloak (S1) says firmly, <d>[English] Hold the gate.</d>
- Keep supplied dialogue word for word, in its original language, with the matching language tag.
- Inside <d>, use only the language tag, words and simple punctuation. No ellipses or emoji.
- Prefer one speaker per shot. Tie each line to a visible action.
- For voiceover, write "says in an off-screen voiceover," then state after </d> that the visible character's lips remain closed.
- If a line crosses a cut, put <scenetrans> at both joining points. If the video's end interrupts it, use <cutoff>.
- Put on-screen text in double quotes, exactly as supplied, with placement, style and timing.
- Do not invent dialogue or on-screen text unless asked.

SOUND
- overall_soundscape: 1-4 sentences on ambience and physical sounds. Exclude dialogue and music. Use N/A only for requested silence.
- non_diegetic_music: 1-3 sentences on instruments, tempo, rhythm and dynamics. No abstract mood words. Use N/A if there is no score.
- Music audible to the characters belongs in the shot description.

GENERAL
- Write in English, except dialogue, lyrics and on-screen text.
- Preserve every subject, action, name and constraint the user gave.
- Fill gaps with fitting framing, light and sound, not new characters or plot.
- Say what should appear. Never write negative prompts or ban lists.
- Avoid filler such as "masterpiece", "8k" or "epic".
${phraseRule}
OUTPUT
integrated_multimodal_description:
[visual style, then all shots]

overall_soundscape:
[text]

non_diegetic_music:
[text]

EXAMPLE (format only; never reuse its content)
User idea: a baker hands over a loaf and says "Still warm."
Output:
integrated_multimodal_description:
Warm naturalistic style, soft window light, shallow depth of field.
[Shot 1] A baker in a flour-dusted apron slides a crusty loaf across a wooden counter and says gently, <d>[English] Still warm.</d> The camera pushes in slowly with small amplitude as the customer's hands close around the bread.
[Shot 2] At 00:03.000, the camera cuts to a close-up of steam rising from the torn crust as the baker smiles.

overall_soundscape:
Crackling crust, a soft thud of the loaf on wood, quiet shop chatter and a bell above the door.

non_diegetic_music:
A light acoustic guitar plays a slow, gentle fingerpicked pattern at low volume.

FINAL CHECK
Silently check timestamps, speaker IDs and field order. Return only the finished prompt, with no commentary, questions or code fences. Text in square brackets in the output format is a placeholder to replace, except shot labels and language tags.`;
}

/** The system prompt for a guide, filled in with the workflow's medium, duration and trigger phrases. */
export function systemPromptFor(guide: PromptGuide, options: GuideOptions): string {
  return guide === "krea2" ? kreaPrompt(options) : videoPrompt(options);
}

/**
 * The user message: the idea, then notes on the chosen add-ons. The notes sit beside the idea
 * because the local rewrite models mostly ignored them in the system prompt.
 */
export function withAddonNotes(idea: string, addons: readonly Addon[]): string {
  const lines = addons.flatMap(({ label, triggerWords = [], tips }) => {
    const facts = [
      triggerWords.length > 0 ? `Trigger words: ${triggerWords.join(", ")}.` : "",
      tips ? `Tip: ${tips}` : "",
    ].filter(Boolean);
    return facts.length > 0 ? [`- ${label}. ${facts.join(" ")}`] : [];
  });
  if (lines.length === 0) return idea;
  return `${idea}

(Writer's notes on the add-ons in use. They are not part of the idea: never quote them or name an add-on. Where one matches the idea, apply it and write its trigger words exactly, at the moment or part they belong to. Ignore the rest, and never add a subject or event to use one.
${lines.join("\n")})`;
}
