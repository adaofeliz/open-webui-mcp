/**
 * Evaluation service for ProposedChangeSet using OpenRouter
 * Sends change sets to LLM for quality evaluation and normalization
 */

import { randomUUID } from "crypto";
import { OpenRouterClient, type ChatMessage } from "./client.js";
import type { ProposedChangeSet } from "../models/change-set.js";
import type { EvaluationResult } from "../models/evaluation.js";
import { ProposedChangeSetSchema } from "../models/change-set.js";
import { OpenRouterError, ValidationError } from "../errors/index.js";

export interface EvaluationServiceConfig {
  client: OpenRouterClient;
  model: string;
  scoreThreshold: number;
}

export interface EvaluationContext {
  change_set: ProposedChangeSet;
  context?: string;
}

interface LLMEvaluationResponse {
  score: number;
  reasons: string[];
  normalized_change_set?: ProposedChangeSet;
}

/**
 * Service for evaluating and normalizing proposed change sets using LLM
 */
export class EvaluationService {
  constructor(private config: EvaluationServiceConfig) {}

  /**
   * Evaluate a ProposedChangeSet using OpenRouter LLM
   * Returns evaluation result with score, reasons, and normalized change set
   */
  async evaluate(context: EvaluationContext): Promise<EvaluationResult> {
    const { change_set, context: additionalContext } = context;

    const prompt = this.buildEvaluationPrompt(change_set, additionalContext);
    const messages: ChatMessage[] = [
      {
        role: "system",
        content: this.getSystemPrompt(),
      },
      {
        role: "user",
        content: prompt,
      },
    ];

    try {
      const response = await this.config.client.chatCompletion({
        model: this.config.model,
        messages,
        temperature: 0.3,
        response_format: { type: "json_object" },
      });

      const content = response.choices[0]?.message?.content;
      if (!content) {
        throw new OpenRouterError("Empty response from OpenRouter");
      }

      const llmResponse = this.parseLLMResponse(content);
      const normalizedChangeSet = this.normalizeChangeSet(
        change_set,
        llmResponse.normalized_change_set
      );

      return {
        change_set_id: change_set.id,
        project_id: change_set.project_id,
        score: this.validateScore(llmResponse.score),
        reasons: llmResponse.reasons,
        normalized_change_set: normalizedChangeSet,
        model_used: this.config.model,
        evaluated_at: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof OpenRouterError || error instanceof ValidationError) {
        throw error;
      }

      throw new OpenRouterError("Failed to evaluate change set", {
        cause: error as Error,
      });
    }
  }

  private getSystemPrompt(): string {
    return `You are an expert code change reviewer for an Open WebUI MCP project management system.

Your task is to evaluate proposed changes to a project configuration and provide:
1. A quality score (0.0 to 1.0) indicating how safe and appropriate the changes are
2. Clear reasons for your evaluation
3. A normalized version of the change set with any invalid or risky operations removed

**Scoring Guidelines:**
- 1.0: Perfect, safe, and valuable changes
- 0.8-0.9: Good changes with minor concerns
- 0.6-0.7: Acceptable but needs attention
- 0.4-0.5: Problematic, requires significant review
- 0.0-0.3: Dangerous or invalid changes

**Validation Rules:**
- Note operations: create/update need content; update/delete need target_id
- Knowledge base operations: all need knowledge_base_id; add can have file_id
- Skill operations: all need name; update needs both old_value and new_value
- System prompt changes: must have both old and new values
- Remove any operations that violate these rules in normalized_change_set

**Response Format (JSON):**
{
  "score": 0.85,
  "reasons": ["Clear explanation 1", "Clear explanation 2"],
  "normalized_change_set": { /* full ProposedChangeSet with invalid ops removed, or null if all invalid */ }
}

If all operations are invalid, set normalized_change_set to null.`;
  }

  private buildEvaluationPrompt(
    changeSet: ProposedChangeSet,
    additionalContext?: string
  ): string {
    let prompt = `Evaluate this proposed change set:\n\n`;
    prompt += `\`\`\`json\n${JSON.stringify(changeSet, null, 2)}\n\`\`\`\n\n`;

    if (additionalContext) {
      prompt += `Additional Context:\n${additionalContext}\n\n`;
    }

    prompt += `Provide your evaluation as JSON with score, reasons, and normalized_change_set.`;

    return prompt;
  }

  private parseLLMResponse(content: string): LLMEvaluationResponse {
    try {
      const parsed = JSON.parse(content);

      if (typeof parsed.score !== "number") {
        throw new ValidationError("LLM response missing valid score");
      }

      if (!Array.isArray(parsed.reasons) || parsed.reasons.length === 0) {
        throw new ValidationError(
          "LLM response missing reasons (must be non-empty array)"
        );
      }

      return {
        score: parsed.score,
        reasons: parsed.reasons,
        normalized_change_set: parsed.normalized_change_set ?? undefined,
      };
    } catch (error) {
      if (error instanceof ValidationError) {
        throw error;
      }

      throw new ValidationError("Failed to parse LLM response as JSON", {
        cause: error as Error,
      });
    }
  }

  private validateScore(score: number): number {
    if (isNaN(score) || score < 0 || score > 1) {
      throw new ValidationError(
        `Invalid score from LLM: must be between 0 and 1, got ${score}`
      );
    }

    return Math.max(0, Math.min(1, score));
  }

  private normalizeChangeSet(
    original: ProposedChangeSet,
    normalized?: ProposedChangeSet
  ): ProposedChangeSet | null {
    if (!normalized) {
      return null;
    }

    try {
      const validated = ProposedChangeSetSchema.parse({
        ...normalized,
        id: original.id,
        project_id: original.project_id,
        created_at: original.created_at,
        source_chat_id: original.source_chat_id,
      });

      const validNoteOps = validated.note_operations.filter((op) => {
        if ((op.type === "append" || op.type === "replace") && !op.content) {
          return false;
        }
        return true;
      });

      const validKbOps = validated.knowledge_base_operations.filter((op) => {
        return !!op.knowledge_base_id;
      });

      const validSkillOps = validated.skill_operations.filter((op) => {
        if (!op.name) return false;
        if (op.old_value === undefined && op.new_value === undefined) {
          return false;
        }
        return true;
      });

      const hasAnyOperations =
        validNoteOps.length > 0 ||
        validKbOps.length > 0 ||
        validSkillOps.length > 0 ||
        validated.system_prompt_changes !== undefined;

      if (!hasAnyOperations) {
        return null;
      }

      return {
        id: validated.id,
        project_id: validated.project_id,
        source_chat_id: validated.source_chat_id,
        created_at: validated.created_at,
        system_prompt_changes: validated.system_prompt_changes,
        note_operations: validNoteOps,
        knowledge_base_operations: validKbOps,
        skill_operations: validSkillOps,
      };
    } catch (error) {
      return null;
    }
  }
}
