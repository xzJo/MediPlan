// src/app/[locale]/scheduler/schedules/[id]/draft/page.tsx
import DraftScheduleClient from "./DraftScheduleClient";

type PageProps = {
  params: { locale: string; id: string | string[] };
  searchParams?: { autogen?: string | string[] };
};

export default function Page({ params, searchParams }: PageProps) {
  const rawId = params.id;
  const scheduleId = Array.isArray(rawId) ? rawId[0] : rawId;

  const rawAutogen = searchParams?.autogen;
  const autoGenerateFlag = Array.isArray(rawAutogen)
    ? rawAutogen[0]
    : rawAutogen ?? null;

  return (
    <DraftScheduleClient
      scheduleId={scheduleId}
      autoGenerateFlag={autoGenerateFlag}
    />
  );
}
