// [locale]/scheduler/schedules/[id]/draft/page.tsx
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useSchedule } from "@/hooks/useSchedule";
import AIConsole from "./components/AIConsole";
import ConstraintList from "./components/ConstraintList";
import { GenerateBar } from "./components/GenerateBar";
import VersionList from "./components/VersionList";
import { Schedule, Assignment } from "@/types/schedule";

const DraftSchedulePage: React.FC = () => {
  const params = useParams();
  const scheduleId = Array.isArray(params.id) ? params.id[0] : params.id;

  // Call hook unconditionally
  const { scheduleQuery, constraintsQuery, versionsQuery } = useSchedule(
    scheduleId!
  );

  const assignments = scheduleQuery.data?.assignments || [];
  const constraints = constraintsQuery.data || [];
  const versions = versionsQuery.data || [];

  return (
    <div className="p-4 space-y-6">
      <h1 className="text-2xl font-bold">Schedule Draft: {scheduleId}</h1>

      {/* AI Console */}
      <AIConsole scheduleId={scheduleId!} />

      {/* Action / Generate Bar */}
      <GenerateBar scheduleId={scheduleId!} />

      {/* Constraints List */}
      <ConstraintList scheduleId={scheduleId!} constraints={constraints} />

      {/* Versions List */}
      <VersionList scheduleId={scheduleId!} versions={versions} />

      {/* Assignments Display */}
      <div className="space-y-2">
        {assignments.map((a: Assignment) => (
          <div key={a.id} className="p-2 border rounded">
            {a.code || "No Code"}: {a.startMinute} - {a.endMinute} min
          </div>
        ))}
      </div>
    </div>
  );
};

export default DraftSchedulePage;
