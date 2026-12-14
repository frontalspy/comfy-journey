import type { SuggestModifiersRequest, SuggestModifiersResponse } from "@comfy/shared";
import { type UseMutationResult, useMutation } from "@tanstack/react-query";
import { comfyApi } from "../../../api/comfyApi";

/** Asks the server's language model which LoRAs fit the prompt. Errors are shown inline. */
export function useSuggestModifiers(): UseMutationResult<
  SuggestModifiersResponse,
  Error,
  SuggestModifiersRequest
> {
  return useMutation({ mutationFn: comfyApi.suggestModifiers });
}
