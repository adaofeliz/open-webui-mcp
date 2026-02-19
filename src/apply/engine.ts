import type { ProposedChangeSet, NoteOperation, KnowledgeBaseOperation, SkillOperation } from "../models/change-set.js";
import type { FolderConfigManager, NormalizedFileEntry } from "../project/folder-config.js";
import type { ProjectStore, StoredProject } from "../project/store.js";
import type { NotesClient } from "../openwebui/notes.js";
import type { IAuditLogger } from "../audit/types.js";
import {
  NotFoundError,
  OpenWebUIConflictError,
} from "../errors/index.js";

export interface ApplyOptions {
  allow_stale_apply?: boolean;
}

export interface ApplySummary {
  applied: string[];
  skipped: string[];
  errors: string[];
}

interface ApplyDependencies {
  folderConfigManager: FolderConfigManager;
  projectStore: ProjectStore;
  notesClient: NotesClient;
  auditLogger: IAuditLogger;
}

const TOOL_NAME = "apply_project_updates";

export class ApplyEngine {
  constructor(private deps: ApplyDependencies) {}

  async applyChangeSet(
    changeSet: ProposedChangeSet,
    options: ApplyOptions = {}
  ): Promise<ApplySummary> {
    const summary: ApplySummary = { applied: [], skipped: [], errors: [] };
    const correlationId = this.deps.auditLogger.generateCorrelationId();

    const project = this.deps.projectStore.getProject(changeSet.project_id);
    if (!project) {
      throw new NotFoundError(
        `Project with id "${changeSet.project_id}" not found`
      );
    }

    const folderConfig = await this.deps.folderConfigManager.readFolderConfig(
      project.folder_id
    );

    const conflicts = await this.detectConflicts(
      changeSet,
      folderConfig,
      project
    );
    if (conflicts.length > 0 && !options.allow_stale_apply) {
      throw new OpenWebUIConflictError(
        `Stale state detected: ${conflicts.join(", ")}`,
        { correlationId }
      );
    }

    if (changeSet.system_prompt_changes) {
      await this.applySystemPrompt(
        changeSet,
        project,
        folderConfig.system_prompt,
        summary,
        correlationId
      );
    }

    for (let index = 0; index < changeSet.note_operations.length; index += 1) {
      const operation = changeSet.note_operations[index];
      await this.applyNoteOperation(
        changeSet,
        project,
        operation,
        index,
        summary,
        correlationId
      );
    }

    let currentFiles = folderConfig.files || [];
    for (
      let index = 0;
      index < changeSet.knowledge_base_operations.length;
      index += 1
    ) {
      const operation = changeSet.knowledge_base_operations[index];
      const result = await this.applyKnowledgeBaseOperation(
        changeSet,
        project,
        operation,
        currentFiles,
        index,
        summary,
        correlationId
      );
      if (result) {
        currentFiles = result;
      }
    }

    let currentSkills = project.skills || {};
    for (let index = 0; index < changeSet.skill_operations.length; index += 1) {
      const operation = changeSet.skill_operations[index];
      const result = await this.applySkillOperation(
        changeSet,
        project,
        operation,
        currentSkills,
        index,
        summary,
        correlationId
      );
      if (result) {
        currentSkills = result;
      }
    }

    return summary;
  }

  private async detectConflicts(
    changeSet: ProposedChangeSet,
    folderConfig: { system_prompt?: string; files?: NormalizedFileEntry[] },
    project: StoredProject
  ): Promise<string[]> {
    const conflicts: string[] = [];

    if (changeSet.system_prompt_changes) {
      const expected = changeSet.system_prompt_changes.old;
      const actual = folderConfig.system_prompt;
      if (!this.isDeepEqual(actual, expected)) {
        conflicts.push("system_prompt");
      }
    }

    const currentSkills = project.skills || {};
    for (const operation of changeSet.skill_operations) {
      if (operation.old_value !== undefined) {
        const actual = currentSkills[operation.name];
        if (!this.isDeepEqual(actual, operation.old_value)) {
          conflicts.push(`skill:${operation.name}`);
        }
      }
    }

    const currentFiles = folderConfig.files || [];
    for (const operation of changeSet.knowledge_base_operations) {
      if (operation.old_value !== undefined) {
        const isAssociated = currentFiles.some(
          (entry) =>
            entry.type === "collection" && entry.id === operation.knowledge_base_id
        );
        if (isAssociated !== operation.old_value) {
          conflicts.push(`knowledge:${operation.knowledge_base_id}`);
        }
      }
    }

    for (const operation of changeSet.note_operations) {
      if (operation.old_content !== undefined && operation.target_id) {
        try {
          const note = await this.deps.notesClient.getById(operation.target_id);
          if (!this.isDeepEqual(note.content, operation.old_content)) {
            conflicts.push(`note:${operation.target_id}`);
          }
        } catch {
          conflicts.push(`note:${operation.target_id}`);
        }
      }
    }

    return conflicts;
  }

  private async applySystemPrompt(
    changeSet: ProposedChangeSet,
    project: StoredProject,
    currentPrompt: string | undefined,
    summary: ApplySummary,
    correlationId: string
  ): Promise<void> {
    const label = "system_prompt";
    const newPrompt = changeSet.system_prompt_changes?.new;

    if (newPrompt === undefined) {
      summary.errors.push(`${label}: missing new system prompt`);
      return;
    }

    if (this.isDeepEqual(currentPrompt, newPrompt)) {
      summary.skipped.push(`${label}: already applied`);
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_SYSTEM_PROMPT_NOOP",
        {
          system_prompt: currentPrompt ?? null,
        },
        {
          system_prompt: currentPrompt ?? null,
        },
        {
          change_set_id: changeSet.id,
          status: "noop",
        }
      );
      return;
    }

    try {
      await this.deps.folderConfigManager.updateSystemPrompt(
        project.folder_id,
        newPrompt,
        "replace"
      );
      summary.applied.push(label);
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_SYSTEM_PROMPT",
        {
          system_prompt: currentPrompt ?? null,
        },
        {
          system_prompt: newPrompt,
        },
        {
          change_set_id: changeSet.id,
          status: "applied",
        }
      );
    } catch (error) {
      summary.errors.push(
        `${label}: ${error instanceof Error ? error.message : String(error)}`
      );
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_SYSTEM_PROMPT_ERROR",
        {
          system_prompt: currentPrompt ?? null,
        },
        {
          system_prompt: currentPrompt ?? null,
        },
        {
          change_set_id: changeSet.id,
          status: "error",
          error: error instanceof Error ? error.message : String(error),
        }
      );
    }
  }

  private async applyNoteOperation(
    changeSet: ProposedChangeSet,
    project: StoredProject,
    operation: NoteOperation,
    index: number,
    summary: ApplySummary,
    correlationId: string
  ): Promise<void> {
    const label = `note:${operation.type}:${index}`;

    if (operation.content === undefined) {
      summary.errors.push(`${label}: missing note content`);
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_NOTE_REJECTED",
        { note_id: operation.target_id ?? null },
        { note_id: operation.target_id ?? null },
        {
          change_set_id: changeSet.id,
          status: "rejected",
          reason: "missing_content",
        }
      );
      return;
    }

    if (!operation.target_id) {
      const existing = await this.findExistingNoteByContent(
        project.note_ids,
        operation.content
      );
      if (existing) {
        summary.skipped.push(`${label}: already exists as ${existing}`);
        await this.logAudit(
          project.id,
          correlationId,
          "APPLY_NOTE_CREATE_NOOP",
          {
            note_id: existing,
            content: operation.content,
          },
          {
            note_id: existing,
            content: operation.content,
          },
          {
            change_set_id: changeSet.id,
            status: "noop",
            reason: "existing_note",
          }
        );
        return;
      }

      const title = this.buildNoteTitle(
        project.id,
        changeSet.id,
        operation.content
      );

      try {
        const note = await this.deps.notesClient.create({
          title,
          content: operation.content,
        });

        try {
          await this.deps.projectStore.addNoteToProject(project.id, note.id);
        } catch (error) {
          summary.errors.push(
            `${label}: created note ${note.id} but failed to link to project: ${error instanceof Error ? error.message : String(error)}`
          );
          await this.logAudit(
            project.id,
            correlationId,
            "APPLY_NOTE_CREATE_PARTIAL",
            {
              note_id: null,
              title,
            },
            {
              note_id: note.id,
              title: note.title,
            },
            {
              change_set_id: changeSet.id,
              status: "partial",
              error: error instanceof Error ? error.message : String(error),
            }
          );
          return;
        }

        summary.applied.push(`${label}:${note.id}`);
        await this.logAudit(
          project.id,
          correlationId,
          "APPLY_NOTE_CREATE",
          {
            note_id: null,
            title,
          },
          {
            note_id: note.id,
            title: note.title,
          },
          {
            change_set_id: changeSet.id,
            status: "applied",
          }
        );
      } catch (error) {
        summary.errors.push(
          `${label}: ${error instanceof Error ? error.message : String(error)}`
        );
        await this.logAudit(
          project.id,
          correlationId,
          "APPLY_NOTE_CREATE_ERROR",
          {
            note_id: null,
            title,
          },
          {
            note_id: null,
            title,
          },
          {
            change_set_id: changeSet.id,
            status: "error",
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }

      return;
    }

    if (!project.note_ids.includes(operation.target_id)) {
      summary.errors.push(
        `${label}: note ${operation.target_id} not linked to project`
      );
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_NOTE_UPDATE_REJECTED",
        { note_id: operation.target_id },
        { note_id: operation.target_id },
        {
          change_set_id: changeSet.id,
          status: "rejected",
          reason: "note_not_linked",
        }
      );
      return;
    }

    try {
      const currentNote = await this.deps.notesClient.getById(
        operation.target_id
      );
      const updatedContent =
        operation.type === "append"
          ? currentNote.content
            ? `${currentNote.content}\n\n${operation.content}`
            : operation.content
          : operation.content;

      if (this.isDeepEqual(currentNote.content, updatedContent)) {
        summary.skipped.push(`${label}:${operation.target_id}: already applied`);
        await this.logAudit(
          project.id,
          correlationId,
          operation.type === "append"
            ? "APPLY_NOTE_APPEND_NOOP"
            : "APPLY_NOTE_REPLACE_NOOP",
          {
            note_id: operation.target_id,
            content: currentNote.content,
          },
          {
            note_id: operation.target_id,
            content: currentNote.content,
          },
          {
            change_set_id: changeSet.id,
            status: "noop",
          }
        );
        return;
      }

      await this.deps.notesClient.update(operation.target_id, {
        content: updatedContent,
      });

      summary.applied.push(`${label}:${operation.target_id}`);
      await this.logAudit(
        project.id,
        correlationId,
        operation.type === "append"
          ? "APPLY_NOTE_APPEND"
          : "APPLY_NOTE_REPLACE",
        {
          note_id: operation.target_id,
          content: currentNote.content,
        },
        {
          note_id: operation.target_id,
          content: updatedContent,
        },
        {
          change_set_id: changeSet.id,
          status: "applied",
        }
      );
    } catch (error) {
      summary.errors.push(
        `${label}:${operation.target_id}: ${error instanceof Error ? error.message : String(error)}`
      );
      await this.logAudit(
        project.id,
        correlationId,
        operation.type === "append"
          ? "APPLY_NOTE_APPEND_ERROR"
          : "APPLY_NOTE_REPLACE_ERROR",
        {
          note_id: operation.target_id,
          content: operation.content,
        },
        {
          note_id: operation.target_id,
          content: operation.content,
        },
        {
          change_set_id: changeSet.id,
          status: "error",
          error: error instanceof Error ? error.message : String(error),
        }
      );
    }
  }

  private async applyKnowledgeBaseOperation(
    changeSet: ProposedChangeSet,
    project: StoredProject,
    operation: KnowledgeBaseOperation,
    currentFiles: NormalizedFileEntry[],
    index: number,
    summary: ApplySummary,
    correlationId: string
  ): Promise<NormalizedFileEntry[] | undefined> {
    const label = `knowledge:${operation.type}:${operation.knowledge_base_id}:${index}`;
    const beforeFiles = [...currentFiles];

    if (operation.type === "associate") {
      const exists = currentFiles.some(
        (entry) => entry.type === "collection" && entry.id === operation.knowledge_base_id
      );
      if (exists) {
        summary.skipped.push(`${label}: already associated`);
        await this.logAudit(
          project.id,
          correlationId,
          "APPLY_KNOWLEDGE_ASSOCIATE_NOOP",
          { files: beforeFiles },
          { files: beforeFiles },
          {
            change_set_id: changeSet.id,
            status: "noop",
            knowledge_base_id: operation.knowledge_base_id,
          }
        );
        return undefined;
      }

      const updatedFiles: NormalizedFileEntry[] = [
        ...currentFiles,
        { type: "collection", id: operation.knowledge_base_id },
      ];

      try {
        await this.deps.folderConfigManager.updateFolderFiles(
          project.folder_id,
          updatedFiles
        );
        summary.applied.push(`${label}`);
        await this.logAudit(
          project.id,
          correlationId,
          "APPLY_KNOWLEDGE_ASSOCIATE",
          { files: beforeFiles },
          { files: updatedFiles },
          {
            change_set_id: changeSet.id,
            status: "applied",
            knowledge_base_id: operation.knowledge_base_id,
          }
        );
        return updatedFiles;
      } catch (error) {
        summary.errors.push(
          `${label}: ${error instanceof Error ? error.message : String(error)}`
        );
        await this.logAudit(
          project.id,
          correlationId,
          "APPLY_KNOWLEDGE_ASSOCIATE_ERROR",
          { files: beforeFiles },
          { files: beforeFiles },
          {
            change_set_id: changeSet.id,
            status: "error",
            knowledge_base_id: operation.knowledge_base_id,
            error: error instanceof Error ? error.message : String(error),
          }
        );
        return undefined;
      }
    }

    const filteredFiles = currentFiles.filter(
      (entry) => !(entry.type === "collection" && entry.id === operation.knowledge_base_id)
    );

    if (filteredFiles.length === currentFiles.length) {
      summary.skipped.push(`${label}: not associated`);
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_KNOWLEDGE_DISASSOCIATE_NOOP",
        { files: beforeFiles },
        { files: beforeFiles },
        {
          change_set_id: changeSet.id,
          status: "noop",
          knowledge_base_id: operation.knowledge_base_id,
        }
      );
      return undefined;
    }

    try {
      await this.deps.folderConfigManager.updateFolderFiles(
        project.folder_id,
        filteredFiles
      );
      summary.applied.push(`${label}`);
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_KNOWLEDGE_DISASSOCIATE",
        { files: beforeFiles },
        { files: filteredFiles },
        {
          change_set_id: changeSet.id,
          status: "applied",
          knowledge_base_id: operation.knowledge_base_id,
        }
      );
      return filteredFiles;
    } catch (error) {
      summary.errors.push(
        `${label}: ${error instanceof Error ? error.message : String(error)}`
      );
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_KNOWLEDGE_DISASSOCIATE_ERROR",
        { files: beforeFiles },
        { files: beforeFiles },
        {
          change_set_id: changeSet.id,
          status: "error",
          knowledge_base_id: operation.knowledge_base_id,
          error: error instanceof Error ? error.message : String(error),
        }
      );
      return undefined;
    }
  }

  private async applySkillOperation(
    changeSet: ProposedChangeSet,
    project: StoredProject,
    operation: SkillOperation,
    currentSkills: Record<string, unknown>,
    index: number,
    summary: ApplySummary,
    correlationId: string
  ): Promise<Record<string, unknown> | undefined> {
    const label = `skill:${operation.name}:${index}`;
    const beforeSkills = { ...currentSkills };

    if (operation.new_value === undefined && operation.old_value === undefined) {
      summary.errors.push(`${label}: missing new_value`);
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_SKILL_UPDATE_REJECTED",
        { skills: beforeSkills },
        { skills: beforeSkills },
        {
          change_set_id: changeSet.id,
          status: "rejected",
          reason: "missing_new_value",
          skill: operation.name,
        }
      );
      return undefined;
    }

    const existing = currentSkills[operation.name];
    if (operation.new_value === undefined) {
      if (existing === undefined) {
        summary.skipped.push(`${label}: already removed`);
        await this.logAudit(
          project.id,
          correlationId,
          "APPLY_SKILL_REMOVE_NOOP",
          { skills: beforeSkills },
          { skills: beforeSkills },
          {
            change_set_id: changeSet.id,
            status: "noop",
            skill: operation.name,
          }
        );
        return undefined;
      }

      const updatedSkills = { ...currentSkills };
      delete updatedSkills[operation.name];

      try {
        const updatedProject = await this.deps.projectStore.updateProject(
          project.id,
          { skills: updatedSkills }
        );
        summary.applied.push(`${label}`);
        await this.logAudit(
          project.id,
          correlationId,
          "APPLY_SKILL_REMOVE",
          { skills: beforeSkills },
          { skills: updatedSkills },
          {
            change_set_id: changeSet.id,
            status: "applied",
            skill: operation.name,
          }
        );
        return updatedProject.skills || {};
      } catch (error) {
        summary.errors.push(
          `${label}: ${error instanceof Error ? error.message : String(error)}`
        );
        await this.logAudit(
          project.id,
          correlationId,
          "APPLY_SKILL_REMOVE_ERROR",
          { skills: beforeSkills },
          { skills: beforeSkills },
          {
            change_set_id: changeSet.id,
            status: "error",
            skill: operation.name,
            error: error instanceof Error ? error.message : String(error),
          }
        );
        return undefined;
      }
    }

    if (this.isDeepEqual(existing, operation.new_value)) {
      summary.skipped.push(`${label}: already applied`);
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_SKILL_UPDATE_NOOP",
        { skills: beforeSkills },
        { skills: beforeSkills },
        {
          change_set_id: changeSet.id,
          status: "noop",
          skill: operation.name,
        }
      );
      return undefined;
    }

    const updatedSkills = {
      ...currentSkills,
      [operation.name]: operation.new_value,
    };

    try {
      const updatedProject = await this.deps.projectStore.updateProject(
        project.id,
        { skills: updatedSkills }
      );
      summary.applied.push(`${label}`);
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_SKILL_UPDATE",
        { skills: beforeSkills },
        { skills: updatedSkills },
        {
          change_set_id: changeSet.id,
          status: "applied",
          skill: operation.name,
        }
      );
      return updatedProject.skills || {};
    } catch (error) {
      summary.errors.push(
        `${label}: ${error instanceof Error ? error.message : String(error)}`
      );
      await this.logAudit(
        project.id,
        correlationId,
        "APPLY_SKILL_UPDATE_ERROR",
        { skills: beforeSkills },
        { skills: beforeSkills },
        {
          change_set_id: changeSet.id,
          status: "error",
          skill: operation.name,
          error: error instanceof Error ? error.message : String(error),
        }
      );
      return undefined;
    }
  }

  private async findExistingNoteByContent(
    noteIds: string[],
    content: string
  ): Promise<string | undefined> {
    for (const noteId of noteIds) {
      try {
        const note = await this.deps.notesClient.getById(noteId);
        if (this.isDeepEqual(note.content, content)) {
          return note.id;
        }
      } catch {
        continue;
      }
    }
    return undefined;
  }

  private buildNoteTitle(
    projectId: string,
    changeSetId: string,
    content: string
  ): string {
    const firstLine = content.split("\n").find((line) => line.trim().length > 0);
    const base = firstLine ? firstLine.trim() : "Note";
    const maxLength = 60;
    const trimmed = base.length > maxLength ? base.slice(0, maxLength) + "..." : base;
    return `[project:${projectId}] ${trimmed} (${changeSetId})`;
  }

  private async logAudit(
    projectId: string,
    correlationId: string,
    operation: string,
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    metadata?: Record<string, unknown>
  ): Promise<void> {
    await this.deps.auditLogger.log({
      correlation_id: correlationId,
      project_id: projectId,
      operation,
      tool_name: TOOL_NAME,
      before,
      after,
      metadata,
    });
  }

  private isDeepEqual(a: unknown, b: unknown): boolean {
    return this.stableStringify(a) === this.stableStringify(b);
  }

  private stableStringify(value: unknown): string {
    if (value === null || typeof value !== "object") {
      const json = JSON.stringify(value);
      return json === undefined ? "undefined" : json;
    }

    if (Array.isArray(value)) {
      return `[${value.map((item) => this.stableStringify(item)).join(",")}]`;
    }

    const keys = Object.keys(value as Record<string, unknown>).sort();
    const entries = keys.map((key) => {
      const val = (value as Record<string, unknown>)[key];
      return `${JSON.stringify(key)}:${this.stableStringify(val)}`;
    });
    return `{${entries.join(",")}}`;
  }
}

export function createApplyEngine(deps: ApplyDependencies): ApplyEngine {
  return new ApplyEngine(deps);
}
