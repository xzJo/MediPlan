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

// ---------- Experience parsing helpers ----------

// Parse basic Chinese numeral up to thousands: 零/〇, 一..九, 两, 十/百/千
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

  const total = 0;
  let section = 0;
  let num = 0;
  let seen = false;

  for (const ch of Array.from(s)) {
    if (ch in digit) {
      num = digit[ch];
      seen = true;
    } else if (ch in unit) {
      const u = unit[ch];
      section += (num === 0 ? 1 : num) * u; // e.g. "十" => 10
      num = 0;
      seen = true;
    } else {
      // ignore non-numeral chars
    }
  }

  const val = total + section + num;
  return seen ? val : null;
}

function parseCnOrArabicNumber(token: string): number | null {
  const t = token.trim();
  // Arabic (supports decimals & comma decimals)
  if (/\d/.test(t)) {
    const n = Number(t.replace(/,/g, "."));
    return Number.isFinite(n) ? n : null;
  }
  // Chinese numerals
  return parseChineseNumeralInt(t);
}

// Robust: handles "两年半", "2年3月", "三个月", "半年", "3 yrs", "1/2", "1,5", etc.
function parseExperienceInput(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Prefer structured Chinese patterns first

  // 1) X年Y月 / X年Y个月 (Arabic or Chinese numerals)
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

  // 2) X年(半)?  — "年半" adds 0.5 (e.g., "两年半" => 2.5)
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

  // 3) Y月 / Y个月 — months only
  {
    const m = s.match(
      /([零〇一二两三四五六七八九十百千\d.,]+)\s*个?[個]?\s*月/
    );
    if (m) {
      const months = parseCnOrArabicNumber(m[1]);
      if (months !== null) return months / 12;
    }
  }

  // 4) "半年" => 0.5
  if (/半年/.test(s)) return 0.5;

  // Generic fallbacks

  // A) Direct number (accept comma decimal)
  {
    const direct = Number(s.replace(/,/g, "."));
    if (Number.isFinite(direct)) return direct;
  }

  // B) Fraction like "1/2"
  {
    const frac = s.match(/(\d+)\s*\/\s*(\d+)/);
    if (frac) {
      const a = Number(frac[1]);
      const b = Number(frac[2]);
      if (b !== 0) return a / b;
    }
  }

  // C) Chinese numeral + optional "半"
  {
    const hasHalf = /半/.test(s);
    const cn = s.match(/([零〇一二两三四五六七八九十百千]+)/);
    if (cn) {
      const base = parseChineseNumeralInt(cn[1]);
      if (base !== null) return base + (hasHalf ? 0.5 : 0);
    }

    // D) First Arabic number in the text (+ half if present)
    const num = s.replace(/,/g, ".").match(/-?\d+(\.\d+)?/);
    if (num) {
      const n = Number(num[0]);
      if (Number.isFinite(n)) return n + (hasHalf ? 0.5 : 0);
    }
  }

  return null;
}

// ---------- Type guards for DB rows (no `any`) ----------
type RowIdName = { id: string | number; name: string | null };
const isRowIdName = (v: unknown): v is RowIdName => {
  if (typeof v !== "object" || v === null) return false;
  const r = v as { id?: unknown; name?: unknown };
  const idOk = typeof r.id === "string" || typeof r.id === "number";
  const nameOk = typeof r.name === "string" || r.name === null;
  return idOk && nameOk;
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

// Skipped-row reasons returned to client
type SkipReason =
  | "missing_required"
  | "duplicate_in_file_email"
  | "duplicate_in_file_staffId"
  | "duplicate_in_file_phone"
  | "existing_email"
  | "existing_staffId"
  | "existing_phone";

type SkippedDetail = {
  index: number; // 0-based in the uploaded array (after any client-side deletions)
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
    const cookieStore = cookies(); // NOTE: no 'await' here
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

    // Helpers to locate a mapped column / read a value
    const colFor = (target: TargetField) => {
      const found = Object.entries(mapping).find(([, v]) => v === target)?.[0];
      return typeof found !== "undefined" ? Number(found) : NaN;
    };
    const get = (row: string[], target: TargetField) => {
      const idx = colFor(target);
      return Number.isFinite(idx) ? String(row[idx] ?? "").trim() : "";
    };

    // ---------- Create missing departments/levels per resolve, and index names ----------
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

    // ---------- Stage rows for insert, keep srcIndex ONLY in memory ----------
    type WorkingRow = {
      srcIndex: number;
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
      const resolved = roleResolve[raw];
      if (resolved) return resolved;
      const up = raw.toUpperCase();
      return (ALLOWED_ROLES as readonly string[]).includes(up as AllowedRole)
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
      const experience = parseExperienceInput(expRaw);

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

    // ---------- 3) Duplicate handling ----------

    // 3a) Deduplicate within file: email → staffId → phone
    let duplicateInFileEmail = 0;
    let duplicateInFileStaffId = 0;
    let duplicateInFilePhone = 0;

    // Email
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

    // Staff ID (non-empty)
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

    // Phone (normalized for file-level)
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

    // Existing emails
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
      for (const row of ex ?? []) {
        if (hasEmailKey(row) && row.email)
          existingEmails.add(row.email.toLowerCase());
      }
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

    // Existing staffId (non-empty)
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
      for (const row of ex ?? []) {
        if (hasStaffIdKey(row) && row.staffId)
          existingStaffIds.add(row.staffId);
      }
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

    // Existing phone (non-empty, exact match)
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
      for (const row of ex ?? []) {
        if (hasPhoneKey(row) && row.phone) existingPhones.add(row.phone);
      }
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

    // ---------- 3c) Insert brand-new rows (strip srcIndex before insert) ----------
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
