// // app/api/schedule/runs/[runId]/route.ts
// import { NextRequest, NextResponse } from "next/server";
// import { prisma } from "@/server/prisma";
// import { cookies } from "next/headers";
// import { createServerClient, type CookieOptions } from "@supabase/ssr";

// export const runtime = "nodejs";

// type CookieValue = { value?: string } | undefined;
// type CookieStoreLike = {
//   get: (name: string) => CookieValue;
//   set?: (name: string, value: string, options?: CookieOptions) => void;
// };

// function isWritable(
//   store: CookieStoreLike
// ): store is Required<CookieStoreLike> {
//   return typeof store.set === "function";
// }

// interface UserContext {
//   userId: string;
//   hospitalId: string;
//   role: string;
//   staff: unknown; // Staff record or null
// }

// async function getUserContext(): Promise<UserContext> {
//   const raw = await cookies();
//   const cookieStore = raw as unknown as CookieStoreLike;

//   const supabase = createServerClient(
//     process.env.NEXT_PUBLIC_SUPABASE_URL!,
//     process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
//     {
//       cookies: {
//         get(name: string) {
//           return cookieStore.get(name)?.value;
//         },
//         set(name: string, value: string, options?: CookieOptions) {
//           if (isWritable(cookieStore)) cookieStore.set(name, value, options);
//         },
//         remove(name: string, options?: CookieOptions) {
//           if (isWritable(cookieStore))
//             cookieStore.set(name, "", { ...options, maxAge: 0 });
//         },
//       },
//     }
//   );

//   const {
//     data: { user },
//     error,
//   } = await supabase.auth.getUser();

//   if (error || !user) {
//     throw new Error("notAuthenticated");
//   }

//   const profile = await prisma.profile.findUnique({
//     where: { id: user.id },
//     include: { staff: true },
//   });

//   if (!profile?.hospitalId) throw new Error("hospitalNotFound");

//   return {
//     userId: user.id,
//     hospitalId: profile.hospitalId,
//     role: profile.role,
//     staff: profile.staff,
//   };
// }

// async function validateSchedulerForDepartment(
//   userContext: UserContext,
//   departmentId: string
// ): Promise<boolean> {
//   const { role, staff } = userContext;

//   if (role === "admin") return true;

//   if (role === "scheduler" && staff) {
//     const staffRecord = staff as { role?: string; departmentId?: string };
//     if (
//       staffRecord.role === "SCHEDULER" &&
//       staffRecord.departmentId === departmentId
//     ) {
//       return true;
//     }
//   }

//   return false;
// }

// /**
//  * NOTE: params is declared as non-optional Promise<{ runId: string }>
//  * (this matches Next's generated types which expect Promise<any>).
//  */
// export async function GET(
//   req: NextRequest,
//   {
//     params,
//   }: {
//     params: Promise<{ runId: string }>; // <-- non-optional Promise form
//   }
// ) {
//   try {
//     // Await the params. 'await' accepts both a Promise or a plain object at runtime.
//     const resolvedParams = await params;
//     const runId = (resolvedParams?.runId ?? "") as string;
//     if (!runId) {
//       return NextResponse.json({ error: "Missing runId" }, { status: 400 });
//     }

//     const userContext = await getUserContext();

//     // Get the run with department info
//     const run = await prisma.scheduleRun.findUnique({
//       where: { id: runId },
//       include: {
//         department: { select: { name: true } },
//         hospital: { select: { name: true } },
//       },
//     });

//     if (!run) {
//       return NextResponse.json({ error: "Run not found" }, { status: 404 });
//     }

//     // Check if user has access to this department
//     const isValid = await validateSchedulerForDepartment(
//       userContext,
//       run.departmentId
//     );
//     if (!isValid) {
//       return NextResponse.json(
//         { error: "Not authorized for this department" },
//         { status: 403 }
//       );
//     }

//     // Get assignments with staff name and template code
//     const assignments = await prisma.assignment.findMany({
//       where: { runId },
//       include: {
//         staff: { select: { name: true, email: true } },
//         template: { select: { code: true } },
//       },
//       orderBy: [{ date: "asc" }, { staff: { name: "asc" } }],
//     });

//     return NextResponse.json({
//       run,
//       assignments: assignments.map((a) => ({
//         id: a.id,
//         staffId: a.staffId,
//         staffName: a.staff.name,
//         staffEmail: a.staff.email,
//         date: a.date,
//         templateId: a.templateId,
//         templateCode: a.template.code,
//         departmentId: a.departmentId,
//         locked: a.locked,
//       })),
//     });
//   } catch (error: unknown) {
//     console.error(error);
//     const err = error as Error;
//     if (err.message === "notAuthenticated") {
//       return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
//     }
//     if (err.message === "hospitalNotFound") {
//       return NextResponse.json(
//         { error: "Hospital not found" },
//         { status: 404 }
//       );
//     }
//     return NextResponse.json(
//       { error: "Internal server error" },
//       { status: 500 }
//     );
//   }
// }
