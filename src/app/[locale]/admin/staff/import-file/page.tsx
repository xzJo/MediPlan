// app/[locale]/admin/staff/import-file/page.tsx
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import ImportMappingClient from "./ImportMappingClient";

export const dynamic = "force-dynamic";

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
  searchParams: { uploadId?: string };
  params: { locale: string };
}) {
  const uploadId = searchParams.uploadId;
  if (!uploadId) return notFound();

  const path = Buffer.from(uploadId, "base64url").toString("utf8");
  const fileExt = extFromPath(path);

  const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  const { data, error } = await supabase.storage
    .from("imports")
    .createSignedUrl(path, 60 * 10); // 10 minutes
  if (error || !data?.signedUrl) return notFound();

  return (
    <div className="w-full p-4 lg:max-w-xxl">
      <h1 className="text-xl font-semibold mb-3">Select Column Headers</h1>
      <p className="text-sm text-muted-foreground mb-4">
        Choose a target header for each column. Remove any unused columns.
      </p>

      {/* Client side component */}
      <ImportMappingClient signedUrl={data.signedUrl} fileExt={fileExt} />
    </div>
  );
}
