// app/scheduler/layout.tsx
import { TopNav } from "@/components/TopNav";

export default function SchedulerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <TopNav />
      <main className="px-4 sm:px-6 py-6">{children}</main>
    </>
  );
}
