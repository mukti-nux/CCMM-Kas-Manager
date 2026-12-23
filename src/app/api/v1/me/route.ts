import { fail, ok } from "@/lib/api-response";
import {
  getAuthProviderInfo,
  getUserWithMemberships,
  requireAuthenticatedUser,
} from "@/modules/auth/auth-adapter";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const profile = await getUserWithMemberships(user.id);
    return ok({
      user: profile.user,
      memberships: profile.memberships,
      auth: getAuthProviderInfo(),
    });
  } catch (error) {
    return fail(error);
  }
}
