import { z } from "zod";

export interface KnowledgeBaseRef {
  id: string;
  name: string;
  document_count: number;
}

export interface FileRef {
  id: string;
  filename: string;
  size: number;
  mimetype: string;
}

export interface ProjectConfig {
  project_id: string;
  system_prompt: string;
  knowledge_base_refs: KnowledgeBaseRef[];
  file_refs: FileRef[];
  skills: Record<string, unknown>;
  notes: string[];
  last_updated_at: string;
  last_updated_by: "user" | "assistant" | "system";
}

const KnowledgeBaseRefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  document_count: z.number().int().nonnegative(),
});

const FileRefSchema = z.object({
  id: z.string().min(1),
  filename: z.string().min(1),
  size: z.number().int().nonnegative(),
  mimetype: z.string().min(1),
});

export const ProjectConfigSchema = z.object({
  project_id: z.string().min(1),
  system_prompt: z.string().min(1),
  knowledge_base_refs: z.array(KnowledgeBaseRefSchema).default([]),
  file_refs: z.array(FileRefSchema).default([]),
  skills: z.record(z.string(), z.unknown()).default({}),
  notes: z.array(z.string()).default([]),
  last_updated_at: z.string().datetime(),
  last_updated_by: z.enum(["user", "assistant", "system"]),
});

export type ProjectConfigInput = z.infer<typeof ProjectConfigSchema>;
