import type { PublicParam, PublicWorkflow } from "@comfy/shared";

/** Add-ons marked nsfw are removed from every workflow, and a menu left empty is removed too. */
export function withoutNsfwChoices(workflows: PublicWorkflow[]): PublicWorkflow[] {
  return workflows.map((workflow) => ({
    ...workflow,
    params: workflow.params.flatMap((param): PublicParam[] => {
      if (param.type !== "modifiers") return [param];
      const choices = param.choices.filter((choice) => !choice.nsfw);
      return choices.length > 0 ? [{ ...param, choices }] : [];
    }),
  }));
}
