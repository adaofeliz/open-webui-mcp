import type { OpenWebUIClient } from "./client.js";
import type { Prompt } from "./types.js";

export class PromptsClient {
  constructor(private client: OpenWebUIClient) {}

  async list(): Promise<Prompt[]> {
    return this.client.get<Prompt[]>("/api/v1/prompts");
  }

  async getById(id: string): Promise<Prompt> {
    return this.client.get<Prompt>(`/api/v1/prompts/${id}`);
  }
}
