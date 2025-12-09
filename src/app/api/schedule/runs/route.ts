// import { NextRequest, NextResponse } from "next/server";
// import { prisma } from "@/server/prisma";
// import { cookies } from "next/headers";
// import { createServerClient, type CookieOptions } from "@supabase/ssr";
// import { Staff, JobRole, AppRole } from "@/generated/prisma";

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
//   role: AppRole;
//   staff: Staff | null;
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

// // async function validateSchedulerForDepartment(
// //   userContext: UserContext,
// //   departmentId: string
// // ): Promise<boolean> {
// //   const { role, staff, hospitalId } = userContext;

// //   if (role === AppRole.admin) return true;

// //   if (
// //     role === AppRole.scheduler &&
// //     staff?.role === JobRole.SCHEDULER &&
// //     staff.departmentId === departmentId
// //   ) {
// //     return true;
// //   }

// //   return false;
// // }

// // export async function POST(req: NextRequest) {
// //   try {
// //     const userContext = await getUserContext();
// //     const { startDate, endDate, params } = await req.json();

// //     if (!startDate || !endDate) {
// //       return NextResponse.json(
// //         { error: "startDate and endDate are required" },
// //         { status: 400 }
// //       );
// //     }

// //     // Validate date formats
// //     try {
// //       new Date(startDate);
// //       new Date(endDate);
// //     } catch {
// //       return NextResponse.json(
// //         { error: "Invalid date format" },
// //         { status: 400 }
// //       );
// //     }

// //     if (userContext.role !== AppRole.scheduler) {
// //       return NextResponse.json(
// //         { error: "Unauthorized: scheduler role required" },
// //         { status: 403 }
// //       );
// //     }

// //     const departmentId = userContext.staff?.departmentId;
// //     if (!departmentId) {
// //       return NextResponse.json(
// //         { error: "Department not found for user" },
// //         { status: 400 }
// //       );
// //     }

// //     const hospitalId = userContext.hospitalId;

// //     // Create schedule run
// //     const run = await prisma.scheduleRun.create({
// //       data: {
// //         hospitalId,
// //         departmentId,
// //         status: "solving",
// //         startDate: new Date(startDate),
// //         endDate: new Date(endDate),
// //         params: params || {},
// //       },
// //     });

// //     // Call solver asynchronously
// //     const solverUrl = process.env.SOLVER_URL!;
// //     fetch(`${solverUrl}/internal/solve`, {
// //       method: "POST",
// //       headers: { "Content-Type": "application/json" },
// //       body: JSON.stringify({ runId: run.id }),
// //     }).catch((err) => console.error("Solver call failed:", err));

// //     return NextResponse.json({ runId: run.id });
// //   } catch (error: unknown) {
// //     console.error(error);
// //     const err = error as Error;
// //     if (err.message === "notAuthenticated") {
// //       return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
// //     }
// //     if (err.message === "hospitalNotFound") {
// //       return NextResponse.json(
// //         { error: "Hospital not found" },
// //         { status: 404 }
// //       );
// //     }
// //     return NextResponse.json(
// //       { error: "Internal server error" },
// //       { status: 500 }
// //     );
// //   }
// // }

// // export async function GET(req: NextRequest) {
// //   try {
// //     const userContext = await getUserContext();
// //     const { searchParams } = new URL(req.url);
// //     const departmentId = searchParams.get("departmentId");
// //     const limit = parseInt(searchParams.get("limit") || "10");

// //     if (!departmentId) {
// //       return NextResponse.json(
// //         { error: "departmentId required" },
// //         { status: 400 }
// //       );
// //     }

// //     const isValid = await validateSchedulerForDepartment(
// //       userContext,
// //       departmentId
// //     );
// //     if (!isValid) {
// //       return NextResponse.json(
// //         { error: "Not authorized for this department" },
// //         { status: 403 }
// //       );
// //     }

// //     const runs = await prisma.scheduleRun.findMany({
// //       where: { departmentId },
// //       orderBy: { createdAt: "desc" },
// //       take: limit,
// //       include: {
// //         department: { select: { name: true } },
// //       },
// //     });

// //     return NextResponse.json({ runs });
// //   } catch (error: unknown) {
// //     console.error(error);
// //     const err = error as Error;
// //     if (err.message === "notAuthenticated") {
// //       return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
// //     }
// //     return NextResponse.json(
// //       { error: "Internal server error" },
// //       { status: 500 }
// //     );
// //   }
// // }
