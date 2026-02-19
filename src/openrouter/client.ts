/**
 * OpenRouter API client
 * Handles communication with OpenRouter's chat completions endpoint
 */

import { OpenRouterError } from "../errors/index.js";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  response_format?: { type: "json_object" };
}

export interface ChatCompletionResponse {
  id: string;
  model: string;
  choices: Array<{
    message: {
      role: string;
      content: string;
    };
    finish_reason: string;
  }>;
}

export interface OpenRouterClientConfig {
  apiKey: string;
  baseUrl?: string;
}

/**
 * HTTP client for OpenRouter API
 */
export class OpenRouterClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(config: OpenRouterClientConfig) {
    this.apiKey = config.apiKey;
    this.baseUrl = config.baseUrl || "https://openrouter.ai/api/v1";
  }

  /**
   * Send a chat completion request to OpenRouter
   * @throws OpenRouterError on API errors
   */
  async chatCompletion(
    request: ChatCompletionRequest
  ): Promise<ChatCompletionResponse> {
    const url = `${this.baseUrl}/chat/completions`;

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://github.com/open-webui/open-webui-mcp",
          "X-Title": "open-webui-mcp",
        },
        body: JSON.stringify(request),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new OpenRouterError(
          `OpenRouter API error: ${response.status} ${response.statusText} - ${errorText}`,
          {
            statusCode: response.status,
          }
        );
      }

      const data = (await response.json()) as ChatCompletionResponse;
      return data;
    } catch (error) {
      if (error instanceof OpenRouterError) {
        throw error;
      }

      throw new OpenRouterError("Failed to call OpenRouter API", {
        cause: error as Error,
      });
    }
  }
}
