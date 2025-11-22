import {
  ResolverFn,
  ResolutionErrorPayload,
  mockPrisma,
  Department,
} from "../types";
import { cache, isUUID, calculateSimilarity, logResolution } from "./index";

export const resolveDepartment: ResolverFn = async (
  input: string,
  scope: { hospitalId: string; departmentId?: string }
): Promise<{ id: string; label: string; score?: number }> => {
  const cacheKey = `department:${input}:${scope.hospitalId}`;

  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // Stage 1: If input is a valid UUID, verify existence
  if (isUUID(input)) {
    const department = await mockPrisma.department.findUnique({
      where: { id: input },
    });
    if (department && department.hospitalId === scope.hospitalId) {
      const result = { id: department.id, label: department.name };
      cache.set(cacheKey, result);
      logResolution("department", input, result);
      return result;
    }
  }

  // Stage 2: Exact match
  const allDepartments = await mockPrisma.department.findMany();
  const exactMatches = allDepartments.filter(
    (d) => d.hospitalId === scope.hospitalId && d.name === input
  );
  if (exactMatches.length === 1) {
    const department = exactMatches[0];
    const result = { id: department.id, label: department.name };
    cache.set(cacheKey, result);
    logResolution("department", input, result);
    return result;
  }

  // Stage 3: Insensitive match
  const insensitiveMatches = allDepartments.filter(
    (d) =>
      d.hospitalId === scope.hospitalId &&
      d.name.toLowerCase() === input.toLowerCase()
  );
  if (insensitiveMatches.length === 1) {
    const department = insensitiveMatches[0];
    const result = { id: department.id, label: department.name };
    cache.set(cacheKey, result);
    logResolution("department", input, result);
    return result;
  }

  // Stage 4: Fuzzy match
  const hospitalDepartments = allDepartments.filter(
    (d) => d.hospitalId === scope.hospitalId
  );

  let bestMatch: { department: Department; score: number } | null = null;
  const candidates: Array<{ id: string; label: string; score: number }> = [];

  for (const department of hospitalDepartments) {
    const score = calculateSimilarity(input, department.name);
    if (score > 0.7) {
      candidates.push({
        id: department.id,
        label: department.name,
        score,
      });
      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { department, score };
      } else if (score === bestMatch.score) {
        // Ambiguous: multiple with same highest score
        throw {
          type: "resolution_error",
          field: "department",
          input,
          reason: "ambiguous",
          candidates,
          message: `Multiple department matches with same score ${score}`,
        } as ResolutionErrorPayload;
      }
    }
  }

  if (bestMatch) {
    const result = {
      id: bestMatch.department.id,
      label: bestMatch.department.name,
      score: bestMatch.score,
    };
    cache.set(cacheKey, result);
    logResolution("department", input, result);
    return result;
  }

  // Not found
  throw {
    type: "resolution_error",
    field: "department",
    input,
    reason: "not_found",
    message: "No department found matching the input",
  } as ResolutionErrorPayload;
};
