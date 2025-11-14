// apps/mediplan/app/schedules/[id]/draft/components/ConstraintList.tsx
"use client";
import React from "react";
import { apiPost } from "@/lib/scheduleClient";
import type { DynamicConstraint } from "@/types/schedule";
import StatusBadge from "@/components/StatusBadge";
import { useQueryClient } from "@tanstack/react-query";

export default function ConstraintList({
  scheduleId,
  constraints,
  locked = false,
}: {
  scheduleId: string;
  constraints: DynamicConstraint[] | null | undefined;
  locked?: boolean;
}) {
  const qc = useQueryClient();

  async function verifyOne(id: string) {
    try {
      await apiPost(`/api/schedules/${scheduleId}/constraints/verify-batch`, {
        ids: [id],
      });
      qc.invalidateQueries({ queryKey: ["schedule", scheduleId, "jobs"] });
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error(err);
      alert("Failed to request verify");
    }
  }

  async function applyOne(id: string) {
    try {
      await apiPost(`/api/schedules/${scheduleId}/constraints/apply`, {
        ids: [id],
      });
      qc.invalidateQueries({ queryKey: ["schedule", scheduleId, "jobs"] });
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error(err);
      alert("Failed to request apply");
    }
  }

  if (!constraints || constraints.length === 0) {
    return (
      <div className="text-sm text-muted-foreground">No constraints yet.</div>
    );
  }

  return (
    <div className="space-y-3">
      {constraints.map((c) => (
        <div key={c.id} className="p-3 border rounded">
          <div className="flex justify-between items-start gap-2">
            <div>
              <div className="text-sm font-medium">
                {c.constraintKey ?? "Custom constraint"}
              </div>
              <div className="text-xs text-muted-foreground">
                {c.createdBy ?? "user"} ·{" "}
                {new Date(c.createdAt).toLocaleString()}
              </div>
            </div>
            <div>
              <StatusBadge status={c.status} />
            </div>
          </div>

          <pre className="mt-2 text-xs max-h-36 overflow-auto bg-gray-50 p-2 rounded">
            {JSON.stringify(c.jsonPayload ?? c, null, 2)}
          </pre>

          <div className="mt-2 flex gap-2 items-center">
            <button
              type="button"
              className="px-2 py-1 border rounded"
              onClick={() => verifyOne(c.id)}
              disabled={locked || c.status === "INTERPRETING"}
            >
              Verify
            </button>

            <button
              type="button"
              className="px-2 py-1 border rounded"
              onClick={() => applyOne(c.id)}
              disabled={locked || c.status !== "VERIFIED"}
            >
              Apply
            </button>

            {c.verifications && c.verifications.length > 0 && (
              <div className="text-xs text-muted-foreground ml-auto">
                {c.verifications[0].feasible ? "Feasible" : "Infeasible"} ·
                checked{" "}
                {new Date(c.verifications[0].checkedAt).toLocaleString()}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
