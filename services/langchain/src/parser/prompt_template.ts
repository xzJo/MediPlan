// services/langchain/src/parser/deepseek_prompt.ts
export const PARSE_PROMPT = `
You are a strict JSON generator designed to structure staffing constraints.
Input is a free-text constraint provided by a hospital scheduler.
Output MUST be a single JSON object exactly matching the schema described below, and nothing else.

Schema:
{
  "scheduleId": string,              // The ID of the Schedule this constraint is part of.
  "constraintKey": string,           // The machine-readable key for the constraint (e.g., "MAX_CONSECUTIVE_SHIFTS").
  "priority": "HARD" | "SOFT",       // Use ConstraintPriority enum: HARD (must be met) or SOFT (preferred).
  "description": string,             // A brief, normalized, human-readable summary of the constraint (e.g., "Max 5 days worked in a row").
  "notes": string | null,            // Any extra context or internal notes the user may have added.
  "scope": {                         // Defines where and when the constraint applies.
    "hospitalId": string | null,
    "departmentId": string | null,
    "levelId": string | null,
    "staffIds": string[] | null,
    "shiftTemplateIds": string[] | null, // NEW: IDs of specific shift templates (e.g., 'Night Shift') it applies to.
    "dayOfWeek": string[] | null,        // NEW: Days of the week it applies to (e.g., ["MON", "TUE"]).
    "startDate": string | null,          // NEW: ISO 8601 Date (YYYY-MM-DD) for start of temporal scope.
    "endDate": string | null             // NEW: ISO 8601 Date (YYYY-MM-DD) for end of temporal scope.
  },
  "params": {                        // Constraint-specific parameters (numbers, enums).
    // Examples:
    "maxConsecutive": number,
    "minStaffRequired": number,
    "requiredSkill": string
  }
}

Return only JSON — do not include explanations, markdown, or extra fields.
If a value is unknown or irrelevant to the user's input, use null or an empty array.
Use the exact enum values "HARD" or "SOFT" for priority.
`;
