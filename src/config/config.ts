/**
 * Configuration loader for open-webui-mcp
 * Loads and validates environment variables with sensible defaults
 */

export interface Config {
  openwebuiBaseUrl: string;
  openwebuiApiKey: string;
  openrouterApiKey: string;
  openrouterModel: string;
  openrouterScoreThreshold: number;
  dataDir: string;
}

/**
 * Load and validate configuration from environment variables
 * @throws Error if required environment variables are missing
 */
export function loadConfig(): Config {
  const openwebuiBaseUrl = process.env.OPENWEBUI_BASE_URL;
  const openwebuiApiKey = process.env.OPENWEBUI_API_KEY;
  const openrouterApiKey = process.env.OPENROUTER_API_KEY;

  // Validate required environment variables
  if (!openwebuiBaseUrl) {
    throw new Error(
      "Missing required environment variable: OPENWEBUI_BASE_URL"
    );
  }
  if (!openwebuiApiKey) {
    throw new Error(
      "Missing required environment variable: OPENWEBUI_API_KEY"
    );
  }
  if (!openrouterApiKey) {
    throw new Error(
      "Missing required environment variable: OPENROUTER_API_KEY"
    );
  }

  // Parse optional variables with defaults
  const openrouterModel =
    process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini";
  const openrouterScoreThreshold = parseFloat(
    process.env.OPENROUTER_SCORE_THRESHOLD || "0.8"
  );
  const dataDir = process.env.DATA_DIR || "./data";

  // Validate score threshold is a valid number between 0 and 1
  if (isNaN(openrouterScoreThreshold) || openrouterScoreThreshold < 0 || openrouterScoreThreshold > 1) {
    throw new Error(
      `Invalid OPENROUTER_SCORE_THRESHOLD: must be a number between 0 and 1, got ${process.env.OPENROUTER_SCORE_THRESHOLD}`
    );
  }

  return {
    openwebuiBaseUrl,
    openwebuiApiKey,
    openrouterApiKey,
    openrouterModel,
    openrouterScoreThreshold,
    dataDir,
  };
}

/**
 * Ensure data directory exists
 * @param dataDir Path to data directory
 */
export async function ensureDataDir(dataDir: string): Promise<void> {
  try {
    await Bun.file(dataDir).exists().then(async (exists) => {
      if (!exists) {
        await Bun.write(dataDir, "");
      }
    });
  } catch {
    // Directory might already exist or be created by mkdir
    try {
      const { mkdir } = await import("fs/promises");
      await mkdir(dataDir, { recursive: true });
    } catch (error) {
      // Ignore if directory already exists
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
    }
  }
}
