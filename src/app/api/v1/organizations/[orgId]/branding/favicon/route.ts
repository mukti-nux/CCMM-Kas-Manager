import { fail, ok } from "@/lib/api-response";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { uploadOrgBrandingAsset } from "@/modules/profile/profile-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.SETTINGS_MANAGE);
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, "File favicon wajib diunggah.");
    }

    const result = await uploadOrgBrandingAsset(
      ctx,
      "favicon",
      file,
      getRequestId(request)
    );
    return ok(result, 201);
  } catch (error) {
    return fail(error);
  }
}
