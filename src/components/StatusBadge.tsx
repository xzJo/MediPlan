// apps/mediplan/components/StatusBadge.tsx
"use client";
import React from "react";

export type StatusLabel =
  | "INTERPRETING"
  | "PENDING"
  | "VERIFIED"
  | "APPLIED"
  | "ERROR"
  | "QUEUED"
  | "RUNNING"
  | "SUCCESS"
  | "FAILED"
  | string;

const styleMap: Record<string, string> = {
  INTERPRETING: "px-2 py-1 rounded bg-yellow-100 text-yellow-800",
  PENDING: "px-2 py-1 rounded bg-amber-100 text-amber-800",
  VERIFIED: "px-2 py-1 rounded bg-green-100 text-green-800",
  APPLIED: "px-2 py-1 rounded bg-sky-100 text-sky-800",
  ERROR: "px-2 py-1 rounded bg-red-100 text-red-800",
  QUEUED: "px-2 py-1 rounded bg-gray-100 text-gray-800",
  RUNNING: "px-2 py-1 rounded bg-indigo-100 text-indigo-800",
  SUCCESS: "px-2 py-1 rounded bg-green-100 text-green-800",
  FAILED: "px-2 py-1 rounded bg-red-100 text-red-800",
};

export default function StatusBadge({ status }: { status: StatusLabel }) {
  const cls = styleMap[status] ?? "px-2 py-1 rounded bg-gray-100 text-gray-800";
  return <span className={cls}>{status}</span>;
}
