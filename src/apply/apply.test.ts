import { describe, test, expect, mock, beforeEach } from "bun:test";
import { ApplyEngine } from "./engine.js";
import type { FolderConfigManager } from "../project/folder-config.js";
import type { ProjectStore, StoredProject } from "../project/store.js";
import type { NotesClient } from "../openwebui/notes.js";
import type { IAuditLogger } from "../audit/types.js";
import { OpenWebUIConflictError } from "../errors/index.js";
import type { ProposedChangeSet } from "../models/change-set.js";

describe("ApplyEngine", () => {
  let folderConfigManager: FolderConfigManager;
  let projectStore: ProjectStore;
  let notesClient: NotesClient;
  let auditLogger: IAuditLogger;
  let applyEngine: ApplyEngine;

  const mockProject: StoredProject = {
    id: "proj-1",
    name: "Project",
    folder_id: "folder-1",
    note_ids: ["note-1"],
    metadata: {},
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-02T00:00:00Z",
  };

  beforeEach(() => {
    folderConfigManager = {
      readFolderConfig: mock(async () => ({
        system_prompt: "current prompt",
        files: [],
      })),
      updateSystemPrompt: mock(async () => {}),
      updateFolderFiles: mock(async () => {}),
      normalizeFileEntry: mock(),
    } as unknown as FolderConfigManager;

    projectStore = {
      getProject: mock(() => mockProject),
      updateProject: mock(async () => ({ ...mockProject })),
      addNoteToProject: mock(async () => {}),
      removeNoteFromProject: mock(async () => {}),
      listProjects: mock(),
      createProject: mock(),
      deleteProject: mock(),
      load: mock(),
      save: mock(),
    } as unknown as ProjectStore;

    notesClient = {
      getById: mock(async (id: string) => ({
        id,
        title: "Title",
        content: "old",
      })),
      create: mock(async (request) => ({
        id: "note-new",
        title: request.title,
        content: request.content,
      })),
      update: mock(async (id, request) => ({
        id,
        title: "Title",
        content: request.content || "old",
      })),
      list: mock(),
      search: mock(),
    } as unknown as NotesClient;

    auditLogger = {
      log: mock(async () => {}),
      generateCorrelationId: mock(() => "corr-1"),
    } as unknown as IAuditLogger;

    applyEngine = new ApplyEngine({
      folderConfigManager,
      projectStore,
      notesClient,
      auditLogger,
    });
  });

  test("fails closed on stale system prompt", async () => {
    const changeSet: ProposedChangeSet = {
      id: "cs-1",
      project_id: "proj-1",
      created_at: "2024-01-03T00:00:00Z",
      system_prompt_changes: { old: "expected", new: "new" },
      note_operations: [],
      knowledge_base_operations: [],
      skill_operations: [],
    };

    await expect(applyEngine.applyChangeSet(changeSet)).rejects.toThrow(
      OpenWebUIConflictError
    );
    expect(folderConfigManager.updateSystemPrompt).not.toHaveBeenCalled();
  });

  test("rejects note operations missing content", async () => {
    const changeSet: ProposedChangeSet = {
      id: "cs-2",
      project_id: "proj-1",
      created_at: "2024-01-03T00:00:00Z",
      note_operations: [{ type: "replace", target_id: "note-1" }],
      knowledge_base_operations: [],
      skill_operations: [],
    };

    const result = await applyEngine.applyChangeSet(changeSet, {
      allow_stale_apply: true,
    });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("missing note content");
    expect(notesClient.update).not.toHaveBeenCalled();
    expect(auditLogger.log).toHaveBeenCalled();
  });

  test("continues after partial failures", async () => {
    notesClient.update = mock(async () => {
      throw new Error("update failed");
    });

    const changeSet: ProposedChangeSet = {
      id: "cs-3",
      project_id: "proj-1",
      created_at: "2024-01-03T00:00:00Z",
      note_operations: [{
        type: "replace",
        target_id: "note-1",
        content: "new content",
      }],
      knowledge_base_operations: [
        { type: "associate", knowledge_base_id: "kb-1" },
      ],
      skill_operations: [],
    };

    const result = await applyEngine.applyChangeSet(changeSet, {
      allow_stale_apply: true,
    });

    expect(result.applied).toContain("knowledge:associate:kb-1:0");
    expect(result.errors[0]).toContain("note:replace:0:note-1");
  });

  test("skips idempotent operations", async () => {
    folderConfigManager.readFolderConfig = mock(async () => ({
      system_prompt: "new prompt",
      files: [{ type: "collection", id: "kb-1" }],
    }));
    projectStore.getProject = mock(() => ({
      ...mockProject,
      skills: { skillA: "value" },
    }));
    notesClient.getById = mock(async (id: string) => ({
      id,
      title: "Title",
      content: "note content",
    }));

    const changeSet: ProposedChangeSet = {
      id: "cs-4",
      project_id: "proj-1",
      created_at: "2024-01-03T00:00:00Z",
      system_prompt_changes: { old: "new prompt", new: "new prompt" },
      note_operations: [
        { type: "replace", target_id: "note-1", content: "note content" },
      ],
      knowledge_base_operations: [
        { type: "associate", knowledge_base_id: "kb-1" },
      ],
      skill_operations: [
        { name: "skillA", old_value: "value", new_value: "value" },
      ],
    };

    const result = await applyEngine.applyChangeSet(changeSet);

    expect(result.applied).toHaveLength(0);
    expect(result.skipped.length).toBeGreaterThanOrEqual(4);
    expect(result.errors).toHaveLength(0);
  });
});
