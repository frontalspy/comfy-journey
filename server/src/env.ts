import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";
import { AUTH_MODES } from "./auth/index.js";
import { assertNotRealDataInTests, baseEnvSchema, findRealDataDir } from "./core/kit/index.js";

// The repository root is where .env lives, whichever folder the server is started from.
const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
dotenv.config({ path: path.join(REPO_ROOT, ".env"), quiet: true });

/** A path from .env, relative to the repository root. */
const repoPath = (value: string): string => path.resolve(REPO_ROOT, value);

/** The workspace's `data/` folder, or `./data` beside wherever the server is started. */
const DEFAULT_DATA_DIR = findRealDataDir() ?? path.resolve("data");
const DEFAULT_WORKFLOWS_DIR = path.resolve(import.meta.dirname, "../../workflows");

const flag = (fallback: "true" | "false") =>
  z
    .enum(["true", "false"])
    .default(fallback)
    .transform((value) => value === "true");

const envSchema = baseEnvSchema.extend({
  PORT: z.coerce.number().int().positive().default(3000),
  // Loopback by default: an install is private until the owner chooses otherwise.
  HOST: z.string().min(1).default("127.0.0.1"),
  // The server owns this directory (database, media, thumbnails, backups).
  DATA_DIR: z.string().min(1).transform(repoPath).default(DEFAULT_DATA_DIR),
  // Server-side only, never sent to the browser.
  COMFYUI_URL: z.string().url().default("http://127.0.0.1:8188"),
  // Optional shared secret for the job_cleanup extension on ComfyUI; unset leaves cleanup off.
  COMFYUI_CLEANUP_TOKEN: z.string().optional(),
  WORKFLOWS_DIR: z.string().min(1).transform(repoPath).default(DEFAULT_WORKFLOWS_DIR),
  // Workflows marked nsfw are hidden unless this is true.
  ALLOW_NSFW_WORKFLOWS: flag("true"),
  // A file whose default export builds a GpuGate, to share one GPU with other software.
  GPU_GATE_MODULE: z.string().optional(),
  AUTH_MODE: z.enum(AUTH_MODES).default("none"),
  AUTH_NONE_ALLOW_NETWORK: flag("false"),
  // proxy-header mode
  AUTH_HEADER: z
    .string()
    .min(1)
    .default("x-forwarded-user")
    .transform((value) => value.toLowerCase()),
  TRUSTED_PROXIES: z
    .string()
    .default("127.0.0.1,::1")
    .transform((value) =>
      value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  // token mode: id=secret,id2=secret2
  AUTH_TOKENS: z.string().optional(),
  // module mode: a file whose default export builds an AuthProvider.
  AUTH_MODULE: z.string().optional(),
  // Where media lives: local disk, or any S3-compatible bucket (AWS S3, R2, MinIO, B2, ...).
  MEDIA_STORE: z.enum(["disk", "s3"]).default("disk"),
  S3_BUCKET: z.string().min(1).optional(),
  S3_REGION: z.string().min(1).default("us-east-1"),
  // Set for a non-AWS service (path-style addressing is used); leave unset for AWS S3.
  S3_ENDPOINT: z.string().url().optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_PREFIX: z.string().default("comfy"),
  WEB_DIST_PATH: z.string().optional(),
  // Optional prompt help: an OpenAI-compatible chat API. Unset leaves it off.
  LLM_URL: z.string().url().optional(),
  // Server-side only: never sent to the browser or logged.
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().min(1).optional(),
  // Optional models for the opt-in prompt enhancer; each falls back to LLM_MODEL.
  LLM_IMAGE_ENHANCE_MODEL: z.string().min(1).optional(),
  LLM_VIDEO_ENHANCE_MODEL: z.string().min(1).optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

/** Parses and validates; throws a ZodError naming every bad variable. Exported for tests. */
export function parseEnv(source: NodeJS.ProcessEnv): AppEnv {
  const parsed = envSchema.parse(source);
  if (parsed.MEDIA_STORE === "s3") {
    const missing = ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"].filter(
      (name) => !parsed[name as "S3_BUCKET"],
    );
    if (missing.length) throw new Error(`MEDIA_STORE=s3 needs ${missing.join(", ")}`);
  }
  if (parsed.LLM_URL && !parsed.LLM_MODEL) throw new Error("LLM_URL needs LLM_MODEL");
  // A test run must never touch a real data directory (see isolateTestEnvironment).
  assertNotRealDataInTests("DATA_DIR", parsed.DATA_DIR);
  return parsed;
}

export const env = parseEnv(process.env);
