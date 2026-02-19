import type { OpenWebUIClient } from "./client.js";
import type { Chat, UpdateChatFolderRequest } from "./types.js";

export class ChatsClient {
  constructor(private client: OpenWebUIClient) {}

  async getById(id: string): Promise<Chat> {
    return this.client.get<Chat>(`/api/v1/chats/${id}`);
  }

  async updateFolder(
    id: string,
    request: UpdateChatFolderRequest
  ): Promise<Chat> {
    return this.client.post<Chat>(`/api/v1/chats/${id}/folder`, request);
  }
}
