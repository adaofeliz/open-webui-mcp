import { z } from "zod";

export interface SystemPromptChange {
  old: string;
  new: string;
}

export type NoteOperationType = "append" | "replace";
export type KnowledgeBaseOperationType = "associate" | "disassociate";
export type SkillOperationType = "update";

export interface NoteOperation {
  type: NoteOperationType;
  target_id?: string;
  content?: string;
  old_content?: string;
  requires_explicit_flag?: boolean;
}

export interface KnowledgeBaseOperation {
  type: KnowledgeBaseOperationType;
  knowledge_base_id: string;
  old_value?: boolean;
  requires_explicit_flag?: boolean;
}

export interface SkillOperation {
  name: string;
  old_value?: unknown;
  new_value?: unknown;
  requires_explicit_flag?: boolean;
}

export interface ProposedChangeSet {
  id: string;
  project_id: string;
  source_chat_id?: string;
  created_at: string;
  system_prompt_changes?: SystemPromptChange;
  note_operations: NoteOperation[];
  knowledge_base_operations: KnowledgeBaseOperation[];
  skill_operations: SkillOperation[];
}

const SystemPromptChangeSchema = z.object({
  old: z.string(),
  new: z.string(),
});

const NoteOperationSchema = z.object({
  type: z.enum(["append", "replace"]),
  target_id: z.string().optional(),
  content: z.string().optional(),
  old_content: z.string().optional(),
  requires_explicit_flag: z.boolean().optional(),
});

const KnowledgeBaseOperationSchema = z.object({
  type: z.enum(["associate", "disassociate"]),
  knowledge_base_id: z.string().min(1),
  old_value: z.boolean().optional(),
  requires_explicit_flag: z.boolean().optional(),
});

const SkillOperationSchema = z.object({
  name: z.string().min(1),
  old_value: z.unknown().optional(),
  new_value: z.unknown().optional(),
  requires_explicit_flag: z.boolean().optional(),
});

export const ProposedChangeSetSchema = z.object({
  id: z.string().min(1),
  project_id: z.string().min(1),
  source_chat_id: z.string().optional(),
  created_at: z.string().datetime(),
  system_prompt_changes: SystemPromptChangeSchema.optional(),
  note_operations: z.array(NoteOperationSchema).default([]),
  knowledge_base_operations: z.array(KnowledgeBaseOperationSchema).default([]),
  skill_operations: z.array(SkillOperationSchema).default([]),
});

export type ProposedChangeSetInput = z.infer<typeof ProposedChangeSetSchema>;
