import { describe, test, expect, mock, beforeEach } from "bun:test";
import { ProjectTools } from "./projects.js";
import type { ProjectStore, StoredProject } from "../project/store.js";
import type { FolderConfigManager } from "../project/folder-config.js";
import type { NotesClient } from "../openwebui/notes.js";
import type { ChatsClient } from "../openwebui/chats.js";
import type { IAuditLogger } from "../audit/types.js";
import type { Note, Chat } from "../openwebui/types.js";
import { NotFoundError } from "../errors/index.js";

describe("ProjectTools", () => {
  let projectStore: ProjectStore;
  let folderConfigManager: FolderConfigManager;
  let notesClient: NotesClient;
  let chatsClient: ChatsClient;
  let auditLogger: IAuditLogger;
  let projectTools: ProjectTools;

  const mockProject: StoredProject = {
    id: "proj-123",
    name: "Test Project",
    description: "A test project",
    folder_id: "folder-456",
    note_ids: ["note-1", "note-2"],
    knowledge_base_ids: ["kb-1"],
    metadata: {},
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-02T00:00:00Z",
  };

  const mockNote1: Note = {
    id: "note-1",
    title: "Note 1",
    content: "Content 1",
    user_id: "user-1",
    created_at: 1234567890,
    updated_at: 1234567890,
  };

  const mockNote2: Note = {
    id: "note-2",
    title: "Note 2",
    content: "Content 2",
    user_id: "user-1",
    created_at: 1234567891,
    updated_at: 1234567891,
  };

  const mockChat: Chat = {
    id: "chat-123",
    title: "Test Chat",
    folder_id: "old-folder-id",
    user_id: "user-1",
    created_at: 1234567890,
    updated_at: 1234567890,
  };

  beforeEach(() => {
    projectStore = {
      listProjects: mock(() => [mockProject]),
      getProject: mock((id: string) =>
        id === mockProject.id ? mockProject : undefined
      ),
      createProject: mock(),
      updateProject: mock(),
      deleteProject: mock(),
      addNoteToProject: mock(),
      removeNoteFromProject: mock(),
      load: mock(),
      save: mock(),
    } as unknown as ProjectStore;

    folderConfigManager = {
      readFolderConfig: mock(async () => ({
        system_prompt: "You are a helpful assistant",
        files: [
          { type: "collection", id: "kb-1" },
          { type: "file", id: "file-1" },
        ],
      })),
      updateSystemPrompt: mock(async () => {}),
      updateFolderFiles: mock(async () => {}),
      normalizeFileEntry: mock(),
    } as unknown as FolderConfigManager;

    notesClient = {
      getById: mock(async (id: string) => {
        if (id === "note-1") return mockNote1;
        if (id === "note-2") return mockNote2;
        throw new Error(`Note ${id} not found`);
      }),
      list: mock(),
      search: mock(),
      create: mock(),
      update: mock(),
    } as unknown as NotesClient;

    chatsClient = {
      getById: mock(async (id: string) => {
        if (id === "chat-123") return mockChat;
        throw new NotFoundError(`Chat with id "${id}" not found`);
      }),
      updateFolder: mock(async () => ({
        ...mockChat,
        folder_id: mockProject.folder_id,
      })),
    } as unknown as ChatsClient;

    auditLogger = {
      log: mock(async () => {}),
      generateCorrelationId: mock(() => "corr-123"),
    } as unknown as IAuditLogger;

    projectTools = new ProjectTools(
      projectStore,
      folderConfigManager,
      notesClient,
      chatsClient,
      auditLogger
    );
  });

  describe("listProjects", () => {
    test("returns array of project summaries", async () => {
      const result = await projectTools.listProjects();

      expect(result).toEqual([
        {
          id: "proj-123",
          name: "Test Project",
          description: "A test project",
          folder_id: "folder-456",
          updated_at: "2024-01-02T00:00:00Z",
        },
      ]);

      expect(projectStore.listProjects).toHaveBeenCalledTimes(1);
    });

    test("returns empty array when no projects", async () => {
      projectStore.listProjects = mock(() => []);

      const result = await projectTools.listProjects();

      expect(result).toEqual([]);
    });

    test("handles projects without description", async () => {
      const projectWithoutDesc = { ...mockProject, description: undefined };
      projectStore.listProjects = mock(() => [projectWithoutDesc]);

      const result = await projectTools.listProjects();

      expect(result[0].description).toBeUndefined();
    });
  });

  describe("getProjectConfig", () => {
    test("returns aggregated project config", async () => {
      const result = await projectTools.getProjectConfig("proj-123");

      expect(result).toEqual({
        project_id: "proj-123",
        system_prompt: "You are a helpful assistant",
        knowledge_base_refs: [
          { type: "collection", id: "kb-1" },
          { type: "file", id: "file-1" },
        ],
        notes: [mockNote1, mockNote2],
        last_updated_at: "2024-01-02T00:00:00Z",
        last_updated_by: undefined,
      });

      expect(projectStore.getProject).toHaveBeenCalledWith("proj-123");
      expect(folderConfigManager.readFolderConfig).toHaveBeenCalledWith(
        "folder-456"
      );
      expect(notesClient.getById).toHaveBeenCalledTimes(2);
      expect(notesClient.getById).toHaveBeenCalledWith("note-1");
      expect(notesClient.getById).toHaveBeenCalledWith("note-2");
    });

    test("throws NotFoundError for non-existent project", async () => {
      expect(
        projectTools.getProjectConfig("non-existent")
      ).rejects.toThrow(NotFoundError);
      expect(
        projectTools.getProjectConfig("non-existent")
      ).rejects.toThrow('Project with id "non-existent" not found');
    });

    test("handles missing notes gracefully", async () => {
      notesClient.getById = mock(async (id: string) => {
        if (id === "note-1") return mockNote1;
        throw new Error("Note not found");
      });

      const result = await projectTools.getProjectConfig("proj-123");

      expect(result.notes).toEqual([mockNote1]);
    });

    test("handles project with no notes", async () => {
      const projectWithoutNotes = { ...mockProject, note_ids: [] };
      projectStore.getProject = mock(() => projectWithoutNotes);

      const result = await projectTools.getProjectConfig("proj-123");

      expect(result.notes).toEqual([]);
      expect(notesClient.getById).not.toHaveBeenCalled();
    });

    test("handles folder config without system_prompt", async () => {
      folderConfigManager.readFolderConfig = mock(async () => ({
        system_prompt: undefined,
        files: [],
      }));

      const result = await projectTools.getProjectConfig("proj-123");

      expect(result.system_prompt).toBeUndefined();
    });

    test("handles folder config without files", async () => {
      folderConfigManager.readFolderConfig = mock(async () => ({
        system_prompt: "Test",
        files: undefined,
      }));

      const result = await projectTools.getProjectConfig("proj-123");

      expect(result.knowledge_base_refs).toBeUndefined();
    });
  });

  describe("updateProjectSystemPrompt", () => {
    test("updates system prompt in replace mode", async () => {
      const result = await projectTools.updateProjectSystemPrompt(
        "proj-123",
        "New system prompt",
        "replace"
      );

      expect(result).toEqual({
        system_prompt: "New system prompt",
      });

      expect(projectStore.getProject).toHaveBeenCalledWith("proj-123");
      expect(folderConfigManager.updateSystemPrompt).toHaveBeenCalledWith(
        "folder-456",
        "New system prompt",
        "replace"
      );
    });

    test("defaults to replace mode", async () => {
      await projectTools.updateProjectSystemPrompt(
        "proj-123",
        "New system prompt"
      );

      expect(folderConfigManager.updateSystemPrompt).toHaveBeenCalledWith(
        "folder-456",
        "New system prompt",
        "replace"
      );
    });

    test("appends to existing prompt in append mode", async () => {
      folderConfigManager.readFolderConfig = mock(async () => ({
        system_prompt: "Existing prompt",
        files: [],
      }));

      const result = await projectTools.updateProjectSystemPrompt(
        "proj-123",
        "Additional text",
        "append"
      );

      expect(result).toEqual({
        system_prompt: "Existing prompt\n\nAdditional text",
      });

      expect(folderConfigManager.readFolderConfig).toHaveBeenCalledWith(
        "folder-456"
      );
      expect(folderConfigManager.updateSystemPrompt).toHaveBeenCalledWith(
        "folder-456",
        "Existing prompt\n\nAdditional text",
        "replace"
      );
    });

    test("handles append mode with no existing prompt", async () => {
      folderConfigManager.readFolderConfig = mock(async () => ({
        system_prompt: undefined,
        files: [],
      }));

      const result = await projectTools.updateProjectSystemPrompt(
        "proj-123",
        "New prompt",
        "append"
      );

      expect(result).toEqual({
        system_prompt: "New prompt",
      });

      expect(folderConfigManager.updateSystemPrompt).toHaveBeenCalledWith(
        "folder-456",
        "New prompt",
        "replace"
      );
    });

    test("handles append mode with empty existing prompt", async () => {
      folderConfigManager.readFolderConfig = mock(async () => ({
        system_prompt: "",
        files: [],
      }));

      const result = await projectTools.updateProjectSystemPrompt(
        "proj-123",
        "New prompt",
        "append"
      );

      expect(result).toEqual({
        system_prompt: "New prompt",
      });
    });

    test("throws NotFoundError for non-existent project", async () => {
      expect(
        projectTools.updateProjectSystemPrompt(
          "non-existent",
          "New prompt"
        )
      ).rejects.toThrow(NotFoundError);
      expect(
        projectTools.updateProjectSystemPrompt(
          "non-existent",
          "New prompt"
        )
      ).rejects.toThrow('Project with id "non-existent" not found');
    });
  });

  describe("setActiveProject", () => {
    test("sets active project for chat successfully", async () => {
      const result = await projectTools.setActiveProject(
        "chat-123",
        "proj-123"
      );

      expect(result).toEqual({
        success: true,
        chat_id: "chat-123",
        folder_id: "folder-456",
        previous_folder_id: "old-folder-id",
      });

      expect(projectStore.getProject).toHaveBeenCalledWith("proj-123");
      expect(chatsClient.getById).toHaveBeenCalledWith("chat-123");
      expect(chatsClient.updateFolder).toHaveBeenCalledWith("chat-123", {
        folder_id: "folder-456",
      });
      expect(auditLogger.log).toHaveBeenCalledWith({
        correlation_id: "corr-123",
        project_id: "proj-123",
        operation: "SET_ACTIVE_PROJECT",
        tool_name: "set_active_project",
        before: {
          chat_id: "chat-123",
          folder_id: "old-folder-id",
        },
        after: {
          chat_id: "chat-123",
          folder_id: "folder-456",
        },
      });
    });

    test("handles chat without previous folder_id", async () => {
      const chatWithoutFolder = { ...mockChat, folder_id: null };
      chatsClient.getById = mock(async () => chatWithoutFolder);

      const result = await projectTools.setActiveProject(
        "chat-123",
        "proj-123"
      );

      expect(result.previous_folder_id).toBeUndefined();
      expect(auditLogger.log).toHaveBeenCalledWith({
        correlation_id: "corr-123",
        project_id: "proj-123",
        operation: "SET_ACTIVE_PROJECT",
        tool_name: "set_active_project",
        before: {
          chat_id: "chat-123",
          folder_id: null,
        },
        after: {
          chat_id: "chat-123",
          folder_id: "folder-456",
        },
      });
    });

    test("throws NotFoundError for non-existent project", async () => {
      expect(
        projectTools.setActiveProject("chat-123", "non-existent")
      ).rejects.toThrow(NotFoundError);
      expect(
        projectTools.setActiveProject("chat-123", "non-existent")
      ).rejects.toThrow('Project with id "non-existent" not found');
    });

    test("throws NotFoundError for non-existent chat", async () => {
      expect(
        projectTools.setActiveProject("non-existent", "proj-123")
      ).rejects.toThrow(NotFoundError);
      expect(
        projectTools.setActiveProject("non-existent", "proj-123")
      ).rejects.toThrow('Chat with id "non-existent" not found');
    });

    test("generates correlation ID for audit", async () => {
      await projectTools.setActiveProject("chat-123", "proj-123");

      expect(auditLogger.generateCorrelationId).toHaveBeenCalledTimes(1);
    });
  });
});
