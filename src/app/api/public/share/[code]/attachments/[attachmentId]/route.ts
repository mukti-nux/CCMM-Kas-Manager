import { NextResponse } from "next/server";
import { fail } from "@/lib/api-response";
import { assertRateLimit } from "@/lib/rate-limit";
import { getPublicShareAttachment } from "@/modules/share/share-service";

interface Params {
  params: Promise<{ code: string; attachmentId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    assertRateLimit(request, "public-share-attachment", {
      maxRequests: 120,
      windowMs: 60 * 1000,
    });
    const { code, attachmentId } = await params;
    const file = await getPublicShareAttachment(code, attachmentId);

    return new NextResponse(Buffer.from(file.body), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `inline; filename="${file.filename}"`,
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch (error) {
    return fail(error);
  }
}
