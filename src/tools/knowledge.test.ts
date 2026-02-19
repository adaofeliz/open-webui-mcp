import { describe, it, expect, beforeEach, mock, Mock } from "bun:test";
import { KnowledgeTools } from "./knowledge.js";
import type { KnowledgeClient } from "../openwebui/knowledge.js";
import type { FolderConfigManager, NormalizedFileEntry } from "../project/folder-config.js";
import type { ProjectStore, StoredProject } from "../project/store.js";
import type { FilesClient } from "../openwebui/files.js";
import type { IAuditLogger } from "../audit/types.js";
import { NotFoundError } from "../errors/index.js";
import type { Knowledge } from "../openwebui/types.js";

describe("KnowledgeTools", () => {
  let knowledgeTools: KnowledgeTools;
  let mockKnowledgeClient: KnowledgeClient;
  let mockFolderConfigManager: FolderConfigManager;
  let mockProjectStore: ProjectStore;
  let mockFilesClient: FilesClient;
  let mockAuditLogger: IAuditLogger;

  beforeEach(() => {
    mockKnowledgeClient = {
      list: mock(() => Promise.resolve([])),
      create: mock(() => Promise.resolve({} as Knowledge)),
      addFile: mock(() => Promise.resolve({} as Knowledge)),
    } as unknown as KnowledgeClient;

    mockFolderConfigManager = {
      readFolderConfig: mock(() =>
        Promise.resolve({
          system_prompt: undefined,
          files: [],
        })
      ),
      updateFolderFiles: mock(() => Promise.resolve()),
      normalizeFileEntry: (entry: string | NormalizedFileEntry) => {
        if (typeof entry === "string") {
          if (entry.startsWith("kb-")) {
            return { type: "collection" as const, id: entry.substring(3) };
          }
          return { type: "file" as const, id: entry };
        }
        return entry;
      },
    } as unknown as FolderConfigManager;

    mockProjectStore = {
      getProject: mock(() => undefined),
      createProject: mock(() => Promise.resolve({} as StoredProject)),
      listProjects: mock(() => []),
      updateProject: mock(() => Promise.resolve({} as StoredProject)),
      deleteProject: mock(() => Promise.resolve()),
    } as unknown as ProjectStore;

    mockFilesClient = {
      upload: mock(() => Promise.resolve({ id: "file-123", filename: "test.txt" })),
      getProcessStatus: mock(() =>
        Promise.resolve({ id: "file-123", status: "completed" as const })
      ),
    } as unknown as FilesClient;

    mockAuditLogger = {
      log: mock(() => Promise.resolve()),
      generateCorrelationId: mock(() => "correlation-123"),
    } as IAuditLogger;

    knowledgeTools = new KnowledgeTools(
      mockKnowledgeClient,
      mockFolderConfigManager,
      mockProjectStore,
      mockFilesClient,
      mockAuditLogger
    );
  });

  describe("listKnowledgeBases", () => {
    it("should list all knowledge bases with file count", async () => {
      const mockKBs: Knowledge[] = [
        {
          id: "kb-1",
          name: "KB 1",
          description: "First KB",
          data: { file_ids: ["file-1", "file-2"] },
        },
        {
          id: "kb-2",
          name: "KB 2",
          data: { file_ids: [] },
        },
        {
          id: "kb-3",
          name: "KB 3",
          description: "Third KB",
          data: undefined,
        },
      ];

      (mockKnowledgeClient.list as Mock).mockResolvedValue(mockKBs);

      const result = await knowledgeTools.listKnowledgeBases();

      expect(result).toEqual([
        { id: "kb-1", name: "KB 1", description: "First KB", file_count: 2 },
        { id: "kb-2", name: "KB 2", description: undefined, file_count: 0 },
        { id: "kb-3", name: "KB 3", description: "Third KB", file_count: 0 },
      ]);
    });

    it("should return empty array when no knowledge bases exist", async () => {
      (mockKnowledgeClient.list as Mock).mockResolvedValue([]);

      const result = await knowledgeTools.listKnowledgeBases();

      expect(result).toEqual([]);
    });
  });

  describe("associateKnowledgeBase", () => {
    const projectId = "project-123";
    const knowledgeId = "kb-456";
    const folderId = "folder-789";

    beforeEach(() => {
      (mockProjectStore.getProject as Mock).mockReturnValue({
        id: projectId,
        name: "Test Project",
        folder_id: folderId,
        note_ids: [],
        metadata: {},
        created_at: "2024-01-01T00:00:00Z",
        updated_at: "2024-01-01T00:00:00Z",
      });

      (mockKnowledgeClient.list as Mock).mockResolvedValue([
        { id: knowledgeId, name: "Test KB" },
      ]);
    });

    it("should associate a knowledge base with a project", async () => {
      (mockFolderConfigManager.readFolderConfig as Mock).mockResolvedValue({
        files: [],
      });

      const result = await knowledgeTools.associateKnowledgeBase(
        projectId,
        knowledgeId
      );

      expect(result.files).toEqual([{ type: "collection", id: knowledgeId }]);
      expect(mockFolderConfigManager.updateFolderFiles).toHaveBeenCalledWith(
        folderId,
        [{ type: "collection", id: knowledgeId }]
      );
      expect(mockAuditLogger.log).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: "ASSOCIATE_KNOWLEDGE_BASE",
          tool_name: "associate_kb",
        })
      );
    });

    it("should be idempotent - not create duplicates", async () => {
      (mockFolderConfigManager.readFolderConfig as Mock).mockResolvedValue({
        files: [{ type: "collection", id: knowledgeId }],
      });

      const result = await knowledgeTools.associateKnowledgeBase(
        projectId,
        knowledgeId
      );

      expect(result.files).toEqual([{ type: "collection", id: knowledgeId }]);
      expect(mockFolderConfigManager.updateFolderFiles).not.toHaveBeenCalled();
      expect(mockAuditLogger.log).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: "ASSOCIATE_KNOWLEDGE_BASE_NOOP",
          metadata: expect.objectContaining({ reason: "already_associated" }),
        })
      );
    });

    it("should preserve existing files when associating", async () => {
      const existingFiles = [
        { type: "file" as const, id: "file-1" },
        { type: "collection" as const, id: "kb-other" },
      ];

      (mockFolderConfigManager.readFolderConfig as Mock).mockResolvedValue({
        files: existingFiles,
      });

      const result = await knowledgeTools.associateKnowledgeBase(
        projectId,
        knowledgeId
      );

      expect(result.files).toEqual([
        ...existingFiles,
        { type: "collection", id: knowledgeId },
      ]);
    });

    it("should throw NotFoundError if project not found", async () => {
      (mockProjectStore.getProject as Mock).mockReturnValue(undefined);

      await expect(
        knowledgeTools.associateKnowledgeBase(projectId, knowledgeId)
      ).rejects.toThrow(NotFoundError);
    });

    it("should throw NotFoundError if knowledge base not found", async () => {
      (mockKnowledgeClient.list as Mock).mockResolvedValue([
        { id: "other-kb", name: "Other KB" },
      ]);

      await expect(
        knowledgeTools.associateKnowledgeBase(projectId, knowledgeId)
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe("disassociateKnowledgeBase", () => {
    const projectId = "project-123";
    const knowledgeId = "kb-456";
    const folderId = "folder-789";

    beforeEach(() => {
      (mockProjectStore.getProject as Mock).mockReturnValue({
        id: projectId,
        name: "Test Project",
        folder_id: folderId,
        note_ids: [],
        metadata: {},
        created_at: "2024-01-01T00:00:00Z",
        updated_at: "2024-01-01T00:00:00Z",
      });
    });

    it("should disassociate a knowledge base from a project", async () => {
      (mockFolderConfigManager.readFolderConfig as Mock).mockResolvedValue({
        files: [
          { type: "file", id: "file-1" },
          { type: "collection", id: knowledgeId },
          { type: "collection", id: "kb-other" },
        ],
      });

      const result = await knowledgeTools.disassociateKnowledgeBase(
        projectId,
        knowledgeId
      );

      expect(result.files).toEqual([
        { type: "file", id: "file-1" },
        { type: "collection", id: "kb-other" },
      ]);
      expect(mockFolderConfigManager.updateFolderFiles).toHaveBeenCalledWith(
        folderId,
        [
          { type: "file", id: "file-1" },
          { type: "collection", id: "kb-other" },
        ]
      );
      expect(mockAuditLogger.log).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: "DISASSOCIATE_KNOWLEDGE_BASE",
          tool_name: "disassociate_kb",
        })
      );
    });

    it("should be idempotent - silent if not present", async () => {
      (mockFolderConfigManager.readFolderConfig as Mock).mockResolvedValue({
        files: [{ type: "collection", id: "kb-other" }],
      });

      const result = await knowledgeTools.disassociateKnowledgeBase(
        projectId,
        knowledgeId
      );

      expect(result.files).toEqual([{ type: "collection", id: "kb-other" }]);
      expect(mockFolderConfigManager.updateFolderFiles).not.toHaveBeenCalled();
      expect(mockAuditLogger.log).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: "DISASSOCIATE_KNOWLEDGE_BASE_NOOP",
          metadata: expect.objectContaining({ reason: "not_associated" }),
        })
      );
    });

    it("should handle empty files array", async () => {
      (mockFolderConfigManager.readFolderConfig as Mock).mockResolvedValue({
        files: [],
      });

      const result = await knowledgeTools.disassociateKnowledgeBase(
        projectId,
        knowledgeId
      );

      expect(result.files).toEqual([]);
      expect(mockFolderConfigManager.updateFolderFiles).not.toHaveBeenCalled();
    });

    it("should throw NotFoundError if project not found", async () => {
      (mockProjectStore.getProject as Mock).mockReturnValue(undefined);

      await expect(
        knowledgeTools.disassociateKnowledgeBase(projectId, knowledgeId)
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe("addFileToKnowledgeBase", () => {
    const projectId = "project-123";
    const knowledgeId = "kb-456";
    const filePath = "/path/to/test.pdf";

    beforeEach(() => {
      (mockProjectStore.getProject as Mock).mockReturnValue({
        id: projectId,
        name: "Test Project",
        folder_id: "folder-789",
        note_ids: [],
        metadata: {},
        created_at: "2024-01-01T00:00:00Z",
        updated_at: "2024-01-01T00:00:00Z",
      });
    });

    it("should throw NotFoundError if project not found", async () => {
      (mockProjectStore.getProject as Mock).mockReturnValue(undefined);

      await expect(
        knowledgeTools.addFileToKnowledgeBase(projectId, knowledgeId, filePath)
      ).rejects.toThrow(NotFoundError);
    });
  });
});
