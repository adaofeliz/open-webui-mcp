import { z } from "zod";
import { ProposedChangeSetSchema } from "./change-set";

export interface EvaluationResult {
  change_set_id: string;
  project_id: string;
  score: number;
  reasons: string[];
  normalized_change_set?: unknown;
  model_used: string;
  evaluated_at: string;
}

export const EvaluationResultSchema = z.object({
  change_set_id: z.string().min(1),
  project_id: z.string().min(1),
  score: z.number().min(0).max(1),
  reasons: z.array(z.string()).min(1),
  normalized_change_set: z.unknown().optional(),
  model_used: z.string().min(1),
  evaluated_at: z.string().datetime(),
});

export type EvaluationResultInput = z.infer<typeof EvaluationResultSchema>;
