import { describe, test, expect, mock, beforeEach } from "bun:test";
import { NotesTools } from "./notes.js";
import type { ProjectStore, StoredProject } from "../project/store.js";
import type { NotesClient } from "../openwebui/notes.js";
import type { Note } from "../openwebui/types.js";
import { NotFoundError, ValidationError } from "../errors/index.js";

describe("NotesTools", () => {
  let projectStore: ProjectStore;
  let notesClient: NotesClient;
  let notesTools: NotesTools;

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
    title: "[project:proj-123] Note 1",
    content: "Content 1",
    user_id: "user-1",
    created_at: 1234567890,
    updated_at: 1234567890,
  };

  const mockNote2: Note = {
    id: "note-2",
    title: "[project:proj-123] Note 2",
    content: "This is a very long content that exceeds 100 characters. It should be truncated in the preview to make sure we only show the first 100 characters.",
    user_id: "user-1",
    created_at: 1234567891,
    updated_at: 1234567891,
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
      addNoteToProject: mock(async () => {}),
      removeNoteFromProject: mock(async () => {}),
      load: mock(),
      save: mock(),
    } as unknown as ProjectStore;

    notesClient = {
      getById: mock(async (id: string) => {
        if (id === "note-1") return mockNote1;
        if (id === "note-2") return mockNote2;
        throw new Error(`Note ${id} not found`);
      }),
      list: mock(),
      search: mock(),
      create: mock(async (request) => ({
        id: "note-new",
        title: request.title,
        content: request.content,
        user_id: "user-1",
        created_at: Date.now(),
        updated_at: Date.now(),
      })),
      update: mock(async (id, request) => ({
        id,
        title: request.title || mockNote1.title,
        content: request.content || mockNote1.content,
        user_id: "user-1",
        created_at: 1234567890,
        updated_at: Date.now(),
      })),
    } as unknown as NotesClient;

    notesTools = new NotesTools(projectStore, notesClient);
  });

  describe("listProjectNotes", () => {
    test("returns array of note summaries", async () => {
      const result = await notesTools.listProjectNotes("proj-123");

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        id: "note-1",
        title: "[project:proj-123] Note 1",
        content_preview: "Content 1",
        updated_at: 1234567890,
      });
      expect(result[1]).toEqual({
        id: "note-2",
        title: "[project:proj-123] Note 2",
        content_preview: "This is a very long content that exceeds 100 characters. It should be truncated in the preview to ma...",
        updated_at: 1234567891,
      });

      expect(projectStore.getProject).toHaveBeenCalledWith("proj-123");
      expect(notesClient.getById).toHaveBeenCalledTimes(2);
      expect(notesClient.getById).toHaveBeenCalledWith("note-1");
      expect(notesClient.getById).toHaveBeenCalledWith("note-2");
    });

    test("throws NotFoundError for non-existent project", async () => {
      expect(notesTools.listProjectNotes("non-existent")).rejects.toThrow(
        NotFoundError
      );
      expect(notesTools.listProjectNotes("non-existent")).rejects.toThrow(
        'Project with id "non-existent" not found'
      );
    });

    test("handles project with no notes", async () => {
      const projectWithoutNotes = { ...mockProject, note_ids: [] };
      projectStore.getProject = mock(() => projectWithoutNotes);

      const result = await notesTools.listProjectNotes("proj-123");

      expect(result).toEqual([]);
      expect(notesClient.getById).not.toHaveBeenCalled();
    });

    test("handles missing notes gracefully", async () => {
      notesClient.getById = mock(async (id: string) => {
        if (id === "note-1") return mockNote1;
        throw new Error("Note not found");
      });

      const result = await notesTools.listProjectNotes("proj-123");

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe("note-1");
    });

    test("truncates long content to 100 characters", async () => {
      const longContent = "a".repeat(150);
      const noteWithLongContent: Note = {
        id: "note-long",
        title: "Long Note",
        content: longContent,
        user_id: "user-1",
        created_at: 1234567890,
        updated_at: 1234567890,
      };

      projectStore.getProject = mock(() => ({
        ...mockProject,
        note_ids: ["note-long"],
      }));
      notesClient.getById = mock(async () => noteWithLongContent);

      const result = await notesTools.listProjectNotes("proj-123");

      expect(result[0].content_preview).toBe("a".repeat(100) + "...");
    });

    test("does not add ellipsis for content exactly 100 characters", async () => {
      const exactContent = "a".repeat(100);
      const noteWithExactContent: Note = {
        id: "note-exact",
        title: "Exact Note",
        content: exactContent,
        user_id: "user-1",
        created_at: 1234567890,
        updated_at: 1234567890,
      };

      projectStore.getProject = mock(() => ({
        ...mockProject,
        note_ids: ["note-exact"],
      }));
      notesClient.getById = mock(async () => noteWithExactContent);

      const result = await notesTools.listProjectNotes("proj-123");

      expect(result[0].content_preview).toBe(exactContent);
    });
  });

  describe("createProjectNote", () => {
    test("creates note with title prefix and links to project", async () => {
      const result = await notesTools.createProjectNote(
        "proj-123",
        "My Note",
        "Note content"
      );

      expect(result.id).toBe("note-new");
      expect(result.title).toBe("[project:proj-123] My Note");
      expect(result.content).toBe("Note content");

      expect(projectStore.getProject).toHaveBeenCalledWith("proj-123");
      expect(notesClient.create).toHaveBeenCalledWith({
        title: "[project:proj-123] My Note",
        content: "Note content",
      });
      expect(projectStore.addNoteToProject).toHaveBeenCalledWith(
        "proj-123",
        "note-new"
      );
    });

    test("throws NotFoundError for non-existent project", async () => {
      expect(
        notesTools.createProjectNote(
          "non-existent",
          "My Note",
          "Note content"
        )
      ).rejects.toThrow(NotFoundError);
      expect(
        notesTools.createProjectNote(
          "non-existent",
          "My Note",
          "Note content"
        )
      ).rejects.toThrow('Project with id "non-existent" not found');
    });

    test("handles note creation with special characters in title", async () => {
      const result = await notesTools.createProjectNote(
        "proj-123",
        "Note: Special [Chars] & Stuff",
        "Content"
      );

      expect(result.title).toBe(
        "[project:proj-123] Note: Special [Chars] & Stuff"
      );
    });

    test("handles empty project note_ids array", async () => {
      const projectWithoutNotes = { ...mockProject, note_ids: [] };
      projectStore.getProject = mock(() => projectWithoutNotes);

      const result = await notesTools.createProjectNote(
        "proj-123",
        "First Note",
        "Content"
      );

      expect(result.id).toBe("note-new");
      expect(projectStore.addNoteToProject).toHaveBeenCalledWith(
        "proj-123",
        "note-new"
      );
    });
  });

  describe("updateProjectNote", () => {
    test("updates note title", async () => {
      const result = await notesTools.updateProjectNote(
        "proj-123",
        "note-1",
        "New Title",
        undefined
      );

      expect(result.title).toBe("New Title");

      expect(projectStore.getProject).toHaveBeenCalledWith("proj-123");
      expect(notesClient.update).toHaveBeenCalledWith("note-1", {
        title: "New Title",
      });
    });

    test("updates note content", async () => {
      const result = await notesTools.updateProjectNote(
        "proj-123",
        "note-1",
        undefined,
        "New Content"
      );

      expect(result.content).toBe("New Content");

      expect(notesClient.update).toHaveBeenCalledWith("note-1", {
        content: "New Content",
      });
    });

    test("updates both title and content", async () => {
      const result = await notesTools.updateProjectNote(
        "proj-123",
        "note-1",
        "New Title",
        "New Content"
      );

      expect(notesClient.update).toHaveBeenCalledWith("note-1", {
        title: "New Title",
        content: "New Content",
      });
    });

    test("throws NotFoundError for non-existent project", async () => {
      expect(
        notesTools.updateProjectNote(
          "non-existent",
          "note-1",
          "New Title",
          undefined
        )
      ).rejects.toThrow(NotFoundError);
      expect(
        notesTools.updateProjectNote(
          "non-existent",
          "note-1",
          "New Title",
          undefined
        )
      ).rejects.toThrow('Project with id "non-existent" not found');
    });

    test("throws ValidationError for note not linked to project", async () => {
      expect(
        notesTools.updateProjectNote(
          "proj-123",
          "note-unlinked",
          "New Title",
          undefined
        )
      ).rejects.toThrow(ValidationError);
      expect(
        notesTools.updateProjectNote(
          "proj-123",
          "note-unlinked",
          "New Title",
          undefined
        )
      ).rejects.toThrow(
        'Note "note-unlinked" is not linked to project "proj-123"'
      );
    });

    test("throws ValidationError when neither title nor content provided", async () => {
      expect(
        notesTools.updateProjectNote(
          "proj-123",
          "note-1",
          undefined,
          undefined
        )
      ).rejects.toThrow(ValidationError);
      expect(
        notesTools.updateProjectNote(
          "proj-123",
          "note-1",
          undefined,
          undefined
        )
      ).rejects.toThrow("At least one of title or content must be provided");
    });

    test("handles update with empty string title", async () => {
      await notesTools.updateProjectNote(
        "proj-123",
        "note-1",
        "",
        undefined
      );

      expect(notesClient.update).toHaveBeenCalledWith("note-1", {
        title: "",
      });
    });

    test("handles update with empty string content", async () => {
      await notesTools.updateProjectNote(
        "proj-123",
        "note-1",
        undefined,
        ""
      );

      expect(notesClient.update).toHaveBeenCalledWith("note-1", {
        content: "",
      });
    });
  });
});
