// app/api/register-scheduler/route.ts
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { prisma } from "@/lib/prisma";
import { AppRole, JobRole } from "@/generated/prisma";

export const runtime = "nodejs";

type RegisterSchedulerBody = {
  email: string;
  password: string;
  hospitalName: string;
  departmentName: string;
};

type CookieValue = { value?: string } | undefined;
type CookieStoreLike = {
  get: (name: string) => CookieValue;
  set?: (name: string, value: string, options?: CookieOptions) => void;
};

function isWritable(
  store: CookieStoreLike
): store is Required<CookieStoreLike> {
  return typeof store.set === "function";
}

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<RegisterSchedulerBody>;
  const { email, password, hospitalName, departmentName } = body;

  if (!email || !password || !hospitalName || !departmentName) {
    return NextResponse.json(
      {
        ok: false,
        error: "invalid_request",
        detail:
          "email, password, hospitalName and departmentName are all required.",
      },
      { status: 400 }
    );
  }

  // In Next 15 server contexts, cookies() can be Promise-like, so await it
  const raw = await cookies();
  const cookieStore = raw as unknown as CookieStoreLike;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options?: CookieOptions) {
          if (isWritable(cookieStore)) cookieStore.set(name, value, options);
        },
        remove(name: string, options?: CookieOptions) {
          if (isWritable(cookieStore))
            cookieStore.set(name, "", { ...options, maxAge: 0 });
        },
      },
    }
  );

  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data, error } = await supabaseAdmin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });

  if (error) {
    return NextResponse.json(
      { ok: false, error: "auth_check_failed" },
      { status: 500 }
    );
  }

  const existingUser = data.users.find((u) => u.email === email);

  if (existingUser) {
    return NextResponse.json(
      {
        ok: false,
        error: "email_exists",
        detail: "This email address is already registered.",
      },
      { status: 409 }
    );
  }

  // 1) Sign the scheduler up in Supabase Auth
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/login`,
    },
  });

  if (signUpError || !signUpData?.user) {
    const msg = signUpError?.message?.toLowerCase() ?? "";
    console.log("message from signUpError:");
    console.log(msg);

    if (
      msg.includes("already") ||
      msg.includes("exists") ||
      msg.includes("registered")
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "email_exists",
          detail: "This email address is already registered.",
        },
        { status: 409 } // Conflict
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: "sign_up_failed",
        detail: signUpError?.message ?? "Sign up failed",
      },
      { status: 400 }
    );
  }

  const userId = signUpData.user.id;

  // 2) Create or reuse Hospital + Department + Staff + Profile in a transaction
  try {
    const result = await prisma.$transaction(async (tx) => {
      // a) Find or create hospital by name
      let hospital = await tx.hospital.findFirst({
        where: { name: hospitalName },
      });

      if (!hospital) {
        hospital = await tx.hospital.create({
          data: {
            name: hospitalName,
            // No address in this flow
          },
        });
      }

      // b) Upsert department by (hospitalId, name)
      const department = await tx.department.upsert({
        where: {
          hospitalId_name: {
            hospitalId: hospital.id,
            name: departmentName,
          },
        },
        update: {},
        create: {
          hospitalId: hospital.id,
          name: departmentName,
        },
      });

      // c) Create Staff row for this scheduler
      const staff = await tx.staff.create({
        data: {
          hospitalId: hospital.id,
          departmentId: department.id,
          role: JobRole.SCHEDULER,
          email,
          // name, staffId, phone, etc. can be filled later by the scheduler
        },
      });

      // d) Create Profile linked to this staff and hospital, with scheduler app role
      const profile = await tx.profile.create({
        data: {
          id: userId,
          hospitalId: hospital.id,
          staffId: staff.id,
          role: AppRole.scheduler,
        },
      });

      // Return a trimmed payload
      return {
        hospital: {
          id: hospital.id,
          name: hospital.name,
          address: hospital.address,
          createdAt: hospital.createdAt,
        },
        department: {
          id: department.id,
          name: department.name,
          createdAt: department.createdAt,
        },
        staff: {
          id: staff.id,
          email: staff.email,
          role: staff.role,
          departmentId: staff.departmentId,
          hospitalId: staff.hospitalId,
          createdAt: staff.createdAt,
        },
        profile: {
          id: profile.id,
          role: profile.role,
          hospitalId: profile.hospitalId,
          staffId: profile.staffId,
          createdAt: profile.createdAt,
        },
      };
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (e: unknown) {
    console.error("REGISTER-SCHEDULER TX ERROR:", e);

    const detail =
      e instanceof Error
        ? e.message
        : "Database error creating scheduler profile";

    return NextResponse.json(
      { ok: false, error: "db_error", detail },
      { status: 500 }
    );
  }
}
