// services/entity-resolution/resolvers/staff.ts
import { prisma } from "@/lib/prisma";
import {
  ResolverFn,
  ResolveResult,
  ResolutionErrorPayload,
  Staff,
} from "../types";
import { cache, isUUID, calculateSimilarity, logResolution } from "./index";

export const resolveStaff: ResolverFn = async (
  input: string,
  scope: { hospitalId: string; departmentId?: string }
): Promise<ResolveResult> => {
  const cacheKey = `staff:${input}:${scope.hospitalId}:${
    scope.departmentId ?? "none"
  }`;

  const cached = cache.get(cacheKey) as ResolveResult | undefined;
  if (cached) return cached;

  const { hospitalId, departmentId } = scope;

  // Helper to build a base where-clause scoped by hospital/department
  const baseScopeWhere: { hospitalId: string; departmentId?: string } = {
    hospitalId,
    ...(departmentId ? { departmentId } : {}),
  };

  // ---------- Stage 1: input is a UUID ----------
  if (isUUID(input)) {
    const staff = await prisma.staff.findUnique({ where: { id: input } });
    if (staff && staff.hospitalId === hospitalId) {
      // Optional: also ensure department matches if provided in scope
      if (!departmentId || staff.departmentId === departmentId) {
        const result: ResolveResult = {
          id: staff.id,
          label: staff.name || staff.email,
        };
        cache.set(cacheKey, result);
        logResolution("staff", input, result);
        return result;
      }
    }
  }

  // ---------- Stage 2: Exact match ----------
  const exactMatches = await prisma.staff.findMany({
    where: {
      ...baseScopeWhere,
      OR: [{ name: input }, { email: input }, { staffId: input }],
    },
  });

  if (exactMatches.length === 1) {
    const staff = exactMatches[0];
    const result: ResolveResult = {
      id: staff.id,
      label: staff.name || staff.email,
    };
    cache.set(cacheKey, result);
    logResolution("staff", input, result);
    return result;
  }

  // ---------- Stage 3: Case-insensitive exact match ----------
  const insensitiveMatches = await prisma.staff.findMany({
    where: {
      ...baseScopeWhere,
      OR: [
        { name: { equals: input, mode: "insensitive" } },
        { email: { equals: input, mode: "insensitive" } },
        { staffId: { equals: input, mode: "insensitive" } },
      ],
    },
  });

  if (insensitiveMatches.length === 1) {
    const staff = insensitiveMatches[0];
    const result: ResolveResult = {
      id: staff.id,
      label: staff.name || staff.email,
    };
    cache.set(cacheKey, result);
    logResolution("staff", input, result);
    return result;
  }

  // ---------- Stage 4: Fuzzy match over all staff in scope ----------
  const allStaff: Staff[] = await prisma.staff.findMany({
    where: baseScopeWhere,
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
      const candidate = {
        id: staff.id,
        label: staff.name || staff.email,
        score: maxScore,
      };
      candidates.push(candidate);

      if (!bestMatch || maxScore > bestMatch.score) {
        bestMatch = { staff, score: maxScore };
      } else if (maxScore === bestMatch.score) {
        // Ambiguous: multiple with same highest score
        const error: ResolutionErrorPayload = {
          type: "resolution_error",
          field: "staff",
          input,
          reason: "ambiguous",
          candidates,
          message: `Multiple staff matches with same score ${maxScore}`,
        };
        throw error;
      }
    }
  }

  if (bestMatch) {
    const result: ResolveResult = {
      id: bestMatch.staff.id,
      label: bestMatch.staff.name || bestMatch.staff.email,
      score: bestMatch.score,
    };
    cache.set(cacheKey, result);
    logResolution("staff", input, result);
    return result;
  }

  // ---------- Not found ----------
  const error: ResolutionErrorPayload = {
    type: "resolution_error",
    field: "staff",
    input,
    reason: "not_found",
    message: "No staff found matching the input",
  };
  throw error;
};
