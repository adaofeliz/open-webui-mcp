# Integration Tests

This directory contains integration tests that run against a real OpenWebUI instance.

## Prerequisites

1. **Running OpenWebUI Instance**: You need access to a running OpenWebUI server
2. **API Key**: You need a valid OpenWebUI API key with appropriate permissions
3. **Environment Variables**: Set the following environment variables:
   ```bash
   export OPENWEBUI_BASE_URL="http://localhost:3000"  # Your OpenWebUI instance URL
   export OPENWEBUI_API_KEY="sk-..."                  # Your API key
   ```

## Running Integration Tests

### Run all integration tests
```bash
bun test src/integration/
```

### Run a specific integration test file
```bash
bun test src/integration/openwebui.integration.test.ts
```

### Behavior without environment variables
If `OPENWEBUI_BASE_URL` or `OPENWEBUI_API_KEY` are not set, the tests will be **skipped gracefully** rather than failing.

## Test Coverage

The integration tests cover:

1. **End-to-End Workflow Test**
   - Create a folder with system_prompt
   - Create a knowledge base
   - Upload a file and poll processing status
   - Add file to knowledge base
   - Associate knowledge base to folder
   - Create a note linked to project
   - Verify all relationships

2. **MCP Tool Calls Test**
   - Tests MCP tool operations with real dependencies
   - Verifies all CRUD operations work correctly
   - Tests cross-resource associations

3. **File Processing Polling Test**
   - Tests file upload workflow
   - Verifies polling mechanism for file processing
   - Handles timeout scenarios

## Evidence Logging

All tests log artifacts to `~/.sisyphus/evidence/` for debugging and verification:
- API responses
- Created resource IDs
- Error details
- Workflow summaries

Evidence files are named with test name and timestamp:
```
openwebui-integration-<timestamp>-folder-created.json
openwebui-integration-<timestamp>-knowledge-created.json
openwebui-integration-<timestamp>-workflow-summary.json
```

## Resource Cleanup

Tests use a `ResourceTracker` to track all created resources and clean them up after tests complete. Cleanup is "best effort" - if cleanup fails, errors are logged but tests are not failed.

## Timeout Configuration

Integration tests have extended timeouts:
- Individual test timeout: 120 seconds
- File processing timeout: 60 seconds
- Polling interval: 2 seconds

## Development Notes

### Adding New Integration Tests

1. Use `describeIntegration()` from `src/test/integration.ts` to gate tests
2. Create `EvidenceLogger` and `ResourceTracker` instances
3. Track all created resources with `tracker.track(type, id)`
4. Log important artifacts with `evidence.log(filename, data)`
5. Clean up in `afterAll` hook with `tracker.cleanup()`

### Example Test Structure
```typescript
import { describeIntegration } from "../test/integration.js";
import { EvidenceLogger, ResourceTracker } from "./helpers.js";

describeIntegration("My Integration Test Suite", () => {
  let evidence: EvidenceLogger;
  let tracker: ResourceTracker;

  beforeAll(() => {
    evidence = new EvidenceLogger("my-test");
    tracker = new ResourceTracker();
  });

  afterAll(async () => {
    await tracker.cleanup();
  });

  it("should do something", async () => {
    // Create resource
    const resource = await client.create(...);
    tracker.track("resource", resource.id);
    evidence.log("resource.json", resource);
    
    // Test assertions
    expect(resource).toBeDefined();
  }, 120000);
});
```

## CI/CD Considerations

In CI/CD pipelines:
- Tests will skip if environment variables are not set
- Consider running integration tests in a separate pipeline stage
- May require a test OpenWebUI instance or API mocking
- Evidence logs can be collected as CI artifacts

## Security

- Never commit API keys or URLs to version control
- Use environment variables for all credentials
- Consider using different OpenWebUI instances for development vs testing
- Review evidence logs before sharing to ensure no sensitive data is exposed
