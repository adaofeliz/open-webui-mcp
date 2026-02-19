import { z } from "zod";
import type { ApplyEngine } from "../apply/engine.js";
import { ProposedChangeSetSchema } from "../models/change-set.js";
import { validateChangeSetForApply } from "../security/guardrails.js";
import type { ApplyOptions, ApplySummary } from "../apply/engine.js";

export const ApplyProjectUpdatesInputSchema = z.object({
  change_set: ProposedChangeSetSchema,
  options: z
    .object({
      allow_stale_apply: z.boolean().optional(),
    })
    .optional(),
});

export class ApplyTools {
  constructor(private applyEngine: ApplyEngine) {}

  async applyProjectUpdates(
    changeSet: unknown,
    options?: ApplyOptions
  ): Promise<ApplySummary> {
    const parsed = ApplyProjectUpdatesInputSchema.parse({
      change_set: changeSet,
      options,
    });
    validateChangeSetForApply(parsed.change_set);
    return this.applyEngine.applyChangeSet(parsed.change_set, parsed.options);
  }
}

export function createApplyTools(applyEngine: ApplyEngine): ApplyTools {
  return new ApplyTools(applyEngine);
}
