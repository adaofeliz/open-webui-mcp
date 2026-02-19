import { it, expect } from "bun:test";
import { describeIntegration } from "./integration.js";

describeIntegration("Integration Tests (Gated)", () => {
  it("should run only when env vars are set", () => {
    expect(true).toBe(true);
  });

  it("should have access to OpenWebUI API", () => {
    const baseUrl = process.env.OPENWEBUI_BASE_URL;
    expect(baseUrl).toBeDefined();
  });
});
