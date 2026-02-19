import type { Config } from "../config/config.js";
import {
  OpenWebUIError,
  AuthError,
  NotFoundError,
  ValidationError,
} from "./types.js";

export class OpenWebUIClient {
  private baseUrl: string;
  private apiKey: string;

  constructor(config: Config) {
    this.baseUrl = config.openwebuiBaseUrl.replace(/\/$/, "");
    this.apiKey = config.openwebuiApiKey;
  }

  async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
    };

    if (options.headers) {
      const existingHeaders = options.headers as Record<string, string>;
      Object.assign(headers, existingHeaders);
    }

    if (
      options.body &&
      typeof options.body === "string" &&
      !headers["Content-Type"]
    ) {
      headers["Content-Type"] = "application/json";
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      await this.handleErrorResponse(response);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  }

  async get<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: "GET" });
  }

  async post<T>(endpoint: string, body?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async uploadFile<T>(
    endpoint: string,
    file: File | Blob,
    filename: string
  ): Promise<T> {
    const formData = new FormData();
    formData.append("file", file, filename);

    return this.request<T>(endpoint, {
      method: "POST",
      body: formData,
    });
  }

  private async handleErrorResponse(response: Response): Promise<never> {
    let errorBody: unknown;
    try {
      errorBody = await response.json();
    } catch {
      errorBody = await response.text();
    }

    const message =
      typeof errorBody === "object" &&
      errorBody !== null &&
      "detail" in errorBody
        ? String(errorBody.detail)
        : `HTTP ${response.status}: ${response.statusText}`;

    switch (response.status) {
      case 401:
        throw new AuthError(message, errorBody);
      case 404:
        throw new NotFoundError(message, errorBody);
      case 400:
      case 422:
        throw new ValidationError(message, errorBody);
      default:
        throw new OpenWebUIError(message, response.status, errorBody);
    }
  }
}
