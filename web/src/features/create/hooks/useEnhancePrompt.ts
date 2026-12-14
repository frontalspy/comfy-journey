import type { EnhancePromptRequest, EnhancePromptResponse } from "@comfy/shared";
import { type UseMutationResult, useMutation } from "@tanstack/react-query";
import { comfyApi } from "../../../api/comfyApi";

/** Asks the server's language model for a richer prompt. Errors are shown inline, not toasted. */
export function useEnhancePrompt(): UseMutationResult<
  EnhancePromptResponse,
  Error,
  EnhancePromptRequest
> {
  return useMutation({ mutationFn: comfyApi.enhancePrompt });
}
