import { describe, test, expect, mock, beforeEach } from "bun:test";
import {
  uploadAndAddToKnowledge,
  waitForFileProcessing,
  FileProcessingTimeoutError,
  FileProcessingError,
} from "./file-to-kb.js";
import type { FilesClient } from "../openwebui/files.js";
import type { KnowledgeClient } from "../openwebui/knowledge.js";
import type { IAuditLogger } from "../audit/types.js";
import type {
  FileUploadResponse,
  FileProcessStatus,
  Knowledge,
} from "../openwebui/types.js";

describe("waitForFileProcessing", () => {
  let mockFilesClient: FilesClient;

  beforeEach(() => {
    mockFilesClient = {
      getProcessStatus: mock(),
    } as unknown as FilesClient;
  });

  test("should return status when processing completes immediately", async () => {
    const completedStatus: FileProcessStatus = {
      id: "file-123",
      status: "completed",
      progress: 100,
    };

    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockResolvedValue(
      completedStatus
    );

    const result = await waitForFileProcessing(mockFilesClient, "file-123");

    expect(result).toEqual(completedStatus);
    expect(mockFilesClient.getProcessStatus).toHaveBeenCalledTimes(1);
  });

  test("should poll until status becomes completed", async () => {
    const pendingStatus: FileProcessStatus = {
      id: "file-123",
      status: "pending",
      progress: 0,
    };

    const processingStatus: FileProcessStatus = {
      id: "file-123",
      status: "processing",
      progress: 50,
    };

    const completedStatus: FileProcessStatus = {
      id: "file-123",
      status: "completed",
      progress: 100,
    };

    let callCount = 0;
    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockImplementation(
      async () => {
        callCount++;
        if (callCount === 1) return pendingStatus;
        if (callCount === 2) return processingStatus;
        return completedStatus;
      }
    );

    const result = await waitForFileProcessing(mockFilesClient, "file-123", {
      pollInterval: 100,
    });

    expect(result).toEqual(completedStatus);
    expect(mockFilesClient.getProcessStatus).toHaveBeenCalledTimes(3);
  });

  test("should return status when processing fails", async () => {
    const failedStatus: FileProcessStatus = {
      id: "file-123",
      status: "failed",
      error: "Invalid file format",
    };

    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockResolvedValue(
      failedStatus
    );

    const result = await waitForFileProcessing(mockFilesClient, "file-123");

    expect(result).toEqual(failedStatus);
    expect(mockFilesClient.getProcessStatus).toHaveBeenCalledTimes(1);
  });

  test("should throw timeout error when processing takes too long", async () => {
    const pendingStatus: FileProcessStatus = {
      id: "file-123",
      status: "pending",
      progress: 0,
    };

    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockResolvedValue(
      pendingStatus
    );

    await expect(
      waitForFileProcessing(mockFilesClient, "file-123", {
        timeout: 500,
        pollInterval: 100,
      })
    ).rejects.toThrow(FileProcessingTimeoutError);
  });

  test("should use exponential backoff for polling", async () => {
    const pendingStatus: FileProcessStatus = {
      id: "file-123",
      status: "pending",
      progress: 0,
    };

    const completedStatus: FileProcessStatus = {
      id: "file-123",
      status: "completed",
      progress: 100,
    };

    let callCount = 0;
    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockImplementation(
      async () => {
        callCount++;
        if (callCount <= 2) return pendingStatus;
        return completedStatus;
      }
    );

    const startTime = Date.now();
    await waitForFileProcessing(mockFilesClient, "file-123", {
      initialPollInterval: 50,
      maxPollInterval: 200,
    });
    const duration = Date.now() - startTime;

    expect(mockFilesClient.getProcessStatus).toHaveBeenCalledTimes(3);
    expect(duration).toBeGreaterThanOrEqual(50 + 75);
  });
});

describe("uploadAndAddToKnowledge", () => {
  let mockFilesClient: FilesClient;
  let mockKnowledgeClient: KnowledgeClient;
  let mockAuditLogger: IAuditLogger;

  beforeEach(() => {
    mockFilesClient = {
      upload: mock(),
      getProcessStatus: mock(),
    } as unknown as FilesClient;

    mockKnowledgeClient = {
      addFile: mock(),
    } as unknown as KnowledgeClient;

    mockAuditLogger = {
      log: mock(),
      generateCorrelationId: mock(() => "corr-12345"),
    } as unknown as IAuditLogger;
  });

  test("should successfully upload file and add to knowledge base", async () => {
    const uploadResponse: FileUploadResponse = {
      id: "file-123",
      filename: "test.pdf",
    };

    const completedStatus: FileProcessStatus = {
      id: "file-123",
      status: "completed",
      progress: 100,
    };

    const knowledgeResponse: Knowledge = {
      id: "kb-456",
      name: "Test KB",
      data: {
        file_ids: ["file-123"],
      },
    };

    (mockFilesClient.upload as ReturnType<typeof mock>).mockResolvedValue(
      uploadResponse
    );
    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockResolvedValue(
      completedStatus
    );
    (mockKnowledgeClient.addFile as ReturnType<typeof mock>).mockResolvedValue(
      knowledgeResponse
    );

    const result = await uploadAndAddToKnowledge(
      mockFilesClient,
      mockKnowledgeClient,
      mockAuditLogger,
      {
        fileBuffer: new Blob(["test content"]),
        filename: "test.pdf",
        knowledgeId: "kb-456",
        projectId: "project-789",
        pollInterval: 100,
      }
    );

    expect(result).toEqual({
      fileId: "file-123",
      status: "completed",
      knowledgeId: "kb-456",
      knowledge: knowledgeResponse,
    });

    expect(mockFilesClient.upload).toHaveBeenCalled();
    expect(mockFilesClient.getProcessStatus).toHaveBeenCalledWith("file-123");
    expect(mockKnowledgeClient.addFile).toHaveBeenCalledWith("kb-456", {
      file_id: "file-123",
    });
    expect(mockAuditLogger.log).toHaveBeenCalledTimes(3);
  });

  test("should throw error when upload fails", async () => {
    (mockFilesClient.upload as ReturnType<typeof mock>).mockRejectedValue(
      new Error("Upload failed")
    );

    await expect(
      uploadAndAddToKnowledge(
        mockFilesClient,
        mockKnowledgeClient,
        mockAuditLogger,
        {
          fileBuffer: new Blob(["test content"]),
          filename: "test.pdf",
          knowledgeId: "kb-456",
          projectId: "project-789",
        }
      )
    ).rejects.toThrow("File upload failed: Upload failed");

    expect(mockAuditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: "FILE_UPLOAD_FAILED",
      })
    );
  });

  test("should throw FileProcessingError when processing fails", async () => {
    const uploadResponse: FileUploadResponse = {
      id: "file-123",
      filename: "test.pdf",
    };

    const failedStatus: FileProcessStatus = {
      id: "file-123",
      status: "failed",
      error: "Unsupported file format",
    };

    (mockFilesClient.upload as ReturnType<typeof mock>).mockResolvedValue(
      uploadResponse
    );
    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockResolvedValue(
      failedStatus
    );

    await expect(
      uploadAndAddToKnowledge(
        mockFilesClient,
        mockKnowledgeClient,
        mockAuditLogger,
        {
          fileBuffer: new Blob(["test content"]),
          filename: "test.pdf",
          knowledgeId: "kb-456",
          projectId: "project-789",
          pollInterval: 100,
        }
      )
    ).rejects.toThrow(FileProcessingError);

    expect(mockAuditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: "ORPHANED_FILE",
        after: expect.objectContaining({
          reason: "processing_failed",
        }),
      })
    );
  });

  test("should log orphaned file when processing times out", async () => {
    const uploadResponse: FileUploadResponse = {
      id: "file-123",
      filename: "test.pdf",
    };

    const pendingStatus: FileProcessStatus = {
      id: "file-123",
      status: "pending",
      progress: 0,
    };

    (mockFilesClient.upload as ReturnType<typeof mock>).mockResolvedValue(
      uploadResponse
    );
    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockResolvedValue(
      pendingStatus
    );

    await expect(
      uploadAndAddToKnowledge(
        mockFilesClient,
        mockKnowledgeClient,
        mockAuditLogger,
        {
          fileBuffer: new Blob(["test content"]),
          filename: "test.pdf",
          knowledgeId: "kb-456",
          projectId: "project-789",
          timeout: 500,
          pollInterval: 100,
        }
      )
    ).rejects.toThrow(FileProcessingTimeoutError);

    expect(mockAuditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: "ORPHANED_FILE",
        after: expect.objectContaining({
          reason: "processing_timeout_or_error",
        }),
      })
    );
  });

  test("should log orphaned file when KB addition fails", async () => {
    const uploadResponse: FileUploadResponse = {
      id: "file-123",
      filename: "test.pdf",
    };

    const completedStatus: FileProcessStatus = {
      id: "file-123",
      status: "completed",
      progress: 100,
    };

    (mockFilesClient.upload as ReturnType<typeof mock>).mockResolvedValue(
      uploadResponse
    );
    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockResolvedValue(
      completedStatus
    );
    (mockKnowledgeClient.addFile as ReturnType<typeof mock>).mockRejectedValue(
      new Error("Knowledge base not found")
    );

    await expect(
      uploadAndAddToKnowledge(
        mockFilesClient,
        mockKnowledgeClient,
        mockAuditLogger,
        {
          fileBuffer: new Blob(["test content"]),
          filename: "test.pdf",
          knowledgeId: "kb-456",
          projectId: "project-789",
          pollInterval: 100,
        }
      )
    ).rejects.toThrow("Failed to add file to knowledge base");

    expect(mockAuditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: "ORPHANED_FILE",
        after: expect.objectContaining({
          reason: "kb_addition_failed",
        }),
      })
    );
  });

  test("should handle file path input", async () => {
    const uploadResponse: FileUploadResponse = {
      id: "file-123",
      filename: "test.txt",
    };

    const completedStatus: FileProcessStatus = {
      id: "file-123",
      status: "completed",
      progress: 100,
    };

    const knowledgeResponse: Knowledge = {
      id: "kb-456",
      name: "Test KB",
      data: {
        file_ids: ["file-123"],
      },
    };

    (mockFilesClient.upload as ReturnType<typeof mock>).mockResolvedValue(
      uploadResponse
    );
    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockResolvedValue(
      completedStatus
    );
    (mockKnowledgeClient.addFile as ReturnType<typeof mock>).mockResolvedValue(
      knowledgeResponse
    );

    const testFilePath = "/tmp/test-file-to-kb.txt";
    await Bun.write(testFilePath, "test content");

    const result = await uploadAndAddToKnowledge(
      mockFilesClient,
      mockKnowledgeClient,
      mockAuditLogger,
      {
        filePath: testFilePath,
        filename: "test.txt",
        knowledgeId: "kb-456",
        projectId: "project-789",
        pollInterval: 100,
      }
    );

    expect(result.fileId).toBe("file-123");
    expect(mockFilesClient.upload).toHaveBeenCalled();

    await Bun.write(testFilePath, "");
  });

  test("should throw error when neither filePath nor fileBuffer provided", async () => {
    await expect(
      uploadAndAddToKnowledge(
        mockFilesClient,
        mockKnowledgeClient,
        mockAuditLogger,
        {
          filename: "test.pdf",
          knowledgeId: "kb-456",
          projectId: "project-789",
        } as any
      )
    ).rejects.toThrow("Either filePath or fileBuffer must be provided");
  });

  test("should use custom correlation ID if provided", async () => {
    const uploadResponse: FileUploadResponse = {
      id: "file-123",
      filename: "test.pdf",
    };

    const completedStatus: FileProcessStatus = {
      id: "file-123",
      status: "completed",
      progress: 100,
    };

    const knowledgeResponse: Knowledge = {
      id: "kb-456",
      name: "Test KB",
      data: {
        file_ids: ["file-123"],
      },
    };

    (mockFilesClient.upload as ReturnType<typeof mock>).mockResolvedValue(
      uploadResponse
    );
    (mockFilesClient.getProcessStatus as ReturnType<typeof mock>).mockResolvedValue(
      completedStatus
    );
    (mockKnowledgeClient.addFile as ReturnType<typeof mock>).mockResolvedValue(
      knowledgeResponse
    );

    await uploadAndAddToKnowledge(
      mockFilesClient,
      mockKnowledgeClient,
      mockAuditLogger,
      {
        fileBuffer: new Blob(["test content"]),
        filename: "test.pdf",
        knowledgeId: "kb-456",
        projectId: "project-789",
        correlationId: "custom-corr-123",
        pollInterval: 100,
      }
    );

    expect(mockAuditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        correlation_id: "custom-corr-123",
      })
    );
    expect(mockAuditLogger.generateCorrelationId).not.toHaveBeenCalled();
  });
});
