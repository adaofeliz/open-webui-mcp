import { OpenWebUIMCPServer } from "./server.js";

async function main(): Promise<void> {
  const server = new OpenWebUIMCPServer();
  await server.start();
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
