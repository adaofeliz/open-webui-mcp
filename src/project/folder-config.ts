import type { FoldersClient } from "../openwebui/folders.js";
import type { FolderData } from "../openwebui/types.js";

/**
 * Normalized file entry format for folder.data.files
 */
export interface NormalizedFileEntry {
  type: "collection" | "file";
  id: string;
}

/**
 * Configuration read from a folder
 */
export interface FolderConfig {
  system_prompt?: string;
  files?: NormalizedFileEntry[];
}

/**
 * Mode for updating system prompt
 */
export type UpdateMode = "replace" | "merge";

/**
 * Folder-based project configuration manager
 * Implements merge semantics: only updates specified keys, preserves unknown keys
 */
export class FolderConfigManager {
  constructor(private foldersClient: FoldersClient) {}

  /**
   * Read system_prompt and files from folder.data
   * @param folderId - The folder ID
   * @returns Configuration with normalized file entries
   */
  async readFolderConfig(folderId: string): Promise<FolderConfig> {
    const folder = await this.foldersClient.getById(folderId);
    const data = folder.data || {};

    return {
      system_prompt: data.system_prompt,
      files: this.normalizeFiles(data.files),
    };
  }

  /**
   * Update system_prompt in folder.data (merge semantics)
   * Preserves all other keys in folder.data
   * @param folderId - The folder ID
   * @param content - New system prompt content
   * @param mode - Update mode (default: "replace")
   */
  async updateSystemPrompt(
    folderId: string,
    content: string,
    mode: UpdateMode = "replace"
  ): Promise<void> {
    const folder = await this.foldersClient.getById(folderId);
    const existingData = folder.data || {};

    // Merge: only update system_prompt key, preserve everything else
    const updatedData: FolderData = {
      ...existingData,
      system_prompt: content,
    };

    await this.foldersClient.update(folderId, {
      data: updatedData,
    });
  }

  /**
   * Update files array in folder.data (merge semantics)
   * Preserves all other keys in folder.data
   * @param folderId - The folder ID
   * @param files - Array of file entries (can be strings or objects)
   */
  async updateFolderFiles(
    folderId: string,
    files: Array<string | NormalizedFileEntry>
  ): Promise<void> {
    const folder = await this.foldersClient.getById(folderId);
    const existingData = folder.data || {};

    // Normalize file entries
    const normalizedFiles = files.map((entry) => this.normalizeFileEntry(entry));

    // Merge: only update files key, preserve everything else
    const updatedData: FolderData = {
      ...existingData,
      files: normalizedFiles.map((f) =>
        f.type === "collection" ? `kb-${f.id}` : f.id
      ),
    };

    await this.foldersClient.update(folderId, {
      data: updatedData,
    });
  }

  /**
   * Normalize a file entry to standard {type, id} format
   * Handles both string IDs and object entries
   * @param entry - File entry (string or object)
   * @returns Normalized file entry
   */
  normalizeFileEntry(
    entry: string | NormalizedFileEntry
  ): NormalizedFileEntry {
    if (typeof entry === "string") {
      // Parse string format: "kb-123" -> {type: "collection", id: "123"}
      if (entry.startsWith("kb-")) {
        return {
          type: "collection",
          id: entry.substring(3),
        };
      }
      // Plain ID -> file
      return {
        type: "file",
        id: entry,
      };
    }

    // Already normalized
    return entry;
  }

  /**
   * Normalize an array of file entries
   * @param files - Array of file entries (strings or objects, or undefined)
   * @returns Array of normalized entries (empty array if undefined)
   */
  private normalizeFiles(
    files?: unknown
  ): NormalizedFileEntry[] | undefined {
    if (!files) {
      return undefined;
    }

    if (!Array.isArray(files)) {
      return undefined;
    }

    return files.map((entry) => this.normalizeFileEntry(entry));
  }
}

/**
 * Create a folder config manager
 * @param foldersClient - Folders client instance
 * @returns FolderConfigManager instance
 */
export function createFolderConfigManager(
  foldersClient: FoldersClient
): FolderConfigManager {
  return new FolderConfigManager(foldersClient);
}
