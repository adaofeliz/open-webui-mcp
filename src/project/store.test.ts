import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { ProjectStore, createProjectStore } from "./store";
import { tmpdir } from "os";
import { join } from "path";
import { randomUUID } from "crypto";
import { unlinkSync, existsSync } from "fs";

describe("ProjectStore", () => {
  let store: ProjectStore;
  let testDir: string;
  let projectsPath: string;

  beforeEach(async () => {
    testDir = join(tmpdir(), `project-store-test-${randomUUID()}`);
    projectsPath = join(testDir, "projects.json");

    // Create test directory
    const { mkdir } = await import("fs/promises");
    await mkdir(testDir, { recursive: true });

    store = createProjectStore(testDir);
    await store.load();
  });

  afterEach(async () => {
    // Cleanup
    if (existsSync(projectsPath)) {
      unlinkSync(projectsPath);
    }
    try {
      const { rmdir } = await import("fs/promises");
      await rmdir(testDir);
    } catch {
      // Ignore cleanup errors
    }
  });

  describe("load", () => {
    it("should load empty projects when file does not exist", async () => {
      const projects = store.listProjects();
      expect(projects).toEqual([]);
    });

    it("should load existing projects from file", async () => {
      const project = await store.createProject({
        name: "Test Project",
        folder_id: "folder-123",
      });

      const store2 = createProjectStore(testDir);
      await store2.load();

      const loaded = store2.getProject(project.id);
      expect(loaded).toBeDefined();
      expect(loaded?.name).toBe("Test Project");
      expect(loaded?.folder_id).toBe("folder-123");
    });

    it("should throw on invalid projects.json format", async () => {
      const { writeFileSync } = await import("fs");
      writeFileSync(projectsPath, '{"invalid": "format"}');

      const store2 = createProjectStore(testDir);
      try {
        await store2.load();
        expect.unreachable("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain("Invalid projects.json");
      }
    });
  });

  describe("createProject", () => {
    it("should create a new project with generated ID", async () => {
      const project = await store.createProject({
        name: "My Project",
        folder_id: "folder-abc",
        description: "A test project",
      });

      expect(project.id).toBeDefined();
      expect(project.name).toBe("My Project");
      expect(project.folder_id).toBe("folder-abc");
      expect(project.description).toBe("A test project");
      expect(project.note_ids).toEqual([]);
      expect(project.metadata).toEqual({});
      expect(project.created_at).toBeDefined();
      expect(project.updated_at).toBeDefined();
    });

    it("should create a project with custom ID", async () => {
      const customId = "custom-project-id";
      const project = await store.createProject({
        id: customId,
        name: "Custom ID Project",
        folder_id: "folder-xyz",
      });

      expect(project.id).toBe(customId);
    });

    it("should create a project with initial note_ids", async () => {
      const project = await store.createProject({
        name: "Project with Notes",
        folder_id: "folder-123",
        note_ids: ["note-1", "note-2"],
      });

      expect(project.note_ids).toEqual(["note-1", "note-2"]);
    });

    it("should create a project with metadata and skills", async () => {
      const project = await store.createProject({
        name: "Complex Project",
        folder_id: "folder-123",
        metadata: { key: "value", nested: { prop: 123 } },
        skills: { skill1: "enabled", skill2: "disabled" },
      });

      expect(project.metadata).toEqual({ key: "value", nested: { prop: 123 } });
      expect(project.skills).toEqual({ skill1: "enabled", skill2: "disabled" });
    });

    it("should throw on duplicate ID", async () => {
      const customId = "duplicate-id";
      await store.createProject({
        id: customId,
        name: "First Project",
        folder_id: "folder-1",
      });

      try {
        await store.createProject({
          id: customId,
          name: "Second Project",
          folder_id: "folder-2",
        });
        expect.unreachable("Should have thrown");
      } catch (error) {
        expect((error as Error).message).toContain("already exists");
      }
    });

    it("should persist project to disk", async () => {
      const project = await store.createProject({
        name: "Persisted Project",
        folder_id: "folder-persist",
      });

      const store2 = createProjectStore(testDir);
      await store2.load();

      const loaded = store2.getProject(project.id);
      expect(loaded).toBeDefined();
      expect(loaded?.name).toBe("Persisted Project");
    });
  });

  describe("getProject", () => {
    it("should return project by ID", async () => {
      const created = await store.createProject({
        name: "Get Test",
        folder_id: "folder-get",
      });

      const retrieved = store.getProject(created.id);
      expect(retrieved).toEqual(created);
    });

    it("should return undefined for non-existent ID", () => {
      const result = store.getProject("non-existent-id");
      expect(result).toBeUndefined();
    });
  });

  describe("listProjects", () => {
    it("should return empty list when no projects", () => {
      const projects = store.listProjects();
      expect(projects).toEqual([]);
    });

    it("should return all projects", async () => {
      const p1 = await store.createProject({
        name: "Project 1",
        folder_id: "folder-1",
      });
      const p2 = await store.createProject({
        name: "Project 2",
        folder_id: "folder-2",
      });

      const projects = store.listProjects();
      expect(projects).toHaveLength(2);
      expect(projects.map((p) => p.id)).toContain(p1.id);
      expect(projects.map((p) => p.id)).toContain(p2.id);
    });

    it("should return a copy of projects array", async () => {
      await store.createProject({
        name: "Original",
        folder_id: "folder-orig",
      });

      const list1 = store.listProjects();
      const list2 = store.listProjects();

      expect(list1).not.toBe(list2);
      expect(list1).toEqual(list2);
    });
  });

  describe("updateProject", () => {
    it("should update project name", async () => {
      const project = await store.createProject({
        name: "Original Name",
        folder_id: "folder-123",
      });

      const updated = await store.updateProject(project.id, {
        name: "Updated Name",
      });

      expect(updated.name).toBe("Updated Name");
      expect(updated.folder_id).toBe("folder-123");
    });

    it("should update multiple fields", async () => {
      const project = await store.createProject({
        name: "Original",
        folder_id: "folder-1",
        description: "Old description",
      });

      const updated = await store.updateProject(project.id, {
        name: "New Name",
        description: "New description",
        folder_id: "folder-2",
      });

      expect(updated.name).toBe("New Name");
      expect(updated.description).toBe("New description");
      expect(updated.folder_id).toBe("folder-2");
    });

    it("should update metadata and skills", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
        metadata: { old: "value" },
      });

      const updated = await store.updateProject(project.id, {
        metadata: { new: "value" },
        skills: { skill: "active" },
      });

      expect(updated.metadata).toEqual({ new: "value" });
      expect(updated.skills).toEqual({ skill: "active" });
    });

    it("should update updated_at timestamp", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
      });

      const originalTime = project.updated_at;

      // Wait a bit to ensure timestamp difference
      await new Promise((resolve) => setTimeout(resolve, 10));

      const updated = await store.updateProject(project.id, {
        name: "New Name",
      });

      expect(updated.updated_at).not.toBe(originalTime);
      expect(new Date(updated.updated_at).getTime()).toBeGreaterThan(
        new Date(originalTime).getTime()
      );
    });

    it("should throw on non-existent project", async () => {
      try {
        await store.updateProject("non-existent", { name: "New Name" });
        expect.unreachable("Should have thrown");
      } catch (error) {
        expect((error as Error).message).toContain("not found");
      }
    });

    it("should persist updates to disk", async () => {
      const project = await store.createProject({
        name: "Original",
        folder_id: "folder-123",
      });

      await store.updateProject(project.id, { name: "Updated" });

      const store2 = createProjectStore(testDir);
      await store2.load();

      const loaded = store2.getProject(project.id);
      expect(loaded?.name).toBe("Updated");
    });
  });

  describe("deleteProject", () => {
    it("should delete a project", async () => {
      const project = await store.createProject({
        name: "To Delete",
        folder_id: "folder-123",
      });

      await store.deleteProject(project.id);

      const retrieved = store.getProject(project.id);
      expect(retrieved).toBeUndefined();
    });

    it("should throw on non-existent project", async () => {
      try {
        await store.deleteProject("non-existent");
        expect.unreachable("Should have thrown");
      } catch (error) {
        expect((error as Error).message).toContain("not found");
      }
    });

    it("should persist deletion to disk", async () => {
      const project = await store.createProject({
        name: "To Delete",
        folder_id: "folder-123",
      });

      await store.deleteProject(project.id);

      const store2 = createProjectStore(testDir);
      await store2.load();

      const loaded = store2.getProject(project.id);
      expect(loaded).toBeUndefined();
    });

    it("should delete correct project when multiple exist", async () => {
      const p1 = await store.createProject({
        name: "Project 1",
        folder_id: "folder-1",
      });
      const p2 = await store.createProject({
        name: "Project 2",
        folder_id: "folder-2",
      });

      await store.deleteProject(p1.id);

      expect(store.getProject(p1.id)).toBeUndefined();
      expect(store.getProject(p2.id)).toBeDefined();
    });
  });

  describe("addNoteToProject", () => {
    it("should add a note to project", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
      });

      await store.addNoteToProject(project.id, "note-1");

      const updated = store.getProject(project.id);
      expect(updated?.note_ids).toContain("note-1");
    });

    it("should not add duplicate notes", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
        note_ids: ["note-1"],
      });

      await store.addNoteToProject(project.id, "note-1");

      const updated = store.getProject(project.id);
      expect(updated?.note_ids).toEqual(["note-1"]);
    });

    it("should add multiple notes", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
      });

      await store.addNoteToProject(project.id, "note-1");
      await store.addNoteToProject(project.id, "note-2");
      await store.addNoteToProject(project.id, "note-3");

      const updated = store.getProject(project.id);
      expect(updated?.note_ids).toEqual(["note-1", "note-2", "note-3"]);
    });

    it("should throw on non-existent project", async () => {
      try {
        await store.addNoteToProject("non-existent", "note-1");
        expect.unreachable("Should have thrown");
      } catch (error) {
        expect((error as Error).message).toContain("not found");
      }
    });

    it("should update updated_at timestamp", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
      });

      const originalTime = project.updated_at;

      await new Promise((resolve) => setTimeout(resolve, 10));

      await store.addNoteToProject(project.id, "note-1");

      const updated = store.getProject(project.id);
      expect(updated?.updated_at).not.toBe(originalTime);
    });

    it("should persist to disk", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
      });

      await store.addNoteToProject(project.id, "note-1");

      const store2 = createProjectStore(testDir);
      await store2.load();

      const loaded = store2.getProject(project.id);
      expect(loaded?.note_ids).toContain("note-1");
    });
  });

  describe("removeNoteFromProject", () => {
    it("should remove a note from project", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
        note_ids: ["note-1", "note-2"],
      });

      await store.removeNoteFromProject(project.id, "note-1");

      const updated = store.getProject(project.id);
      expect(updated?.note_ids).toEqual(["note-2"]);
    });

    it("should not fail when removing non-existent note", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
        note_ids: ["note-1"],
      });

      await store.removeNoteFromProject(project.id, "note-999");

      const updated = store.getProject(project.id);
      expect(updated?.note_ids).toEqual(["note-1"]);
    });

    it("should remove correct note when multiple exist", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
        note_ids: ["note-1", "note-2", "note-3"],
      });

      await store.removeNoteFromProject(project.id, "note-2");

      const updated = store.getProject(project.id);
      expect(updated?.note_ids).toEqual(["note-1", "note-3"]);
    });

    it("should throw on non-existent project", async () => {
      try {
        await store.removeNoteFromProject("non-existent", "note-1");
        expect.unreachable("Should have thrown");
      } catch (error) {
        expect((error as Error).message).toContain("not found");
      }
    });

    it("should update updated_at timestamp", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
        note_ids: ["note-1"],
      });

      const originalTime = project.updated_at;

      await new Promise((resolve) => setTimeout(resolve, 10));

      await store.removeNoteFromProject(project.id, "note-1");

      const updated = store.getProject(project.id);
      expect(updated?.updated_at).not.toBe(originalTime);
    });

    it("should persist to disk", async () => {
      const project = await store.createProject({
        name: "Project",
        folder_id: "folder-123",
        note_ids: ["note-1", "note-2"],
      });

      await store.removeNoteFromProject(project.id, "note-1");

      const store2 = createProjectStore(testDir);
      await store2.load();

      const loaded = store2.getProject(project.id);
      expect(loaded?.note_ids).toEqual(["note-2"]);
    });
  });

  describe("atomic writes", () => {
    it("should write valid JSON to disk", async () => {
      const project = await store.createProject({
        name: "Test",
        folder_id: "folder-123",
        metadata: { key: "value" },
      });

      const { readFileSync } = await import("fs");
      const content = readFileSync(projectsPath, "utf-8");
      const parsed = JSON.parse(content);

      expect(parsed.version).toBe("1.0");
      expect(parsed.projects).toHaveLength(1);
      expect(parsed.projects[0].id).toBe(project.id);
    });

    it("should maintain data integrity across operations", async () => {
      const p1 = await store.createProject({
        name: "Project 1",
        folder_id: "folder-1",
      });

      await store.addNoteToProject(p1.id, "note-1");

      const p2 = await store.createProject({
        name: "Project 2",
        folder_id: "folder-2",
      });

      await store.updateProject(p1.id, { name: "Updated Project 1" });

      const store2 = createProjectStore(testDir);
      await store2.load();

      const loaded1 = store2.getProject(p1.id);
      const loaded2 = store2.getProject(p2.id);

      expect(loaded1?.name).toBe("Updated Project 1");
      expect(loaded1?.note_ids).toContain("note-1");
      expect(loaded2?.name).toBe("Project 2");
    });
  });
});
