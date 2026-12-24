import { fail, ok } from "@/lib/api-response";
import { requireAuthenticatedUser } from "@/modules/auth/auth-adapter";
import { listMyJoinRequests } from "@/modules/onboarding/onboarding-service";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const items = await listMyJoinRequests(user.id);
    return ok({ items });
  } catch (error) {
    return fail(error);
  }
}
