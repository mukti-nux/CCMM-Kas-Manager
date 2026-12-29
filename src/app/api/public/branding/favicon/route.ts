import { fail } from "@/lib/api-response";
import { createBinaryStreamResponse } from "@/lib/binary-response";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { getPublicOrgBrandingAsset } from "@/modules/profile/profile-service";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const orgSlug = url.searchParams.get("org");
    if (!orgSlug) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, "Parameter org wajib diisi.");
    }

    const hasVersion = Boolean(url.searchParams.get("v"));
    const cacheControl = hasVersion
      ? "public, max-age=31536000, immutable"
      : "public, max-age=3600, stale-while-revalidate=86400";

    const asset = await getPublicOrgBrandingAsset(orgSlug, "favicon", {
      ifNoneMatch: request.headers.get("if-none-match"),
    });
    return createBinaryStreamResponse(asset, { cacheControl });
  } catch (error) {
    return fail(error);
  }
}
