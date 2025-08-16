// app/api/register-admin/route.ts
import { supabase } from "@/lib/supabaseClient";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { STARTER_DEPARTMENTS } from "@/constants/starterDepartments";

export async function POST(req: Request) {
  const { email, password, hospitalName, hospitalAddress } = await req.json();

  // Step 1: Sign up the admin with Supabase Auth
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
  });

  if (signUpError || !signUpData.user) {
    return NextResponse.json({ error: signUpError?.message }, { status: 400 });
  }

  const userId = signUpData.user.id;

  try {
    // Step 2: Create the Hospital
    const hospital = await prisma.hospital.create({
      data: {
        name: hospitalName,
        address: hospitalAddress || null,
        departments: {
          create: STARTER_DEPARTMENTS.map((name) => ({ name })),
        },
      },
    });

    // Step 3: Create the admin Profile
    await prisma.profile.create({
      data: {
        id: userId,
        hospitalId: hospital.id,
        role: "admin",
      },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "Something went wrong" },
      { status: 500 }
    );
  }
}
