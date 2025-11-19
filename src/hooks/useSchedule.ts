"use client";

import {
  useQuery,
  useQueryClient,
  UseQueryResult,
} from "@tanstack/react-query";
import { apiGet } from "@/lib/scheduleClient";
import type {
  Schedule,
  DynamicConstraint,
  ScheduleVersion,
  Job,
} from "@/types/schedule";
import { useMemo, useEffect } from "react";

type ConstraintsResult = DynamicConstraint[];
type VersionsResult = ScheduleVersion[];
type JobsResult = Job[];

export function useSchedule(scheduleId: string) {
  const qc = useQueryClient();

  const scheduleQuery: UseQueryResult<Schedule, Error> = useQuery({
    queryKey: ["schedule", scheduleId],
    queryFn: () =>
      apiGet<Schedule>(`/api/schedules/${scheduleId}`) as Promise<Schedule>,
    enabled: !!scheduleId,
    refetchOnWindowFocus: false,
  });

  const constraintsQuery: UseQueryResult<ConstraintsResult, Error> = useQuery({
    queryKey: ["schedule", scheduleId, "constraints"],
    queryFn: () =>
      apiGet<ConstraintsResult>(
        `/api/schedules/${scheduleId}/constraints`
      ) as Promise<ConstraintsResult>,
    enabled: !!scheduleId,
    refetchOnWindowFocus: false,
  });

  const versionsQuery: UseQueryResult<VersionsResult, Error> = useQuery({
    queryKey: ["schedule", scheduleId, "versions"],
    queryFn: () =>
      apiGet<VersionsResult>(
        `/api/schedules/${scheduleId}/versions`
      ) as Promise<VersionsResult>,
    enabled: !!scheduleId,
    refetchOnWindowFocus: false,
  });

  const jobsQuery: UseQueryResult<JobsResult, Error> = useQuery({
    queryKey: ["schedule", scheduleId, "jobs"],
    queryFn: () =>
      apiGet<JobsResult>(
        `/api/schedules/${scheduleId}/jobs`
      ) as Promise<JobsResult>,
    enabled: !!scheduleId,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      return data.some((j) => j.status === "QUEUED" || j.status === "RUNNING")
        ? 2000
        : false;
    },
    refetchOnWindowFocus: false,
  });

  // Debug logs
  console.log("useSchedule debug - scheduleId:", scheduleId);
  console.log("useSchedule debug - scheduleQuery.data:", scheduleQuery.data);
  console.log(
    "useSchedule debug - constraintsQuery.data:",
    constraintsQuery.data
  );
  console.log("useSchedule debug - versionsQuery.data:", versionsQuery.data);
  console.log("useSchedule debug - jobsQuery.data:", jobsQuery.data);

  const latestVersion = useMemo<ScheduleVersion | null>(() => {
    const vs = versionsQuery.data;
    if (!vs || vs.length === 0) return null;
    return vs[0];
  }, [versionsQuery.data]);

  useEffect(() => {
    const jobs = jobsQuery.data;
    if (!jobs) return;
    const hasFinished = jobs.some(
      (j) => j.status === "SUCCESS" || j.status === "FAILED"
    );
    if (hasFinished) {
      qc.invalidateQueries({ queryKey: ["schedule", scheduleId, "versions"] });
      qc.invalidateQueries({
        queryKey: ["schedule", scheduleId, "constraints"],
      });
      qc.invalidateQueries({ queryKey: ["schedule", scheduleId] });
      qc.invalidateQueries({ queryKey: ["schedule", scheduleId, "jobs"] });
    }
  }, [jobsQuery.data, qc, scheduleId]);

  return {
    scheduleQuery,
    constraintsQuery,
    versionsQuery,
    jobsQuery,
    latestVersion,
  };
}
