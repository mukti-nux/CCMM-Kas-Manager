import { fail, ok } from "@/lib/api-response";
import { requireAuthenticatedUser } from "@/modules/auth/auth-adapter";
import { cancelMyJoinRequest } from "@/modules/onboarding/onboarding-service";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const { id } = await context.params;
    const result = await cancelMyJoinRequest(user.id, id);
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}
