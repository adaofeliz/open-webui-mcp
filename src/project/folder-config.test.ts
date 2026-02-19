import { describe, it, expect, mock } from "bun:test";
import {
  FolderConfigManager,
  type NormalizedFileEntry,
} from "./folder-config.js";
import type { FoldersClient } from "../openwebui/folders.js";
import type { Folder } from "../openwebui/types.js";

describe("FolderConfigManager", () => {
  describe("readFolderConfig", () => {
    it("should read system_prompt and files from folder.data", async () => {
      const mockFolder: Folder = {
        id: "folder-1",
        name: "Test Project",
        data: {
          system_prompt: "You are a helpful assistant",
          files: ["kb-123", "file-456"],
        },
      };

      const mockClient = {
        getById: mock(() => Promise.resolve(mockFolder)),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);
      const config = await manager.readFolderConfig("folder-1");

      expect(config.system_prompt).toBe("You are a helpful assistant");
      expect(config.files).toEqual([
        { type: "collection", id: "123" },
        { type: "file", id: "file-456" },
      ]);
    });

    it("should handle missing folder.data", async () => {
      const mockFolder: Folder = {
        id: "folder-1",
        name: "Empty Project",
      };

      const mockClient = {
        getById: mock(() => Promise.resolve(mockFolder)),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);
      const config = await manager.readFolderConfig("folder-1");

      expect(config.system_prompt).toBeUndefined();
      expect(config.files).toBeUndefined();
    });

    it("should handle empty files array", async () => {
      const mockFolder: Folder = {
        id: "folder-1",
        name: "Test Project",
        data: {
          system_prompt: "Test",
          files: [],
        },
      };

      const mockClient = {
        getById: mock(() => Promise.resolve(mockFolder)),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);
      const config = await manager.readFolderConfig("folder-1");

      expect(config.files).toEqual([]);
    });
  });

  describe("updateSystemPrompt - merge semantics", () => {
    it("should update only system_prompt key, preserving other keys", async () => {
      const existingFolder: Folder = {
        id: "folder-1",
        name: "Test Project",
        data: {
          system_prompt: "Old prompt",
          files: ["kb-123"],
          custom_key: "custom_value",
          nested: { key: "value" },
        },
      };

      let updatedData: any;
      const mockClient = {
        getById: mock(() => Promise.resolve(existingFolder)),
        update: mock((id: string, request: any) => {
          updatedData = request.data;
          return Promise.resolve({ ...existingFolder, data: request.data });
        }),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);
      await manager.updateSystemPrompt("folder-1", "New prompt");

      expect(updatedData.system_prompt).toBe("New prompt");
      expect(updatedData.files).toEqual(["kb-123"]);
      expect(updatedData.custom_key).toBe("custom_value");
      expect(updatedData.nested).toEqual({ key: "value" });
    });

    it("should preserve unknown keys when folder.data has no system_prompt", async () => {
      const existingFolder: Folder = {
        id: "folder-1",
        name: "Test Project",
        data: {
          files: ["kb-123"],
          unknown_key: "should_persist",
        },
      };

      let updatedData: any;
      const mockClient = {
        getById: mock(() => Promise.resolve(existingFolder)),
        update: mock((id: string, request: any) => {
          updatedData = request.data;
          return Promise.resolve({ ...existingFolder, data: request.data });
        }),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);
      await manager.updateSystemPrompt("folder-1", "First prompt");

      expect(updatedData.system_prompt).toBe("First prompt");
      expect(updatedData.files).toEqual(["kb-123"]);
      expect(updatedData.unknown_key).toBe("should_persist");
    });

    it("should handle empty folder.data", async () => {
      const existingFolder: Folder = {
        id: "folder-1",
        name: "Test Project",
      };

      let updatedData: any;
      const mockClient = {
        getById: mock(() => Promise.resolve(existingFolder)),
        update: mock((id: string, request: any) => {
          updatedData = request.data;
          return Promise.resolve({ ...existingFolder, data: request.data });
        }),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);
      await manager.updateSystemPrompt("folder-1", "New prompt");

      expect(updatedData.system_prompt).toBe("New prompt");
    });
  });

  describe("updateFolderFiles - merge semantics", () => {
    it("should update only files key, preserving other keys", async () => {
      const existingFolder: Folder = {
        id: "folder-1",
        name: "Test Project",
        data: {
          system_prompt: "Do not change me",
          files: ["kb-123"],
          metadata: { version: 2 },
          tags: ["important"],
        },
      };

      let updatedData: any;
      const mockClient = {
        getById: mock(() => Promise.resolve(existingFolder)),
        update: mock((id: string, request: any) => {
          updatedData = request.data;
          return Promise.resolve({ ...existingFolder, data: request.data });
        }),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);
      const newFiles = [
        { type: "collection" as const, id: "456" },
        { type: "file" as const, id: "file-789" },
      ];
      await manager.updateFolderFiles("folder-1", newFiles);

      expect(updatedData.files).toEqual(["kb-456", "file-789"]);
      expect(updatedData.system_prompt).toBe("Do not change me");
      expect(updatedData.metadata).toEqual({ version: 2 });
      expect(updatedData.tags).toEqual(["important"]);
    });

    it("should accept string file IDs and normalize them", async () => {
      const existingFolder: Folder = {
        id: "folder-1",
        name: "Test Project",
        data: {
          custom_field: "preserve_me",
        },
      };

      let updatedData: any;
      const mockClient = {
        getById: mock(() => Promise.resolve(existingFolder)),
        update: mock((id: string, request: any) => {
          updatedData = request.data;
          return Promise.resolve({ ...existingFolder, data: request.data });
        }),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);
      await manager.updateFolderFiles("folder-1", ["kb-123", "file-456"]);

      expect(updatedData.files).toEqual(["kb-123", "file-456"]);
      expect(updatedData.custom_field).toBe("preserve_me");
    });

    it("should handle empty files array", async () => {
      const existingFolder: Folder = {
        id: "folder-1",
        name: "Test Project",
        data: {
          system_prompt: "Keep this",
          files: ["kb-123", "file-456"],
        },
      };

      let updatedData: any;
      const mockClient = {
        getById: mock(() => Promise.resolve(existingFolder)),
        update: mock((id: string, request: any) => {
          updatedData = request.data;
          return Promise.resolve({ ...existingFolder, data: request.data });
        }),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);
      await manager.updateFolderFiles("folder-1", []);

      expect(updatedData.files).toEqual([]);
      expect(updatedData.system_prompt).toBe("Keep this");
    });
  });

  describe("normalizeFileEntry", () => {
    const manager = new FolderConfigManager({} as FoldersClient);

    it('should parse "kb-" prefix as collection type', () => {
      const result = manager.normalizeFileEntry("kb-123");
      expect(result).toEqual({ type: "collection", id: "123" });
    });

    it("should parse plain ID as file type", () => {
      const result = manager.normalizeFileEntry("file-456");
      expect(result).toEqual({ type: "file", id: "file-456" });
    });

    it("should preserve already normalized entries", () => {
      const entry: NormalizedFileEntry = { type: "collection", id: "789" };
      const result = manager.normalizeFileEntry(entry);
      expect(result).toEqual(entry);
    });

    it("should handle edge case of kb- at start", () => {
      const result = manager.normalizeFileEntry("kb-kb-nested");
      expect(result).toEqual({ type: "collection", id: "kb-nested" });
    });
  });

  describe("merge semantics - complex scenario", () => {
    it("should handle multiple updates preserving all unknown keys", async () => {
      const existingFolder: Folder = {
        id: "folder-1",
        name: "Complex Project",
        data: {
          system_prompt: "Original",
          files: ["kb-100"],
          version: 3,
          metadata: {
            created_by: "user-123",
            tools: ["tool-a", "tool-b"],
          },
          settings: {
            auto_save: true,
            theme: "dark",
          },
        },
      };

      let updateCount = 0;
      let latestData: any;

      const mockClient = {
        getById: mock(() => {
          return Promise.resolve({
            ...existingFolder,
            data: latestData || existingFolder.data,
          });
        }),
        update: mock((id: string, request: any) => {
          updateCount++;
          latestData = request.data;
          return Promise.resolve({
            ...existingFolder,
            data: latestData,
          });
        }),
      } as unknown as FoldersClient;

      const manager = new FolderConfigManager(mockClient);

      await manager.updateSystemPrompt("folder-1", "Updated prompt");

      expect(latestData.system_prompt).toBe("Updated prompt");
      expect(latestData.files).toEqual(["kb-100"]);
      expect(latestData.version).toBe(3);
      expect(latestData.metadata).toEqual({
        created_by: "user-123",
        tools: ["tool-a", "tool-b"],
      });
      expect(latestData.settings).toEqual({
        auto_save: true,
        theme: "dark",
      });

      await manager.updateFolderFiles("folder-1", [
        { type: "collection", id: "200" },
        "file-xyz",
      ]);

      expect(latestData.system_prompt).toBe("Updated prompt");
      expect(latestData.files).toEqual(["kb-200", "file-xyz"]);
      expect(latestData.version).toBe(3);
      expect(latestData.metadata).toEqual({
        created_by: "user-123",
        tools: ["tool-a", "tool-b"],
      });
      expect(latestData.settings).toEqual({
        auto_save: true,
        theme: "dark",
      });

      expect(updateCount).toBe(2);
    });
  });
});
