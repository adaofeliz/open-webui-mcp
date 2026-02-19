import type { OpenWebUIClient } from "./client.js";
import type {
  Knowledge,
  CreateKnowledgeRequest,
  AddFileToKnowledgeRequest,
} from "./types.js";

export class KnowledgeClient {
  constructor(private client: OpenWebUIClient) {}

  async list(): Promise<Knowledge[]> {
    return this.client.get<Knowledge[]>("/api/v1/knowledge");
  }

  async create(request: CreateKnowledgeRequest): Promise<Knowledge> {
    return this.client.post<Knowledge>("/api/v1/knowledge/create", request);
  }

  async addFile(
    id: string,
    request: AddFileToKnowledgeRequest
  ): Promise<Knowledge> {
    return this.client.post<Knowledge>(
      `/api/v1/knowledge/${id}/file/add`,
      request
    );
  }
}
