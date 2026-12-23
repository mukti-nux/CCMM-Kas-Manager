import { fail, ok } from "@/lib/api-response";
import { requireAuthenticatedUser } from "@/modules/auth/auth-adapter";
import { getRequestId } from "@/modules/auth/tenant-guard";
import {
  createOrganization,
  listUserOrganizations,
} from "@/modules/organizations/organization-service";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const items = await listUserOrganizations(user.id);
    return ok({ items });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const body = await request.json();
    const org = await createOrganization(user.id, body, getRequestId(request));
    return ok(org, 201);
  } catch (error) {
    return fail(error);
  }
}
