import { fail, ok } from "@/lib/api-response";
import { requireAuthenticatedUser } from "@/modules/auth/auth-adapter";
import { getUserProfile, updateUserProfile } from "@/modules/profile/profile-service";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const profile = await getUserProfile(user.id);
    return ok(profile);
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const body = await request.json();
    const profile = await updateUserProfile(user.id, body);
    return ok(profile);
  } catch (error) {
    return fail(error);
  }
}
