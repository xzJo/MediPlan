// services/langchain/src/parser/parser.ts
import pRetry from "p-retry";
import { makeOpenAIClient } from "../client/langchainClient.ts";
import { PARSE_PROMPT } from "./prompt_template.ts";
import { ParsedConstraintSchema, type ParsedConstraint } from "./schema.ts";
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
 * Returns: { parsed: ParsedConstraint, raw: string }
 *
 * Throws when parse/validation fails.
 */
export async function parseConstraint(
  inputText: string,
  scheduleId: string,
  hospitalId: string,
  departmentId: string,
  opts?: { maxRetries?: number }
): Promise<{ parsed: ParsedConstraint; raw: string }> {
  const maxRetries = opts?.maxRetries ?? 1;
  const client = makeOpenAIClient();

  // Build the final prompt: include the schema instructions + scheduleId + user input.
  const prompt = [
    PARSE_PROMPT,
    `\n# Meta`,
    `ScheduleId: "${scheduleId}"`,
    `HospitalId: "${hospitalId}"`,
    `DepartmentId: "${departmentId}"`,
    `\n# User Input\n"""`,
    inputText,
    `"""\n\nReturn only the JSON object.`,
  ].join("\n");

  // The function that performs a single LLM call and parse attempt
  const callOnce = async () => {
    // Use HumanMessage for LangChain chat API
    const response = await client.invoke([new HumanMessage(prompt)]);
    console.log("Response from langchain client");
    console.log(response);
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
      console.log("JSON parsed object");
      console.log(parsedObj);
    } catch (err) {
      throw new ConstraintParseError(
        "Validation error: parsed JSON does not match initial JSON parsing",
        raw,
        err
      );
    }

    // Validate with zod
    let parsedValidated: ParsedConstraint;
    try {
      parsedValidated = ParsedConstraintSchema.parse(parsedObj);
      console.log("Parsed JSON that matches ParsedConstraintSchema");
      console.log(parsedValidated);
    } catch (err) {
      throw new ConstraintParseError(
        "Validation error: parsed JSON does not match ParsedConstraintSchema",
        raw,
        err
      );
    }

    // ENFORCE REQUIRD METADATA
    // Ensure scheduleId matches (or set it)
    if (
      !parsedValidated.scheduleId ||
      parsedValidated.scheduleId !== scheduleId
    ) {
      // If model didn't set scheduleId, enforce it to avoid mismatches.
      parsedValidated = { ...parsedValidated, scheduleId };
    }

    // Ensure hospitalId and departmentId are in the scope
    if (!parsedValidated.scope) {
      parsedValidated.scope = {
        hospitalId: hospitalId,
        departmentId: departmentId,
        levelId: null,
        staffIds: null,
        shiftTemplateIds: null,
        dayOfWeek: null,
        startDate: null,
        endDate: null,
      };
    }
    if (
      !parsedValidated.scope.hospitalId ||
      parsedValidated.scope.hospitalId !== hospitalId
    ) {
      parsedValidated.scope.hospitalId = hospitalId;
    }
    if (
      !parsedValidated.scope.departmentId ||
      parsedValidated.scope.departmentId !== departmentId
    ) {
      parsedValidated.scope.departmentId = departmentId;
    }

    console.log("parsedValidated2");
    console.log(parsedValidated);
    console.log("raw");
    console.log(raw);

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

export type ParseResult = { parsed: ParsedConstraint; raw: string };
