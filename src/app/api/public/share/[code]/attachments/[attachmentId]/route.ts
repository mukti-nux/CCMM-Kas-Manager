import { fail } from "@/lib/api-response";
import { createBinaryStreamResponse } from "@/lib/binary-response";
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
    const asset = await getPublicShareAttachment(code, attachmentId, {
      ifNoneMatch: request.headers.get("if-none-match"),
    });

    return createBinaryStreamResponse(asset, {
      cacheControl: "public, max-age=86400, immutable",
    });
  } catch (error) {
    return fail(error);
  }
}
