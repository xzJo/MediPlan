import { useState, useEffect } from "react";

// Types based on Prisma schema and API responses
export type ScheduleStatus =
  | "queued"
  | "solving"
  | "solved"
  | "infeasible"
  | "error";

export interface ScheduleRun {
  id: string;
  hospitalId: string;
  departmentId: string;
  status: ScheduleStatus;
  startDate: string;
  endDate: string;
  params: Record<string, unknown>;
  objective?: number;
  summary?: Record<string, unknown>;
  createdAt: string;
  solvedAt?: string;
  department: {
    name: string;
  };
  hospital?: {
    name: string;
  };
}

export interface Assignment {
  id: string;
  staffId: string;
  staffName: string;
  staffEmail: string;
  date: string;
  templateId: string;
  templateCode: string;
  departmentId: string;
  locked: boolean;
}

// Request/Response types
export interface CreateScheduleRunRequest {
  hospitalId: string;
  departmentId: string;
  startDate: string;
  endDate: string;
  params?: Record<string, unknown>;
}

export interface CreateScheduleRunResponse {
  runId: string;
}

export interface GetScheduleRunsResponse {
  runs: ScheduleRun[];
}

export interface GetScheduleRunResponse {
  run: ScheduleRun;
  assignments: Assignment[];
}

export interface ApiError {
  error: string;
}

// Typed fetchers
export async function createScheduleRun(
  request: CreateScheduleRunRequest
): Promise<CreateScheduleRunResponse | ApiError> {
  try {
    const response = await fetch("/api/schedule/runs", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
    });

    const data = await response.json();

    if (!response.ok) {
      return { error: data.error || "Failed to create schedule run" };
    }

    return data;
  } catch (error) {
    console.error("createScheduleRun error:", error);
    return { error: "Network error" };
  }
}

export async function getScheduleRuns(
  departmentId: string,
  limit: number = 10
): Promise<GetScheduleRunsResponse | ApiError> {
  try {
    const params = new URLSearchParams({
      departmentId,
      limit: limit.toString(),
    });

    const response = await fetch(`/api/schedule/runs?${params}`, {
      method: "GET",
    });

    const data = await response.json();

    if (!response.ok) {
      return { error: data.error || "Failed to fetch schedule runs" };
    }

    return data;
  } catch (error) {
    console.error("getScheduleRuns error:", error);
    return { error: "Network error" };
  }
}

export async function getScheduleRun(
  runId: string
): Promise<GetScheduleRunResponse | ApiError> {
  try {
    const response = await fetch(`/api/schedule/runs/${runId}`, {
      method: "GET",
    });

    const data = await response.json();

    if (!response.ok) {
      return { error: data.error || "Failed to fetch schedule run" };
    }

    return data;
  } catch (error) {
    console.error("getScheduleRun error:", error);
    return { error: "Network error" };
  }
}

// Hook for polling schedule run status
export function useScheduleRun(runId: string | null) {
  const [data, setData] = useState<GetScheduleRunResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!runId) {
      setData(null);
      setLoading(false);
      setError(null);
      return;
    }

    // eslint-disable-next-line prefer-const
    let intervalId: NodeJS.Timeout;
    let isMounted = true;

    const fetchRun = async () => {
      setLoading(true);
      setError(null);

      const result = await getScheduleRun(runId);

      if (!isMounted) return;

      if ("error" in result) {
        setError(result.error);
        setData(null);
      } else {
        setData(result);
        setError(null);

        // Stop polling if status is not 'solving'
        if (result.run.status !== "solving") {
          clearInterval(intervalId);
        }
      }

      setLoading(false);
    };

    // Initial fetch
    fetchRun();

    // Start polling every 2 seconds
    intervalId = setInterval(fetchRun, 2000);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [runId]);

  return { data, loading, error };
}
