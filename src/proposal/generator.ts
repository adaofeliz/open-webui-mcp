import { createHash } from "crypto";
import type { ChatsClient } from "../openwebui/chats.js";
import type { StoredProject } from "../project/store.js";
import type {
  ConversationSnapshot,
  KnowledgeBaseOperation,
  NoteOperation,
  ProposedChangeSet,
  SkillOperation,
  SystemPromptChange,
} from "../models/index.js";
import { buildConversationSnapshot } from "./snapshot.js";

export interface ProposalGeneratorOptions {
  summary?: string;
  maxMessages?: number;
  systemPrompt?: string;
  now?: () => Date;
}

const DIRECTIVES = {
  systemPromptAppend: /^SYSTEM_PROMPT_APPEND:\s*(.+)$/i,
  systemPromptReplace: /^SYSTEM_PROMPT_REPLACE:\s*(.+)$/i,
  noteAppend: /^NOTE_APPEND:\s*(.+)$/i,
  noteReplace: /^NOTE_REPLACE:\s*([^:]+):\s*(.+)$/i,
  associateKb: /^ASSOCIATE_KB:\s*(.+)$/i,
  disassociateKb: /^DISASSOCIATE_KB:\s*(.+)$/i,
  skillUpdate: /^SKILL_UPDATE:\s*([^=]+)=\s*(.+)$/i,
} as const;

export async function generateProposedChangeSet(
  project: StoredProject,
  chatId: string,
  chatsClient: ChatsClient,
  options: ProposalGeneratorOptions = {}
): Promise<ProposedChangeSet> {
  const snapshot = await buildConversationSnapshot(
    chatsClient,
    project.id,
    chatId,
    {
      summary: options.summary,
      maxMessages: options.maxMessages,
      now: options.now,
    }
  );

  const analysis = analyzeConversation(snapshot, project, options.systemPrompt);
  const createdAt = (options.now ?? (() => new Date()))().toISOString();
  const id = buildDeterministicId(project.id, chatId, snapshot, analysis);

  return {
    id,
    project_id: project.id,
    source_chat_id: chatId,
    created_at: createdAt,
    system_prompt_changes: analysis.system_prompt_changes,
    note_operations: analysis.note_operations,
    knowledge_base_operations: analysis.knowledge_base_operations,
    skill_operations: analysis.skill_operations,
  };
}

function analyzeConversation(
  snapshot: ConversationSnapshot,
  project: StoredProject,
  systemPrompt?: string
): {
  system_prompt_changes?: SystemPromptChange;
  note_operations: NoteOperation[];
  knowledge_base_operations: KnowledgeBaseOperation[];
  skill_operations: SkillOperation[];
} {
  const noteOperations: NoteOperation[] = [];
  const knowledgeOperations: KnowledgeBaseOperation[] = [];
  const skillOperations: SkillOperation[] = [];

  const systemPromptAppends: string[] = [];
  let systemPromptReplace: string | undefined;

  const knownKnowledgeBases = new Set(project.knowledge_base_ids ?? []);
  const skills = { ...(project.skills ?? {}) };

  for (const message of snapshot.messages) {
    if (message.role !== "user") {
      continue;
    }

    const lines = message.content.split("\n");
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        continue;
      }

      const replaceMatch = line.match(DIRECTIVES.systemPromptReplace);
      if (replaceMatch) {
        systemPromptReplace = replaceMatch[1].trim();
        systemPromptAppends.length = 0;
        continue;
      }

      const appendMatch = line.match(DIRECTIVES.systemPromptAppend);
      if (appendMatch && !systemPromptReplace) {
        const appendValue = appendMatch[1].trim();
        if (appendValue) {
          systemPromptAppends.push(appendValue);
        }
        continue;
      }

      const noteAppendMatch = line.match(DIRECTIVES.noteAppend);
      if (noteAppendMatch) {
        const content = noteAppendMatch[1].trim();
        if (content) {
          noteOperations.push({
            type: "append",
            content,
            old_content: "",
          });
        }
        continue;
      }

      const noteReplaceMatch = line.match(DIRECTIVES.noteReplace);
      if (noteReplaceMatch) {
        const targetId = noteReplaceMatch[1].trim();
        const content = noteReplaceMatch[2].trim();
        if (targetId && content) {
          noteOperations.push({
            type: "replace",
            target_id: targetId,
            content,
          });
        }
        continue;
      }

      const associateMatch = line.match(DIRECTIVES.associateKb);
      if (associateMatch) {
        const kbId = normalizeKnowledgeBaseId(associateMatch[1]);
        if (kbId && !knownKnowledgeBases.has(kbId)) {
          knowledgeOperations.push({
            type: "associate",
            knowledge_base_id: kbId,
            old_value: false,
          });
          knownKnowledgeBases.add(kbId);
        }
        continue;
      }

      const disassociateMatch = line.match(DIRECTIVES.disassociateKb);
      if (disassociateMatch) {
        const kbId = normalizeKnowledgeBaseId(disassociateMatch[1]);
        if (kbId && knownKnowledgeBases.has(kbId)) {
          knowledgeOperations.push({
            type: "disassociate",
            knowledge_base_id: kbId,
            old_value: true,
            requires_explicit_flag: true,
          });
          knownKnowledgeBases.delete(kbId);
        }
        continue;
      }

      const skillMatch = line.match(DIRECTIVES.skillUpdate);
      if (skillMatch) {
        const name = skillMatch[1].trim();
        const rawValue = skillMatch[2].trim();
        if (name && rawValue) {
          const newValue = parseSkillValue(rawValue);
          const oldValue = skills[name];
          if (!areValuesEqual(oldValue, newValue)) {
            skillOperations.push({
              name,
              old_value: oldValue,
              new_value: newValue,
            });
            skills[name] = newValue;
          }
        }
      }
    }
  }

  const systemPromptChanges = buildSystemPromptChange(
    systemPrompt,
    systemPromptReplace,
    systemPromptAppends
  );

  return {
    system_prompt_changes: systemPromptChanges,
    note_operations: noteOperations,
    knowledge_base_operations: knowledgeOperations,
    skill_operations: skillOperations,
  };
}

function buildSystemPromptChange(
  systemPrompt: string | undefined,
  replaceContent: string | undefined,
  appendContents: string[]
): SystemPromptChange | undefined {
  if (!replaceContent && appendContents.length === 0) {
    return undefined;
  }

  const oldPrompt = systemPrompt ?? "";
  if (replaceContent) {
    return {
      old: oldPrompt,
      new: replaceContent,
    };
  }

  const appended = appendContents.join("\n\n");
  const newPrompt = oldPrompt ? `${oldPrompt}\n\n${appended}` : appended;

  return {
    old: oldPrompt,
    new: newPrompt,
  };
}

function normalizeKnowledgeBaseId(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith("kb-")) {
    return trimmed.slice(3);
  }
  return trimmed;
}

function parseSkillValue(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function areValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function buildDeterministicId(
  projectId: string,
  chatId: string,
  snapshot: ConversationSnapshot,
  analysis: {
    system_prompt_changes?: SystemPromptChange;
    note_operations: NoteOperation[];
    knowledge_base_operations: KnowledgeBaseOperation[];
    skill_operations: SkillOperation[];
  }
): string {
  const seed = {
    project_id: projectId,
    chat_id: chatId,
    messages: snapshot.messages,
    summary: snapshot.summary ?? null,
    system_prompt_changes: analysis.system_prompt_changes ?? null,
    note_operations: analysis.note_operations,
    knowledge_base_operations: analysis.knowledge_base_operations,
    skill_operations: analysis.skill_operations,
  };

  const hash = createHash("sha256")
    .update(JSON.stringify(seed))
    .digest("hex")
    .slice(0, 16);

  return `proposal-${hash}`;
}
