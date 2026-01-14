// app/scheduler/layout.tsx
import { TopNav } from "@/components/TopNav";
import { getUser } from "@/lib/get-user";
import { redirect } from "next/navigation";

export default async function SchedulerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const userData = await getUser();

  if (!userData?.profile || userData.profile.role !== "scheduler") {
    redirect("/unauthorized");
  }

  const profile = userData?.profile
    ? {
        role: userData.profile.role as "staff" | "scheduler",
      }
    : null;

  return (
    <>
      <TopNav profile={profile} />
      <main className="px-4 sm:px-6 py-6">{children}</main>
    </>
  );
}
