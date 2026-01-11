// app/[locale]/staff-management/import-file/page.tsx
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import ImportMappingClient from "./ImportMappingClient";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getTranslations } from "next-intl/server";
import { AppRole } from "@/generated/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Option = { id: string; name: string };
type RowIdName = { id: string | number; name: string | null };

const isRowIdName = (v: unknown): v is RowIdName => {
  if (v == null || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return "id" in r && "name" in r;
};

function extFromPath(path: string) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".csv")) return ".csv";
  if (lower.endsWith(".xlsx")) return ".xlsx";
  if (lower.endsWith(".xls")) return ".xls";
  return "";
}

export default async function ImportFilePage({
  searchParams,
}: {
  searchParams?: Promise<{ uploadId?: string }>;
}) {
  const t = await getTranslations("ImportFilePage");

  const sp = await (searchParams ?? Promise.resolve({}));
  const uploadId = (sp as { uploadId?: string }).uploadId ?? "";
  if (!uploadId) return notFound();

  const path = Buffer.from(uploadId, "base64url").toString("utf8");
  const fileExt = extFromPath(path);

  const cookieStore = await cookies();
  const rls = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value ?? "";
        },
        set() {},
        remove() {},
      },
    }
  );

  // Hospital
  const { data: profile } = await rls
    .from("profiles")
    .select("hospitalId, role")
    .single();

  const hospitalId = profile?.hospitalId ?? null;

  // Narrow role: if missing, treat as not found/unauthorized
  if (!hospitalId || !profile?.role) {
    return notFound(); // or redirect to unauthorized
  }

  const currentRole = profile.role as AppRole;

  // Departments
  const { data: depRows } = await rls
    .from("departments")
    .select("id,name")
    .eq("hospitalId", hospitalId)
    .order("name");

  const departments: Option[] = (depRows ?? [])
    .filter(isRowIdName)
    .map((d) => ({ id: String(d.id), name: d.name ?? "" }))
    .filter((d) => d.name !== "");

  // Levels
  const { data: lvlRows } = await rls
    .from("levels")
    .select("id,name")
    .eq("hospitalId", hospitalId)
    .order("name");

  const levels: Option[] = (lvlRows ?? [])
    .filter(isRowIdName)
    .map((l) => ({ id: String(l.id), name: l.name ?? "" }))
    .filter((l) => l.name !== "");

  const adminScheduler = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: signed, error } = await adminScheduler.storage
    .from("imports")
    .createSignedUrl(path, 60 * 10);

  if (error || !signed?.signedUrl) return notFound();

  return (
    <div className="w-full p-4 lg:max-w-xxl">
      <h1 className="text-xl font-semibold mb-3">{t("title")}</h1>
      <p className="text-sm text-muted-foreground mb-4">{t("subtitle")}</p>

      <ImportMappingClient
        key={uploadId}
        signedUrl={signed.signedUrl}
        fileExt={fileExt}
        departments={departments}
        levels={levels}
        currentRole={currentRole}
      />
    </div>
  );
}
