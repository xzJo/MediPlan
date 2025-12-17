// services/constraints/saveConstraint.ts
import { prisma } from "@/lib/prisma";
import { resolveAndValidateConstraint } from "../entity-resolution/resolveAndValidate";
import { ResolutionError } from "../entity-resolution/resolveAll";

export interface SaveConstraintInput {
  scheduleId: string;
  parsedObj: unknown;
  priority: "HARD" | "SOFT";
  createdBy?: string | null;
  constraintId?: string; // Optional: if provided, update existing instead of create
}

export interface SaveConstraintResult {
  constraintId: string;
  status: string;
}

/**
 * Connector function to save a parsed constraint after entity-resolution and validation.
 * This ensures all constraints go through the entity-resolution pipeline.
 */
export async function saveResolvedConstraint(
  input: SaveConstraintInput
): Promise<SaveConstraintResult> {
  const { scheduleId, parsedObj, priority, createdBy, constraintId } = input;

  try {
    // Resolve and validate the parsed object
    const resolvedPayload = await resolveAndValidateConstraint(parsedObj);

    // Create or update the constraint in DB with resolved payload
    const constraint = constraintId
      ? await prisma.dynamicConstraint.update({
          where: { id: constraintId },
          data: {
            constraintKey: resolvedPayload.constraintKey,
            priority,
            status: "PENDING",
            jsonPayload: resolvedPayload,
            parsedAt: new Date(),
            updatedAt: new Date(),
          },
        })
      : await prisma.dynamicConstraint.create({
          data: {
            scheduleId,
            constraintKey: resolvedPayload.constraintKey,
            priority,
            status: "PENDING",
            jsonPayload: resolvedPayload,
            parsedAt: new Date(),
            createdBy,
          },
        });

    return {
      constraintId: constraint.id,
      status: constraint.status,
    };
  } catch (error) {
    // Handle resolution/validation errors
    if (error instanceof ResolutionError) {
      // Create or update constraint with error status
      const constraint = constraintId
        ? await prisma.dynamicConstraint.update({
            where: { id: constraintId },
            data: {
              constraintKey: `ERROR_${Date.now()}`, // temporary key
              priority,
              status: "ERROR",
              jsonPayload: {
                error: error.payload.message,
                resolutionError: error.payload,
                originalParsed: JSON.parse(JSON.stringify(parsedObj)),
              },
              parsedAt: new Date(),
              updatedAt: new Date(),
            },
          })
        : await prisma.dynamicConstraint.create({
            data: {
              scheduleId,
              constraintKey: `ERROR_${Date.now()}`, // temporary key
              priority,
              status: "ERROR",
              jsonPayload: {
                error: error.payload.message,
                resolutionError: error.payload,
                originalParsed: JSON.parse(JSON.stringify(parsedObj)),
              },
              parsedAt: new Date(),
              createdBy,
            },
          });

      return {
        constraintId: constraint.id,
        status: "ERROR",
      };
    }

    // Handle Zod validation errors
    if (error instanceof Error && error.name === "ZodError") {
      const constraint = constraintId
        ? await prisma.dynamicConstraint.update({
            where: { id: constraintId },
            data: {
              constraintKey: `VALIDATION_ERROR_${Date.now()}`,
              priority,
              status: "ERROR",
              jsonPayload: {
                error: "Validation failed",
                validationError: error.message,
                originalParsed: JSON.parse(JSON.stringify(parsedObj)),
              },
              parsedAt: new Date(),
              updatedAt: new Date(),
            },
          })
        : await prisma.dynamicConstraint.create({
            data: {
              scheduleId,
              constraintKey: `VALIDATION_ERROR_${Date.now()}`,
              priority,
              status: "ERROR",
              jsonPayload: {
                error: "Validation failed",
                validationError: error.message,
                originalParsed: JSON.parse(JSON.stringify(parsedObj)),
              },
              parsedAt: new Date(),
              createdBy,
            },
          });

      return {
        constraintId: constraint.id,
        status: "ERROR",
      };
    }

    // Re-throw unexpected errors
    throw error;
  }
}
