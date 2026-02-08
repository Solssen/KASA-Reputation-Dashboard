import { importHotelsFile } from "@/lib/import-hotels";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return Response.json({ error: "File is required." }, { status: 400 });
    }

    const result = await importHotelsFile(file);
    return Response.json(result);
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "Unexpected import error",
      },
      { status: 400 },
    );
  }
}