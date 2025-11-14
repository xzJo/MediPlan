// apps/mediplan/app/schedules/[id]/draft/components/GenerateBar.tsx
"use client";
import React, { useState } from "react";
import { apiPost } from "@/lib/scheduleClient";
import { useQueryClient } from "@tanstack/react-query";

export function GenerateBar({ scheduleId }: { scheduleId: string }) {
  const [loading, setLoading] = useState<boolean>(false);
  const qc = useQueryClient();

  async function onGenerateBaseline() {
    setLoading(true);
    try {
      await apiPost(`/api/schedules/${scheduleId}/generate-baseline`, {});
      qc.invalidateQueries({ queryKey: ["schedule", scheduleId, "jobs"] });
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error(err);
      alert("Failed to enqueue generate baseline");
    } finally {
      setLoading(false);
    }
  }

  async function onVerifyAll() {
    setLoading(true);
    try {
      await apiPost(`/api/schedules/${scheduleId}/constraints/verify-batch`, {
        all: true,
      });
      qc.invalidateQueries({ queryKey: ["schedule", scheduleId, "jobs"] });
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error(err);
      alert("Failed to enqueue verify all");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex gap-2">
      <button
        className="px-3 py-1 rounded bg-sky-600 text-white"
        onClick={onGenerateBaseline}
        disabled={loading}
      >
        {loading ? "Enqueuing…" : "Generate baseline"}
      </button>
      <button
        className="px-3 py-1 border rounded"
        onClick={onVerifyAll}
        disabled={loading}
      >
        Verify all
      </button>
    </div>
  );
}
