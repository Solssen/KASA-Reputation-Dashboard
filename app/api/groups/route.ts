import { prisma } from "@/lib/prisma";
import { normalizeText } from "@/lib/normalize";
import { AuthRequiredError, requireCurrentUserId } from "@/lib/user-scope";

export async function POST(request: Request) {
  try {
    const ownerUserId = await requireCurrentUserId();
    const body = (await request.json()) as { name?: string };
    const name = normalizeText(body.name);
    if (!name) {
      return Response.json({ error: "name is required" }, { status: 400 });
    }

    const group = await prisma.group.upsert({
      where: {
        ownerUserId_name: {
          ownerUserId,
          name,
        },
      },
      update: {},
      create: { name, ownerUserId },
    });

    return Response.json({ ok: true, group });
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
