import { fail, ok } from "@/lib/api-response";
import { isDevLoginAllowed } from "@/lib/env";
import { getDevAccounts } from "@/modules/auth/auth-adapter";

export async function GET() {
  try {
    if (!isDevLoginAllowed()) {
      return ok({ enabled: false, accounts: [] });
    }
    const accounts = await getDevAccounts();
    return ok({ enabled: true, accounts });
  } catch (error) {
    return fail(error);
  }
}
