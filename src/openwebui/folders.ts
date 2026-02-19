import type { OpenWebUIClient } from "./client.js";
import type {
  Folder,
  CreateFolderRequest,
  UpdateFolderRequest,
} from "./types.js";

export class FoldersClient {
  constructor(private client: OpenWebUIClient) {}

  async list(): Promise<Folder[]> {
    return this.client.get<Folder[]>("/api/v1/folders");
  }

  async getById(id: string): Promise<Folder> {
    return this.client.get<Folder>(`/api/v1/folders/${id}`);
  }

  async create(request: CreateFolderRequest): Promise<Folder> {
    return this.client.post<Folder>("/api/v1/folders", request);
  }

  async update(id: string, request: UpdateFolderRequest): Promise<Folder> {
    return this.client.post<Folder>(`/api/v1/folders/${id}/update`, request);
  }
}
