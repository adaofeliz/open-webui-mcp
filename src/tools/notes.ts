import { z } from "zod";
import type { ProjectStore } from "../project/store.js";
import type { NotesClient } from "../openwebui/notes.js";
import { NotFoundError, ValidationError } from "../errors/index.js";
import type { Note } from "../openwebui/types.js";

/**
 * Note summary for list_project_notes response
 */
export interface NoteSummary {
  id: string;
  title: string;
  content_preview: string;
  updated_at?: number;
}

/**
 * Zod schemas for tool input validation
 */
export const ListProjectNotesInputSchema = z.object({
  project_id: z.string().min(1, "project_id is required"),
});

export const CreateProjectNoteInputSchema = z.object({
  project_id: z.string().min(1, "project_id is required"),
  title: z.string().min(1, "title is required"),
  content: z.string().min(1, "content is required"),
});

export const UpdateProjectNoteInputSchema = z.object({
  project_id: z.string().min(1, "project_id is required"),
  note_id: z.string().min(1, "note_id is required"),
  title: z.string().optional(),
  content: z.string().optional(),
});

/**
 * Notes tools implementation
 */
export class NotesTools {
  constructor(
    private projectStore: ProjectStore,
    private notesClient: NotesClient
  ) {}

  /**
   * List all notes linked to a project
   * Returns array of note summaries with content preview
   */
  async listProjectNotes(projectId: string): Promise<NoteSummary[]> {
    // Get project from store
    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    // Fetch notes from OpenWebUI for note_ids
    const noteSummaries: NoteSummary[] = [];
    for (const noteId of project.note_ids) {
      try {
        const note = await this.notesClient.getById(noteId);
        noteSummaries.push({
          id: note.id,
          title: note.title,
          content_preview: this.createContentPreview(note.content),
          updated_at: note.updated_at,
        });
      } catch (error) {
        // Skip notes that can't be fetched (may have been deleted)
        console.error(`Failed to fetch note ${noteId}:`, error);
      }
    }

    return noteSummaries;
  }

  /**
   * Create a new note and link to project
   * Applies title prefix: [project:{project_id}] {title}
   */
  async createProjectNote(
    projectId: string,
    title: string,
    content: string
  ): Promise<Note> {
    // Get project from store to validate it exists
    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    // Apply title prefix convention
    const prefixedTitle = `[project:${projectId}] ${title}`;

    // Create note in OpenWebUI
    const note = await this.notesClient.create({
      title: prefixedTitle,
      content,
    });

    // Link note to project
    await this.projectStore.addNoteToProject(projectId, note.id);

    return note;
  }

  /**
   * Update an existing note
   * Validates that note is linked to the project
   */
  async updateProjectNote(
    projectId: string,
    noteId: string,
    title?: string,
    content?: string
  ): Promise<Note> {
    // Get project from store
    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    // Validate note is linked to project
    if (!project.note_ids.includes(noteId)) {
      throw new ValidationError(
        `Note "${noteId}" is not linked to project "${projectId}"`
      );
    }

    // Build update request
    const updateRequest: { title?: string; content?: string } = {};
    if (title !== undefined) {
      updateRequest.title = title;
    }
    if (content !== undefined) {
      updateRequest.content = content;
    }

    // Validate at least one field is provided
    if (Object.keys(updateRequest).length === 0) {
      throw new ValidationError("At least one of title or content must be provided");
    }

    // Update note in OpenWebUI
    const updatedNote = await this.notesClient.update(noteId, updateRequest);

    return updatedNote;
  }

  /**
   * Create a content preview (first 100 characters)
   */
  private createContentPreview(content: string): string {
    const maxLength = 100;
    if (content.length <= maxLength) {
      return content;
    }
    return content.substring(0, maxLength) + "...";
  }
}

/**
 * Create a notes tools instance
 */
export function createNotesTools(
  projectStore: ProjectStore,
  notesClient: NotesClient
): NotesTools {
  return new NotesTools(projectStore, notesClient);
}
