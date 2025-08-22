// app/[locale]/accept-invite/page.tsx
import type { Metadata } from "next";
import AcceptInviteClient from "./AcceptInviteClient";

export const metadata: Metadata = {
  title: "Accept invite",
};

type PageProps = {
  searchParams?: { token?: string };
};

export default function Page({ searchParams }: PageProps) {
  const token = searchParams?.token ?? "";
  return <AcceptInviteClient token={token} />;
}
