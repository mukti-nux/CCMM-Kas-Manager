import { fail, ok } from "@/lib/api-response";
import { assertRateLimit } from "@/lib/rate-limit";
import { requireAuthenticatedUser } from "@/modules/auth/auth-adapter";
import { submitJoinRequest } from "@/modules/onboarding/onboarding-service";

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    assertRateLimit(request, `onboarding-join:${user.id}`, {
      maxRequests: 15,
      windowMs: 60_000,
    });
    const body = await request.json();
    const result = await submitJoinRequest(user.id, body);
    return ok(result, 201);
  } catch (error) {
    return fail(error);
  }
}
