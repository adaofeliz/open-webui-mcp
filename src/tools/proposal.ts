import { z } from "zod";
import type { ProjectStore } from "../project/store.js";
import type { ChatsClient } from "../openwebui/chats.js";
import type { FolderConfigManager } from "../project/folder-config.js";
import { NotFoundError } from "../errors/index.js";
import type { ProposedChangeSet } from "../models/index.js";
import { generateProposedChangeSet } from "../proposal/generator.js";

export const ProposeUpdatesFromConversationInputSchema = z.object({
  project_id: z.string().min(1, "project_id is required"),
  chat_id: z.string().min(1, "chat_id is required"),
  summary: z.string().optional(),
});

export class ProposalTools {
  constructor(
    private projectStore: ProjectStore,
    private chatsClient: ChatsClient,
    private folderConfigManager: FolderConfigManager
  ) {}

  async proposeUpdatesFromConversation(
    projectId: string,
    chatId: string,
    summary?: string
  ): Promise<ProposedChangeSet> {
    const project = this.projectStore.getProject(projectId);
    if (!project) {
      throw new NotFoundError(`Project with id "${projectId}" not found`);
    }

    const folderConfig = await this.folderConfigManager.readFolderConfig(
      project.folder_id
    );

    return generateProposedChangeSet(project, chatId, this.chatsClient, {
      summary,
      systemPrompt: folderConfig.system_prompt,
    });
  }
}

export function createProposalTools(
  projectStore: ProjectStore,
  chatsClient: ChatsClient,
  folderConfigManager: FolderConfigManager
): ProposalTools {
  return new ProposalTools(projectStore, chatsClient, folderConfigManager);
}
