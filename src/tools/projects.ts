import { z } from "zod";
import type { ProjectStore } from "../project/store.js";
import type { FolderConfigManager } from "../project/folder-config.js";
import type { NotesClient } from "../openwebui/notes.js";
import type { ChatsClient } from "../openwebui/chats.js";
import type { IAuditLogger } from "../audit/types.js";
import { NotFoundError, ValidationError } from "../errors/index.js";
import { validateSystemPromptInput } from "../security/guardrails.js";
import type { Note } from "../openwebui/types.js";

/**
 * Project summary for list_projects response
 */
export interface ProjectSummary {
  id: string;
  name: string;
  description?: string;
  folder_id: string;
  updated_at: string;
}

/**
 * ProjectConfig with aggregated data for get_project_config
 */
export interface ProjectConfig {
  project_id: string;
  system_prompt?: string;
  knowledge_base_refs?: Array<{
    type: "collection" | "file";
    id: string;
  }>;
  notes?: Note[];
  last_updated_at: string;
  last_updated_by?: string;
}

/**
 * Zod schemas for tool input validation
 */
export const GetProjectConfigInputSchema = z.object({
  project_id: z.string().min(1, "project_id is required"),
});

export const UpdateProjectSystemPromptInputSchema = z.object({
  project_id: z.string().min(1, "project_id is required"),
  content: z.string().min(1, "content is required"),
  mode: z.enum(["append", "replace"]).optional().default("replace"),
});

export const SetActiveProjectInputSchema = z.object({
  chat_id: z.string().min(1, "chat_id is required"),
  project_id: z.string().min(1, "project_id is required"),
});

/**
 * Project tools implementation
 */
export class ProjectTools {
  constructor(
    private projectStore: ProjectStore,
    private folderConfigManager: FolderConfigManager,
    private notesClient: NotesClient,
    private chatsClient: ChatsClient,
    private auditLogger: IAuditLogger
  ) {}

  /**
   * List all projects from projects.json
   * Returns array of project summaries
   */
  async listProjects(): Promise<ProjectSummary[]> {
    const projects = this.projectStore.listProjects();

    return projects.map((project) => ({
      id: project.id,
      name: project.name,
      description: project.description,
      folder_id: project.folder_id,
      updated_at: project.updated_at,
    }));
  }

  /**
   * Get aggregated ProjectConfig for a project
   * Includes system_prompt, knowledge_base_refs, and notes
   */
  async getProjectConfig(projectId: string): Promise<ProjectConfig> {
    // Get project from store
    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    // Read folder config (system_prompt and files)
    const folderConfig = await this.folderConfigManager.readFolderConfig(
      project.folder_id
    );

    // Fetch notes from OpenWebUI for note_ids
    const notes: Note[] = [];
    for (const noteId of project.note_ids) {
      try {
        const note = await this.notesClient.getById(noteId);
        notes.push(note);
      } catch (error) {
        // Skip notes that can't be fetched (may have been deleted)
        console.error(`Failed to fetch note ${noteId}:`, error);
      }
    }

    return {
      project_id: project.id,
      system_prompt: folderConfig.system_prompt,
      knowledge_base_refs: folderConfig.files,
      notes,
      last_updated_at: project.updated_at,
      last_updated_by: undefined, // Not tracked in current schema
    };
  }

  /**
   * Update system prompt for a project
   * Uses folder config manager for merge semantics
   */
  async updateProjectSystemPrompt(
    projectId: string,
    content: string,
    mode: "append" | "replace" = "replace"
  ): Promise<{ system_prompt: string }> {
    // Get project from store
    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    // Handle append mode
    let finalContent = content;
    if (mode === "append") {
      const currentConfig = await this.folderConfigManager.readFolderConfig(
        project.folder_id
      );
      const currentPrompt = currentConfig.system_prompt || "";
      finalContent = currentPrompt
        ? `${currentPrompt}\n\n${content}`
        : content;
    }

    try {
      validateSystemPromptInput(finalContent);
    } catch (error) {
      if (error instanceof ValidationError) {
        throw error;
      }
      throw new ValidationError("Invalid system prompt content", {
        cause: error as Error,
      });
    }

    // Update system prompt in folder config
    await this.folderConfigManager.updateSystemPrompt(
      project.folder_id,
      finalContent,
      "replace" // Always use replace mode with folder config manager
    );

    return {
      system_prompt: finalContent,
    };
  }

  /**
   * Set the active project for a chat by linking it to the project's folder
   */
  async setActiveProject(
    chatId: string,
    projectId: string
  ): Promise<{
    success: boolean;
    chat_id: string;
    folder_id: string;
    previous_folder_id?: string;
  }> {
    const correlationId = this.auditLogger.generateCorrelationId();

    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    let previousFolderId: string | undefined;
    try {
      const currentChat = await this.chatsClient.getById(chatId);
      previousFolderId = currentChat.folder_id || undefined;
    } catch (error) {
      throw new NotFoundError(`Chat with id "${chatId}" not found`);
    }

    await this.chatsClient.updateFolder(chatId, {
      folder_id: project.folder_id,
    });

    await this.auditLogger.log({
      correlation_id: correlationId,
      project_id: projectId,
      operation: "SET_ACTIVE_PROJECT",
      tool_name: "set_active_project",
      before: {
        chat_id: chatId,
        folder_id: previousFolderId || null,
      },
      after: {
        chat_id: chatId,
        folder_id: project.folder_id,
      },
    });

    return {
      success: true,
      chat_id: chatId,
      folder_id: project.folder_id,
      previous_folder_id: previousFolderId,
    };
  }
}

/**
 * Create a project tools instance
 */
export function createProjectTools(
  projectStore: ProjectStore,
  folderConfigManager: FolderConfigManager,
  notesClient: NotesClient,
  chatsClient: ChatsClient,
  auditLogger: IAuditLogger
): ProjectTools {
  return new ProjectTools(
    projectStore,
    folderConfigManager,
    notesClient,
    chatsClient,
    auditLogger
  );
}
