// app/api/profile/[id]/route.ts
import { prisma } from "@/lib/prisma";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  const profile = await prisma.profile.findUnique({
    where: { id },
    select: { name: true, role: true },
  });

  return new Response(JSON.stringify(profile), { status: 200 });
}
