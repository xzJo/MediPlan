import {
  ResolverFn,
  ResolutionErrorPayload,
  mockPrisma,
  Staff,
} from "../types";
import { cache, isUUID, calculateSimilarity, logResolution } from "./index";

export const resolveStaff: ResolverFn = async (
  input: string,
  scope: { hospitalId: string; departmentId?: string }
): Promise<{ id: string; label: string; score?: number }> => {
  const cacheKey = `${"staff"}:${input}:${scope.hospitalId}`;

  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // Stage 1: If input is a valid UUID, verify existence
  if (isUUID(input)) {
    const staff = await mockPrisma.staff.findUnique({ where: { id: input } });
    if (staff && staff.hospitalId === scope.hospitalId) {
      const result = { id: staff.id, label: staff.name || "" };
      cache.set(cacheKey, result);
      logResolution("staff", input, result);
      return result;
    }
  }

  // Stage 2: Exact match
  const exactMatches = await mockPrisma.staff.findMany({
    where: {
      hospitalId: scope.hospitalId,
      OR: [{ name: input }, { email: input }, { staffId: input }],
    },
  });
  if (exactMatches.length === 1) {
    const staff = exactMatches[0];
    const result = { id: staff.id, label: staff.name || "" };
    cache.set(cacheKey, result);
    logResolution("staff", input, result);
    return result;
  }

  // Stage 3: Insensitive match
  const insensitiveMatches = await mockPrisma.staff.findMany({
    where: {
      hospitalId: scope.hospitalId,
      OR: [
        { name: { mode: "insensitive", equals: input } },
        { email: { mode: "insensitive", equals: input } },
        { staffId: { mode: "insensitive", equals: input } },
      ],
    },
  });
  if (insensitiveMatches.length === 1) {
    const staff = insensitiveMatches[0];
    const result = { id: staff.id, label: staff.name || "" };
    cache.set(cacheKey, result);
    logResolution("staff", input, result);
    return result;
  }

  // Stage 4: Fuzzy match
  const allStaff = await mockPrisma.staff.findMany({
    where: { hospitalId: scope.hospitalId },
  });

  let bestMatch: { staff: Staff; score: number } | null = null;
  const candidates: Array<{ id: string; label: string; score: number }> = [];

  for (const staff of allStaff) {
    const scores = [
      staff.name ? calculateSimilarity(input, staff.name) : 0,
      calculateSimilarity(input, staff.email),
      staff.staffId ? calculateSimilarity(input, staff.staffId) : 0,
    ];
    const maxScore = Math.max(...scores);
    if (maxScore > 0.7) {
      candidates.push({
        id: staff.id,
        label: staff.name || "",
        score: maxScore,
      });
      if (!bestMatch || maxScore > bestMatch.score) {
        bestMatch = { staff, score: maxScore };
      } else if (maxScore === bestMatch.score) {
        // Ambiguous: multiple with same highest score
        throw {
          type: "resolution_error",
          field: "staff",
          input,
          reason: "ambiguous",
          candidates,
          message: `Multiple staff matches with same score ${maxScore}`,
        } as ResolutionErrorPayload;
      }
    }
  }

  if (bestMatch) {
    const result = {
      id: bestMatch.staff.id,
      label: bestMatch.staff.name || "",
      score: bestMatch.score,
    };
    cache.set(cacheKey, result);
    logResolution("staff", input, result);
    return result;
  }

  // Not found
  throw {
    type: "resolution_error",
    field: "staff",
    input,
    reason: "not_found",
    message: "No staff found matching the input",
  } as ResolutionErrorPayload;
};
