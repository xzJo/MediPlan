// // NO "use client" here

// import { createServerClient } from "@supabase/ssr";
// import { cookies } from "next/headers";
// import { prisma } from "@/lib/prisma";
// import { redirect } from "next/navigation";
// import ScheduleClient from "./ScheduleClient"; // client component
// // If UnauthorizedPage is a client component, avoid importing it here.
// // Use a simple server fallback instead.

// export default async function SchedulePage() {
//   const cookieStore = await cookies();

//   const supabase = createServerClient(
//     process.env.NEXT_PUBLIC_SUPABASE_URL!,
//     process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
//     {
//       cookies: {
//         get: (name: string) => cookieStore.get(name)?.value,
//         set: (name: string, value: string, options) => {
//           cookieStore.set({ name, value, ...options });
//         },
//         remove: (name: string, options) => {
//           cookieStore.set({ name, value: "", ...options });
//         },
//       },
//     }
//   );

//   const {
//     data: { session },
//   } = await supabase.auth.getSession();

//   if (!session) {
//     redirect("/login");
//   }

//   const profile = await prisma.profile.findUnique({
//     where: { id: session.user.id },
//     select: { role: true, staff: { select: { departmentId: true } } },
//   });

//   if (!profile || profile.role !== "scheduler") {
//     // Simple server-rendered unauthorized fallback
//     return (
//       <div className="p-6">
//         <h1 className="text-xl font-semibold">Unauthorized</h1>
//         <p className="text-muted-foreground">
//           You must be a scheduler to access this page.
//         </p>
//       </div>
//     );
//   }

//   const departmentId = profile.staff?.departmentId;
//   if (!departmentId) {
//     return (
//       <div className="p-6">
//         <h1 className="text-xl font-semibold">No Department</h1>
//         <p className="text-muted-foreground">
//           Your profile is not linked to a department.
//         </p>
//       </div>
//     );
//   }

//   // Hand off to the client UI
//   return <ScheduleClient departmentId={departmentId} />;
// }
