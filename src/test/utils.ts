import { describe } from "bun:test";
import { mkdirSync, rmSync } from "fs";
import { join } from "path";

/**
 * Create a temporary directory for testing
 * Returns the path and a cleanup function
 */
export function createTempDir(): { path: string; cleanup: () => void } {
  const tempDir = join(
    Bun.env.TMPDIR || "/tmp",
    `test-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  mkdirSync(tempDir, { recursive: true });

  return {
    path: tempDir,
    cleanup: () => {
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch (e) {
        // Ignore cleanup errors
      }
    },
  };
}

/**
 * Mock fetch for testing API calls
 * Returns a function to set up mock responses and the mock fetch function
 */
export function mockFetch() {
  const responses = new Map<string, unknown>();
  const calls: Array<{ url: string; options?: RequestInit }> = [];

  const mockFetchFn = async (
    url: string | Request,
    options?: RequestInit
  ): Promise<Response> => {
    const urlStr = typeof url === "string" ? url : url.url;
    calls.push({ url: urlStr, options });

    const response = responses.get(urlStr);
    if (response) {
      const resp = response as any;
      return resp.clone ? resp.clone() : resp;
    }

    return new Response(JSON.stringify({ error: "Not mocked" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  };

  return {
    fetch: mockFetchFn,
    setResponse: (url: string, response: Response) => {
      responses.set(url, response);
    },
    setJsonResponse: (url: string, data: unknown, status = 200) => {
      responses.set(
        url,
        new Response(JSON.stringify(data), {
          status,
          headers: { "Content-Type": "application/json" },
        })
      );
    },
    getCalls: () => calls,
    reset: () => {
      responses.clear();
      calls.length = 0;
    },
  };
}

/**
 * Wrapper for describe that skips tests if integration env vars are missing
 * Checks for OPENWEBUI_BASE_URL and OPENWEBUI_API_KEY
 */
export function describeIntegration(
  name: string,
  fn: () => void
) {
  const hasRequiredEnvVars =
    Bun.env.OPENWEBUI_BASE_URL && Bun.env.OPENWEBUI_API_KEY;

  if (!hasRequiredEnvVars) {
    describe.skip(name, fn);
  } else {
    describe(name, fn);
  }
}

/**
 * Helper to create a test context with temp dir and cleanup
 */
export function withTempDir(
  fn: (tempDir: string) => void | Promise<void>
): () => void | Promise<void> {
  return () => {
    const { path, cleanup } = createTempDir();
    try {
      return fn(path);
    } finally {
      cleanup();
    }
  };
}

/**
 * Helper to wait for a condition to be true
 */
export async function waitFor(
  condition: () => boolean,
  timeout = 5000,
  interval = 100
): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeout) {
      throw new Error("Timeout waiting for condition");
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

/**
 * Helper to create a deferred promise
 */
export function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}
