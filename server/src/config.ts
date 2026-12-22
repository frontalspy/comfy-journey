import type { AppEnv } from "./env.js";
import type { S3Config } from "./storage/s3MediaBackend.js";

/** Everything the services need, explicit so tests build them without touching process.env. */
export interface AppConfig {
  dataDir: string;
  comfyUrl: string;
  workflowsDir: string;
  /** Bearer secret for ComfyUI's job cleanup route; absent means finished files are left in place. */
  comfyCleanupToken?: string;
  allowNsfwWorkflows: boolean;
  /** Where media lives; absent means disk. */
  mediaStore?: "disk" | "s3";
  /** Present when mediaStore is "s3". */
  s3?: S3Config;
  backupDir?: string;
  backupRetention?: string;
  backupIntervalDays?: string;
  /** The language model behind POST /api/prompt/enhance; absent means the feature is off. */
  llm?: LlmConfig;
}

export interface LlmConfig {
  /** OpenAI-compatible base URL, without a trailing slash (e.g. http://127.0.0.1:8888/v1). */
  url: string;
  /** Sent as a bearer token; never leaves the server. */
  apiKey?: string;
  model: string;
  /** Rewrites image / video prompts for a workflow's prompt guide; absent means `model`. */
  imageEnhanceModel?: string;
  videoEnhanceModel?: string;
  timeoutMs: number;
}

const LLM_TIMEOUT_MS = 60_000;

export function configFromEnv(env: AppEnv): AppConfig {
  return {
    dataDir: env.DATA_DIR,
    comfyUrl: env.COMFYUI_URL,
    workflowsDir: env.WORKFLOWS_DIR,
    comfyCleanupToken: env.COMFYUI_CLEANUP_TOKEN?.trim() || undefined,
    allowNsfwWorkflows: env.ALLOW_NSFW_WORKFLOWS,
    mediaStore: env.MEDIA_STORE,
    s3:
      env.MEDIA_STORE === "s3" && env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? {
            bucket: env.S3_BUCKET,
            region: env.S3_REGION,
            endpoint: env.S3_ENDPOINT,
            prefix: env.S3_PREFIX,
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          }
        : undefined,
    backupDir: env.BACKUP_DIR,
    backupRetention: env.BACKUP_RETENTION,
    backupIntervalDays: env.BACKUP_INTERVAL_DAYS,
    llm:
      env.LLM_URL && env.LLM_MODEL
        ? {
            url: env.LLM_URL.replace(/\/+$/, ""),
            apiKey: env.LLM_API_KEY?.trim() || undefined,
            model: env.LLM_MODEL,
            imageEnhanceModel: env.LLM_IMAGE_ENHANCE_MODEL,
            videoEnhanceModel: env.LLM_VIDEO_ENHANCE_MODEL,
            timeoutMs: LLM_TIMEOUT_MS,
          }
        : undefined,
  };
}
