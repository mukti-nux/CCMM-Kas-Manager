import { fail, ok } from "@/lib/api-response";
import { AppError, ERROR_CODES } from "@/lib/errors";
import {
  getAuthProviderInfo,
  getLocalSessionUserId,
  getUserWithMemberships,
  isClerkConfigured,
  requireAuthenticatedUser,
} from "@/modules/auth/auth-adapter";

export async function GET(request: Request) {
  try {
    const localUserId = await getLocalSessionUserId(request);
    if (localUserId) {
      try {
        const profile = await getUserWithMemberships(localUserId);
        return ok({
          user: profile.user,
          memberships: profile.memberships,
          auth: getAuthProviderInfo(),
        });
      } catch (err) {
        if (
          !isClerkConfigured() ||
          !(err instanceof AppError) ||
          err.code !== ERROR_CODES.UNAUTHENTICATED
        ) {
          throw err;
        }
      }
    }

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
