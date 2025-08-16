// app/[locale]/admin/settings/page.tsx
import Link from "next/link";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

export default function SettingsPage() {
  const options = [
    {
      title: "Departments",
      description: "Manage hospital departments",
      href: "/admin/settings/departments",
    },
    {
      title: "Levels",
      description: "Manage staff levels",
      href: "/admin/settings/levels",
    },
    {
      title: "Shift Types",
      description: "Manage different shift types",
      href: "/admin/settings/shift-types",
    },
  ];

  return (
    <div className="px-4 sm:px-8 md:px-16 lg:px-32 xl:px-40 space-y-8">
      <h1 className="text-3xl font-bold">Settings</h1>

      <div className="space-y-4">
        <h2 className="text-xl font-semibold">Manage</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {options.map((option) => (
            <Link key={option.title} href={option.href}>
              <Card className="cursor-pointer hover:shadow-md transition-shadow">
                <CardHeader>
                  <CardTitle>{option.title}</CardTitle>
                  <CardDescription>{option.description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
