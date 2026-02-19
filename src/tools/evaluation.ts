import { z } from "zod";
import type { EvaluationService, EvaluationContext } from "../openrouter/index.js";
import type { EvaluationResult } from "../models/evaluation.js";
import { ProposedChangeSetSchema } from "../models/change-set.js";

export const EvaluateProposedUpdatesInputSchema = z.object({
  change_set: ProposedChangeSetSchema,
  context: z.string().optional(),
});

export type EvaluateProposedUpdatesInput = z.infer<
  typeof EvaluateProposedUpdatesInputSchema
>;

export class EvaluationTools {
  constructor(private evaluationService: EvaluationService) {}

  async evaluateProposedUpdates(
    input: EvaluateProposedUpdatesInput
  ): Promise<EvaluationResult> {
    const context: EvaluationContext = {
      change_set: input.change_set,
      context: input.context,
    };

    return await this.evaluationService.evaluate(context);
  }
}

export function createEvaluationTools(
  evaluationService: EvaluationService
): EvaluationTools {
  return new EvaluationTools(evaluationService);
}
