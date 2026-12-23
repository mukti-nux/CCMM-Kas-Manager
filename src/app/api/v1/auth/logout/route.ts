import { ok } from "@/lib/api-response";
import { buildClearSessionCookieOptions } from "@/modules/auth/auth-adapter";

export async function POST() {
  const response = ok({ loggedOut: true });
  response.cookies.set({
    ...buildClearSessionCookieOptions(),
    value: "",
  });
  return response;
}
