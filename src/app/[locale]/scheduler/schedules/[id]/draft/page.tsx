// src/app/[locale]/scheduler/schedules/[id]/draft/page.tsx
import DraftScheduleClient from "./DraftScheduleClient";

type DraftPageParams = {
  locale: string;
  id: string | string[];
};

type DraftPageSearchParams = {
  [key: string]: string | string[] | undefined;
};

export interface PageProps {
  params: Promise<DraftPageParams>;
  searchParams?: Promise<DraftPageSearchParams>;
}

export default async function DraftPage({ params, searchParams }: PageProps) {
  // params is now a Promise, so await it
  const { id } = await params; // (omit locale if you don't use it)
  const rawId = id;
  const scheduleId = Array.isArray(rawId) ? rawId[0] : rawId;

  // searchParams is also a Promise (and optional)
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const rawAutogen = resolvedSearchParams?.autogen;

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
