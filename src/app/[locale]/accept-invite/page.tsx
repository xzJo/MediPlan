// app/[locale]/accept-invite/page.tsx
import type { Metadata } from "next";
import AcceptInviteClient from "./AcceptInviteClient";

export const metadata: Metadata = {
  title: "Accept invite",
};

type SearchParamsObj = { token?: string } | undefined;

type PageProps = {
  searchParams?: Promise<SearchParamsObj>;
};

export default async function Page({ searchParams }: PageProps) {
  const resolved = (await Promise.resolve(searchParams)) as SearchParamsObj;
  const token = resolved?.token ?? "";

  return <AcceptInviteClient token={token} />;
}
