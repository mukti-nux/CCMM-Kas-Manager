import { NextResponse } from "next/server";
import { fail } from "@/lib/api-response";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { getPublicOrgBrandingAsset } from "@/modules/profile/profile-service";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const orgSlug = url.searchParams.get("org");
    if (!orgSlug) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, "Parameter org wajib diisi.");
    }

    const obj = await getPublicOrgBrandingAsset(orgSlug, "favicon");
    return new NextResponse(Buffer.from(obj.body), {
      status: 200,
      headers: {
        "Content-Type": obj.contentType,
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    return fail(error);
  }
}
