import {
  ResolverFn,
  ResolutionErrorPayload,
  mockPrisma,
  ShiftTemplate,
} from "../types";
import { cache, isUUID, calculateSimilarity, logResolution } from "./index";

export const resolveShiftTemplate: ResolverFn = async (
  input: string,
  scope: { hospitalId: string; departmentId?: string }
): Promise<{ id: string; label: string; score?: number }> => {
  if (!scope.departmentId) {
    throw {
      type: "resolution_error",
      field: "shiftTemplate",
      input,
      reason: "not_found",
      message: "departmentId is required for shiftTemplate resolution",
    } as ResolutionErrorPayload;
  }

  const { hospitalId, departmentId } = scope;
  const cacheKey = `shiftTemplate:${input}:${hospitalId}:${departmentId}`;

  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // Stage 1: If input is a valid UUID, verify existence
  if (isUUID(input)) {
    const shiftTemplate = await mockPrisma.shiftTemplate.findUnique({
      where: { id: input },
    });
    if (
      shiftTemplate &&
      shiftTemplate.hospitalId === hospitalId &&
      shiftTemplate.departmentId === departmentId
    ) {
      const result = { id: shiftTemplate.id, label: shiftTemplate.code };
      cache.set(cacheKey, result);
      logResolution("shiftTemplate", input, result);
      return result;
    }
  }

  // Stage 2: Exact match
  const allShiftTemplates = await mockPrisma.shiftTemplate.findMany();
  const exactMatches = allShiftTemplates.filter(
    (st) =>
      st.hospitalId === hospitalId &&
      st.departmentId === departmentId &&
      st.code === input
  );
  if (exactMatches.length === 1) {
    const shiftTemplate = exactMatches[0];
    const result = { id: shiftTemplate.id, label: shiftTemplate.code };
    cache.set(cacheKey, result);
    logResolution("shiftTemplate", input, result);
    return result;
  }

  // Stage 3: Insensitive match
  const insensitiveMatches = allShiftTemplates.filter(
    (st) =>
      st.hospitalId === hospitalId &&
      st.departmentId === departmentId &&
      st.code.toLowerCase() === input.toLowerCase()
  );
  if (insensitiveMatches.length === 1) {
    const shiftTemplate = insensitiveMatches[0];
    const result = { id: shiftTemplate.id, label: shiftTemplate.code };
    cache.set(cacheKey, result);
    logResolution("shiftTemplate", input, result);
    return result;
  }

  // Stage 4: Fuzzy match
  const hospitalShiftTemplates = allShiftTemplates.filter(
    (st) => st.hospitalId === hospitalId && st.departmentId === departmentId
  );

  let bestMatch: { shiftTemplate: ShiftTemplate; score: number } | null = null;
  const candidates: Array<{ id: string; label: string; score: number }> = [];

  for (const shiftTemplate of hospitalShiftTemplates) {
    const score = calculateSimilarity(input, shiftTemplate.code);
    if (score > 0.7) {
      candidates.push({
        id: shiftTemplate.id,
        label: shiftTemplate.code,
        score,
      });
      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { shiftTemplate, score };
      } else if (score === bestMatch.score) {
        // Ambiguous: multiple with same highest score
        throw {
          type: "resolution_error",
          field: "shiftTemplate",
          input,
          reason: "ambiguous",
          candidates,
          message: `Multiple shiftTemplate matches with same score ${score}`,
        } as ResolutionErrorPayload;
      }
    }
  }

  if (bestMatch) {
    const result = {
      id: bestMatch.shiftTemplate.id,
      label: bestMatch.shiftTemplate.code,
      score: bestMatch.score,
    };
    cache.set(cacheKey, result);
    logResolution("shiftTemplate", input, result);
    return result;
  }

  // Not found
  throw {
    type: "resolution_error",
    field: "shiftTemplate",
    input,
    reason: "not_found",
    message: "No shiftTemplate found matching the input",
  } as ResolutionErrorPayload;
};
