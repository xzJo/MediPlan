// src/app/[locale]/scheduler/schedules/[id]/page.tsx
import SchedulePageClient from "./SchedulePageClient";

type SchedulePageParams = {
  id: string | string[];
};

interface PageProps {
  params: Promise<SchedulePageParams>;
}

export default async function SchedulePage({ params }: PageProps) {
  const { id: rawId } = await params;
  const scheduleId = Array.isArray(rawId) ? rawId[0] : rawId;

  return <SchedulePageClient scheduleId={scheduleId} />;
}
