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

type RowIdName = { id: string | number; name: string | null };
const isRowIdName = (v: unknown): v is RowIdName => {
  if (v == null || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return "id" in r && "name" in r;
};

type RowEmail = { email: string | null };
const isRowEmail = (v: unknown): v is RowEmail => {
  if (v == null || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return "email" in r;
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
    // In some setups, cookies() is typed async—await it if so.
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

    // create missing departments
    if (newDeptNames.length) {
      const upsertRows = newDeptNames.map((name) => ({
        hospitalId,
        name,
      }));
      const { data, error } = await supabase
        .from("departments")
        .upsert(upsertRows, { onConflict: "hospitalId,name" })
        .select("id,name");
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
      for (const r of data ?? []) {
        if (isRowIdName(r) && r.name) {
          depNameToId.set(norm(r.name), String(r.id));
        }
      }
    }

    // create missing levels
    if (newLevelNames.length) {
      const upsertRows = newLevelNames.map((name) => ({
        hospitalId,
        name,
      }));
      const { data, error } = await supabase
        .from("levels")
        .upsert(upsertRows, { onConflict: "hospitalId,name" })
        .select("id,name");
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
      for (const r of data ?? []) {
        if (isRowIdName(r) && r.name) {
          lvlNameToId.set(norm(r.name), String(r.id));
        }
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

    if (!inserts.length) {
      return NextResponse.json(
        { inserted: 0, skippedExisting: 0, duplicateInFile: 0 },
        { status: 200 }
      );
    }

    // 3) Friendly duplicate handling

    // 3a) Deduplicate within the uploaded file (by email)
    let duplicateInFile = 0;
    const seen = new Set<string>();
    const uniqueInserts: InsertRow[] = [];
    for (const r of inserts) {
      if (!r.email) continue;
      if (seen.has(r.email)) {
        duplicateInFile++;
        continue;
      }
      seen.add(r.email);
      uniqueInserts.push(r);
    }

    if (!uniqueInserts.length) {
      return NextResponse.json(
        { inserted: 0, skippedExisting: 0, duplicateInFile },
        { status: 200 }
      );
    }

    // 3b) Find existing emails in DB and skip them (avoid unique violation)
    const emails = uniqueInserts.map((r) => r.email);
    const chunks = chunk(emails, 1000);
    const existingSet = new Set<string>();

    for (const c of chunks) {
      const { data: ex, error: exErr } = await supabase
        .from("staff")
        .select("email")
        .eq("hospitalId", hospitalId)
        .in("email", c);

      if (exErr) {
        return NextResponse.json({ error: exErr.message }, { status: 500 });
      }
      for (const row of ex ?? []) {
        if (isRowEmail(row) && row.email) {
          existingSet.add(row.email.toLowerCase());
        }
      }
    }

    const toInsert = uniqueInserts.filter((r) => !existingSet.has(r.email));
    const skippedExisting = existingSet.size;

    if (!toInsert.length) {
      return NextResponse.json(
        { inserted: 0, skippedExisting, duplicateInFile },
        { status: 200 }
      );
    }

    // 3c) Insert only brand-new rows
    const { data: inserted, error: insErr } = await supabase
      .from("staff")
      .insert(toInsert)
      .select("id");

    if (insErr) {
      // Fallback: if DB still reports duplicates, return a friendly 409
      const friendly = /duplicate key|unique/i.test(insErr.message)
        ? "Some emails already exist. We skipped those."
        : insErr.message;
      return NextResponse.json({ error: friendly }, { status: 409 });
    }

    return NextResponse.json({
      inserted: inserted?.length ?? 0,
      skippedExisting,
      duplicateInFile,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
