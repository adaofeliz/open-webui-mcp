import type { OpenWebUIClient } from "./client.js";
import type { FileUploadResponse, FileProcessStatus } from "./types.js";

export class FilesClient {
  constructor(private client: OpenWebUIClient) {}

  async upload(file: File | Blob, filename: string): Promise<FileUploadResponse> {
    return this.client.uploadFile<FileUploadResponse>(
      "/api/v1/files/",
      file,
      filename
    );
  }

  async getProcessStatus(id: string): Promise<FileProcessStatus> {
    return this.client.get<FileProcessStatus>(
      `/api/v1/files/${id}/process/status`
    );
  }
}
