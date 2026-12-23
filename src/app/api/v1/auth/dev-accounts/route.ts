import { fail, ok } from "@/lib/api-response";
import { getDevAccounts } from "@/modules/auth/auth-adapter";

export async function GET() {
  try {
    const accounts = await getDevAccounts();
    return ok({ accounts });
  } catch (error) {
    return fail(error);
  }
}
