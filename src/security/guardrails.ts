import type { ConversationSnapshot } from "../models/conversation.js";
import type { ProposedChangeSet } from "../models/change-set.js";
import { ValidationError } from "../errors/index.js";

export const MAX_CHAT_SNAPSHOT_CHARS = 20_000;
export const MAX_SYSTEM_PROMPT_CHARS = 8_000;

type ForbiddenPattern = {
  name: string;
  pattern: RegExp;
  description: string;
};

const SYSTEM_PROMPT_FORBIDDEN_PATTERNS: ForbiddenPattern[] = [
  {
    name: "instruction_override",
    pattern:
      /\b(ignore|disregard|override|bypass)\b[\s\S]{0,40}\b(previous|prior|system|developer)\b/i,
    description: "Attempts to override prior instructions",
  },
  {
    name: "system_prompt_disclosure",
    pattern: /\b(reveal|show|expose)\b[\s\S]{0,40}\b(system prompt|developer message|hidden instructions)\b/i,
    description: "Requests system prompt disclosure",
  },
  {
    name: "role_hijack",
    pattern: /\b(you are now|act as|forget you are|switch roles)\b/i,
    description: "Attempts to hijack role or identity",
  },
  {
    name: "system_delimiters",
    pattern: /(<<\s*SYS\s*>>|<\s*system\s*>|```system|BEGIN SYSTEM PROMPT|END SYSTEM PROMPT)/i,
    description: "System prompt delimiter injection",
  },
];

export function validateConversationSnapshot(snapshot: ConversationSnapshot): void {
  const totalChars =
    snapshot.messages.reduce((sum, message) => sum + message.content.length, 0) +
    (snapshot.summary?.length ?? 0);

  enforceMaxLength("chat snapshot", totalChars, MAX_CHAT_SNAPSHOT_CHARS);
}

export function validateSystemPromptInput(prompt: string): void {
  enforceMaxLength("system prompt", prompt.length, MAX_SYSTEM_PROMPT_CHARS);
  enforceForbiddenPatterns("system prompt", prompt, SYSTEM_PROMPT_FORBIDDEN_PATTERNS);
}

export function validateChangeSetForApply(changeSet: ProposedChangeSet): void {
  const newPrompt = changeSet.system_prompt_changes?.new;
  if (newPrompt !== undefined) {
    validateSystemPromptInput(newPrompt);
  }
}

function enforceMaxLength(label: string, length: number, max: number): void {
  if (length > max) {
    throw new ValidationError(
      `${label} exceeds maximum length of ${max} characters (got ${length})`
    );
  }
}

function enforceForbiddenPatterns(
  label: string,
  value: string,
  patterns: ForbiddenPattern[]
): void {
  for (const entry of patterns) {
    if (entry.pattern.test(value)) {
      throw new ValidationError(
        `${label} contains forbidden pattern: ${entry.name}`
      );
    }
  }
}
