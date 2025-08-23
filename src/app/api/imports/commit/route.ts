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
const normalizePhoneInFile = (s: string) => s.replace(/[^\d+]/g, ""); // file-level dedupe only

// ----- Row type guards without `any`
type RowIdName = { id: string | number; name: string | null };
const isRowIdName = (v: unknown): v is RowIdName => {
  if (typeof v !== "object" || v === null) return false;
  const r = v as { id?: unknown; name?: unknown };
  return (
    (typeof r.id === "string" || typeof r.id === "number") &&
    (typeof r.name === "string" || r.name === null)
  );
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

// ----- Per-row skip reasons we return
type SkipReason =
  | "missing_required" // missing name or email
  | "duplicate_in_file_email"
  | "duplicate_in_file_staffId"
  | "duplicate_in_file_phone"
  | "existing_email" // already in DB
  | "existing_staffId"
  | "existing_phone";

type SkippedDetail = {
  index: number; // 0-based index in the uploaded rows array (after client deletions)
  email?: string | null;
  staffId?: string | null;
  phone?: string | null;
  reasons: SkipReason[];
};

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

    // 2) Stage rows for insert, tracking source index (NOT inserted!)
    type WorkingRow = {
      srcIndex: number; // keep only in memory for reporting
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

    const working: WorkingRow[] = [];
    const skippedDetails: SkippedDetail[] = [];

    // Role resolution helper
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

    rows.forEach((row, idx) => {
      const name = get(row, "name");
      const email = get(row, "email");
      if (!name || !email) {
        skippedDetails.push({
          index: idx,
          email,
          staffId: get(row, "staffId") || null,
          phone: get(row, "phone") || null,
          reasons: ["missing_required"],
        });
        return;
      }

      // Department
      let departmentId: string | null = null;
      const depIdVal = get(row, "departmentId");
      const depNameVal = get(row, "department");
      if (depIdVal) {
        departmentId = depIdVal;
      } else if (depNameVal) {
        const found = depNameToId.get(norm(depNameVal));
        departmentId = found ?? null;
      }

      // Level
      let levelId: string | null = null;
      const levelIdVal = get(row, "levelId");
      const levelNameVal = get(row, "level");
      if (levelIdVal) {
        levelId = levelIdVal;
      } else if (levelNameVal) {
        const found = lvlNameToId.get(norm(levelNameVal));
        levelId = found ?? null;
      }

      const roleRaw = get(row, "role");
      const role = roleFrom(roleRaw) ?? "STAFF";

      const staffId = get(row, "staffId") || null;
      const phone = get(row, "phone") || null;
      const expRaw = get(row, "experience");
      const experience =
        expRaw === ""
          ? null
          : Number.isFinite(Number(expRaw))
            ? Number(expRaw)
            : null;

      working.push({
        srcIndex: idx,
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
    });

    if (!working.length) {
      return NextResponse.json({
        inserted: 0,
        skippedDetails,
        summary: {
          duplicateInFileEmail: 0,
          duplicateInFileStaffId: 0,
          duplicateInFilePhone: 0,
          skippedExistingEmail: 0,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
        },
      });
    }

    // -----------------------------
    // 3) Duplicate handling
    // -----------------------------

    // 3a) Deduplicate WITHIN FILE (email -> staffId -> phone), recording reasons
    let duplicateInFileEmail = 0;
    let duplicateInFileStaffId = 0;
    let duplicateInFilePhone = 0;

    // email
    const seenEmail = new Map<string, number>(); // email -> first srcIndex
    const afterEmail: WorkingRow[] = [];
    for (const r of working) {
      const key = r.email;
      const first = seenEmail.get(key);
      if (typeof first === "number") {
        duplicateInFileEmail++;
        skippedDetails.push({
          index: r.srcIndex,
          email: r.email,
          staffId: r.staffId,
          phone: r.phone,
          reasons: ["duplicate_in_file_email"],
        });
        continue;
      }
      seenEmail.set(key, r.srcIndex);
      afterEmail.push(r);
    }
    if (!afterEmail.length) {
      return NextResponse.json({
        inserted: 0,
        skippedDetails,
        summary: {
          duplicateInFileEmail,
          duplicateInFileStaffId: 0,
          duplicateInFilePhone: 0,
          skippedExistingEmail: 0,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
        },
      });
    }

    // staffId (non-empty)
    const seenStaffId = new Map<string, number>();
    const afterStaffId: WorkingRow[] = [];
    for (const r of afterEmail) {
      if (r.staffId && r.staffId.trim() !== "") {
        const first = seenStaffId.get(r.staffId);
        if (typeof first === "number") {
          duplicateInFileStaffId++;
          skippedDetails.push({
            index: r.srcIndex,
            email: r.email,
            staffId: r.staffId,
            phone: r.phone,
            reasons: ["duplicate_in_file_staffId"],
          });
          continue;
        }
        seenStaffId.set(r.staffId, r.srcIndex);
      }
      afterStaffId.push(r);
    }
    if (!afterStaffId.length) {
      return NextResponse.json({
        inserted: 0,
        skippedDetails,
        summary: {
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone: 0,
          skippedExistingEmail: 0,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
        },
      });
    }

    // phone (normalized for file-level)
    const seenPhone = new Map<string, number>();
    const afterPhone: WorkingRow[] = [];
    for (const r of afterStaffId) {
      if (r.phone && r.phone.trim() !== "") {
        const key = normalizePhoneInFile(r.phone);
        const first = seenPhone.get(key);
        if (typeof first === "number") {
          duplicateInFilePhone++;
          skippedDetails.push({
            index: r.srcIndex,
            email: r.email,
            staffId: r.staffId,
            phone: r.phone,
            reasons: ["duplicate_in_file_phone"],
          });
          continue;
        }
        seenPhone.set(key, r.srcIndex);
      }
      afterPhone.push(r);
    }
    if (!afterPhone.length) {
      return NextResponse.json({
        inserted: 0,
        skippedDetails,
        summary: {
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
          skippedExistingEmail: 0,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
        },
      });
    }

    // 3b) Skip rows that already exist in DB for each unique field
    // EMAIL
    const emailChunks = chunk(
      afterPhone.map((r) => r.email),
      1000
    );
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
    let filtered = afterPhone.filter((r) => {
      const exists = existingEmails.has(r.email);
      if (exists) {
        skippedDetails.push({
          index: r.srcIndex,
          email: r.email,
          staffId: r.staffId,
          phone: r.phone,
          reasons: ["existing_email"],
        });
      }
      return !exists;
    });
    const skippedExistingEmail = existingEmails.size;
    if (!filtered.length) {
      return NextResponse.json({
        inserted: 0,
        skippedDetails,
        summary: {
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
          skippedExistingEmail,
          skippedExistingStaffId: 0,
          skippedExistingPhone: 0,
        },
      });
    }

    // STAFF ID (exact match, non-empty)
    const staffIdVals = Array.from(
      new Set(
        filtered
          .map((r) => r.staffId)
          .filter((v): v is string => !!v && v.trim() !== "")
      )
    );
    const staffIdChunks = chunk(staffIdVals, 1000);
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
    filtered = filtered.filter((r) => {
      const exists = !!r.staffId && existingStaffIds.has(r.staffId);
      if (exists) {
        skippedDetails.push({
          index: r.srcIndex,
          email: r.email,
          staffId: r.staffId,
          phone: r.phone,
          reasons: ["existing_staffId"],
        });
      }
      return !exists;
    });
    const skippedExistingStaffId = existingStaffIds.size;
    if (!filtered.length) {
      return NextResponse.json({
        inserted: 0,
        skippedDetails,
        summary: {
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
          skippedExistingEmail,
          skippedExistingStaffId,
          skippedExistingPhone: 0,
        },
      });
    }

    // PHONE (exact match, non-empty)
    const phoneVals = Array.from(
      new Set(
        filtered
          .map((r) => r.phone)
          .filter((v): v is string => !!v && v.trim() !== "")
      )
    );
    const phoneChunks = chunk(phoneVals, 1000);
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
    const toInsertWorking = filtered.filter((r) => {
      const exists = !!r.phone && existingPhones.has(r.phone);
      if (exists) {
        skippedDetails.push({
          index: r.srcIndex,
          email: r.email,
          staffId: r.staffId,
          phone: r.phone,
          reasons: ["existing_phone"],
        });
      }
      return !exists;
    });
    const skippedExistingPhone = existingPhones.size;

    if (!toInsertWorking.length) {
      return NextResponse.json({
        inserted: 0,
        skippedDetails,
        summary: {
          duplicateInFileEmail,
          duplicateInFileStaffId,
          duplicateInFilePhone,
          skippedExistingEmail,
          skippedExistingStaffId,
          skippedExistingPhone,
        },
      });
    }

    // 3c) Insert only brand-new rows
    // IMPORTANT: strip srcIndex before inserting (it's NOT a DB column)
    const insertPayload = toInsertWorking.map(({ srcIndex, ...rest }) => rest);

    const { data: inserted, error: insErr } = await supabase
      .from("staff")
      .insert(insertPayload)
      .select("id");

    if (insErr) {
      const friendly = /duplicate key|unique/i.test(insErr.message)
        ? "Some values already exist. We skipped those."
        : insErr.message;
      return NextResponse.json({ error: friendly }, { status: 409 });
    }

    return NextResponse.json({
      inserted: inserted?.length ?? 0,
      skippedDetails,
      summary: {
        duplicateInFileEmail,
        duplicateInFileStaffId,
        duplicateInFilePhone,
        skippedExistingEmail,
        skippedExistingStaffId,
        skippedExistingPhone,
      },
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
