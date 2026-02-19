import { describe, it, expect } from "bun:test";

describe("OpenWebUIMCPServer", () => {
  it("should be importable", async () => {
    const { OpenWebUIMCPServer } = await import("./server.js");
    expect(OpenWebUIMCPServer).toBeDefined();
  });

  it("should instantiate without errors", async () => {
    const { OpenWebUIMCPServer } = await import("./server.js");
    const server = new OpenWebUIMCPServer();
    expect(server).toBeDefined();
  });
});
