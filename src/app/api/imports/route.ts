// app/api/imports/route.ts
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import { getUserRole } from "@/lib/auth/getUserRole";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUCKET = "imports";
const MAX_BYTES = 25 * 1024 * 1024; // 25 MB

function extFromName(name: string) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv")) return ".csv";
  if (lower.endsWith(".xlsx")) return ".xlsx";
  if (lower.endsWith(".xls")) return ".xls";
  return "";
}

function isAllowed(name: string, type: string) {
  const okTypes = [
    "text/csv",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ];
  const okExt = [".csv", ".xls", ".xlsx"];
  const ext = extFromName(name);
  const typeOk = okTypes.includes(type);
  const extOk = okExt.includes(ext);
  return typeOk || extOk; // allow if either matches (browsers may omit/alter type)
}

export async function POST(req: Request) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const form = await req.formData();
    const file = form.get("file");

    if (!(file instanceof File)) {
      return new NextResponse("Missing file", { status: 400 });
    }
    if (!isAllowed(file.name || "upload", file.type || "")) {
      return new NextResponse("Unsupported file type", { status: 415 });
    }
    if (typeof file.size === "number" && file.size > MAX_BYTES) {
      return new NextResponse("File too large", { status: 413 });
    }

    // Read file into bytes
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    const supabase = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // Build a unique storage path
    const now = new Date();
    const day = now.toISOString().slice(0, 10); // YYYY-MM-DD
    const rand = crypto.randomBytes(6).toString("hex");
    const safeName = (file.name || "upload").replace(/[^\w.\-]+/g, "_");
    const path = `anon/${day}/${now
      .toISOString()
      .replace(/[:.]/g, "-")}-${rand}-${safeName}`;

    const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, {
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });

    if (error) {
      return new NextResponse(error.message, { status: 500 });
    }

    // UploadId = base64url(path). You'll decode this on the import-file page.
    const uploadId = Buffer.from(path).toString("base64url");
    return NextResponse.json({ uploadId });
  } catch (e: unknown) {
    if (e instanceof Error) {
      return new NextResponse(e.message);
    } else {
      return new NextResponse("Server error", { status: 500 });
    }
  }
}
