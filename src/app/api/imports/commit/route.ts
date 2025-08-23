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

    // Helpers to locate a mapped column
    const colFor = (target: TargetField) => {
      const found = Object.entries(mapping).find(([, v]) => v === target)?.[0];
      return typeof found !== "undefined" ? Number(found) : NaN;
    };
    const get = (row: string[], target: TargetField) => {
      const idx = colFor(target);
      return Number.isFinite(idx) ? String(row[idx] ?? "").trim() : "";
    };

    // 1) Ensure any "new" departments/levels exist; build name->id maps
    //    (If you have a uniqueness constraint (hospitalId, name), upsert is safe.)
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

    // existing choices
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
        depNameToId.set(norm(r.name), String(r.id));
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
        lvlNameToId.set(norm(r.name), String(r.id));
      }
    }

    // 2) Build final inserts for staff
    const inserts: Array<{
      hospitalId: string;
      name: string;
      departmentId: string | null;
      levelId: string | null;
      role: AllowedRole;
      staffId: string | null;
      email: string;
      phone: string | null;
      experience: number | null;
    }> = [];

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
        departmentId = found ?? null; // if not found after reconcile, null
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
        { inserted: 0, skipped: rows.length },
        { status: 200 }
      );
    }

    // 3) Insert staff (change table name if yours differs)
    const { data: inserted, error: insErr } = await supabase
      .from("staff")
      .insert(inserts)
      .select("id");

    if (insErr) {
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    return NextResponse.json({ inserted: inserted?.length ?? 0 });
  } catch (e: unknown) {
    if (e instanceof Error) {
      return NextResponse.json({ error: e.message }, { status: 500 });
    } else {
      return NextResponse.json({ error: "Server error" }, { status: 500 });
    }
  }
}
