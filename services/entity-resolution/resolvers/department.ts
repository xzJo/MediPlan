// services/entity-resolution/resolvers/department.ts
import { prisma } from "@/lib/prisma";
import { ResolverFn, ResolutionErrorPayload, Department } from "../types";
import { cache, isUUID, calculateSimilarity, logResolution } from "./index";

export const resolveDepartment: ResolverFn = async (
  input: string,
  scope: { hospitalId: string; departmentId?: string }
): Promise<{ id: string; label: string; score?: number }> => {
  const cacheKey = `department:${input}:${scope.hospitalId}`;

  const cached = cache.get(cacheKey) as
    | { id: string; label: string; score?: number }
    | undefined;
  if (cached) return cached;

  const { hospitalId } = scope;

  // ---------- Stage 1: input is a UUID ----------
  if (isUUID(input)) {
    const department = await prisma.department.findUnique({
      where: { id: input },
    });

    if (department && department.hospitalId === hospitalId) {
      const result = { id: department.id, label: department.name };
      cache.set(cacheKey, result);
      logResolution("department", input, result);
      return result;
    }
  }

  // ---------- Stage 2: Exact match ----------
  const exactMatches: Department[] = await prisma.department.findMany({
    where: {
      hospitalId,
      name: input,
    },
  });

  if (exactMatches.length === 1) {
    const department = exactMatches[0];
    const result = { id: department.id, label: department.name };
    cache.set(cacheKey, result);
    logResolution("department", input, result);
    return result;
  }

  // ---------- Stage 3: Case-insensitive exact match ----------
  const insensitiveMatches: Department[] = await prisma.department.findMany({
    where: {
      hospitalId,
      name: {
        equals: input,
        mode: "insensitive",
      },
    },
  });

  if (insensitiveMatches.length === 1) {
    const department = insensitiveMatches[0];
    const result = { id: department.id, label: department.name };
    cache.set(cacheKey, result);
    logResolution("department", input, result);
    return result;
  }

  // ---------- Stage 4: Fuzzy match over all departments in hospital ----------
  const hospitalDepartments: Department[] = await prisma.department.findMany({
    where: { hospitalId },
  });

  let bestMatch: { department: Department; score: number } | null = null;
  const candidates: Array<{ id: string; label: string; score: number }> = [];

  for (const department of hospitalDepartments) {
    const name = department.name ?? "";
    const score = calculateSimilarity(input, name);

    if (score > 0.7) {
      const candidate = {
        id: department.id,
        label: name,
        score,
      };
      candidates.push(candidate);

      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { department, score };
      } else if (score === bestMatch.score) {
        const error: ResolutionErrorPayload = {
          type: "resolution_error",
          field: "department",
          input,
          reason: "ambiguous",
          candidates,
          message: `Multiple department matches with same score ${score}`,
        };
        throw error;
      }
    }
  }

  if (bestMatch) {
    const result = {
      id: bestMatch.department.id,
      label: bestMatch.department.name ?? "",
      score: bestMatch.score,
    };
    cache.set(cacheKey, result);
    logResolution("department", input, result);
    return result;
  }

  // ---------- Not found ----------
  const error: ResolutionErrorPayload = {
    type: "resolution_error",
    field: "department",
    input,
    reason: "not_found",
    message: "No department found matching the input",
  };
  throw error;
};
