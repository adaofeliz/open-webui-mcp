import { describe as bunDescribe } from "bun:test";

export function describeIntegration(
  name: string,
  fn: () => void
) {
  const hasOpenWebUIEnv =
    Bun.env.OPENWEBUI_BASE_URL && Bun.env.OPENWEBUI_API_KEY;

  if (!hasOpenWebUIEnv) {
    bunDescribe.skip(name, fn);
  } else {
    bunDescribe(name, fn);
  }
}

export function shouldRunIntegrationTests(): boolean {
  return !!(Bun.env.OPENWEBUI_BASE_URL && Bun.env.OPENWEBUI_API_KEY);
}

export function getOpenWebUIBaseUrl(): string {
  const url = Bun.env.OPENWEBUI_BASE_URL;
  if (!url) {
    throw new Error("OPENWEBUI_BASE_URL environment variable not set");
  }
  return url;
}

export function getOpenWebUIApiKey(): string {
  const key = Bun.env.OPENWEBUI_API_KEY;
  if (!key) {
    throw new Error("OPENWEBUI_API_KEY environment variable not set");
  }
  return key;
}

export function getOpenRouterApiKey(): string | undefined {
  return Bun.env.OPENROUTER_API_KEY;
}

export function createOpenWebUIHeaders(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
}

export function createOpenRouterHeaders(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
}
