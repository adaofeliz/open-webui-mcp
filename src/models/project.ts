import { z } from "zod";

/**
 * Project domain model
 * Represents a project definition with metadata and references
 */
export interface Project {
  id: string;
  name: string;
  description?: string;
  folder_id: string;
  note_ids: string[];
  knowledge_base_ids?: string[];
  metadata: Record<string, unknown>;
}

/**
 * Zod schema for Project validation
 */
export const ProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  folder_id: z.string().min(1),
  note_ids: z.array(z.string()).default([]),
  knowledge_base_ids: z.array(z.string()).optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

export type ProjectInput = z.infer<typeof ProjectSchema>;
