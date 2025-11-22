// services/entity-resolution/resolvers/level.ts
import { prisma } from "@/lib/prisma";
import { ResolverFn, ResolutionErrorPayload, Level } from "../types";
import { cache, isUUID, calculateSimilarity, logResolution } from "./index";

export const resolveLevel: ResolverFn = async (
  input: string,
  scope: { hospitalId: string; departmentId?: string }
): Promise<{ id: string; label: string; score?: number }> => {
  const cacheKey = `level:${input}:${scope.hospitalId}`;

  const cached = cache.get(cacheKey) as
    | { id: string; label: string; score?: number }
    | undefined;
  if (cached) return cached;

  const { hospitalId } = scope;

  // ---------- Stage 1: input is a UUID ----------
  if (isUUID(input)) {
    const level = await prisma.level.findUnique({ where: { id: input } });
    if (level && level.hospitalId === hospitalId) {
      const result = { id: level.id, label: level.name };
      cache.set(cacheKey, result);
      logResolution("level", input, result);
      return result;
    }
  }

  // ---------- Stage 2: Exact match ----------
  const exactMatches: Level[] = await prisma.level.findMany({
    where: {
      hospitalId,
      name: input,
    },
  });

  if (exactMatches.length === 1) {
    const level = exactMatches[0];
    const result = { id: level.id, label: level.name };
    cache.set(cacheKey, result);
    logResolution("level", input, result);
    return result;
  }

  // ---------- Stage 3: Case-insensitive exact match ----------
  const insensitiveMatches: Level[] = await prisma.level.findMany({
    where: {
      hospitalId,
      name: {
        equals: input,
        mode: "insensitive",
      },
    },
  });

  if (insensitiveMatches.length === 1) {
    const level = insensitiveMatches[0];
    const result = { id: level.id, label: level.name };
    cache.set(cacheKey, result);
    logResolution("level", input, result);
    return result;
  }

  // ---------- Stage 4: Fuzzy match over all levels in hospital ----------
  const hospitalLevels: Level[] = await prisma.level.findMany({
    where: { hospitalId },
  });

  let bestMatch: { level: Level; score: number } | null = null;
  const candidates: Array<{ id: string; label: string; score: number }> = [];

  for (const level of hospitalLevels) {
    // If Level.name might be nullable in your Prisma schema, guard it:
    const name = level.name ?? "";
    const score = calculateSimilarity(input, name);

    if (score > 0.7) {
      const candidate = {
        id: level.id,
        label: name,
        score,
      };
      candidates.push(candidate);

      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { level, score };
      } else if (score === bestMatch.score) {
        // Ambiguous: multiple with same highest score
        const error: ResolutionErrorPayload = {
          type: "resolution_error",
          field: "level",
          input,
          reason: "ambiguous",
          candidates,
          message: `Multiple level matches with same score ${score}`,
        };
        throw error;
      }
    }
  }

  if (bestMatch) {
    const result = {
      id: bestMatch.level.id,
      label: bestMatch.level.name ?? "",
      score: bestMatch.score,
    };
    cache.set(cacheKey, result);
    logResolution("level", input, result);
    return result;
  }

  // ---------- Not found ----------
  const error: ResolutionErrorPayload = {
    type: "resolution_error",
    field: "level",
    input,
    reason: "not_found",
    message: "No level found matching the input",
  };
  throw error;
};
