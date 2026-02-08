import { prisma } from "@/lib/prisma";
import { AuthRequiredError, requireCurrentUserId } from "@/lib/user-scope";

export async function POST(request: Request, context: { params: Promise<{ groupId: string }> }) {
  try {
    const ownerUserId = await requireCurrentUserId();
    const { groupId } = await context.params;
    const body = (await request.json()) as { hotelId?: string };

    if (!body.hotelId) {
      return Response.json({ error: "hotelId is required" }, { status: 400 });
    }

    const group = await prisma.group.findFirst({
      where: {
        id: groupId,
        ownerUserId,
      },
      select: {
        id: true,
      },
    });

    if (!group) {
      return Response.json({ error: "Group not found for this account" }, { status: 404 });
    }

    const link = await prisma.groupHotel.upsert({
      where: {
        groupId_hotelId: {
          groupId,
          hotelId: body.hotelId,
        },
      },
      update: {},
      create: {
        groupId,
        hotelId: body.hotelId,
      },
    });

    return Response.json({ ok: true, link });
  } catch (error) {
    if (error instanceof AuthRequiredError) {
      return Response.json({ error: "Authentication required" }, { status: 401 });
    }
    return Response.json(
      {
        error: error instanceof Error ? error.message : "Unexpected error",
      },
      { status: 500 },
    );
  }
}
