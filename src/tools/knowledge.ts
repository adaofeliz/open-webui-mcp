import { z } from "zod";
import type { KnowledgeClient } from "../openwebui/knowledge.js";
import type { FolderConfigManager, NormalizedFileEntry } from "../project/folder-config.js";
import type { ProjectStore } from "../project/store.js";
import type { FilesClient } from "../openwebui/files.js";
import type { IAuditLogger } from "../audit/types.js";
import { NotFoundError, ValidationError } from "../errors/index.js";
import { uploadAndAddToKnowledge } from "../workflows/file-to-kb.js";
import type { Knowledge } from "../openwebui/types.js";

/**
 * Knowledge base summary for list_knowledge_bases response
 */
export interface KnowledgeBaseSummary {
  id: string;
  name: string;
  description?: string;
  file_count: number;
}

/**
 * Zod schemas for tool input validation
 */
export const AssociateKnowledgeBaseInputSchema = z.object({
  project_id: z.string().min(1, "project_id is required"),
  knowledge_id: z.string().min(1, "knowledge_id is required"),
});

export const DisassociateKnowledgeBaseInputSchema = z.object({
  project_id: z.string().min(1, "project_id is required"),
  knowledge_id: z.string().min(1, "knowledge_id is required"),
});

export const AddFileToKnowledgeBaseInputSchema = z.object({
  project_id: z.string().min(1, "project_id is required"),
  knowledge_id: z.string().min(1, "knowledge_id is required"),
  file_path: z.string().min(1, "file_path is required"),
});

/**
 * Knowledge tools implementation
 */
export class KnowledgeTools {
  constructor(
    private knowledgeClient: KnowledgeClient,
    private folderConfigManager: FolderConfigManager,
    private projectStore: ProjectStore,
    private filesClient: FilesClient,
    private auditLogger: IAuditLogger
  ) {}

  /**
   * List all knowledge bases from OpenWebUI
   * Returns array of KB summaries with id, name, description, file_count
   */
  async listKnowledgeBases(): Promise<KnowledgeBaseSummary[]> {
    const knowledgeBases = await this.knowledgeClient.list();

    return knowledgeBases.map((kb) => ({
      id: kb.id,
      name: kb.name,
      description: kb.description,
      file_count: kb.data?.file_ids?.length || 0,
    }));
  }

  /**
   * Associate a knowledge base with a project
   * Adds {type: "collection", id: knowledge_id} to folder.data.files
   * Idempotent - does not create duplicates
   * 
   * @param projectId - Project ID
   * @param knowledgeId - Knowledge base ID
   * @returns Updated folder files list
   */
  async associateKnowledgeBase(
    projectId: string,
    knowledgeId: string
  ): Promise<{ files: NormalizedFileEntry[] }> {
    // Get project from store
    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    // Verify knowledge base exists
    try {
      const knowledgeBases = await this.knowledgeClient.list();
      const kbExists = knowledgeBases.some((kb) => kb.id === knowledgeId);
      if (!kbExists) {
        throw new NotFoundError(`Knowledge base with id "${knowledgeId}" not found`);
      }
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw new Error(
        `Failed to verify knowledge base: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    // Read current folder config
    const folderConfig = await this.folderConfigManager.readFolderConfig(
      project.folder_id
    );

    const currentFiles = folderConfig.files || [];
    const normalizedEntry: NormalizedFileEntry = {
      type: "collection",
      id: knowledgeId,
    };

    // Check if already associated (idempotent)
    const alreadyAssociated = currentFiles.some(
      (entry) => entry.type === "collection" && entry.id === knowledgeId
    );

    const beforeState = {
      project_id: projectId,
      folder_id: project.folder_id,
      files: currentFiles,
    };

    if (alreadyAssociated) {
      // Already associated - return current state
      await this.auditLogger.log({
        correlation_id: this.auditLogger.generateCorrelationId(),
        project_id: projectId,
        operation: "ASSOCIATE_KNOWLEDGE_BASE_NOOP",
        tool_name: "associate_kb",
        before: beforeState,
        after: beforeState,
        metadata: { knowledge_id: knowledgeId, reason: "already_associated" },
      });

      return { files: currentFiles };
    }

    // Add to files list
    const updatedFiles = [...currentFiles, normalizedEntry];

    // Update folder config
    await this.folderConfigManager.updateFolderFiles(
      project.folder_id,
      updatedFiles
    );

    // Log successful association
    await this.auditLogger.log({
      correlation_id: this.auditLogger.generateCorrelationId(),
      project_id: projectId,
      operation: "ASSOCIATE_KNOWLEDGE_BASE",
      tool_name: "associate_kb",
      before: beforeState,
      after: {
        project_id: projectId,
        folder_id: project.folder_id,
        files: updatedFiles,
      },
      metadata: { knowledge_id: knowledgeId },
    });

    return { files: updatedFiles };
  }

  /**
   * Disassociate a knowledge base from a project
   * Removes matching collection entry from folder.data.files
   * Idempotent - silent if not present
   * 
   * @param projectId - Project ID
   * @param knowledgeId - Knowledge base ID
   * @returns Updated folder files list
   */
  async disassociateKnowledgeBase(
    projectId: string,
    knowledgeId: string
  ): Promise<{ files: NormalizedFileEntry[] }> {
    // Get project from store
    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    // Read current folder config
    const folderConfig = await this.folderConfigManager.readFolderConfig(
      project.folder_id
    );

    const currentFiles = folderConfig.files || [];

    // Filter out the knowledge base (idempotent)
    const updatedFiles = currentFiles.filter(
      (entry) => !(entry.type === "collection" && entry.id === knowledgeId)
    );

    const beforeState = {
      project_id: projectId,
      folder_id: project.folder_id,
      files: currentFiles,
    };

    // Check if anything was removed
    const wasAssociated = currentFiles.length !== updatedFiles.length;

    if (!wasAssociated) {
      // Not associated - return current state (silent)
      await this.auditLogger.log({
        correlation_id: this.auditLogger.generateCorrelationId(),
        project_id: projectId,
        operation: "DISASSOCIATE_KNOWLEDGE_BASE_NOOP",
        tool_name: "disassociate_kb",
        before: beforeState,
        after: beforeState,
        metadata: { knowledge_id: knowledgeId, reason: "not_associated" },
      });

      return { files: currentFiles };
    }

    // Update folder config
    await this.folderConfigManager.updateFolderFiles(
      project.folder_id,
      updatedFiles
    );

    // Log successful disassociation
    await this.auditLogger.log({
      correlation_id: this.auditLogger.generateCorrelationId(),
      project_id: projectId,
      operation: "DISASSOCIATE_KNOWLEDGE_BASE",
      tool_name: "disassociate_kb",
      before: beforeState,
      after: {
        project_id: projectId,
        folder_id: project.folder_id,
        files: updatedFiles,
      },
      metadata: { knowledge_id: knowledgeId },
    });

    return { files: updatedFiles };
  }

  /**
   * Upload a file and add it to a knowledge base
   * Uses workflow from T8 (uploadAndAddToKnowledge)
   * 
   * @param projectId - Project ID (for audit logging)
   * @param knowledgeId - Knowledge base ID
   * @param filePath - Path to file to upload
   * @returns File ID, status, and knowledge ID
   */
  async addFileToKnowledgeBase(
    projectId: string,
    knowledgeId: string,
    filePath: string
  ): Promise<{ file_id: string; status: string; knowledge_id: string }> {
    // Get project from store (validate project exists)
    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    // Extract filename from path
    const filename = filePath.split("/").pop() || "unknown";

    try {
      // Use workflow from T8
      const result = await uploadAndAddToKnowledge(
        this.filesClient,
        this.knowledgeClient,
        this.auditLogger,
        {
          filePath,
          knowledgeId,
          filename,
          projectId,
        }
      );

      return {
        file_id: result.fileId,
        status: result.status,
        knowledge_id: result.knowledgeId,
      };
    } catch (error) {
      throw new Error(
        `Failed to add file to knowledge base: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
}

/**
 * Create a knowledge tools instance
 */
export function createKnowledgeTools(
  knowledgeClient: KnowledgeClient,
  folderConfigManager: FolderConfigManager,
  projectStore: ProjectStore,
  filesClient: FilesClient,
  auditLogger: IAuditLogger
): KnowledgeTools {
  return new KnowledgeTools(
    knowledgeClient,
    folderConfigManager,
    projectStore,
    filesClient,
    auditLogger
  );
}
