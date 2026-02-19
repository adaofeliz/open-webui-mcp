import type { OpenWebUIClient } from "./client.js";
import type {
  Note,
  CreateNoteRequest,
  UpdateNoteRequest,
  SearchNotesQuery,
} from "./types.js";

export class NotesClient {
  constructor(private client: OpenWebUIClient) {}

  async list(): Promise<Note[]> {
    return this.client.get<Note[]>("/api/v1/notes/");
  }

  async search(query: SearchNotesQuery): Promise<Note[]> {
    const params = new URLSearchParams({
      q: query.q,
      ...(query.limit && { limit: query.limit.toString() }),
    });
    return this.client.get<Note[]>(`/api/v1/notes/search?${params}`);
  }

  async getById(id: string): Promise<Note> {
    return this.client.get<Note>(`/api/v1/notes/${id}`);
  }

  async create(request: CreateNoteRequest): Promise<Note> {
    return this.client.post<Note>("/api/v1/notes/create", request);
  }

  async update(id: string, request: UpdateNoteRequest): Promise<Note> {
    return this.client.post<Note>(`/api/v1/notes/${id}/update`, request);
  }
}
