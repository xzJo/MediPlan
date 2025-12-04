// src/app/[locale]/scheduler/schedules/[id]/draft/DraftScheduleClient.tsx
"use client";

import React, { useEffect, useState, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useSchedule } from "@/hooks/useSchedule";
import {
  Assignment,
  ConstraintStatus,
  DynamicConstraint,
  ScheduleVersion,
} from "@/types/schedule";
import ConstraintCard from "./components/ConstraintCard";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import CalendarView from "./components/CalendarView";
import { toast } from "sonner";
import { Loader } from "@/components/Loader";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** Local helper types */
type ConstraintSavePayload = Partial<DynamicConstraint> & { text?: string };
type NlpRouteResponse = {
  constraintId?: string;
  status?: string;
  error?: string | null;
};
type ConstraintsQueryResult =
  | DynamicConstraint[]
  | { constraints: DynamicConstraint[] }
  | undefined
  | null;

type LeaveRequest = {
  id: string;
  staffId: string;
  kind: "FULL_DAY" | "PARTIAL";
  startDate: string;
  endDate: string | null;
  status: string;
};

type CalendarViewMode = "STAFF" | "SHIFT";

type DraftScheduleClientProps = {
  scheduleId: string;
  autoGenerateFlag?: string | null;
};

/** Client component */
export default function DraftScheduleClient({
  scheduleId,
  autoGenerateFlag,
}: DraftScheduleClientProps) {
  const router = useRouter();
  const hasTriggeredAutoBaselineRef = useRef(false);

  const { scheduleQuery, constraintsQuery, versionsQuery } =
    useSchedule(scheduleId);

  const constraintsLoading =
    constraintsQuery.isLoading || constraintsQuery.isFetching;

  /** Local UI state */
  const [constraints, setConstraints] = useState<DynamicConstraint[]>([]);
  const [originalConstraints, setOriginalConstraints] = useState<
    DynamicConstraint[]
  >([]);
  const [editingConstraints, setEditingConstraints] = useState<string[]>([]);
  const [selectedVersion, setSelectedVersion] =
    useState<ScheduleVersion | null>(null);
  const [isInterpreting, setIsInterpreting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  // Generate baseline UI state
  const [generating, setGenerating] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  console.log("job error");
  console.log(jobError);
  const pollRef = useRef<number | null>(null);

  // approved leaves for this hospital (for scheduler calendar)
  const [approvedLeaves, setApprovedLeaves] = useState<LeaveRequest[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [loadingLeaves, setLoadingLeaves] = useState(false);
  const [leavesError, setLeavesError] = useState<string | null>(null);

  // Calendar view mode (by staff / by shift)
  const [viewMode, setViewMode] = useState<CalendarViewMode>("SHIFT");

  // Local state for current assignments
  const [currentAssignments, setCurrentAssignments] = useState<Assignment[]>(
    []
  );

  /** Normalize constraintsQuery.data to always be an array */
  useEffect(() => {
    const data = constraintsQuery.data as unknown as ConstraintsQueryResult;
    let array: DynamicConstraint[] = [];

    if (!data) array = [];
    else if (Array.isArray(data)) array = data;
    else if (typeof data === "object" && "constraints" in data)
      array = Object.values(
        (data as { constraints: DynamicConstraint[] }).constraints ?? []
      );
    else array = [];

    setConstraints(array);
    setOriginalConstraints(array);
  }, [constraintsQuery.data]);

  /** Keep selectedVersion in sync */
  const versions = useMemo(
    () => (versionsQuery.data as ScheduleVersion[] | undefined) ?? [],
    [versionsQuery.data]
  );

  useEffect(() => {
    if (versions.length === 0) {
      setSelectedVersion(null);
      return;
    }

    setSelectedVersion((current) => {
      // keep current if it still exists
      if (current && versions.some((v) => v.id === current.id)) {
        return current;
      }

      // Prefer a version that actually has assignments
      const withAssignments =
        versions.find((v) => (v.assignments?.length ?? 0) > 0) ?? null;

      if (withAssignments) {
        return withAssignments;
      }

      // Fallback: pick the truly latest by createdAt
      const latest = pickLatestVersion(versions);
      return latest ?? versions[0];
    });
  }, [versions]);

  /** Fetch all APPROVED leave requests for this hospital (scheduler view) */
  useEffect(() => {
    if (!scheduleId) return;

    let cancelled = false;
    setLoadingLeaves(true);
    setLeavesError(null);

    const fetchLeaves = async () => {
      try {
        const res = await fetch(
          `/api/leave-requests?scope=hospital&status=APPROVED`
        );
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body?.error ?? `Failed to load leave requests`);
        }

        const json = (await res.json()) as {
          requests?: LeaveRequest[];
        };

        if (!cancelled) {
          setApprovedLeaves(json.requests ?? []);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("Failed to fetch approved leaves", err);
        if (!cancelled) {
          setLeavesError(msg);
        }
      } finally {
        if (!cancelled) {
          setLoadingLeaves(false);
        }
      }
    };

    void fetchLeaves();

    return () => {
      cancelled = true;
    };
  }, [scheduleId]);

  const scheduleData =
    (scheduleQuery.data as unknown as {
      startDate?: string;
      endDate?: string;
      status?: string;
      locked?: boolean;
      // optional: server can return staff list and templates
      staff?: { id: string; name?: string }[];
      shiftTemplates?: {
        id: string;
        code?: string;
        startMinute?: number;
        endMinute?: number;
      }[];
      assignments?: Assignment[];
      latestUnavailabilityUpdatedAt?: string;
    }) ?? {};

  const isVersionStaleDueToUnavailability = useMemo(() => {
    const latestUnavailabilityUpdatedAt =
      scheduleData.latestUnavailabilityUpdatedAt;
    const selectedVersionCreatedAt = selectedVersion?.createdAt;
    console.log("latest", latestUnavailabilityUpdatedAt);
    console.log("selected", selectedVersionCreatedAt);

    if (!latestUnavailabilityUpdatedAt || !selectedVersionCreatedAt) {
      console.log(
        "no latestUnavailabilityUpdatedAt or selectedVersionCreatedAt"
      );
      return false;
    }

    const latestDate = new Date(latestUnavailabilityUpdatedAt);
    const versionDate = new Date(selectedVersionCreatedAt);

    if (isNaN(latestDate.getTime()) || isNaN(versionDate.getTime())) {
      return false;
    }

    return latestDate > versionDate;
  }, [scheduleData.latestUnavailabilityUpdatedAt, selectedVersion?.createdAt]);

  // raw assignments from the API (may be undefined)
  const rawAssignments = useMemo<Assignment[]>(() => {
    const fromVersion = (selectedVersion?.assignments ?? []) as Assignment[];
    if (fromVersion.length > 0) {
      return fromVersion;
    }

    const fromSchedule = (scheduleData.assignments ?? []) as Assignment[];
    return fromSchedule;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedVersion?.id,
    selectedVersion?.assignments,
    scheduleData.assignments,
  ]);

  // Debug logs
  console.log("DraftPage debug - scheduleData:", scheduleData);
  console.log("DraftPage debug - rawAssignments:", rawAssignments);
  console.log("DraftPage debug - versions:", versions);
  console.log("DraftPage debug - selectedVersion:", selectedVersion);

  // Build maps for templates and staff names (if backend returned them)
  const templatesFromServer = useMemo(
    () => scheduleData.shiftTemplates ?? [],
    [scheduleData.shiftTemplates]
  );

  const templatesMap = useMemo(() => {
    const m = new Map<
      string,
      { code?: string; startMinute?: number; endMinute?: number }
    >();
    for (const t of templatesFromServer) {
      m.set(t.id, {
        code: t.code,
        startMinute: t.startMinute,
        endMinute: t.endMinute,
      });
    }
    return m;
  }, [templatesFromServer]);

  const staffMap = useMemo(() => {
    const m = new Map<string, string>();
    const staffArr = scheduleData.staff ?? [];
    for (const s of staffArr) {
      m.set(s.id, s.name ?? s.id);
    }
    return m;
  }, [scheduleData.staff]);

  // Normalize assignments for CalendarView
  const normalizedAssignments = useMemo(() => {
    const normalized = (rawAssignments ?? []).map((a) => {
      // normalize to 'YYYY-MM-DD' robustly
      const raw = a.date;
      const maybeDate = new Date(String(raw));
      let dateStr: string;
      if (!isNaN(maybeDate.getTime())) {
        dateStr = maybeDate.toISOString().split("T")[0];
      } else {
        dateStr = String(raw).split("T")[0].split(" ")[0];
      }

      // Use data from assignment if available (from selectedVersion), otherwise fall back to maps
      const templateCode =
        a.templateCode ?? templatesMap.get(a.templateId)?.code ?? null;
      const staffName = a.staffName ?? staffMap.get(a.staffId) ?? a.staffId;

      return {
        id: a.id,
        staffId: a.staffId,
        date: dateStr,
        templateId: a.templateId,
        templateCode,
        staffName,
        locked: !!a.locked,
      } as Assignment;
    });
    console.log("DraftPage debug - normalizedAssignments:", normalized);
    return normalized;
  }, [rawAssignments, templatesMap, staffMap]);

  // Initialize currentAssignments from normalizedAssignments
  useEffect(() => {
    setCurrentAssignments(normalizedAssignments);
  }, [normalizedAssignments]);

  // Helper function to normalize date to YYYY-MM-DD
  function isoDay(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  }

  // Precompute which staff is on leave for which date (staffId:YYYY-MM-DD)
  const leaveByStaffAndDate = useMemo(() => {
    const map = new Map<string, LeaveRequest[]>();
    for (const lr of approvedLeaves) {
      const start = new Date(lr.startDate);
      const end = lr.endDate ? new Date(lr.endDate) : new Date(lr.startDate);
      start.setHours(0, 0, 0, 0);
      end.setHours(0, 0, 0, 0);
      for (
        let d = new Date(start);
        d.getTime() <= end.getTime();
        d.setDate(d.getDate() + 1)
      ) {
        const key = `${lr.staffId}:${isoDay(d)}`;
        const existing = map.get(key) ?? [];
        existing.push(lr);
        map.set(key, existing);
      }
    }
    return map;
  }, [approvedLeaves]);

  // Computed values for button enable conditions
  const hasPendingConstraints = useMemo(
    () => constraints.some((c) => c.status === "PENDING"),
    [constraints]
  );
  const hasVerifiedConstraints = useMemo(
    () => constraints.some((c) => c.status === "VERIFIED"),
    [constraints]
  );
  const hasConstraintChanges = useMemo(() => {
    // Check for temp constraints (newly added)
    if (constraints.some((c) => c.id.startsWith("temp-"))) return true;

    // Check for editing state (unsaved edits)
    if (editingConstraints.length > 0) return true;

    // Check count difference (added or deleted constraints)
    if (constraints.length !== originalConstraints.length) return true;

    // Check for edited constraints by comparing with original
    for (const c of constraints) {
      const orig = originalConstraints.find((o) => o.id === c.id);
      if (!orig || JSON.stringify(c) !== JSON.stringify(orig)) return true;
    }

    return false;
  }, [constraints, originalConstraints, editingConstraints]);

  const hasCalendarChanges = useMemo(() => {
    if (!selectedVersion?.assignments) return currentAssignments.length > 0;
    if (currentAssignments.length !== selectedVersion.assignments.length)
      return true;
    // Sort and compare assignments
    const sortedCurrent = [...currentAssignments].sort((a, b) =>
      a.id.localeCompare(b.id)
    );
    const sortedVersion = [...selectedVersion.assignments].sort((a, b) =>
      a.id.localeCompare(b.id)
    );
    return sortedCurrent.some(
      (a, i) => JSON.stringify(a) !== JSON.stringify(sortedVersion[i])
    );
  }, [currentAssignments, selectedVersion]);

  const canPublish = selectedVersion && !selectedVersion.isPublished;

  /** Add new temporary constraint */
  function handleAddConstraint() {
    const temp: DynamicConstraint = {
      id: `temp-${Date.now()}`,
      scheduleId: scheduleId ?? "",
      constraintKey: "",
      priority: "SOFT",
      description: "",
      notes: null,
      scope: {
        hospitalId: null,
        departmentId: null,
        levelId: null,
        staffIds: null,
        shiftTemplateIds: null,
        dayOfWeek: null,
        startDate: null,
        endDate: null,
      },
      jsonPayload: null as unknown as Record<string, unknown> | null,
    } as unknown as DynamicConstraint;

    setConstraints((prev) => [temp, ...prev]);
    setEditingConstraints((prev) => [temp.id, ...prev]);
  }

  /** Save or create a constraint */
  async function handleSaveConstraint(
    id: string,
    updated: ConstraintSavePayload
  ) {
    // New temp constraint: call NLP endpoint
    if (id.startsWith("temp-") && updated.text?.trim()) {
      setIsInterpreting(true);

      // Optimistic update: mark interpreting
      setConstraints((prev) =>
        prev.map((c) =>
          c.id === id
            ? ({
                ...c,
                jsonPayload: {
                  ...((c.jsonPayload as Record<string, unknown>) ?? {}),
                  _status: "INTERPRETING",
                },
              } as DynamicConstraint)
            : c
        )
      );

      try {
        const res = await fetch(
          `/api/schedules/${scheduleId}/constraints/nlp`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: updated.text }),
          }
        );

        let payload: NlpRouteResponse = {};
        try {
          payload = (await res.json()) as NlpRouteResponse;
        } catch {}

        if (!res.ok) {
          setConstraints((prev) =>
            prev.map((c) =>
              c.id === id
                ? ({
                    ...c,
                    jsonPayload: {
                      ...((c.jsonPayload as Record<string, unknown>) ?? {}),
                      _status: "ERROR",
                      _error:
                        payload.error ??
                        `Failed to create constraint (HTTP ${res.status})`,
                    },
                  } as DynamicConstraint)
                : c
            )
          );
        } else {
          const newId = payload.constraintId ?? `db-${Date.now()}`;
          const returnedStatus = payload.status ?? "PENDING";

          setConstraints((prev) =>
            prev.map((c) =>
              c.id === id
                ? ({
                    ...c,
                    id: newId,
                    status: returnedStatus as ConstraintStatus,
                    updatedAt: new Date().toISOString(),
                  } as DynamicConstraint)
                : c
            )
          );
          setEditingConstraints((prev) => prev.filter((eid) => eid !== id));
        }

        // Refetch server constraints
        try {
          await constraintsQuery.refetch?.();
        } catch {}
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setConstraints((prev) =>
          prev.map((c) =>
            c.id === id
              ? ({
                  ...c,
                  jsonPayload: {
                    ...((c.jsonPayload as Record<string, unknown>) ?? {}),
                    _status: "ERROR",
                    _error: msg,
                  },
                } as DynamicConstraint)
              : c
          )
        );
      } finally {
        setIsInterpreting(false);
      }

      return;
    }

    // Existing constraint: merge changes
    setConstraints((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, ...(updated as Partial<DynamicConstraint>) } : c
      )
    );
    setEditingConstraints((prev) => prev.filter((eid) => eid !== id));
  }

  /** Delete constraint */
  function handleDeleteConstraint(id: string) {
    // 1. Optimistic UI removal
    setConstraints((prev) => prev.filter((c) => c.id !== id));
    setEditingConstraints((prev) => prev.filter((eid) => eid !== id));

    // 2. Actual backend deletion
    fetch(`/api/schedules/${scheduleId}/constraints/${id}`, {
      method: "DELETE",
    })
      .then(() => constraintsQuery.refetch?.()) // Refetch to confirm sync
      .catch(() => {});
  }

  function pickLatestVersion(
    list: ScheduleVersion[] | undefined | null
  ): ScheduleVersion | null {
    if (!list || list.length === 0) return null;
    return list.reduce((latest, v) =>
      new Date(v.createdAt) > new Date(latest.createdAt) ? v : latest
    );
  }

  /** Version selection */
  function handleVersionChange(value: string) {
    const v = versions.find((vv) => vv.id === value) ?? null;
    setSelectedVersion(v);
  }

  /** Internal function to generate baseline and wait for completion */
  async function generateBaselineAndWait(): Promise<void> {
    console.log("generate baseline and await");
    return new Promise(async (resolve, reject) => {
      setGenerating(true);
      setJobError(null);
      setJobId(null);

      try {
        const res = await fetch(
          `/api/schedules/${scheduleId}/generate-baseline`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scheduleId }),
          }
        );

        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          const errMsg =
            body?.error ?? `Failed to enqueue (HTTP ${res.status})`;

          setJobError(errMsg);
          setGenerating(false);
          reject(new Error(errMsg));
          return;
        }

        const returnedJobId = body.jobId ?? null;
        setJobId(returnedJobId);

        // Start polling job status
        const startTime = Date.now();
        const timeoutMs = 120_000; // 2 minutes
        const pollInterval = 2000; // 2s

        // capture current state to detect increases if needed (fallback)
        const initialAssignmentCount = (rawAssignments ?? []).length;
        const initialVersionCount = versions.length;

        // clear prior poll if any
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }

        pollRef.current = window.setInterval(async () => {
          try {
            // 1) If we have a job id, poll job status endpoint
            if (returnedJobId) {
              try {
                const jobRes = await fetch(`/api/jobs/${returnedJobId}`);
                if (jobRes.ok) {
                  const jobJson = await jobRes.json();
                  const status: string | undefined = jobJson?.status;

                  if (status === "SUCCESS") {
                    // Stop polling
                    if (pollRef.current) {
                      window.clearInterval(pollRef.current);
                      pollRef.current = null;
                    }
                    setGenerating(false);

                    // Refetch all main queries
                    // eslint-disable-next-line @typescript-eslint/no-unused-vars
                    const scheduleResult = await scheduleQuery.refetch?.();
                    const versionsResult = await versionsQuery.refetch?.();
                    await constraintsQuery.refetch?.();

                    // Make sure we switch to the new version (assuming latest is at index 0)
                    const freshVersions =
                      (versionsResult?.data as ScheduleVersion[] | undefined) ??
                      [];

                    const latest = pickLatestVersion(freshVersions);
                    if (latest) {
                      setSelectedVersion(latest);
                    }

                    resolve();
                    return;
                  }

                  if (status === "FAILED") {
                    if (pollRef.current) {
                      window.clearInterval(pollRef.current);
                      pollRef.current = null;
                    }
                    setGenerating(false);
                    const errMsg = jobJson?.error ?? "Job failed";
                    setJobError(errMsg);
                    reject(new Error(errMsg));
                    return;
                  }

                  // status is QUEUED or RUNNING -> continue polling
                } else {
                  // non-200 from job endpoint: ignore for now, continue to fallback check
                  console.warn(
                    "job status endpoint returned non-OK",
                    jobRes.status
                  );
                }
              } catch (jobPollErr) {
                // ignore transient job endpoint errors — fallback to assignments check below
                console.warn("job poll error", jobPollErr);
              }
            }

            // 2) Fallback: check assignments directly to catch cases where job result isn't yet parsed
            try {
              const aRes = await fetch(
                `/api/schedules/${scheduleId}/assignments`
              );
              console.log(
                "Polling debug - assignments fetch response:",
                aRes.status,
                aRes.ok
              );
              if (aRes.ok) {
                const aJson = await aRes.json();
                console.log("Polling debug - assignments JSON:", aJson);
                const latestAssignments = Array.isArray(aJson.assignments)
                  ? aJson.assignments
                  : [];
                console.log(
                  "Polling debug - latestAssignments count:",
                  latestAssignments.length,
                  "initial:",
                  initialAssignmentCount
                );
                if (latestAssignments.length > initialAssignmentCount) {
                  if (pollRef.current) {
                    window.clearInterval(pollRef.current);
                    pollRef.current = null;
                  }
                  setGenerating(false);
                  await scheduleQuery.refetch?.();
                  await versionsQuery.refetch?.();
                  await constraintsQuery.refetch?.();
                  resolve();
                  return;
                }
              }
            } catch (fallbackErr) {
              // ignore fallback errors
              console.warn("assignments fallback check failed", fallbackErr);
            }

            // 3) Additional fallback: detect new versions if assignments endpoint isn't available
            {
              const latestVersions =
                (versionsQuery.data as ScheduleVersion[] | undefined) ?? [];
              if (latestVersions.length > initialVersionCount) {
                if (pollRef.current) {
                  window.clearInterval(pollRef.current);
                  pollRef.current = null;
                }
                setGenerating(false);
                await scheduleQuery.refetch?.();
                await constraintsQuery.refetch?.();
                resolve();
                return;
              }
            }

            // 4) Timeout handling
            if (Date.now() - startTime > timeoutMs) {
              if (pollRef.current) {
                window.clearInterval(pollRef.current);
                pollRef.current = null;
              }
              setJobError(
                "Generate baseline timed out. It may still be running in background."
              );
              setGenerating(false);
              reject(
                new Error(
                  "Generate baseline timed out. It may still be running in background."
                )
              );
              return;
            }
          } catch (pollErr) {
            console.error("poll error", pollErr);
          }
        }, pollInterval);
      } catch (err) {
        setJobError(err instanceof Error ? err.message : String(err));
        setGenerating(false);
        reject(err);
      }
    });
  }

  /** Generate Baseline: call API and poll job status (/api/jobs/:jobId) */
  async function handleGenerateBaseline(): Promise<void> {
    if (!scheduleId) return;
    await generateBaselineAndWait();
  }

  // Auto-generate baseline when arriving from "create schedule" flow
  useEffect(() => {
    if (!scheduleId) return;
    if (hasTriggeredAutoBaselineRef.current) return;
    if (autoGenerateFlag !== "1") return;

    hasTriggeredAutoBaselineRef.current = true;
    void handleGenerateBaseline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduleId, autoGenerateFlag]);

  /** Verify Constraints: call API and poll for updates */
  async function handleVerifyConstraints() {
    if (!scheduleId) return;
    setIsVerifying(true);

    try {
      const res = await fetch(
        `/api/schedules/${scheduleId}/constraints/verify-batch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        }
      );

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const errMsg =
          body?.error ?? `Failed to start verification (HTTP ${res.status})`;
        toast.error(errMsg);
        setIsVerifying(false);
        return;
      }

      // Poll backend for constraint status updates
      const pollInterval = 2000; // 2s
      const timeoutMs = 120_000; // 2 minutes
      const startTime = Date.now();

      const poll = async () => {
        try {
          // Ask React Query to refetch from the server
          const result = await constraintsQuery.refetch?.();
          const data = result?.data as ConstraintsQueryResult;

          let latest: DynamicConstraint[] = [];

          if (!data) latest = [];
          else if (Array.isArray(data)) latest = data;
          else if (typeof data === "object" && "constraints" in data) {
            latest = Object.values(
              (data as { constraints: DynamicConstraint[] }).constraints ?? []
            );
          }

          // Check if there are still PENDING constraints
          const hasPending = latest.some((c) => c.status === "PENDING");

          if (!hasPending) {
            const verifiedCount = latest.filter(
              (c) => c.status === "VERIFIED"
            ).length;
            const notFeasibleCount = latest.filter(
              (c) => c.status === "ERROR"
            ).length;

            setIsVerifying(false);
            toast.success(
              `Verification completed: ${verifiedCount} verified, ${notFeasibleCount} not feasible.`
            );
            return;
          }

          // Timeout handling
          if (Date.now() - startTime >= timeoutMs) {
            setIsVerifying(false);
            toast.error(
              "Verification timed out. It may still be running in background."
            );
            return;
          }

          // Continue polling
          setTimeout(poll, pollInterval);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setIsVerifying(false);
          toast.error(`Verification polling failed: ${msg}`);
        }
      };

      // Kick off the polling loop
      setTimeout(poll, pollInterval);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Verification failed: ${msg}`);
      setIsVerifying(false);
    }
  }

  /** Internal function to apply constraints and wait for completion */
  async function applyConstraintsAndWait(): Promise<void> {
    console.log("apply constraints and wait");
    return new Promise(async (resolve, reject) => {
      const verifiedConstraints = constraints.filter(
        (c) => c.status === "VERIFIED"
      );

      if (verifiedConstraints.length === 0) {
        console.log(
          "applyConstraintsAndWait: no VERIFIED constraints, skipping apply step."
        );
        // make sure UI state is not stuck in 'applying'
        setIsApplying(false);
        resolve();
        return;
      }

      const constraintIds = verifiedConstraints.map((c) => c.id);

      setIsApplying(true);

      try {
        const res = await fetch(
          `/api/schedules/${scheduleId}/constraints/apply`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ constraintIds }),
          }
        );

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          const errMsg =
            body?.error ?? `Failed to start apply (HTTP ${res.status})`;
          setIsApplying(false);
          reject(new Error(errMsg));
          return;
        }

        // Start polling
        const pollInterval = 2000; // 2s
        const timeoutMs = 120_000; // 2 minutes
        const startTime = Date.now();

        // clear prior poll if any
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }

        pollRef.current = window.setInterval(async () => {
          try {
            // Refetch constraints and versions
            const result = await constraintsQuery.refetch?.();
            const versionsResult = await versionsQuery.refetch?.();

            const data =
              (result?.data as ConstraintsQueryResult) ??
              (constraintsQuery.data as ConstraintsQueryResult);

            let latest: DynamicConstraint[] = [];

            if (!data) latest = [];
            else if (Array.isArray(data)) latest = data;
            else if (typeof data === "object" && "constraints" in data) {
              latest = Object.values(
                (data as { constraints: DynamicConstraint[] }).constraints ?? []
              );
            }

            // Only look at the constraints we attempted to apply
            const relevant = latest.filter((c) => constraintIds.includes(c.id));

            const selectNewestVersion = () => {
              const freshVersions =
                (versionsResult?.data as ScheduleVersion[] | undefined) ?? [];
              const latest = pickLatestVersion(freshVersions);
              if (latest) {
                setSelectedVersion(latest);
              }
            };

            // If for some reason we can't find them anymore, just stop polling
            if (relevant.length === 0) {
              if (pollRef.current) {
                window.clearInterval(pollRef.current);
                pollRef.current = null;
              }
              setIsApplying(false);
              selectNewestVersion();
              resolve();
              return;
            }

            // Check if all those constraints have left VERIFIED status
            // (e.g. APPLIED or ERROR/whatever you decide)
            const allNoLongerVerified = relevant.every(
              (c) => c.status !== "VERIFIED"
            );

            if (allNoLongerVerified) {
              if (pollRef.current) {
                window.clearInterval(pollRef.current);
                pollRef.current = null;
              }
              setIsApplying(false);
              selectNewestVersion();
              resolve();
              return;
            }

            // Timeout handling
            if (Date.now() - startTime >= timeoutMs) {
              if (pollRef.current) {
                window.clearInterval(pollRef.current);
                pollRef.current = null;
              }
              setIsApplying(false);
              reject(
                new Error(
                  "Apply timed out. It may still be running in background."
                )
              );
              return;
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (pollRef.current) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            setIsApplying(false);
            reject(new Error(`Apply polling failed: ${msg}`));
          }
        }, pollInterval);
      } catch (err) {
        setIsApplying(false);
        reject(err);
      }
    });
  }

  /** Apply Constraints: call API and poll for updates */
  async function handleApplyConstraints() {
    if (!scheduleId) return;
    if (isApplying) return; // guard against double-clicks

    try {
      await applyConstraintsAndWait();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg);
    }
  }

  /** Publish Schedule: call API and update state */
  async function handlePublish() {
    if (!scheduleId) return;
    setIsPublishing(true);

    try {
      const res = await fetch(`/api/schedules/${scheduleId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const errMsg = body?.error ?? `Failed to publish (HTTP ${res.status})`;
        toast.error(errMsg);
      } else {
        toast.success("Schedule published successfully");
        router.refresh();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Publish error:", err);
      toast.error(`Publish failed: ${msg}`);
    } finally {
      setIsPublishing(false);
    }
  }

  // cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, []);

  const showConstraintsLoader = constraintsLoading && constraints.length === 0;

  const currentVersionLabel = selectedVersion
    ? `Version ${
        versions.length - versions.findIndex((v) => v.id === selectedVersion.id)
      }`
    : "";

  async function handleRegenerateWithNewUnavailability() {
    console.log("handle regenerate with new unavailability");
    if (!scheduleId) return;
    try {
      // 1. Generate a new baseline version
      await generateBaselineAndWait();

      // 2. After a successful baseline generation, re-apply constraints
      await applyConstraintsAndWait();

      // 3. Optionally, show a toast
      toast.success(
        "New version generated with updated unavailability and constraints applied."
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to regenerate schedule: ${msg}`);
    }
  }

  /** Handle assignment updates from drag and drop */
  function handleAssignmentUpdate(
    draggedId: string,
    targetDateIso: string,
    targetStaffId: string | null,
    targetTemplateId: string | null
  ) {
    const assignment = currentAssignments.find((a) => a.id === draggedId);
    if (!assignment) return;

    const finalStaffId =
      viewMode === "STAFF"
        ? targetStaffId ?? assignment.staffId
        : assignment.staffId;
    const finalTemplateId =
      viewMode === "SHIFT"
        ? targetTemplateId ?? assignment.templateId
        : assignment.templateId;

    const leaveKey = `${finalStaffId}:${targetDateIso}`;
    if (leaveByStaffAndDate.has(leaveKey)) {
      toast.error("Staff has approved leave on this day. Cannot assign shift.");
      return;
    }

    const updated = currentAssignments.map((a) =>
      a.id === draggedId
        ? {
            ...a,
            staffId: finalStaffId,
            templateId: finalTemplateId,
            date: targetDateIso,
          }
        : a
    );
    setCurrentAssignments(updated);
  }

  /** Save current assignments as a new version */
  async function handleSaveVersion() {
    if (!scheduleId) return;

    try {
      const res = await fetch(`/api/schedules/${scheduleId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignments: currentAssignments }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const errMsg =
          body?.error ?? `Failed to save version (HTTP ${res.status})`;
        toast.error(errMsg);
        return;
      }

      const newVersion = await res.json();
      console.log("Saved version:", newVersion);
      toast.success("Version saved successfully");

      // Refetch versions and select the new one
      const versionsResult = await versionsQuery.refetch?.();
      const freshVersions =
        (versionsResult?.data as ScheduleVersion[] | undefined) ?? [];
      const latest = pickLatestVersion(freshVersions);
      if (latest) {
        setSelectedVersion(latest);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Save failed: ${msg}`);
    }
  }

  return (
    <div className="w-full lg:max-w-xxl lg:mx-0">
      {/* Top Panel */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="text-sm font-medium">Version:</label>
          <Select
            value={selectedVersion?.id}
            onValueChange={handleVersionChange}
            disabled={versions.length === 0}
          >
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder="Select a version" />
            </SelectTrigger>
            <SelectContent>
              {versions.map((v, idx) => (
                // Label so latest (index 0) becomes the highest number: Version {versions.length - idx}
                <SelectItem key={v.id} value={v.id}>
                  {`Version ${versions.length - idx}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap gap-2 justify-end">
          <Button
            variant="outline"
            className="mr-0 md:mr-2"
            onClick={handleSaveVersion}
            disabled={!hasConstraintChanges && !hasCalendarChanges}
            size="sm"
          >
            Save Version
          </Button>
          <Button
            variant="outline"
            onClick={handlePublish}
            disabled={isPublishing || !canPublish}
            size="sm"
          >
            {scheduleData.status === "POSTED"
              ? "Republish"
              : isPublishing
              ? "Publishing..."
              : "Publish"}
          </Button>
        </div>
      </div>

      {isVersionStaleDueToUnavailability && (
        <div className="border border-amber-300 bg-amber-50 text-amber-900 rounded-md px-4 py-3 text-sm flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            There are new approved leaves that were not considered in{" "}
            <span className="font-semibold"> {currentVersionLabel}</span>.
            Regenerate the schedule to take them into account.
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleRegenerateWithNewUnavailability}
            disabled={generating || isApplying || isVerifying || isInterpreting}
          >
            {generating ? "Regenerating schedule..." : "Regenerate schedule"}
          </Button>
        </div>
      )}

      {/* Main Panels */}
      <div className="flex flex-col gap-6 xl:flex-row mt-4">
        {/* Left Panel: Constraints */}
        <div className="w-full xl:w-1/3 space-y-4 min-w-0">
          <h2 className="text-lg md:text-xl font-semibold flex items-center gap-2">
            <span>Constraints</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={handleAddConstraint}
              disabled={isInterpreting}
              size="sm"
            >
              Add Constraint
            </Button>
            <Button
              variant="outline"
              onClick={handleVerifyConstraints}
              disabled={isInterpreting || isVerifying || !hasPendingConstraints}
              size="sm"
            >
              {isVerifying ? "Verifying..." : "Verify"}
            </Button>
            <Button
              variant="outline"
              onClick={handleApplyConstraints}
              disabled={isInterpreting || isApplying || !hasVerifiedConstraints}
              size="sm"
            >
              {isApplying ? "Applying..." : "Apply"}
            </Button>
          </div>

          {/* Constraints list */}
          <div className="space-y-2">
            {showConstraintsLoader ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader />
              </div>
            ) : constraints.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                No constraints
              </div>
            ) : (
              constraints.map((c) => (
                <ConstraintCard
                  key={c.id}
                  constraint={c}
                  scheduleId={scheduleId}
                  editing={editingConstraints.includes(c.id)}
                  onSave={(payload) => void handleSaveConstraint(c.id, payload)}
                  onDelete={() => handleDeleteConstraint(c.id)}
                />
              ))
            )}
          </div>
        </div>

        {/* Right Panel: Assignments (CALENDAR) */}
        <div className="w-full xl:w-2/3 space-y-4 min-w-0">
          {jobError && (
            <div className="text-sm text-red-600 mt-2 break-words">
              {jobError}
            </div>
          )}

          <div className="flex justify-start">
            <Tabs
              value={viewMode}
              onValueChange={(val) => setViewMode(val as CalendarViewMode)}
            >
              <TabsList className="flex flex-wrap">
                <TabsTrigger value="SHIFT">By shift</TabsTrigger>
                <TabsTrigger value="STAFF">By staff</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="border rounded p-3 md:p-4 max-h-[420px] md:max-h-[600px] overflow-y-auto overflow-x-auto bg-card text-card-foreground shadow-sm">
            {/* Optional: small indicator if leave loading failed */}
            {leavesError && (
              <div className="mb-2 text-xs text-red-600">
                Failed to load approved leaves: {leavesError}
              </div>
            )}

            {/* Use CalendarView and pass normalized assignments + approved leaves */}
            <CalendarView
              scheduleId={scheduleId}
              assignments={currentAssignments}
              templates={templatesFromServer}
              locked={scheduleData.locked}
              approvedLeaves={approvedLeaves}
              scheduleStartDate={scheduleData.startDate}
              scheduleEndDate={scheduleData.endDate}
              viewMode={viewMode}
              onAssignmentUpdate={handleAssignmentUpdate}
            />
            {generating && (
              <div className="text-xs text-muted-foreground flex items-center gap-2 mt-2">
                <Loader />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
