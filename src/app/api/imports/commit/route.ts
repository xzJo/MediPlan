// app/api/imports/commit/route.ts
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AllowedRole = "STAFF" | "SCHEDULER";
type TargetField =
  | "name"
  | "department"
  | "departmentId"
  | "role"
  | "staffId"
  | "email"
  | "phone"
  | "experience"
  | "level"
  | "levelId"
  | "__skip__";

type ResolvePayload = {
  department?: Record<
    string,
    { type: "existing"; id: string } | { type: "new"; name: string }
  >;
  level?: Record<
    string,
    { type: "existing"; id: string } | { type: "new"; name: string }
  >;
  role?: Record<string, AllowedRole>;
};

type CommitRequest = {
  rows: string[][];
  mapping: Record<number, TargetField>; // colIndex -> field
  resolve?: ResolvePayload;
};

const ALLOWED_ROLES: AllowedRole[] = ["STAFF", "SCHEDULER"];
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const normalizePhoneInFile = (s: string) => s.replace(/[^\d+]/g, ""); // for file-level duplicate detection

type RowIdName = { id: string | number; name: string | null };
const isRowIdName = (v: unknown): v is RowIdName => {
  if (v == null || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return "id" in r && "name" in r;
};

type RowEmail = { email: string | null };
type RowStaffId = { staffId: string | null };
type RowPhone = { phone: string | null };
const hasEmailKey = (v: unknown): v is RowEmail => {
  if (typeof v !== "object" || v === null) return false;
  const e = (v as { email?: unknown }).email;
  return typeof e === "string" || e === null;
};

const hasStaffIdKey = (v: unknown): v is RowStaffId => {
  if (typeof v !== "object" || v === null) return false;
  const s = (v as { staffId?: unknown }).staffId;
  return typeof s === "string" || s === null;
};

const hasPhoneKey = (v: unknown): v is RowPhone => {
  if (typeof v !== "object" || v === null) return false;
  const p = (v as { phone?: unknown }).phone;
  return typeof p === "string" || p === null;
};

function chunk<T>(arr: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as CommitRequest;
    const { rows, mapping, resolve = {} } = body;

    if (!rows?.length || !mapping) {
      return NextResponse.json(
        { error: "Missing rows or mapping" },
        { status: 400 }
      );
    }

    // Request-scoped Supabase (RLS)
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name) {
            return cookieStore.get(name)?.value;
          },
          set() {},
          remove() {},
        },
      }
    );

    // Current hospital
    const { data: profile, error: profErr } = await supabase
      .from("profiles")
      .select("hospitalId")
      .single();
    if (profErr)
      return NextResponse.json({ error: profErr.message }, { status: 500 });

    const hospitalId = profile?.hospitalId;
    if (!hospitalId) {
      return NextResponse.json(
        { error: "No hospital context" },
        { status: 400 }
      );
    }

    // Helpers to locate a mapped column / read a value from row
    const colFor = (target: TargetField) => {
      const found = Object.entries(mapping).find(([, v]) => v === target)?.[0];
      return typeof found !== "undefined" ? Number(found) : NaN;
    };
    const get = (row: string[], target: TargetField) => {
      const idx = colFor(target);
      return Number.isFinite(idx) ? String(row[idx] ?? "").trim() : "";
    };

    // 1) Ensure any "new" departments/levels exist; build name->id maps
    const depResolve = resolve.department ?? {};
    const lvlResolve = resolve.level ?? {};

    const newDeptNames = Object.entries(depResolve)
      .filter(([, v]) => v.type === "new")
      .map(([raw]) => raw);
    const newLevelNames = Object.entries(lvlResolve)
      .filter(([, v]) => v.type === "new")
      .map(([raw]) => raw);

    const depNameToId = new Map<string, string>();
    const lvlNameToId = new Map<string, string>();

    for (const [raw, v] of Object.entries(depResolve)) {
      if (v.type === "existing") depNameToId.set(norm(raw), v.id);
    }
    for (const [raw, v] of Object.entries(lvlResolve)) {
      if (v.type === "existing") lvlNameToId.set(norm(raw), v.id);
    }

    if (newDeptNames.length) {
      const upsertRows = newDeptNames.map((name) => ({ hospitalId, name }));
      const { data, error } = await supabase
        .from("departments")
        .upsert(upsertRows, { onConflict: "hospitalId,name" })
        .select("id,name");
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
      for (const r of data ?? []) {
        if (isRowIdName(r) && r.name)
          depNameToId.set(norm(r.name), String(r.id));
      }
    }

    if (newLevelNames.length) {
      const upsertRows = newLevelNames.map((name) => ({ hospitalId, name }));
      const { data, error } = await supabase
        .from("levels")
        .upsert(upsertRows, { onConflict: "hospitalId,name" })
        .select("id,name");
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
      for (const r of data ?? []) {
        if (isRowIdName(r) && r.name)
          lvlNameToId.set(norm(r.name), String(r.id));
      }
    }

    // 2) Build final inserts for staff
    const roleResolve = resolve.role ?? {};
    const roleFrom = (raw: string): AllowedRole | null => {
      if (!raw) return null;
      const resol = roleResolve[raw];
      if (resol) return resol;
      const up = raw.toUpperCase();
      return (ALLOWED_ROLES as readonly string[]).includes(up)
        ? (up as AllowedRole)
        : null;
    };

    type InsertRow = {
      hospitalId: string;
      name: string;
      departmentId: string | null;
      levelId: string | null;
      role: AllowedRole;
      staffId: string | null;
      email: string;
      phone: string | null;
      experience: number | null;
    };

    const inserts: InsertRow[] = [];

    for (const row of rows) {
      const name = get(row, "name");
      const email = get(row, "email");

      // Skip empty lines
      if (!name && !email) continue;

      // Department ID resolution
      let departmentId: string | null = null;
      const depIdVal = get(row, "departmentId");
      const depNameVal = get(row, "department");
      if (depIdVal) {
        departmentId = depIdVal;
      } else if (depNameVal) {
        const found = depNameToId.get(norm(depNameVal));
        departmentId = found ?? null;
      }

      // Level ID resolution
      let levelId: string | null = null;
      const levelIdVal = get(row, "levelId");
      const levelNameVal = get(row, "level");
      if (levelIdVal) {
        levelId = levelIdVal;
      } else if (levelNameVal) {
        const found = lvlNameToId.get(norm(levelNameVal));
        levelId = found ?? null;
      }

      // Role
      const roleRaw = get(row, "role");
      const role = roleFrom(roleRaw) ?? "STAFF";

      // Other fields
      const staffId = get(row, "staffId") || null;
      const phone = get(row, "phone") || null;
      const expRaw = get(row, "experience");
      const experience =
        expRaw === ""
          ? null
          : Number.isFinite(Number(expRaw))
            ? Number(expRaw)
            : null;

      // Minimal validation: must have name + email
      if (!name || !email) continue;

      inserts.push({
        hospitalId,
        name,
        departmentId,
        levelId,
        role,
        staffId,
        email: email.toLowerCase(),
        phone,
        experience,
      });
    }

    // If nothing to process
    if (!inserts.length) {
      return NextResponse.json(
        {
          inserted: 0,
          // totals for clarity
          skippedExistingEmail: 0,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
          duplicateInFileEmail: 0,
          duplicateInFileStaffId: 0,
          duplicateInFilePhone: 0,
        },
        { status: 200 }
      );
    }

    // -----------------------------
    // 3) Friendly duplicate handling
    // -----------------------------

    // 3a) Deduplicate WITHIN FILE (email, then staffId, then phone)
    let duplicateInFileEmail = 0;
    let duplicateInFileStaffId = 0;
    let duplicateInFilePhone = 0;

    // by email (lower-cased)
    const seenEmail = new Set<string>();
    const afterEmail: InsertRow[] = [];
    for (const r of inserts) {
      const key = r.email;
      if (!key) continue;
      if (seenEmail.has(key)) {
        duplicateInFileEmail++;
        continue;
      }
      seenEmail.add(key);
      afterEmail.push(r);
    }

    if (!afterEmail.length) {
      return NextResponse.json(
        {
          inserted: 0,
          skippedExistingEmail: 0,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
        },
        { status: 200 }
      );
    }

    // by staffId (non-empty)
    const seenStaffId = new Set<string>();
    const afterStaffId: InsertRow[] = [];
    for (const r of afterEmail) {
      if (r.staffId && r.staffId.trim() !== "") {
        if (seenStaffId.has(r.staffId)) {
          duplicateInFileStaffId++;
          continue;
        }
        seenStaffId.add(r.staffId);
      }
      afterStaffId.push(r);
    }

    if (!afterStaffId.length) {
      return NextResponse.json(
        {
          inserted: 0,
          skippedExistingEmail: 0,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
        },
        { status: 200 }
      );
    }

    // by phone (normalized for file-level detection)
    const seenPhone = new Set<string>();
    const afterPhone: InsertRow[] = [];
    for (const r of afterStaffId) {
      if (r.phone && r.phone.trim() !== "") {
        const normPhone = normalizePhoneInFile(r.phone);
        if (seenPhone.has(normPhone)) {
          duplicateInFilePhone++;
          continue;
        }
        seenPhone.add(normPhone);
      }
      afterPhone.push(r);
    }

    if (!afterPhone.length) {
      return NextResponse.json(
        {
          inserted: 0,
          skippedExistingEmail: 0,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
        },
        { status: 200 }
      );
    }

    // 3b) Skip rows that already exist in DB for each unique field
    // EMAIL
    const emailList = afterPhone.map((r) => r.email).filter(Boolean);
    const emailChunks = chunk(emailList, 1000);
    const existingEmails = new Set<string>();
    for (const c of emailChunks) {
      const { data: ex, error: exErr } = await supabase
        .from("staff")
        .select("email")
        .eq("hospitalId", hospitalId)
        .in("email", c);
      if (exErr)
        return NextResponse.json({ error: exErr.message }, { status: 500 });
      for (const row of ex ?? [])
        if (hasEmailKey(row) && row.email)
          existingEmails.add(row.email.toLowerCase());
    }
    let filtered = afterPhone.filter((r) => !existingEmails.has(r.email));
    const skippedExistingEmail = existingEmails.size;

    if (!filtered.length) {
      return NextResponse.json(
        {
          inserted: 0,
          skippedExistingEmail,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
        },
        { status: 200 }
      );
    }

    // STAFF ID (exact match, non-empty)
    const staffIdList = filtered
      .map((r) => r.staffId)
      .filter((v): v is string => !!v && v.trim() !== "");
    const staffIdChunks = chunk(staffIdList, 1000);
    const existingStaffIds = new Set<string>();
    for (const c of staffIdChunks) {
      const { data: ex, error: exErr } = await supabase
        .from("staff")
        .select("staffId")
        .eq("hospitalId", hospitalId)
        .in("staffId", c);
      if (exErr)
        return NextResponse.json({ error: exErr.message }, { status: 500 });
      for (const row of ex ?? [])
        if (hasStaffIdKey(row) && row.staffId)
          existingStaffIds.add(row.staffId);
    }
    filtered = filtered.filter(
      (r) => !(r.staffId && existingStaffIds.has(r.staffId))
    );
    const skippedExistingStaffId = existingStaffIds.size;

    if (!filtered.length) {
      return NextResponse.json(
        {
          inserted: 0,
          skippedExistingEmail,
          skippedExistingStaffId,
          skippedExistingPhone: 0,
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
        },
        { status: 200 }
      );
    }

    // PHONE (exact match, non-empty). Note: DB format may differ; we use exact match.
    const phoneList = filtered
      .map((r) => r.phone)
      .filter((v): v is string => !!v && v.trim() !== "");
    const phoneChunks = chunk(phoneList, 1000);
    const existingPhones = new Set<string>();
    for (const c of phoneChunks) {
      const { data: ex, error: exErr } = await supabase
        .from("staff")
        .select("phone")
        .eq("hospitalId", hospitalId)
        .in("phone", c);
      if (exErr)
        return NextResponse.json({ error: exErr.message }, { status: 500 });
      for (const row of ex ?? [])
        if (hasPhoneKey(row) && row.phone) existingPhones.add(row.phone);
    }
    const toInsert = filtered.filter(
      (r) => !(r.phone && existingPhones.has(r.phone))
    );
    const skippedExistingPhone = existingPhones.size;

    if (!toInsert.length) {
      return NextResponse.json(
        {
          inserted: 0,
          skippedExistingEmail,
          skippedExistingStaffId,
          skippedExistingPhone,
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
        },
        { status: 200 }
      );
    }

    // 3c) Insert only brand-new rows
    const { data: inserted, error: insErr } = await supabase
      .from("staff")
      .insert(toInsert)
      .select("id");

    if (insErr) {
      const friendly = /duplicate key|unique/i.test(insErr.message)
        ? "Some values already exist. We skipped those."
        : insErr.message;
      return NextResponse.json({ error: friendly }, { status: 409 });
    }

    return NextResponse.json({
      inserted: inserted?.length ?? 0,
      skippedExistingEmail,
      skippedExistingStaffId,
      skippedExistingPhone,
      duplicateInFileEmail,
      duplicateInFileStaffId,
      duplicateInFilePhone,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
