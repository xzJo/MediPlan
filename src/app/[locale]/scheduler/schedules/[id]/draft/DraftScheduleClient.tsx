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
import { supabase } from "@/lib/supabaseClient";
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
import { useTranslations } from "next-intl";
import { HelpCircle, Copy } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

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

type ShiftDemand = {
  templateId: string;
  date: string;
  required: number;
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

  const t = useTranslations("DraftSchedule");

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
  const pollRef = useRef<number | null>(null);

  // approved leaves for this hospital (for scheduler calendar)
  const [approvedLeaves, setApprovedLeaves] = useState<LeaveRequest[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [loadingLeaves, setLoadingLeaves] = useState(false);
  const [leavesError, setLeavesError] = useState<string | null>(null);

  // Calendar view mode (by staff / by shift)
  const [viewMode, setViewMode] = useState<CalendarViewMode>("SHIFT");

  const [shiftDemands, setShiftDemands] = useState<ShiftDemand[]>([]);

  // Local state for current assignments
  const [currentAssignments, setCurrentAssignments] = useState<Assignment[]>(
    []
  );

  // User role state
  const [userRole, setUserRole] = useState<string | null>(null);

  // Active state
  const [activeAction, setActiveAction] = useState<
    "ADD_CONSTRAINT" | "VERIFY" | "APPLY" | "SAVE_VERSION" | "PUBLISH" | null
  >(null);

  // Regeneration step state
  const [regenerationStep, setRegenerationStep] = useState<
    "generating" | "verifying" | "applying" | null
  >(null);

  // Detect changes
  const hasChangesDetected = scheduleQuery.data?.hasChangesDetected ?? false;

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

    setConstraints((prev) => {
      const tempConstraints = prev.filter((c) => c.id.startsWith("temp-"));
      return [...tempConstraints, ...array];
    });

    setOriginalConstraints(array);
  }, [constraintsQuery.data]);

  /** Keep selectedVersion in sync */
  const versions = useMemo(
    () => (versionsQuery.data as ScheduleVersion[] | undefined) ?? [],
    [versionsQuery.data]
  );

  const getVersionNumber = (versionId: string): number => {
    const index = versions.findIndex((v) => v.id === versionId);
    if (index === -1) return versions.length;
    return versions.length - index;
  };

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

  /** Fetch user role */
  useEffect(() => {
    const checkRole = async () => {
      const { data: session } = await supabase.auth.getSession();
      const user = session?.session?.user;

      if (!user) {
        router.replace("/login");
        return;
      }

      const res = await fetch("/api/get-user-role", {
        method: "POST",
        body: JSON.stringify({ userId: user.id }),
        headers: { "Content-Type": "application/json" },
      });

      const data = await res.json();

      setUserRole(data.role ?? null);
    };

    checkRole();
  }, [router]);

  interface FullScheduleResponse {
    schedule: {
      id: string;
      hospitalId: string;
      departmentId: string;
      startDate: string;
      endDate: string;
      status: string;
      locked: boolean;
      staff?: { id: string; name?: string }[];
      shiftTemplates?: {
        id: string;
        code?: string;
        startMinute?: number;
        endMinute?: number;
      }[];
      assignments?: Assignment[];
    };
    versions: ScheduleVersion[];
    constraints: DynamicConstraint[];
    latestChanges: {
      staff: string | null;
      leave: string | null;
      demand: string | null;
    };
  }

  const rawData = scheduleQuery.data as unknown as FullScheduleResponse;
  const scheduleData = rawData?.schedule ?? {};
  const scheduleStartDate = scheduleData.startDate;
  const scheduleEndDate = scheduleData.endDate;
  const scheduleDepartmentId = scheduleData.departmentId;

  useEffect(() => {
    // Only fetch if we have the necessary scope info
    if (!scheduleDepartmentId || !scheduleStartDate || !scheduleEndDate) return;

    let cancelled = false;

    const fetchDemands = async () => {
      if (!scheduleDepartmentId || !scheduleStartDate || !scheduleEndDate)
        return;

      try {
        const formattedStart = scheduleStartDate.includes("T")
          ? scheduleStartDate.split("T")[0]
          : scheduleStartDate;
        const formattedEnd = scheduleEndDate.includes("T")
          ? scheduleEndDate.split("T")[0]
          : scheduleEndDate;

        const params = new URLSearchParams({
          departmentId: scheduleDepartmentId,
          dateFrom: formattedStart,
          dateTo: formattedEnd,
        });

        const res = await fetch(`/api/shift-demands?${params.toString()}`);

        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data.demands) {
            setShiftDemands(data.demands);
          }
        } else {
          // Optional: Log API errors
          console.error("Fetch demands failed", res.status);
        }
      } catch (error) {
        console.error("Failed to fetch shift demands", error);
      }
    };

    fetchDemands();

    return () => {
      cancelled = true;
    };
  }, [scheduleDepartmentId, scheduleStartDate, scheduleEndDate]);

  // const isVersionStaleDueToUnavailability = useMemo(() => {
  //   const latestUnavailabilityUpdatedAt =
  //     scheduleData.latestUnavailabilityUpdatedAt;
  //   const selectedVersionCreatedAt = selectedVersion?.createdAt;

  //   if (!latestUnavailabilityUpdatedAt || !selectedVersionCreatedAt) {
  //     return false;
  //   }

  //   const latestDate = new Date(latestUnavailabilityUpdatedAt);
  //   const versionDate = new Date(selectedVersionCreatedAt);

  //   if (isNaN(latestDate.getTime()) || isNaN(versionDate.getTime())) {
  //     return false;
  //   }

  //   return latestDate > versionDate;
  // }, [scheduleData.latestUnavailabilityUpdatedAt, selectedVersion?.createdAt]);

  // const isVersionStaleDueToStaff = useMemo(() => {
  //   const latestStaffUpdatedAt = scheduleData.latestStaffUpdatedAt;
  //   const selectedVersionCreatedAt = selectedVersion?.createdAt;
  //   if (!latestStaffUpdatedAt || !selectedVersionCreatedAt) {
  //     return false;
  //   }
  //   const latestDate = new Date(latestStaffUpdatedAt);
  //   const versionDate = new Date(selectedVersionCreatedAt);
  //   if (isNaN(latestDate.getTime()) || isNaN(versionDate.getTime())) {
  //     return false;
  //   }
  //   return latestDate > versionDate;
  // }, [scheduleData.latestStaffUpdatedAt, selectedVersion?.createdAt]);

  // const isVersionStaleDueToShiftTemplates = useMemo(() => {
  //   const latestShiftTemplateUpdatedAt =
  //     scheduleData.latestShiftTemplateUpdatedAt;
  //   const selectedVersionCreatedAt = selectedVersion?.createdAt;
  //   if (!latestShiftTemplateUpdatedAt || !selectedVersionCreatedAt) {
  //     return false;
  //   }
  //   const latestDate = new Date(latestShiftTemplateUpdatedAt);
  //   const versionDate = new Date(selectedVersionCreatedAt);
  //   if (isNaN(latestDate.getTime()) || isNaN(versionDate.getTime())) {
  //     return false;
  //   }
  //   return latestDate > versionDate;
  // }, [scheduleData.latestShiftTemplateUpdatedAt, selectedVersion?.createdAt]);

  // const isVersionStaleDueToShiftDemands = useMemo(() => {
  //   const latestShiftDemandUpdatedAt = scheduleData.latestShiftDemandUpdatedAt;
  //   const selectedVersionCreatedAt = selectedVersion?.createdAt;

  //   if (!latestShiftDemandUpdatedAt || !selectedVersionCreatedAt) {
  //     return false;
  //   }
  //   const latestDate = new Date(latestShiftDemandUpdatedAt);
  //   const versionDate = new Date(selectedVersionCreatedAt);
  //   if (isNaN(latestDate.getTime()) || isNaN(versionDate.getTime())) {
  //     return false;
  //   }
  //   const result = latestDate > versionDate;
  //   return result;
  // }, [scheduleData.latestShiftDemandUpdatedAt, selectedVersion?.createdAt]);

  // const isVersionStale = useMemo(() => {
  //   const result =
  //     isVersionStaleDueToUnavailability ||
  //     isVersionStaleDueToStaff ||
  //     isVersionStaleDueToShiftTemplates ||
  //     isVersionStaleDueToShiftDemands;
  //   console.log(
  //     "[DraftScheduleClient staleness] isVersionStale result:",
  //     result
  //   );
  //   return result;
  // }, [
  //   isVersionStaleDueToUnavailability,
  //   isVersionStaleDueToStaff,
  //   isVersionStaleDueToShiftTemplates,
  //   isVersionStaleDueToShiftDemands,
  // ]);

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
    for (const tTemplate of templatesFromServer) {
      m.set(tTemplate.id, {
        code: tTemplate.code,
        startMinute: tTemplate.startMinute,
        endMinute: tTemplate.endMinute,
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
    () =>
      constraints.some((c) => c.status === "PENDING" || c.status === "ERROR"),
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
    if (activeAction) return; // prevent multiple clicks
    setActiveAction("ADD_CONSTRAINT");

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
    setActiveAction(null);
  }

  /** Save or create a constraint */
  async function handleSaveConstraint(
    id: string,
    updated: ConstraintSavePayload
  ) {
    const isNew = !originalConstraints.find((o) => o.id === id);
    const optimisticStatus: ConstraintStatus = isNew
      ? "INTERPRETING"
      : "UPDATING";

    // If text is provided, use NLP route
    if (updated.text?.trim()) {
      setIsInterpreting(true);

      setConstraints((prev) =>
        prev.map((c) =>
          c.id === id
            ? ({
                ...c,
                ...updated,
                status: optimisticStatus,
                updatedAt: new Date().toISOString(),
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
            body: JSON.stringify({
              text: updated.text,
              priority: updated.priority,
              constraintId: isNew ? undefined : id,
            }),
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
                    status: "ERROR" as ConstraintStatus,
                    jsonPayload: {
                      ...((c.jsonPayload as Record<string, unknown> | null) ??
                        {}),
                      _status: "ERROR",
                      _error:
                        payload.error ??
                        t("errors.createConstraintHttp", {
                          status: res.status,
                        }),
                    },
                  } as DynamicConstraint)
                : c
            )
          );
          toast.error(
            payload.error ??
              t("errors.createConstraintHttp", { status: res.status })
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

          setOriginalConstraints((prev) => {
            const withoutOld = prev.filter((c) => c.id !== id);
            const savedConstraint = constraints.find((c) => c.id === id);
            if (savedConstraint) {
              return [
                ...withoutOld,
                {
                  ...savedConstraint,
                  id: newId,
                  status: returnedStatus as ConstraintStatus,
                  updatedAt: new Date().toISOString(),
                },
              ];
            }
            return prev;
          });

          toast.success(
            isNew
              ? t("messages.constraintCreated")
              : t("messages.constraintUpdated")
          );
        }

        constraintsQuery.refetch?.().catch(() => {});
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setConstraints((prev) =>
          prev.map((c) =>
            c.id === id
              ? ({
                  ...c,
                  status: "ERROR" as ConstraintStatus,
                  jsonPayload: {
                    ...((c.jsonPayload as Record<string, unknown>) ?? {}),
                    _status: "ERROR",
                    _error: msg,
                  },
                } as DynamicConstraint)
              : c
          )
        );
        toast.error(t("errors.saveConstraintFailed", { message: msg }));
      } finally {
        setIsInterpreting(false);
      }

      return;
    }

    // No text: use direct API
    try {
      if (isNew) {
        // OPTIMISTIC UPDATE for new constraint
        setConstraints((prev) =>
          prev.map((c) =>
            c.id === id
              ? ({
                  ...c,
                  ...updated,
                  status: "PENDING" as ConstraintStatus,
                  updatedAt: new Date().toISOString(),
                } as DynamicConstraint)
              : c
          )
        );

        // Create via direct API
        const res = await fetch(`/api/schedules/${scheduleId}/constraints`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            priority: updated.priority,
            description: updated.description,
            notes: updated.notes,
            scope: updated.scope,
          }),
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          const errMsg =
            body?.error ?? `Failed to create constraint (${res.status})`;

          // Revert on error
          setConstraints((prev) =>
            prev.map((c) =>
              c.id === id
                ? ({
                    ...c,
                    status: "ERROR" as ConstraintStatus,
                    jsonPayload: {
                      _status: "ERROR",
                      _error: errMsg,
                    },
                  } as DynamicConstraint)
                : c
            )
          );
          toast.error(errMsg);
          return;
        }

        const created = await res.json();

        // Update with server response
        setConstraints((prev) =>
          prev.map((c) =>
            c.id === id
              ? ({
                  ...c,
                  ...created,
                  updatedAt: new Date().toISOString(),
                } as DynamicConstraint)
              : c
          )
        );

        // Update originalConstraints
        setOriginalConstraints((prev) => [...prev, created]);

        toast.success(t("messages.constraintCreated"));
      } else {
        // OPTIMISTIC UPDATE for existing constraint
        setConstraints((prev) =>
          prev.map((c) =>
            c.id === id
              ? ({
                  ...c,
                  ...updated,
                  updatedAt: new Date().toISOString(),
                } as DynamicConstraint)
              : c
          )
        );

        // Update via direct API
        const res = await fetch(
          `/api/schedules/${scheduleId}/constraints/${id}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              priority: updated.priority,
              description: updated.description,
              notes: updated.notes,
              scope: updated.scope,
            }),
          }
        );

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          const errMsg =
            body?.error ?? `Failed to update constraint (${res.status})`;

          const original = originalConstraints.find((c) => c.id === id);
          if (original) {
            setConstraints((prev) =>
              prev.map((c) => (c.id === id ? original : c))
            );
          }
          toast.error(errMsg);
          return;
        }

        const updatedConstraint = await res.json();

        // Confirm with server response
        setConstraints((prev) =>
          prev.map((c) =>
            c.id === id
              ? ({
                  ...c,
                  ...updatedConstraint,
                  updatedAt: new Date().toISOString(),
                } as DynamicConstraint)
              : c
          )
        );

        // Update originalConstraints
        setOriginalConstraints((prev) =>
          prev.map((c) => (c.id === id ? updatedConstraint : c))
        );

        toast.success(t("messages.constraintUpdated"));
      }

      // Remove from editing state
      setEditingConstraints((prev) => prev.filter((eid) => eid !== id));

      // Background refetch to ensure sync (non-blocking)
      constraintsQuery.refetch?.().catch(() => {
        // Silent fail - we already have optimistic updates
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);

      // Revert to original on error
      const original = originalConstraints.find((c) => c.id === id);
      if (original) {
        setConstraints((prev) => prev.map((c) => (c.id === id ? original : c)));
      } else {
        // For new constraints, mark as error
        setConstraints((prev) =>
          prev.map((c) =>
            c.id === id
              ? ({
                  ...c,
                  status: "ERROR" as ConstraintStatus,
                  jsonPayload: {
                    _status: "ERROR",
                    _error: msg,
                  },
                } as DynamicConstraint)
              : c
          )
        );
      }

      toast.error(t("errors.saveConstraintFailed", { message: msg }));
    }
  }

  /** Delete constraint */
  async function handleDeleteConstraint(id: string) {
    // Store the constraint before deleting (for potential rollback)
    const deletedConstraint = constraints.find((c) => c.id === id);

    setConstraints((prev) => prev.filter((c) => c.id !== id));
    setEditingConstraints((prev) => prev.filter((eid) => eid !== id));

    try {
      const res = await fetch(
        `/api/schedules/${scheduleId}/constraints/${id}`,
        {
          method: "DELETE",
        }
      );

      if (!res.ok) {
        // Rollback on error
        if (deletedConstraint) {
          setConstraints((prev) => [deletedConstraint, ...prev]);
          toast.error(t("errors.deleteConstraintFailed"));
        }
        return;
      }

      // Success: update originalConstraints
      setOriginalConstraints((prev) => prev.filter((c) => c.id !== id));
      toast.success(t("messages.constraintDeleted"));

      // Background refetch to ensure sync (non-blocking)
      constraintsQuery.refetch?.().catch(() => {
        // Silent fail - we already have optimistic updates
      });
    } catch (err) {
      // Rollback on error
      if (deletedConstraint) {
        setConstraints((prev) => [deletedConstraint, ...prev]);
        toast.error(t("errors.deleteConstraintFailed"));
      }
    }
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
            body?.error ??
            t("errors.generateBaselineHttp", { status: res.status });

          setJobError(errMsg);
          setGenerating(false);
          reject(new Error(errMsg));
          return;
        }

        const returnedJobId = body.jobId ?? null;
        setJobId(returnedJobId);

        // Start polling job status
        const startTime = Date.now();
        const timeoutMs = 90_000; // 2 minutes
        const pollInterval = 2000; // 2s

        // capture current state to detect increases if needed (fallback)
        const initialAssignmentCount = (rawAssignments ?? []).length;
        const initialVersionCount = versions.length;

        // clear prior poll if any
        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }

        const poll = async () => {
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
                      window.clearTimeout(pollRef.current);
                      pollRef.current = null;
                    }
                    setGenerating(false);

                    // Refetch all main queries
                    // eslint-disable-next-line @typescript-eslint/no-unused-vars
                    const scheduleResult = await scheduleQuery.refetch?.();
                    const versionsResult = await versionsQuery.refetch?.();
                    await constraintsQuery.refetch?.();

                    // Make sure we switch to the new version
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
                      window.clearTimeout(pollRef.current);
                      pollRef.current = null;
                    }
                    setGenerating(false);
                    const errMsg: string =
                      jobJson?.error ?? t("errors.generateBaselineJobFailed");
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

            // 2) Fallback: check assignments directly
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
                    window.clearTimeout(pollRef.current);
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
              console.warn("assignments fallback check failed", fallbackErr);
            }

            // 3) Additional fallback: detect new versions
            {
              const latestVersions =
                (versionsQuery.data as ScheduleVersion[] | undefined) ?? [];
              if (latestVersions.length > initialVersionCount) {
                if (pollRef.current) {
                  window.clearTimeout(pollRef.current);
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
                window.clearTimeout(pollRef.current);
                pollRef.current = null;
              }
              const timeoutMsg = t("errors.generateBaselineTimeout");
              setJobError(timeoutMsg);
              setGenerating(false);
              reject(new Error(timeoutMsg));
              return;
            }
            pollRef.current = window.setTimeout(poll, pollInterval);
          } catch (pollErr) {
            console.error("poll error", pollErr);
          }
        };
        pollRef.current = window.setTimeout(poll, pollInterval);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setJobError(msg);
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
    if (activeAction) return;
    setActiveAction("VERIFY");
    if (!scheduleId) return;
    setIsVerifying(true);

    try {
      const res = await fetch(
        `/api/schedules/${scheduleId}/constraints/verify-batch`,
        { method: "POST", headers: { "Content-Type": "application/json" } }
      );

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        toast.error(
          body?.error ?? t("errors.verifyStartHttp", { status: res.status })
        );
        setIsVerifying(false);
        setActiveAction(null);
        return;
      }

      const body = await res.json().catch(() => ({}));
      const returnedJobId = body.jobId;
      if (!returnedJobId) {
        toast.error(t("errors.verifyNoJobId"));
        setIsVerifying(false);
        setActiveAction(null);
        return;
      }

      setJobId(returnedJobId);

      const pollInterval = 2000;
      const timeoutMs = 90_000;
      const startTime = Date.now();

      // Use a named async recursive function with proper cleanup
      const poll = async () => {
        try {
          const jobRes = await fetch(`/api/jobs/${returnedJobId}`);
          if (!jobRes.ok)
            throw new Error(`Job endpoint returned ${jobRes.status}`);
          const jobJson = await jobRes.json();
          const status: string | undefined = jobJson?.status;

          // Stop polling if FAILED
          if (status === "FAILED") {
            setIsVerifying(false);
            setActiveAction(null);
            setJobError(
              jobJson?.result?.error ?? t("errors.verificationFailed")
            );
            toast.error(t("errors.verificationFailed"));
            return;
          }

          // Refetch constraints to see if any PENDING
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

          const hasPending = latest.some((c) => c.status === "PENDING");
          if (!hasPending) {
            const verifiedCount = latest.filter(
              (c) => c.status === "VERIFIED"
            ).length;
            const notFeasibleCount = latest.filter(
              (c) => c.status === "ERROR"
            ).length;

            setIsVerifying(false);
            setActiveAction(null);
            toast.success(
              t("messages.verificationCompleted", {
                verifiedCount,
                notFeasibleCount,
              })
            );
            return;
          }

          // Timeout handling
          if (Date.now() - startTime >= timeoutMs) {
            setIsVerifying(false);
            setActiveAction(null);
            toast.error(t("errors.verificationTimeout"));
            return;
          }

          // Schedule next poll
          pollRef.current = window.setTimeout(poll, pollInterval);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setIsVerifying(false);
          setActiveAction(null);
          toast.error(t("errors.verificationPollingFailed", { message: msg }));
        }
      };

      // Start polling and store timeout ref
      pollRef.current = window.setTimeout(poll, pollInterval);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setIsVerifying(false);
      setActiveAction(null);
      toast.error(t("errors.verificationFailed"));
    }
  }

  /** Internal function to apply constraints and wait for completion */
  async function applyConstraintsAndWait(
    constraintsToApply?: DynamicConstraint[]
  ): Promise<void> {
    return new Promise(async (resolve, reject) => {
      const sourceConstraints = constraintsToApply ?? constraints;
      const verifiedConstraints = sourceConstraints.filter(
        (c) => c.status === "VERIFIED"
      );

      if (verifiedConstraints.length === 0) {
        console.log(
          "applyConstraintsAndWait: no VERIFIED constraints, skipping apply step."
        );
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

        const body = await res.json().catch(() => ({}));

        if (!res.ok) {
          const errMsg =
            body?.error ?? t("errors.applyStartHttp", { status: res.status });
          console.log(errMsg);
          setIsApplying(false);
          reject(new Error(errMsg));
          return;
        }

        const returnedJobId = body.jobId as string | undefined;
        if (!returnedJobId) {
          setIsApplying(false);
          reject(new Error(t("errors.applyNoJobId")));
          return;
        }

        // Start polling
        const pollInterval = 2000; // 2s
        const timeoutMs = 120_000; // 2 minutes
        const startTime = Date.now();

        if (pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }

        const poll = async () => {
          try {
            const jobRes = await fetch(`/api/jobs/${returnedJobId}`);
            if (!jobRes.ok) {
              // Non-200 from job endpoint, keep polling until timeout
              console.warn(
                "Job status endpoint returned non-OK",
                jobRes.status
              );
            } else {
              const jobJson = await jobRes.json();
              const status: string | undefined = jobJson?.result?.status;
              const feasibility: boolean | undefined =
                jobJson?.result?.feasible;

              const handleJobCompletion = async (isFeasible: boolean) => {
                if (pollRef.current) {
                  window.clearTimeout(pollRef.current);
                  pollRef.current = null;
                }
                setIsApplying(false);

                if (isFeasible) {
                  const versionsResult = await versionsQuery.refetch?.();
                  const freshVersions =
                    (versionsResult?.data as ScheduleVersion[] | undefined) ??
                    [];
                  const latestVersion = pickLatestVersion(freshVersions);
                  if (latestVersion) {
                    setSelectedVersion(latestVersion);
                  }
                }

                if (status === "FAILED") {
                  // Job completely failed
                  if (pollRef.current) {
                    window.clearTimeout(pollRef.current);
                    pollRef.current = null;
                  }
                  setIsApplying(false);
                  reject(new Error(t("errors.applyJobFailed")));
                  return;
                }

                await constraintsQuery.refetch?.();
                resolve();
              };

              if (feasibility === true) {
                await handleJobCompletion(true);
                return;
              }

              if (status === "infeasible") {
                await handleJobCompletion(false);
                return;
              }
            }

            // Timeout handling
            if (Date.now() - startTime >= timeoutMs) {
              if (pollRef.current) {
                window.clearTimeout(pollRef.current);
                pollRef.current = null;
              }
              setIsApplying(false);
              reject(new Error(t("errors.applyTimeout")));
              return;
            }

            // Continue polling
            pollRef.current = window.setTimeout(poll, pollInterval);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (pollRef.current) {
              window.clearTimeout(pollRef.current);
              pollRef.current = null;
            }
            setIsApplying(false);
            reject(new Error(t("errors.applyPollingFailed", { message: msg })));
          }
        };

        pollRef.current = window.setTimeout(poll, pollInterval);
      } catch (err) {
        setIsApplying(false);
        reject(err);
      }
    });
  }

  /** Apply Constraints: call API and poll for updates */
  async function handleApplyConstraints() {
    setActiveAction("APPLY");

    if (!scheduleId) return;
    if (isApplying) return; // guard against double-clicks

    try {
      await applyConstraintsAndWait();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
    } finally {
      setActiveAction(null);
    }
  }

  /** Publish Schedule: call API and update state */
  async function handlePublish() {
    setActiveAction("PUBLISH");
    if (!scheduleId) return;
    setIsPublishing(true);

    try {
      const res = await fetch(`/api/schedules/${scheduleId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const errMsg =
          body?.error ??
          t("errors.publishHttp", {
            status: res.status,
          });
        toast.error(errMsg);
      } else {
        toast.success(t("messages.publishSuccess"));
        router.refresh();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Publish error:", err);
      toast.error(t("errors.publishFailed", { message: msg }));
    } finally {
      setIsPublishing(false);
      setActiveAction(null);
    }
  }

  // cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) {
        window.clearTimeout(pollRef.current);
        pollRef.current = null;
      }
    };
  }, []);

  const showConstraintsLoader = constraintsLoading && constraints.length === 0;

  async function handleRegenerateWithNewUnavailability() {
    console.log("handle regenerate with new unavailability");
    if (!scheduleId) return;
    try {
      // 1. Generate a new baseline version
      setRegenerationStep("generating");
      await generateBaselineAndWait();

      // 2. Set all constraint states to pending in database
      await fetch(`/api/schedules/${scheduleId}/constraints/reset-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      // Sync UI
      await constraintsQuery.refetch?.();

      // 3. Perform verify-batch
      setRegenerationStep("verifying");
      const verifyRes = await fetch(
        `/api/schedules/${scheduleId}/constraints/verify-batch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        }
      );

      if (!verifyRes.ok) {
        const body = await verifyRes.json().catch(() => ({}));
        const errMsg =
          body?.error ??
          t("errors.verifyStartHttp", { status: verifyRes.status });
        throw new Error(errMsg);
      }

      // Poll for verification completion
      const pollInterval = 2000; // 2s
      const timeoutMs = 120_000; // 2 minutes
      const startTime = Date.now();

      const latestConstraintsAfterVerify = await new Promise<
        DynamicConstraint[]
      >((resolve, reject) => {
        const doPoll = async () => {
          try {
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

            const hasPending = latest.some((c) => c.status === "PENDING");

            if (!hasPending) {
              // Verification completed
              resolve(latest);
              return;
            }

            if (Date.now() - startTime >= timeoutMs) {
              reject(new Error(t("errors.verificationTimeout")));
              return;
            }

            setTimeout(doPoll, pollInterval);
          } catch (err) {
            reject(err);
          }
        };

        setTimeout(doPoll, pollInterval);
      });

      // 4. Apply constraints
      setRegenerationStep("applying");
      await applyConstraintsAndWait(latestConstraintsAfterVerify);

      // 5. Toast
      setRegenerationStep(null);
      toast.success(t("messages.regenerateWithUnavailabilitySuccess"));
    } catch (err) {
      setRegenerationStep(null);
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(
        t("errors.regenerateWithUnavailabilityFailed", { message: msg })
      );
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
      toast.error(t("errors.leaveConflict"));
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

  /** Handle creating new assignments from staff chips */
  function handleAssignmentCreate(
    staffId: string,
    dateIso: string,
    templateId: string
  ) {
    const leaveKey = `${staffId}:${dateIso}`;
    if (leaveByStaffAndDate.has(leaveKey)) {
      toast.error(t("errors.leaveConflict"));
      return;
    }

    const staffName = staffMap.get(staffId) ?? staffId;
    const template = templatesMap.get(templateId);
    const templateCode = template?.code ?? templateId;

    const newAssignment: Assignment = {
      id: `temp-${Date.now()}-${staffId}-${dateIso}`,
      hospitalId: scheduleData.hospitalId ?? "",
      departmentId: scheduleData.departmentId ?? "",
      staffId,
      staffName,
      templateId,
      templateCode,
      date: dateIso,
      locked: false,
    };

    setCurrentAssignments((prev) => [...prev, newAssignment]);
  }

  const isScheduler = userRole === "scheduler";

  const handleAssignmentDelete = (assignmentId: string) => {
    setCurrentAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
  };

  /** Save current assignments as a new version */
  async function handleSaveVersion() {
    setActiveAction("SAVE_VERSION");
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
          body?.error ??
          t("errors.saveVersionHttp", {
            status: res.status,
          });
        toast.error(errMsg);
        setActiveAction(null);
        return;
      }

      const newVersion = await res.json();
      console.log("Saved version:", newVersion);
      toast.success(t("messages.saveVersionSuccess"));

      // Refetch versions and select the new one
      const versionsResult = await versionsQuery.refetch?.();
      const freshVersions =
        (versionsResult?.data as ScheduleVersion[] | undefined) ?? [];
      const latest = pickLatestVersion(freshVersions);
      if (latest) {
        setSelectedVersion(latest);
      }
      setActiveAction(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(t("errors.saveVersionFailed", { message: msg }));
      setActiveAction(null);
    }
  }

  const loadingLabel =
    regenerationStep === "generating"
      ? t("loading.generatingBaseline")
      : regenerationStep === "verifying"
      ? t("loading.verifyingConstraints")
      : regenerationStep === "applying"
      ? t("loading.applyingConstraints")
      : generating
      ? t("loading.generatingBaseline")
      : isVerifying
      ? t("loading.verifyingConstraints")
      : isApplying
      ? t("loading.applyingConstraints")
      : undefined;

  return (
    <div className="w-full lg:max-w-xxl lg:mx-0">
      {/* Top Panel */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="text-sm font-medium">
            {t("labels.versionLabel")}
          </label>
          <Select
            value={selectedVersion?.id}
            onValueChange={handleVersionChange}
            disabled={versions.length === 0}
          >
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue
                placeholder={t("placeholders.selectVersion") as string}
              />
            </SelectTrigger>
            <SelectContent>
              {versions.map((v, idx) => (
                <SelectItem key={v.id} value={v.id}>
                  {t("labels.versionWithNumber", {
                    number: versions.length - idx,
                  })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap gap-2 justify-end">
          <Button
            variant="outline"
            className="mr-0"
            onClick={handleSaveVersion}
            disabled={
              activeAction !== null ||
              (!hasConstraintChanges && !hasCalendarChanges)
            }
            size="sm"
          >
            {t("buttons.saveVersion")}
          </Button>
          <Button
            variant="outline"
            onClick={handlePublish}
            disabled={activeAction !== null || isPublishing || !canPublish}
            size="sm"
          >
            {scheduleData.status === "POSTED"
              ? t("buttons.republish")
              : isPublishing
              ? t("buttons.publishing")
              : t("buttons.publish")}
          </Button>
        </div>
      </div>

      {hasChangesDetected && (
        <div className="border border-amber-300 bg-amber-50 text-amber-900 rounded-md mt-3 px-4 py-3 text-sm flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>{t("alerts.changeDetection.message")}</div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleRegenerateWithNewUnavailability}
            disabled={generating || isApplying || isVerifying || isInterpreting}
          >
            {generating
              ? t("alerts.changeDetection.buttonBusy")
              : t("alerts.changeDetection.buttonIdle")}
          </Button>
        </div>
      )}

      {/* Main Panels */}
      <div className="flex flex-col gap-6 xl:flex-row mt-4">
        {/* Left Panel: Constraints */}
        <div className="w-full xl:w-1/3 space-y-4 min-w-0">
          <h2 className="text-lg md:text-xl font-semibold flex items-center gap-2">
            <span>{t("headings.constraints")}</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={handleAddConstraint}
              disabled={activeAction !== null || isInterpreting}
              size="sm"
            >
              {t("buttons.addConstraint")}
            </Button>
            <Button
              variant="outline"
              onClick={handleVerifyConstraints}
              disabled={
                activeAction !== null ||
                isInterpreting ||
                isVerifying ||
                !hasPendingConstraints
              }
              size="sm"
            >
              {isVerifying ? t("buttons.verifying") : t("buttons.verify")}
            </Button>
            <Button
              variant="outline"
              onClick={handleApplyConstraints}
              disabled={
                activeAction !== null ||
                isInterpreting ||
                isApplying ||
                !hasVerifiedConstraints
              }
              size="sm"
            >
              {isApplying ? t("buttons.applying") : t("buttons.apply")}
            </Button>
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 gray-500"
                  aria-label="Constraint guidelines"
                >
                  <HelpCircle className="h-4 w-4" />
                </Button>
              </DialogTrigger>

              <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{t("ConstraintGuideline")}</DialogTitle>
                </DialogHeader>
                <GuidelineContent />
              </DialogContent>
            </Dialog>
          </div>

          {/* Constraints list */}
          <div className="space-y-2">
            {showConstraintsLoader ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader />
              </div>
            ) : constraints.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                {t("messages.noConstraints")}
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
          {constraints.length > 0 && (
            <div className="text-gray-500 text-xs">
              {t("messages.constraintStatusLegend")}
            </div>
          )}
        </div>

        {/* Right Panel: Assignments (CALENDAR) */}
        <div className="w-full xl:w-2/3 space-y-4 min-w-0">
          <div className="flex justify-start">
            <Tabs
              value={viewMode}
              onValueChange={(val) => setViewMode(val as CalendarViewMode)}
            >
              <TabsList className="flex flex-wrap">
                <TabsTrigger value="SHIFT">{t("tabs.byShift")}</TabsTrigger>
                <TabsTrigger value="STAFF">{t("tabs.byStaff")}</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="border rounded p-3 md:p-4 max-h-[420px] md:max-h-[600px] overflow-y-auto overflow-x-auto bg-card text-card-foreground shadow-sm">
            {/* Optional: small indicator if leave loading failed */}
            {leavesError && (
              <div className="mb-2 text-xs text-red-600">
                {t("errors.leavesLoadFailed")} {leavesError}
              </div>
            )}

            {(generating || isVerifying || isApplying || regenerationStep) && (
              <Loader size="sm" label={loadingLabel} className="mb-2" />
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
              staff={scheduleData.staff ?? []}
              shiftDemands={shiftDemands}
              onAssignmentUpdate={handleAssignmentUpdate}
              onAssignmentCreate={handleAssignmentCreate}
              onAssignmentDelete={handleAssignmentDelete}
              isScheduler={true}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function TemplateBlock({ text }: { text: string }) {
  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    toast.success("Template copied");
  };

  return (
    <div className="relative rounded-md border bg-muted p-3 text-sm font-mono">
      <pre className="whitespace-pre-wrap">{text}</pre>
      <Button
        variant="ghost"
        size="icon"
        onClick={handleCopy}
        className="absolute top-2 right-2 h-7 w-7"
      >
        <Copy className="h-4 w-4" />
      </Button>
    </div>
  );
}

function GuidelineContent() {
  const g = useTranslations("guideline");
  const constraints = [
    {
      key: "preferShiftType",
      exampleKey: "examples.preferShiftType",
      templateKey: "templates.preferShiftType",
    },
    {
      key: "preferOffDays",
      exampleKey: "examples.preferOffDays",
      templateKey: "templates.preferOffDays",
    },
    {
      key: "limitConsecutiveWorkingDays",
      exampleKey: "examples.limitConsecutiveWorkingDays",
      templateKey: "templates.limitConsecutiveWorkingDays",
    },
    {
      key: "limitWeeklyMaxShifts",
      exampleKey: "examples.limitWeeklyMaxShifts",
      templateKey: "templates.limitWeeklyMaxShifts",
    },
    {
      key: "limitConsecutiveShifts",
      exampleKey: "examples.limitConsecutiveShifts",
      templateKey: "templates.limitConsecutiveShifts",
    },
    {
      key: "limitWeekendShifts",
      exampleKey: "examples.limitWeekendShifts",
      templateKey: "templates.limitWeekendShifts",
    },
    {
      key: "forbidShiftType",
      exampleKey: "examples.forbidShiftType",
      templateKey: "templates.forbidShiftType",
    },
    {
      key: "restrictShiftType",
      exampleKey: "examples.restrictShiftType",
      templateKey: "templates.restrictShiftType",
    },
    {
      key: "avoidSchedulingTogether",
      exampleKey: "examples.avoidSchedulingTogether",
      templateKey: "templates.avoidSchedulingTogether",
    },
    {
      key: "requireWorkingTogether",
      exampleKey: "examples.requireWorkingTogether",
      templateKey: "templates.requireWorkingTogether",
    },
    {
      key: "minSkillCoverage",
      exampleKey: "examples.minSkillCoverage",
      templateKey: "templates.minSkillCoverage",
    },
    {
      key: "maxSkillCoverage",
      exampleKey: "examples.maxSkillCoverage",
      templateKey: "templates.maxSkillCoverage",
    },
  ];

  return (
    <div className="space-y-6 text-sm">
      {/* General Rules */}
      <section className="space-y-2">
        <h3 className="font-semibold text-base">{g("general.title")}</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li>{g("general.oneConstraint")}</li>
          <li>{g("general.verifyBeforeApply")}</li>
        </ul>
      </section>

      {/* Supported Constraints */}
      <section className="space-y-4">
        <h3 className="font-semibold text-base">{g("constraints.title")}</h3>

        {constraints.map((c) => (
          <ConstraintItem
            key={c.key}
            title={g(`constraints.${c.key}`)}
            example={g(c.exampleKey)}
            template={g(c.templateKey)}
          />
        ))}
      </section>
    </div>
  );
}

function ConstraintItem({
  title,
  example,
  template,
}: {
  title: string;
  example: string;
  template: string;
}) {
  const g = useTranslations("guideline");
  return (
    <div className="space-y-2">
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-muted-foreground">
          {g("example")}: {example}
        </p>
      </div>
      <TemplateBlock text={template} />
    </div>
  );
}
