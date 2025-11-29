// services/entity-resolution/resolveAndValidate.ts
import { z } from "zod";
import { resolveAll, ParsedInput } from "./resolveAll";
import { DynamicConstraintSchema } from "./types";

export type DynamicConstraint = z.infer<typeof DynamicConstraintSchema>;

function assertIsParsedInput(value: unknown): asserts value is ParsedInput {
  if (!value || typeof value !== "object") {
    throw new TypeError("Expected an object for parsed constraint input");
  }
  // minimal structural check: must have `scope` object
  // expand this check if your ParsedInput requires more fields
  const maybe = value as Record<string, unknown>;
  if (
    !("scope" in maybe) ||
    typeof maybe.scope !== "object" ||
    maybe.scope === null
  ) {
    throw new TypeError("Expected input to have a `scope` object");
  }
}

/**
 * Resolve human-friendly fields into canonical IDs, then validate against Zod.
 */
export async function resolveAndValidateConstraint(
  input: unknown
): Promise<DynamicConstraint> {
  // clone to avoid mutating caller's object
  const cloned = structuredClone(input);

  // Narrow/clamp the type at runtime so TypeScript is safe to call resolveAll
  assertIsParsedInput(cloned);

  // Now the compiler knows `cloned` is ParsedInput
  const resolved = await resolveAll(cloned);

  // Validate & return typed constraint (throws ZodError on invalid)
  return DynamicConstraintSchema.parse(resolved);
}
