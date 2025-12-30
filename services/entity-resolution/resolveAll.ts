// services/entity-resolution/resolveAll.ts
import { resolveStaff } from "./resolvers/staff";
import { resolveDepartment } from "./resolvers/department";
import { resolveLevel } from "./resolvers/level";
import { resolveShiftTemplate } from "./resolvers/shiftTemplate";

/**
 * Types
 */
type UUID = string;

type ResolveOptions = {
  hospitalId: string; // required for our resolvers
  departmentId?: string;
};

type ResolvedId = { id: UUID };

export type ParsedScope = {
  hospitalId?: UUID | null;
  departmentId?: UUID | null;
  departmentName?: string | null;
  shiftCodes?: string[] | null;
  shiftTemplateIds?: UUID[] | null;
  humanNames?: string[] | null;
  staffIds?: UUID[] | null;
  levelNames?: string[] | null;
  levelIds?: UUID[] | null;
  [key: string]: unknown;
};

export type ParsedInput = {
  scope: ParsedScope;
  constraintKey?: string | null;
  params?: Record<string, unknown>;
  [key: string]: unknown;
};

/**
 * Structured resolution error thrown when a specific value can't be resolved.
 */
export class ResolutionError extends Error {
  public payload: {
    type: "resolution_error";
    field: string;
    input: string;
    reason: "ambiguous" | "not_found" | "invalid_format" | "missing_context";
    candidates?: Array<{ id: UUID; label: string; score?: number }>;
    message: string;
  };

  constructor(payload: ResolutionError["payload"]) {
    super(payload.message);
    this.payload = payload;
    Object.setPrototypeOf(this, ResolutionError.prototype);
  }
}

/**
 * Helper — ensure hospitalId exists and narrow types for resolver calls.
 */
function ensureHospitalId(scope: ParsedScope): string {
  const maybe = scope.hospitalId;
  if (!maybe || typeof maybe !== "string") {
    throw new ResolutionError({
      type: "resolution_error",
      field: "scope.hospitalId",
      input: String(maybe),
      reason: "missing_context",
      message: "Missing required hospitalId in scope for entity resolution.",
    });
  }
  return maybe;
}

/**
 * Main exported function
 */
export async function resolveAll(input: ParsedInput): Promise<ParsedInput> {
  if (!input || typeof input !== "object") {
    throw new TypeError("resolveAll: expected an input object");
  }

  const { scope } = input;
  if (!scope || typeof scope !== "object") {
    throw new TypeError("resolveAll: expected input.scope to be an object");
  }

  const hospitalId = ensureHospitalId(scope);

  // 1) Resolve departmentName -> departmentId
  if (typeof scope.departmentName === "string" && !scope.departmentId) {
    try {
      const departmentResult: ResolvedId = await resolveDepartment(
        scope.departmentName,
        { hospitalId }
      );
      scope.departmentId = departmentResult.id;
    } catch (error: unknown) {
      console.error("resolveDepartment error:", error);
      throw new ResolutionError({
        type: "resolution_error",
        field: "scope.departmentName",
        input: scope.departmentName,
        reason: "not_found",
        message: `Could not resolve department "${scope.departmentName}"`,
      });
    }
  }

  // 2) Resolve shiftCodes -> shiftTemplateIds
  if (
    Array.isArray(scope.shiftCodes) &&
    (!Array.isArray(scope.shiftTemplateIds) ||
      scope.shiftTemplateIds.length === 0)
  ) {
    const departmentId =
      typeof scope.departmentId === "string"
        ? (scope.departmentId as string)
        : undefined;
    if (!departmentId) {
      // shiftTemplate resolution requires departmentId — fail fast and tell the client
      throw new ResolutionError({
        type: "resolution_error",
        field: "scope.departmentId",
        input: String(scope.departmentId),
        reason: "missing_context",
        message:
          "departmentId is required to resolve shiftTemplates. Provide scope.departmentId or scope.departmentName.",
      });
    }

    const opts: ResolveOptions = { hospitalId, departmentId };
    const safeCodes = scope.shiftCodes.filter(
      (c): c is string => typeof c === "string"
    );
    const promises = safeCodes.map(async (code) => {
      try {
        const result: ResolvedId = await resolveShiftTemplate(code, opts);
        return result.id;
      } catch (error: unknown) {
        console.error("resolveShiftTemplate error for code", code, error);
        throw new ResolutionError({
          type: "resolution_error",
          field: `scope.shiftCodes`,
          input: code,
          reason: "not_found",
          message: `Could not resolve shift code "${code}"`,
        });
      }
    });
    scope.shiftTemplateIds = await Promise.all(promises);
  }

  // 3) Resolve humanNames -> staffIds
  if (
    Array.isArray(scope.humanNames) &&
    (!Array.isArray(scope.staffIds) || scope.staffIds.length === 0)
  ) {
    const opts: ResolveOptions = { hospitalId };
    const safeNames = scope.humanNames.filter(
      (n): n is string => typeof n === "string"
    );
    const promises = safeNames.map(async (name, idx) => {
      try {
        const result: ResolvedId = await resolveStaff(name, opts);
        return result.id;
      } catch (error: unknown) {
        console.error("resolveStaff error for name", name, error);
        if (error instanceof ResolutionError) throw error;
        throw new ResolutionError({
          type: "resolution_error",
          field: `scope.humanNames[${idx}]`,
          input: name,
          reason: "not_found",
          message: `Could not resolve staff name "${name}"`,
        });
      }
    });
    scope.staffIds = await Promise.all(promises);
  }

  // 4) Resolve levelNames -> levelIds
  if (
    Array.isArray(scope.levelNames) &&
    (!Array.isArray(scope.levelIds) || scope.levelIds.length === 0)
  ) {
    const opts: ResolveOptions = { hospitalId };
    const safeLevels = scope.levelNames.filter(
      (n): n is string => typeof n === "string"
    );
    const promises = safeLevels.map(async (name, idx) => {
      try {
        const result: ResolvedId = await resolveLevel(name, opts);
        return result.id;
      } catch (error: unknown) {
        console.error("resolveLevel error for name", name, error);
        throw new ResolutionError({
          type: "resolution_error",
          field: `scope.levelNames[${idx}]`,
          input: name,
          reason: "not_found",
          message: `Could not resolve level "${name}"`,
        });
      }
    });
    scope.levelIds = await Promise.all(promises);
  }

  // Clean up original fields (optional — keep for audit if you prefer)
  delete scope.humanNames;
  delete scope.departmentName;
  delete scope.levelNames;
  delete scope.shiftCodes;

  // 5) Special handling for AVOID_STAFF_PAIR and REQUIRE_STAFF_PAIR
  const { constraintKey } = input;
  if (
    typeof constraintKey === "string" &&
    (constraintKey === "AVOID_STAFF_PAIR" ||
      constraintKey === "REQUIRE_STAFF_PAIR") &&
    input.params?.staffPairs &&
    Array.isArray(input.params.staffPairs)
  ) {
    const pairs = input.params.staffPairs as string[][];
    const resolvedPairs = await Promise.all(
      pairs.map(async (pair, pairIdx) => {
        if (!Array.isArray(pair) || pair.length !== 2) {
          throw new ResolutionError({
            type: "resolution_error",
            field: `params.staffPairs[${pairIdx}]`,
            input: JSON.stringify(pair),
            reason: "invalid_format",
            message: `Each staff pair must be an array of exactly 2 names`,
          });
        }
        const resolvedPair = await Promise.all(
          pair.map(async (name, nameIdx) => {
            try {
              const result: ResolvedId = await resolveStaff(name, {
                hospitalId,
              });
              return result.id;
            } catch (error: unknown) {
              console.error("resolveStaff error for name", name, error);
              if (error instanceof ResolutionError) throw error;
              throw new ResolutionError({
                type: "resolution_error",
                field: `params.staffPairs[${pairIdx}][${nameIdx}]`,
                input: name,
                reason: "not_found",
                message: `Could not resolve staff name "${name}"`,
              });
            }
          })
        );
        return resolvedPair;
      })
    );
    input.params.staffPairs = resolvedPairs;
  }

  return input;
}
