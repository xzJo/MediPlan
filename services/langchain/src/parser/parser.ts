// services/langchain/src/parser/parser.ts
import pRetry from "p-retry";
import { makeDeepSeekClient } from "../client/langchainClient";
import { PARSE_PROMPT } from "./deepseek_prompt";
import { DynamicConstraintSchema, type DynamicConstraint } from "./schema";
import { HumanMessage } from "@langchain/core/messages";

/**
 * Helper: find the first balanced JSON object substring in a string.
 * - finds the first '{', then scans forward counting braces to find matching '}'.
 * - returns the substring or throws if none found.
 */
function extractFirstJsonObject(text: string): string {
  const start = text.indexOf("{");
  if (start === -1) throw new Error("No JSON object found in LLM response.");

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i]; // character

    if (escape) {
      escape = false;
    } else if (ch === "\\") {
      escape = true;
    } else if (ch === '"' || ch === "'") {
      // toggle inString only for " and ' (note: naive but sufficient for JSON)
      inString = !inString;
    } else if (!inString) {
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          return text.slice(start, i + 1);
        }
      }
    }
  }

  throw new Error("Unbalanced JSON braces in LLM response.");
}

class ConstraintParseError extends Error {
  raw?: string;
  zodError?: unknown;
  constructor(message: string, raw?: string, zodError?: unknown) {
    super(message);
    this.raw = raw;
    this.zodError = zodError;
  }
}

/**
 * Parse a free-text constraint using DeepSeek (via LangChain).
 *
 * @param inputText - raw user text (constraint)
 * @param scheduleId - the schedule id to force into the parsed JSON (ensures scope)
 * @param opts - optional tuning (maxRetries)
 *
 * Returns: { parsed: DynamicConstraint, raw: string }
 *
 * Throws when parse/validation fails.
 */
export async function parseConstraint(
  inputText: string,
  scheduleId: string,
  opts?: { maxRetries?: number }
): Promise<{ parsed: DynamicConstraint; raw: string }> {
  const maxRetries = opts?.maxRetries ?? 1;
  const client = makeDeepSeekClient();

  // Build the final prompt: include the schema instructions + scheduleId + user input.
  const prompt = [
    PARSE_PROMPT,
    `\n# Meta`,
    `ScheduleId: "${scheduleId}"`,
    `\n# User Input\n"""`,
    inputText,
    `"""\n\nReturn only the JSON object.`,
  ].join("\n");

  // The function that performs a single LLM call and parse attempt
  const callOnce = async () => {
    // Use HumanMessage for LangChain chat API
    const response = await client.invoke([new HumanMessage(prompt)]);
    // response may be an object; coerce to string
    const raw =
      typeof response === "string"
        ? response
        : response.text ?? String(response);

    // Try to extract first JSON object
    const jsonText = extractFirstJsonObject(raw.trim());

    // Parse JSON
    let parsedObj: unknown;
    try {
      parsedObj = JSON.parse(jsonText);
    } catch (err) {
      throw new ConstraintParseError(
        "Validation error: parsed JSON does not match DynamicConstraintSchema",
        raw,
        err
      );
    }

    // Validate with zod
    let parsedValidated: DynamicConstraint;
    try {
      parsedValidated = DynamicConstraintSchema.parse(parsedObj);
    } catch (err) {
      throw new ConstraintParseError(
        "Validation error: parsed JSON does not match DynamicConstraintSchema",
        raw,
        err
      );
    }

    // Ensure scheduleId matches (or set it)
    if (
      !parsedValidated.scheduleId ||
      parsedValidated.scheduleId !== scheduleId
    ) {
      // If model didn't set scheduleId, enforce it to avoid mismatches.
      parsedValidated = { ...parsedValidated, scheduleId };
    }

    return { parsed: parsedValidated, raw };
  };

  // Use p-retry for transient network / LLM flakiness
  try {
    const result = await pRetry(callOnce, {
      retries: maxRetries,
      onFailedAttempt: () => {
        // optional: add logging here
        // console.warn(`LLM parse attempt ${err.attemptNumber} failed. ${err.retriesLeft} retries left. Error: ${err.message}`);
      },
    });
    return result;
  } catch (finalErr) {
    // Bubble up a helpful error that includes the LLM raw output if available
    const err = new Error(
      "Constraint parse failed after retries: " + String(finalErr)
    );
    err.cause = finalErr;
    throw err;
  }
}

/**
 * Example usage:
 *
 * import { parseConstraint } from "./parser";
 *
 * const userText = "No nurse should work more than 5 consecutive days in ICU between 2025-11-01 and 2025-11-30.";
 * const scheduleId = "clu3..."; // your schedule id
 *
 * parseConstraint(userText, scheduleId)
 *   .then(({ parsed, raw }) => {
 *     // persist parsed to DB (prisma.dynamicConstraint.create ...)
 *     // show parsed in UI for user to confirm
 *   })
 *   .catch(err => {
 *     // set constraint.status = ERROR in DB and surface raw for human review
 *   });
 */

export type ParseResult = { parsed: DynamicConstraint; raw: string };
