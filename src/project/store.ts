import { z } from "zod";
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { randomUUID } from "crypto";

/**
 * Project store schema with timestamps
 */
export interface StoredProject {
  id: string;
  name: string;
  description?: string;
  folder_id: string;
  note_ids: string[];
  knowledge_base_ids?: string[];
  metadata: Record<string, unknown>;
  skills?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

/**
 * Zod schema for stored project validation
 */
export const StoredProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  folder_id: z.string().min(1),
  note_ids: z.array(z.string()).default([]),
  knowledge_base_ids: z.array(z.string()).optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  skills: z.record(z.string(), z.unknown()).optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

/**
 * Projects store file schema
 */
export interface ProjectsStore {
  version: string;
  projects: StoredProject[];
}

/**
 * Zod schema for projects store validation
 */
export const ProjectsStoreSchema = z.object({
  version: z.string(),
  projects: z.array(StoredProjectSchema),
});

/**
 * Input type for creating a new project (without timestamps)
 */
export interface ProjectInput {
  id?: string;
  name: string;
  description?: string;
  folder_id: string;
  note_ids?: string[];
  knowledge_base_ids?: string[];
  metadata?: Record<string, unknown>;
  skills?: Record<string, unknown>;
}

/**
 * Input type for updating a project
 */
export interface ProjectUpdate {
  name?: string;
  description?: string;
  folder_id?: string;
  knowledge_base_ids?: string[];
  metadata?: Record<string, unknown>;
  skills?: Record<string, unknown>;
}

/**
 * Project store manager
 */
export class ProjectStore {
  private storePath: string;
  private projects: StoredProject[] = [];

  constructor(dataDir: string) {
    this.storePath = join(dataDir, "projects.json");
  }

  /**
   * Load projects from disk with validation
   * Creates empty store if file doesn't exist
   */
  async load(): Promise<void> {
    try {
      const content = readFileSync(this.storePath, "utf-8");
      const parsed = JSON.parse(content);
      const validated = ProjectsStoreSchema.parse(parsed);
      this.projects = validated.projects;
    } catch (error) {
      // File doesn't exist or is invalid - start with empty projects
      if (
        error instanceof Error &&
        error.message.includes("ENOENT")
      ) {
        this.projects = [];
      } else if (error instanceof z.ZodError) {
        throw new Error(`Invalid projects.json format: ${error.message}`);
      } else {
        throw error;
      }
    }
  }

  /**
   * Save projects to disk atomically
   * Writes to temp file first, then renames
   */
  async save(): Promise<void> {
    const store: ProjectsStore = {
      version: "1.0",
      projects: this.projects,
    };

    // Validate before writing
    ProjectsStoreSchema.parse(store);

    // Write to temp file first
    const tempPath = join(tmpdir(), `projects-${randomUUID()}.json`);
    writeFileSync(tempPath, JSON.stringify(store, null, 2));

    // Atomic rename
    const { rename } = await import("fs/promises");
    await rename(tempPath, this.storePath);
  }

  /**
   * Create a new project
   */
  async createProject(input: ProjectInput): Promise<StoredProject> {
    const id = input.id || randomUUID();

    // Check for duplicate ID
    if (this.projects.some((p) => p.id === id)) {
      throw new Error(`Project with id "${id}" already exists`);
    }

    const now = new Date().toISOString();
    const project: StoredProject = {
      id,
      name: input.name,
      description: input.description,
      folder_id: input.folder_id,
      note_ids: input.note_ids || [],
      knowledge_base_ids: input.knowledge_base_ids,
      metadata: input.metadata || {},
      skills: input.skills,
      created_at: now,
      updated_at: now,
    };

    // Validate
    StoredProjectSchema.parse(project);

    this.projects.push(project);
    await this.save();

    return project;
  }

  /**
   * Get project by ID
   */
  getProject(id: string): StoredProject | undefined {
    return this.projects.find((p) => p.id === id);
  }

  /**
   * List all projects
   */
  listProjects(): StoredProject[] {
    return [...this.projects];
  }

  /**
   * Update project fields
   */
  async updateProject(
    id: string,
    updates: ProjectUpdate
  ): Promise<StoredProject> {
    const project = this.projects.find((p) => p.id === id);
    if (!project) {
      throw new Error(`Project with id "${id}" not found`);
    }

    // Apply updates
    if (updates.name !== undefined) project.name = updates.name;
    if (updates.description !== undefined)
      project.description = updates.description;
    if (updates.folder_id !== undefined) project.folder_id = updates.folder_id;
    if (updates.knowledge_base_ids !== undefined)
      project.knowledge_base_ids = updates.knowledge_base_ids;
    if (updates.metadata !== undefined) project.metadata = updates.metadata;
    if (updates.skills !== undefined) project.skills = updates.skills;

    project.updated_at = new Date().toISOString();

    // Validate
    StoredProjectSchema.parse(project);

    await this.save();

    return project;
  }

  /**
   * Delete project by ID
   */
  async deleteProject(id: string): Promise<void> {
    const index = this.projects.findIndex((p) => p.id === id);
    if (index === -1) {
      throw new Error(`Project with id "${id}" not found`);
    }

    this.projects.splice(index, 1);
    await this.save();
  }

  /**
   * Add note to project
   */
  async addNoteToProject(projectId: string, noteId: string): Promise<void> {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) {
      throw new Error(`Project with id "${projectId}" not found`);
    }

    if (!project.note_ids.includes(noteId)) {
      project.note_ids.push(noteId);
      project.updated_at = new Date().toISOString();
      await this.save();
    }
  }

  /**
   * Remove note from project
   */
  async removeNoteFromProject(
    projectId: string,
    noteId: string
  ): Promise<void> {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) {
      throw new Error(`Project with id "${projectId}" not found`);
    }

    const index = project.note_ids.indexOf(noteId);
    if (index !== -1) {
      project.note_ids.splice(index, 1);
      project.updated_at = new Date().toISOString();
      await this.save();
    }
  }
}

/**
 * Create a project store instance
 */
export function createProjectStore(dataDir: string): ProjectStore {
  return new ProjectStore(dataDir);
}
