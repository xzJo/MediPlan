// app/api/imports/commit/route.ts
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getUserRole } from "@/lib/auth/getUserRole";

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
  mapping: Record<number, TargetField>;
  resolve?: ResolvePayload;
};

const ALLOWED_ROLES: AllowedRole[] = ["STAFF", "SCHEDULER"];
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const normalizePhoneInFile = (s: string) => s.replace(/[^\d+]/g, "");

// ---------- Chinese/Arabic numerals & experience parsing ----------
function parseChineseNumeralInt(s: string): number | null {
  const digit: Record<string, number> = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  const unit: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

  let section = 0;
  let num = 0;
  let seen = false;

  for (const ch of Array.from(s)) {
    if (ch in digit) {
      num = digit[ch];
      seen = true;
    } else if (ch in unit) {
      const u = unit[ch];
      section += (num === 0 ? 1 : num) * u; // "十" => 10
      num = 0;
      seen = true;
    }
  }
  const val = section + num;
  return seen ? val : null;
}

function parseCnOrArabicNumber(token: string): number | null {
  const t = token.trim();
  if (/\d/.test(t)) {
    const n = Number(t.replace(/,/g, "."));
    return Number.isFinite(n) ? n : null;
  }
  return parseChineseNumeralInt(t);
}

function parseExperienceInput(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  {
    const m = s.match(
      /([零〇一二两三四五六七八九十百千\d.,]+)\s*年\s*([零〇一二两三四五六七八九十百千\d.,]+)\s*个?[個]?\s*月/
    );
    if (m) {
      const years = parseCnOrArabicNumber(m[1]);
      const months = parseCnOrArabicNumber(m[2]);
      if (years !== null && months !== null) return years + months / 12;
    }
  }
  {
    const m = s.match(/([零〇一二两三四五六七八九十百千\d.,]+)\s*年/);
    if (m) {
      const years = parseCnOrArabicNumber(m[1]);
      if (years !== null) {
        const hasHalfYear = /年\s*半/.test(s);
        return years + (hasHalfYear ? 0.5 : 0);
      }
    }
  }
  {
    const m = s.match(
      /([零〇一二两三四五六七八九十百千\d.,]+)\s*个?[個]?\s*月/
    );
    if (m) {
      const months = parseCnOrArabicNumber(m[1]);
      if (months !== null) return months / 12;
    }
  }
  if (/半年/.test(s)) return 0.5;

  const direct = Number(s.replace(/,/g, "."));
  if (Number.isFinite(direct)) return direct;

  const frac = s.match(/(\d+)\s*\/\s*(\d+)/);
  if (frac) {
    const a = Number(frac[1]);
    const b = Number(frac[2]);
    if (b !== 0) return a / b;
  }

  const hasHalf = /半/.test(s);
  const cn = s.match(/([零〇一二两三四五六七八九十百千]+)/);
  if (cn) {
    const base = parseChineseNumeralInt(cn[1]);
    if (base !== null) return base + (hasHalf ? 0.5 : 0);
  }

  const num = s.replace(/,/g, ".").match(/-?\d+(\.\d+)?/);
  if (num) {
    const n = Number(num[0]);
    if (Number.isFinite(n)) return n + (hasHalf ? 0.5 : 0);
  }
  return null;
}

// ---------- Type guards for DB rows ----------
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

type SkipReason =
  | "missing_required" // used when required email is missing
  | "duplicate_in_file_email"
  | "duplicate_in_file_staffId"
  | "duplicate_in_file_phone"
  | "existing_email"
  | "existing_staffId"
  | "existing_phone";

type SkippedDetail = {
  index: number;
  email?: string | null;
  staffId?: string | null;
  phone?: string | null;
  reasons: SkipReason[];
};

export async function POST(req: Request) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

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
    const cookieStore = cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          async get(name) {
            return (await cookieStore).get(name)?.value;
          },
          set() {},
          remove() {},
        },
      }
    );

    // Who is calling?
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    // Hospital + app role + staffId from profiles
    const { data: profile, error: profErr } = await supabase
      .from("profiles")
      .select("hospitalId, role, staffId")
      .single();

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 500 });
    }

    const hospitalId = profile?.hospitalId ?? null;
    const currentRole = String(profile?.role ?? "");

    if (!hospitalId) {
      return NextResponse.json(
        { error: "No hospital context" },
        { status: 400 }
      );
    }

    // Only admin & scheduler can import
    if (currentRole !== "admin" && currentRole !== "scheduler") {
      return NextResponse.json(
        { error: "Not allowed to import staff" },
        { status: 403 }
      );
    }

    // For scheduler: find their departmentId
    let schedulerDepartmentId: string | null = null;

    if (currentRole === "scheduler") {
      // Prefer staffId from profile
      if (profile?.staffId) {
        const { data: staffRow } = await supabase
          .from("staff")
          .select("departmentId")
          .eq("id", profile.staffId)
          .maybeSingle();
        schedulerDepartmentId =
          (staffRow as { departmentId?: string } | null)?.departmentId ?? null;
      }

      // Fallback: by email + hospital
      if (!schedulerDepartmentId && user.email) {
        const { data: staffByEmail } = await supabase
          .from("staff")
          .select("departmentId")
          .eq("hospitalId", hospitalId)
          .eq("email", user.email)
          .maybeSingle();
        schedulerDepartmentId =
          (staffByEmail as { departmentId?: string } | null)?.departmentId ??
          null;
      }

      if (!schedulerDepartmentId) {
        return NextResponse.json(
          {
            error: "scheduler_department_missing",
            detail:
              "Scheduler is not linked to a department; cannot import staff.",
          },
          { status: 400 }
        );
      }
    }

    // ---------- Handle "create new" for departments/levels ----------
    const depResolve = resolve.department ?? {};
    const lvlResolve = resolve.level ?? {};

    const newDeptNames = Object.entries(depResolve)
      .filter(([, v]) => v.type === "new")
      .map(([raw]) => raw);

    const newLevelNames = Object.entries(lvlResolve)
      .filter(([, v]) => v.type === "new")
      .map(([raw]) => raw);

    if (newDeptNames.length) {
      const { error } = await supabase.from("departments").upsert(
        newDeptNames.map((name) => ({ hospitalId, name })),
        {
          onConflict: "hospitalId,name",
        }
      );
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (newLevelNames.length) {
      const { error } = await supabase.from("levels").upsert(
        newLevelNames.map((name) => ({ hospitalId, name })),
        {
          onConflict: "hospitalId,name",
        }
      );
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // ---------- Build full name->id maps ----------
    const depNameToId = new Map<string, string>();
    {
      const { data, error } = await supabase
        .from("departments")
        .select("id,name")
        .eq("hospitalId", hospitalId);
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
      for (const r of data ?? []) {
        if (isRowIdName(r) && r.name)
          depNameToId.set(norm(r.name), String(r.id));
      }
    }

    const lvlNameToId = new Map<string, string>();
    {
      const { data, error } = await supabase
        .from("levels")
        .select("id,name")
        .eq("hospitalId", hospitalId);
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
      for (const r of data ?? []) {
        if (isRowIdName(r) && r.name)
          lvlNameToId.set(norm(r.name), String(r.id));
      }
    }

    // ---------- Stage rows ----------
    type WorkingRow = {
      srcIndex: number;
      hospitalId: string;
      name: string | null; // <- now nullable
      departmentId: string | null;
      levelId: string | null;
      role: AllowedRole;
      staffId: string | null;
      email: string;
      phone: string | null;
      experience: number | null;
    };

    const roleResolve = resolve.role ?? {};
    const roleFrom = (raw: string): AllowedRole | null => {
      if (!raw) return null;
      const resolved = roleResolve[raw];
      if (resolved) return resolved;
      const up = raw.toUpperCase();
      return (ALLOWED_ROLES as readonly string[]).includes(up as AllowedRole)
        ? (up as AllowedRole)
        : null;
    };

    const getCol = (row: string[], t: TargetField) => {
      const idx = Number(Object.entries(mapping).find(([, v]) => v === t)?.[0]);
      return Number.isFinite(idx) ? String(row[idx] ?? "").trim() : "";
    };

    const working: WorkingRow[] = [];
    const skippedDetails: SkippedDetail[] = [];

    rows.forEach((row, idx) => {
      const nameRaw = getCol(row, "name");
      const email = getCol(row, "email");

      // Only email is required
      if (!email) {
        skippedDetails.push({
          index: idx,
          email: null,
          staffId: getCol(row, "staffId") || null,
          phone: getCol(row, "phone") || null,
          reasons: ["missing_required"],
        });
        return;
      }

      // Department (from file / resolve)
      let departmentId: string | null = null;
      const depIdVal = getCol(row, "departmentId");
      const depNameVal = getCol(row, "department");
      if (depIdVal) {
        departmentId = depIdVal;
      } else if (depNameVal) {
        const found = depNameToId.get(norm(depNameVal));
        departmentId = found ?? null;
      }

      // Level
      let levelId: string | null = null;
      const levelIdVal = getCol(row, "levelId");
      const levelNameVal = getCol(row, "level");
      if (levelIdVal) {
        levelId = levelIdVal;
      } else if (levelNameVal) {
        const found = lvlNameToId.get(norm(levelNameVal));
        levelId = found ?? null;
      }

      const staffId = getCol(row, "staffId") || null;
      const phone = getCol(row, "phone") || null;
      let role = roleFrom(getCol(row, "role")) ?? "STAFF";
      const experience = parseExperienceInput(getCol(row, "experience"));

      // 🔒 If caller is scheduler, override dept + role
      if (currentRole === "scheduler") {
        departmentId = schedulerDepartmentId!; // same department as scheduler
        role = "STAFF"; // force staff role
      }

      working.push({
        srcIndex: idx,
        hospitalId,
        name: nameRaw || null,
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

    // ---------- In-file duplicates: email → staffId → phone ----------
    let duplicateInFileEmail = 0;
    let duplicateInFileStaffId = 0;
    let duplicateInFilePhone = 0;

    const seenEmail = new Map<string, number>();
    const afterEmail: WorkingRow[] = [];
    for (const r of working) {
      const first = seenEmail.get(r.email);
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
      seenEmail.set(r.email, r.srcIndex);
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

    // ---------- Existing DB duplicates ----------
    // Email
    const emailChunks = chunk(
      afterPhone.map((r) => r.email),
      1000
    );
    const existingEmails = new Set<string>();
    for (const c of emailChunks) {
      const { data: ex, error } = await supabase
        .from("staff")
        .select("email")
        .eq("hospitalId", hospitalId)
        .in("email", c);
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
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

    // Staff ID
    const staffIdVals = Array.from(
      new Set(
        filtered
          .map((r) => r.staffId)
          .filter((v): v is string => !!v && v.trim() !== "")
      )
    );
    const existingStaffIds = new Set<string>();
    for (const c of chunk(staffIdVals, 1000)) {
      const { data: ex, error } = await supabase
        .from("staff")
        .select("staffId")
        .eq("hospitalId", hospitalId)
        .in("staffId", c);
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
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

    // Phone
    const phoneVals = Array.from(
      new Set(
        filtered
          .map((r) => r.phone)
          .filter((v): v is string => !!v && v.trim() !== "")
      )
    );
    const existingPhones = new Set<string>();
    for (const c of chunk(phoneVals, 1000)) {
      const { data: ex, error } = await supabase
        .from("staff")
        .select("phone")
        .eq("hospitalId", hospitalId)
        .in("phone", c);
      if (error)
        return NextResponse.json({ error: error.message }, { status: 500 });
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

    // ---------- Insert brand-new rows (strip srcIndex) ----------
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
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
