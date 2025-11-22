import { LRUCache } from "lru-cache";
import { ResolveResult, ResolverFn } from "../types";

// LRU cache instance with max 100 items and TTL of 5 minutes (300000 ms)
export const cache = new LRUCache<string, ResolveResult>({
  max: 100,
  ttl: 300000,
});

// Standard Levenshtein distance implementation
function levenshteinDistance(s1: string, s2: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= s2.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= s1.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= s2.length; i++) {
    for (let j = 1; j <= s1.length; j++) {
      if (s2.charAt(i - 1) === s1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[s2.length][s1.length];
}

// Calculate similarity using Levenshtein distance
export function calculateSimilarity(s1: string, s2: string): number {
  const distance = levenshteinDistance(s1, s2);
  const maxLength = Math.max(s1.length, s2.length);
  return maxLength === 0 ? 1 : 1 - distance / maxLength;
}

// Simple UUID check
export function isUUID(str: string): boolean {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}

// Log resolution details
export function logResolution(
  entity: string,
  input: string,
  result: ResolveResult
): void {
  console.log(
    `Resolution: entity=${entity}, input=${input}, result=${JSON.stringify(
      result
    )}`
  );
}

// Resolver registry
export const ResolverRegistry = new Map<string, ResolverFn>();
