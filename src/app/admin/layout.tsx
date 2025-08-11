// app/admin/layout.tsx
import { TopNav } from "@/components/TopNav";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <TopNav />
      <main className="p-4">{children}</main>
    </>
  );
}
