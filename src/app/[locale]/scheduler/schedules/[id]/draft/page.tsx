// src/app/[locale]/scheduler/schedules/[id]/draft/page.tsx
"use client";

import React, { useEffect, useState, useRef } from "react";
import { useParams } from "next/navigation";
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

/** DraftSchedulePage Component */
export default function DraftSchedulePage() {
  const params = useParams();
  const scheduleId = Array.isArray(params?.id) ? params.id[0] : params?.id;

  const { scheduleQuery, constraintsQuery, versionsQuery } = useSchedule(
    scheduleId!
  );

  /** Local UI state */
  const [constraints, setConstraints] = useState<DynamicConstraint[]>([]);
  const [editingConstraints, setEditingConstraints] = useState<string[]>([]);
  const [selectedVersion, setSelectedVersion] =
    useState<ScheduleVersion | null>(null);
  const [isInterpreting, setIsInterpreting] = useState(false);

  // Generate baseline UI state
  const [generating, setGenerating] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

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
  }, [constraintsQuery.data]);

  /** Keep selectedVersion in sync */
  const versions = (versionsQuery.data as ScheduleVersion[] | undefined) ?? [];
  useEffect(() => {
    if (versions.length > 0) setSelectedVersion((v) => v ?? versions[0]);
  }, [versions]);

  const scheduleData = scheduleQuery.data as unknown as {
    startDate?: string;
    endDate?: string;
  } | null;
  const assignments =
    (scheduleQuery.data as unknown as { assignments?: Assignment[] } | null)
      ?.assignments ?? [];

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
    setConstraints((prev) => prev.filter((c) => c.id !== id));
    setEditingConstraints((prev) => prev.filter((eid) => eid !== id));

    if (!id.startsWith("temp-")) {
      fetch(`/api/schedules/${scheduleId}/constraints/${id}`, {
        method: "DELETE",
      })
        .then(() => constraintsQuery.refetch?.())
        .catch(() => {});
    }
  }

  /** Version selection */
  function handleVersionChange(value: string) {
    const v = versions.find((vv) => vv.id === value) ?? null;
    setSelectedVersion(v);
  }

  /** Generate Baseline: call API and poll schedule for updates */
  async function handleGenerateBaseline() {
    if (!scheduleId) return;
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
        const errMsg = body?.error ?? `Failed to enqueue (HTTP ${res.status})`;
        setJobError(errMsg);
        setGenerating(false);
        return;
      }

      const returnedJobId = body.jobId ?? null;
      setJobId(returnedJobId);
      // Start polling schedule until assignments or versions change
      const startTime = Date.now();
      const timeoutMs = 120_000; // 2 minutes
      const pollInterval = 2000; // 2s

      // capture current state to detect changes
      const initialAssignmentCount = assignments.length;
      const initialVersionCount = versions.length;

      // clear prior poll if any
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }

      pollRef.current = window.setInterval(async () => {
        try {
          // refetch schedule and versions via your hooks if refetch exists
          await scheduleQuery.refetch?.();
          await versionsQuery.refetch?.();

          const latestAssignments =
            (
              scheduleQuery.data as unknown as {
                assignments?: Assignment[];
              } | null
            )?.assignments ?? [];
          const latestVersions =
            (versionsQuery.data as ScheduleVersion[] | undefined) ?? [];

          // condition 1: assignments appeared/increased
          if (latestAssignments.length > initialAssignmentCount) {
            // done
            if (pollRef.current) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            setGenerating(false);
            // optionally refresh constraints / other queries
            await constraintsQuery.refetch?.();
            return;
          }

          // condition 2: new version created
          if (latestVersions.length > initialVersionCount) {
            if (pollRef.current) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            setGenerating(false);
            await scheduleQuery.refetch?.();
            await constraintsQuery.refetch?.();
            return;
          }

          // timeout
          if (Date.now() - startTime > timeoutMs) {
            if (pollRef.current) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            setJobError(
              "Generate baseline timed out. It may still be running in background."
            );
            setGenerating(false);
            return;
          }
        } catch (pollErr) {
          // keep polling unless timeout; log locally
          console.error("poll error", pollErr);
        }
      }, pollInterval);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : String(err));
      setGenerating(false);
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

  return (
    <div className="p-4 space-y-6">
      {/* Top Panel */}
      <div className="flex justify-between items-center gap-4">
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium">Version:</label>
          <Select
            value={selectedVersion?.id}
            onValueChange={handleVersionChange}
            disabled={versions.length === 0}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Select a version" />
            </SelectTrigger>
            <SelectContent>
              {versions.map((v, idx) => (
                <SelectItem key={v.id} value={v.id}>
                  Version {idx + 1}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <span className="mr-2 text-sm text-muted-foreground">
            {scheduleData?.startDate ?? ""} - {scheduleData?.endDate ?? ""}
          </span>
          <Button variant="outline" className="mr-2">
            Save Version
          </Button>
          <Button variant="default">Publish</Button>
        </div>
      </div>

      {/* Main Panels */}
      <div className="flex gap-6">
        {/* Left Panel: Constraints */}
        <div className="w-2/5 space-y-4">
          <h2 className="text-xl font-semibold">Constraints</h2>
          <div className="flex gap-2">
            <Button onClick={handleAddConstraint} disabled={isInterpreting}>
              Add Constraint
            </Button>
            <Button variant="outline" disabled={isInterpreting}>
              Verify
            </Button>
            <Button variant="outline" disabled={isInterpreting}>
              Apply
            </Button>
          </div>

          {/* Constraints list */}
          <div className="space-y-2">
            {constraints.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                No constraints
              </div>
            ) : (
              constraints.map((c) => (
                <ConstraintCard
                  key={c.id}
                  constraint={c}
                  scheduleId={scheduleId!}
                  editing={editingConstraints.includes(c.id)}
                  onSave={(payload) => void handleSaveConstraint(c.id, payload)}
                  onDelete={() => handleDeleteConstraint(c.id)}
                />
              ))
            )}
          </div>
        </div>

        {/* Right Panel: Assignments */}
        <div className="w-3/5 space-y-4">
          <div className="flex gap-2">
            <Button onClick={handleGenerateBaseline} disabled={generating}>
              {generating
                ? jobId
                  ? `Queued (${jobId})`
                  : "Generating..."
                : "Generate Baseline"}
            </Button>
            <Button variant="outline">Generate Full</Button>
          </div>

          {jobError && (
            <div className="text-sm text-red-600 mt-2">{jobError}</div>
          )}

          <div className="border rounded p-4 max-h-[600px] overflow-y-auto bg-card text-card-foreground shadow-sm">
            {assignments.length === 0 ? (
              <div className="text-center text-muted-foreground py-8">
                No assignments yet
              </div>
            ) : (
              assignments.map((a) => (
                <div
                  key={a.id}
                  className="p-2 border-b last:border-b-0 text-sm"
                >
                  <span className="font-medium">{a.code ?? "No Code"}</span>:{" "}
                  {a.startMinute} - {a.endMinute} min
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
