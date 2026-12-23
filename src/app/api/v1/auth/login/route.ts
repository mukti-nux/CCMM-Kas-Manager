import { z } from "zod";
import { fail, ok } from "@/lib/api-response";
import {
  buildSessionCookieOptions,
  loginWithPassword,
} from "@/modules/auth/auth-adapter";

const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  password: z.string().min(1, "Password wajib diisi."),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password } = loginSchema.parse(body);
    const result = await loginWithPassword(email, password);

    const response = ok({
      user: result.user,
      memberships: result.memberships,
    });
    response.cookies.set({
      ...buildSessionCookieOptions(),
      value: result.token,
    });
    return response;
  } catch (error) {
    return fail(error);
  }
}
