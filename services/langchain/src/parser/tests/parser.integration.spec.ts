// services/langchain/src/parser/tests/parser.integration.spec.ts
import { describe, it, expect, vi } from "vitest";
import { v4 as uuidv4 } from "uuid";
import { parseConstraint } from "../parser.ts";

const SKIP_REASON =
  "Skipping integration tests: set OPENAI_API_KEY environment variable to run.";

/**
 * Integration test: calls the real LLM via your existing makeDeepSeekClient() pipeline.
 *
 * Requirements:
 * - Set OPENAI_API_KEY in your environment (or OPENAI_BASE_URL if using a custom base).
 * - You may optionally set OPENAI_MODEL (default in your client is gpt-4-turbo).
 *
 * The test does a single parse and asserts the returned object conforms to basic expectations.
 */

describe("parseConstraint (integration / real LLM)", () => {
  if (!process.env.OPENAI_API_KEY) {
    it.skip(SKIP_REASON, () => {});
    return;
  }

  it("parses a natural language constraint using the real LLM", async () => {
    // A small, deterministic-ish prompt for a quick parse.
    const userText =
      "No doctors should work more than 3 consecutive night shifts between 2025-11-01 and 2025-11-30.";

    // Use a stable UUID-like scheduleId for the test
    const scheduleId = uuidv4();

    // Call the parser. Allow a couple retries for transient LLM issues.
    const result = await parseConstraint(userText, scheduleId, {
      maxRetries: 2,
    });

    // Log raw LLM output to help debugging / development — will print in test output.
    // (Be mindful of logs if you record them in CI.)
    // eslint-disable-next-line no-console
    console.log("LLM raw response:", result.raw);

    // Basic assertions: parsed object exists and scheduleId is enforced
    expect(result).toHaveProperty("parsed");
    expect(result.parsed.scheduleId).toBe(scheduleId);

    // Some plausible content checks
    expect(typeof result.parsed.constraintKey).toBe("string");
    expect(["HARD", "SOFT"]).toContain(result.parsed.priority);
    expect(result.parsed.description.length).toBeGreaterThan(0);
    // params should likely include a number for maxConsecutive or similar — just check it's present
    expect(result.parsed.params).toBeDefined();

    // Ensure scope hospitalId exists (zod requires a UUID), but we relax for integration because model might set null.
    // If you expect a particular hospitalId, set it in the prompt or post-process as you already do in parser.
  }, 60_000);
});
