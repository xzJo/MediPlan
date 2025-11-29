// services/entity-resolution/resolvers/shiftTemplate.ts
import { prisma } from "@/lib/prisma";
import { ResolverFn, ResolutionErrorPayload, ShiftTemplate } from "../types";
import { cache, isUUID, calculateSimilarity, logResolution } from "./index";

export const resolveShiftTemplate: ResolverFn = async (
  input: string,
  scope: { hospitalId: string; departmentId?: string }
): Promise<{ id: string; label: string; score?: number }> => {
  const { hospitalId, departmentId } = scope;

  if (!departmentId) {
    const error: ResolutionErrorPayload = {
      type: "resolution_error",
      field: "shiftTemplate",
      input,
      reason: "not_found",
      message: "departmentId is required for shiftTemplate resolution",
    };
    throw error;
  }

  const cacheKey = `shiftTemplate:${input}:${hospitalId}:${departmentId}`;
  const cached = cache.get(cacheKey) as
    | { id: string; label: string; score?: number }
    | undefined;
  if (cached) return cached;

  // ---------- Stage 1: input is a UUID ----------
  if (isUUID(input)) {
    const shiftTemplate = await prisma.shiftTemplate.findUnique({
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

  // ---------- Stage 2: Exact match ----------
  const exactMatches: ShiftTemplate[] = await prisma.shiftTemplate.findMany({
    where: {
      hospitalId,
      departmentId,
      code: input,
    },
  });

  if (exactMatches.length === 1) {
    const shiftTemplate = exactMatches[0];
    const result = { id: shiftTemplate.id, label: shiftTemplate.code };
    cache.set(cacheKey, result);
    logResolution("shiftTemplate", input, result);
    return result;
  }

  // ---------- Stage 3: Case-insensitive exact match ----------
  const insensitiveMatches: ShiftTemplate[] =
    await prisma.shiftTemplate.findMany({
      where: {
        hospitalId,
        departmentId,
        code: {
          equals: input,
          mode: "insensitive",
        },
      },
    });

  if (insensitiveMatches.length === 1) {
    const shiftTemplate = insensitiveMatches[0];
    const result = { id: shiftTemplate.id, label: shiftTemplate.code };
    cache.set(cacheKey, result);
    logResolution("shiftTemplate", input, result);
    return result;
  }

  // ---------- Stage 4: Fuzzy match over all shift templates in dept ----------
  const hospitalShiftTemplates: ShiftTemplate[] =
    await prisma.shiftTemplate.findMany({
      where: { hospitalId, departmentId },
    });

  let bestMatch: { shiftTemplate: ShiftTemplate; score: number } | null = null;
  const candidates: Array<{ id: string; label: string; score: number }> = [];

  for (const shiftTemplate of hospitalShiftTemplates) {
    const score = calculateSimilarity(input, shiftTemplate.code);

    if (score > 0.7) {
      const candidate = {
        id: shiftTemplate.id,
        label: shiftTemplate.code,
        score,
      };
      candidates.push(candidate);

      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { shiftTemplate, score };
      } else if (score === bestMatch.score) {
        const error: ResolutionErrorPayload = {
          type: "resolution_error",
          field: "shiftTemplate",
          input,
          reason: "ambiguous",
          candidates,
          message: `Multiple shiftTemplate matches with same score ${score}`,
        };
        throw error;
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

  // ---------- Not found ----------
  const error: ResolutionErrorPayload = {
    type: "resolution_error",
    field: "shiftTemplate",
    input,
    reason: "not_found",
    message: "No shiftTemplate found matching the input",
  };
  throw error;
};
