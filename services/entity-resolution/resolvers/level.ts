import {
  ResolverFn,
  ResolutionErrorPayload,
  mockPrisma,
  Level,
} from "../types";
import { cache, isUUID, calculateSimilarity, logResolution } from "./index";

export const resolveLevel: ResolverFn = async (
  input: string,
  scope: { hospitalId: string; departmentId?: string }
): Promise<{ id: string; label: string; score?: number }> => {
  const cacheKey = `level:${input}:${scope.hospitalId}`;

  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // Stage 1: If input is a valid UUID, verify existence
  if (isUUID(input)) {
    const levels = await mockPrisma.level.findMany();
    const level = levels.find(
      (l) => l.id === input && l.hospitalId === scope.hospitalId
    );
    if (level) {
      const result = { id: level.id, label: level.name };
      cache.set(cacheKey, result);
      logResolution("level", input, result);
      return result;
    }
  }

  // Stage 2: Exact match
  const allLevels = await mockPrisma.level.findMany();
  const exactMatches = allLevels.filter(
    (l) => l.hospitalId === scope.hospitalId && l.name === input
  );
  if (exactMatches.length === 1) {
    const level = exactMatches[0];
    const result = { id: level.id, label: level.name };
    cache.set(cacheKey, result);
    logResolution("level", input, result);
    return result;
  }

  // Stage 3: Insensitive match
  const insensitiveMatches = allLevels.filter(
    (l) =>
      l.hospitalId === scope.hospitalId &&
      l.name.toLowerCase() === input.toLowerCase()
  );
  if (insensitiveMatches.length === 1) {
    const level = insensitiveMatches[0];
    const result = { id: level.id, label: level.name };
    cache.set(cacheKey, result);
    logResolution("level", input, result);
    return result;
  }

  // Stage 4: Fuzzy match
  const hospitalLevels = allLevels.filter(
    (l) => l.hospitalId === scope.hospitalId
  );

  let bestMatch: { level: Level; score: number } | null = null;
  const candidates: Array<{ id: string; label: string; score: number }> = [];

  for (const level of hospitalLevels) {
    const score = calculateSimilarity(input, level.name);
    if (score > 0.7) {
      candidates.push({
        id: level.id,
        label: level.name,
        score,
      });
      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { level, score };
      } else if (score === bestMatch.score) {
        // Ambiguous: multiple with same highest score
        throw {
          type: "resolution_error",
          field: "level",
          input,
          reason: "ambiguous",
          candidates,
          message: `Multiple level matches with same score ${score}`,
        } as ResolutionErrorPayload;
      }
    }
  }

  if (bestMatch) {
    const result = {
      id: bestMatch.level.id,
      label: bestMatch.level.name,
      score: bestMatch.score,
    };
    cache.set(cacheKey, result);
    logResolution("level", input, result);
    return result;
  }

  // Not found
  throw {
    type: "resolution_error",
    field: "level",
    input,
    reason: "not_found",
    message: "No level found matching the input",
  } as ResolutionErrorPayload;
};
