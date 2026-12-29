import { fail, ok } from "@/lib/api-response";
import { createBinaryStreamResponse } from "@/lib/binary-response";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { requireAuthenticatedUser } from "@/modules/auth/auth-adapter";
import {
  getUserAvatarObject,
  uploadUserAvatar,
} from "@/modules/profile/profile-service";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const url = new URL(request.url);
    const hasVersion = Boolean(url.searchParams.get("v"));
    const cacheControl = hasVersion
      ? "private, max-age=86400"
      : "private, max-age=300";

    const asset = await getUserAvatarObject(user.id, {
      ifNoneMatch: request.headers.get("if-none-match"),
    });
    return createBinaryStreamResponse(asset, { cacheControl });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, "File avatar wajib diunggah.");
    }

    const result = await uploadUserAvatar(user.id, file);
    return ok(result, 201);
  } catch (error) {
    return fail(error);
  }
}
