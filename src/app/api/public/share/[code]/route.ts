import { fail, ok } from "@/lib/api-response";
import { assertRateLimit } from "@/lib/rate-limit";
import { getPublicShareReport } from "@/modules/share/share-service";

interface Params {
  params: Promise<{ code: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    assertRateLimit(request, "public-share-view", {
      maxRequests: 60,
      windowMs: 60 * 1000,
    });
    const { code } = await params;
    const report = await getPublicShareReport(code);
    return ok(report);
  } catch (error) {
    return fail(error);
  }
}
