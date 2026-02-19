/**
 * Integration test helpers
 * Provides utilities for setting up, cleaning up, and logging integration test artifacts
 */

import { writeFileSync } from "fs";
import { join } from "path";
import { homedir } from "os";

/**
 * Evidence logger for integration tests
 * Writes test artifacts to .sisyphus/evidence/ for debugging and verification
 */
export class EvidenceLogger {
  private evidenceDir: string;

  constructor(testName: string) {
    this.evidenceDir = join(homedir(), ".sisyphus", "evidence");
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    this.testName = `${testName}-${timestamp}`;
  }

  private testName: string;

  /**
   * Log evidence to a file in the evidence directory
   */
  log(filename: string, content: unknown): void {
    const filepath = join(this.evidenceDir, `${this.testName}-${filename}`);
    const data = typeof content === "string" ? content : JSON.stringify(content, null, 2);
    
    try {
      writeFileSync(filepath, data, "utf-8");
      console.log(`📝 Evidence logged: ${filepath}`);
    } catch (error) {
      console.error(`Failed to log evidence: ${error}`);
    }
  }

  /**
   * Log error evidence
   */
  logError(error: unknown): void {
    const errorData = {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      timestamp: new Date().toISOString(),
    };
    this.log("error.json", errorData);
  }
}

/**
 * Resource tracker for cleanup
 * Tracks created resources and provides cleanup utilities
 */
export class ResourceTracker {
  private resources: Array<{
    type: string;
    id: string;
    cleanup?: () => Promise<void>;
  }> = [];

  /**
   * Track a resource for cleanup
   */
  track(type: string, id: string, cleanup?: () => Promise<void>): void {
    this.resources.push({ type, id, cleanup });
  }

  /**
   * Get all tracked resources
   */
  getResources(): Array<{ type: string; id: string }> {
    return this.resources.map(({ type, id }) => ({ type, id }));
  }

  /**
   * Clean up all tracked resources (best effort)
   * Logs errors but doesn't throw to avoid breaking test teardown
   */
  async cleanup(): Promise<void> {
    console.log(`🧹 Cleaning up ${this.resources.length} resources...`);
    
    for (const resource of this.resources.reverse()) {
      if (resource.cleanup) {
        try {
          await resource.cleanup();
          console.log(`✅ Cleaned up ${resource.type}: ${resource.id}`);
        } catch (error) {
          console.error(
            `⚠️  Failed to clean up ${resource.type} ${resource.id}:`,
            error instanceof Error ? error.message : String(error)
          );
        }
      }
    }
    
    this.resources = [];
  }
}

/**
 * Create a test file buffer for upload testing
 */
export function createTestFile(content: string, filename: string = "test.txt"): Blob {
  return new Blob([content], { type: "text/plain" });
}

/**
 * Wait for a condition to be true with timeout
 */
export async function waitFor(
  condition: () => Promise<boolean>,
  options: {
    timeout?: number;
    interval?: number;
    description?: string;
  } = {}
): Promise<void> {
  const timeout = options.timeout || 30000; // 30 seconds default
  const interval = options.interval || 1000; // 1 second default
  const description = options.description || "condition";
  
  const startTime = Date.now();
  
  while (true) {
    if (await condition()) {
      return;
    }
    
    if (Date.now() - startTime > timeout) {
      throw new Error(`Timeout waiting for ${description} after ${timeout}ms`);
    }
    
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

/**
 * Retry an operation with exponential backoff
 */
export async function retry<T>(
  operation: () => Promise<T>,
  options: {
    maxRetries?: number;
    initialDelay?: number;
    maxDelay?: number;
    description?: string;
  } = {}
): Promise<T> {
  const maxRetries = options.maxRetries || 3;
  const initialDelay = options.initialDelay || 1000;
  const maxDelay = options.maxDelay || 10000;
  const description = options.description || "operation";
  
  let lastError: Error | undefined;
  let delay = initialDelay;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      
      if (attempt === maxRetries) {
        break;
      }
      
      console.log(
        `⚠️  ${description} failed (attempt ${attempt}/${maxRetries}), retrying in ${delay}ms...`
      );
      
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(delay * 2, maxDelay);
    }
  }
  
  throw new Error(
    `${description} failed after ${maxRetries} attempts: ${lastError?.message}`
  );
}
