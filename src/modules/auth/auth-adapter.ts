import { createHmac, timingSafeEqual } from "crypto";
import { auth as clerkAuth, currentUser as clerkCurrentUser } from "@clerk/nextjs/server";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { isDevLoginAllowed } from "@/lib/env";
import { extractStorageKeyVersion } from "@/lib/storage";

export const SESSION_COOKIE_NAME = "ccmm_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function isClerkConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
  );
}

export interface SessionPayload {
  userId: string;
  email: string;
  iat: number;
  exp: number;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  clerkUserId: string | null;
}

export interface AuthMembershipSummary {
  id: string;
  organizationId: string;
  role: "OWNER" | "ADMIN" | "TREASURER" | "VIEWER";
  status: "ACTIVE" | "INACTIVE" | "INVITED";
  organization: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    timezone: string;
    hasLogo: boolean;
    hasFavicon: boolean;
    logoVersion: string | null;
    faviconVersion: string | null;
  };
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    if (process.env.NODE_ENV === "test") {
      return "test-only-auth-secret-do-not-use-in-prod";
    }
    throw new AppError(
      ERROR_CODES.INTERNAL_ERROR,
      "Konfigurasi AUTH_SECRET belum valid di server."
    );
  }
  return secret;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLength), "base64").toString("utf8");
}

function signPayload(encodedPayload: string, secret: string): string {
  const digest = createHmac("sha256", secret).update(encodedPayload).digest();
  return base64UrlEncode(digest);
}

/**
 * Auth Adapter (Local HMAC session cookie + bcryptjs).
 * Designed as a clean seam so swapping to Clerk later only updates this module.
 */
export function createSessionToken(user: { id: string; email: string }): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(encodedPayload, getAuthSecret());
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes(".")) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, receivedSig] = parts;
  if (!encodedPayload || !receivedSig) {
    return null;
  }

  let expectedSig: string;
  try {
    expectedSig = signPayload(encodedPayload, getAuthSecret());
  } catch {
    return null;
  }

  const receivedBuf = Buffer.from(receivedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (receivedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!timingSafeEqual(receivedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as Partial<SessionPayload>;
    if (!parsed.userId || !parsed.email || typeof parsed.exp !== "number") {
      return null;
    }
    const now = Math.floor(Date.now() / 1000);
    if (parsed.exp <= now) {
      return null;
    }
    return parsed as SessionPayload;
  } catch {
    return null;
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

function extractTokenFromCookieHeader(cookieHeader: string | null): string | null {
  if (!cookieHeader) {
    return null;
  }
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function getSessionPayload(request?: Request): Promise<SessionPayload | null> {
  let token: string | null = null;
  if (request) {
    token = extractTokenFromCookieHeader(request.headers.get("cookie"));
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  }
  if (!token) {
    return null;
  }
  return verifySessionToken(token);
}

/**
 * Verifies the local HMAC session cookie without hitting the database.
 * Returns the verified userId if a valid local session cookie is present, else null.
 */
export async function getLocalSessionUserId(request?: Request): Promise<string | null> {
  const session = await getSessionPayload(request);
  return session?.userId ?? null;
}

async function resolveClerkUser(): Promise<AuthUser | null> {
  const { isAuthenticated, userId: clerkUserId } = await clerkAuth();
  if (!isAuthenticated || !clerkUserId) {
    return null;
  }

  const existingByClerk = await prisma.user.findUnique({
    where: { clerkUserId },
    select: {
      id: true,
      email: true,
      name: true,
      clerkUserId: true,
    },
  });
  if (existingByClerk) {
    return existingByClerk;
  }

  // First sign-in before webhook fires: link by email or auto-provision User row.
  const clerkUser = await clerkCurrentUser();
  if (!clerkUser) {
    return null;
  }

  const primaryEmail =
    clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)
      ?.emailAddress ?? clerkUser.emailAddresses[0]?.emailAddress;
  const email = primaryEmail?.trim().toLowerCase();
  if (!email) {
    return null;
  }

  const fullName = [clerkUser.firstName, clerkUser.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  const displayName = fullName || email.split("@")[0] || "Pengguna";

  const existingByEmail = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true },
  });

  if (existingByEmail) {
    return prisma.user.update({
      where: { id: existingByEmail.id },
      data: { clerkUserId, name: existingByEmail.name || displayName },
      select: { id: true, email: true, name: true, clerkUserId: true },
    });
  }

  return prisma.user.create({
    data: { clerkUserId, email, name: displayName },
    select: { id: true, email: true, name: true, clerkUserId: true },
  });
}

export async function getCurrentUser(request?: Request): Promise<AuthUser | null> {
  // Check explicitly issued HMAC-signed local session cookie first (set by email/password login,
  // cleared on logout) so switching to a local account is never shadowed by a leftover Clerk cookie.
  const session = await getSessionPayload(request);
  if (session) {
    const localUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        name: true,
        clerkUserId: true,
      },
    });
    if (localUser) {
      return localUser;
    }
  }

  if (isClerkConfigured()) {
    return resolveClerkUser();
  }

  return null;
}

export async function requireAuthenticatedUser(request?: Request): Promise<AuthUser> {
  const user = await getCurrentUser(request);
  if (!user) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      "Sesi tidak ditemukan atau sudah berakhir. Silakan login kembali."
    );
  }
  return user;
}

export function buildSessionCookieOptions() {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function buildClearSessionCookieOptions() {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  };
}

export async function getUserWithMemberships(userId: string): Promise<{
  user: AuthUser;
  memberships: AuthMembershipSummary[];
}> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      clerkUserId: true,
      memberships: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          organizationId: true,
          role: true,
          status: true,
          organization: {
            select: {
              id: true,
              name: true,
              slug: true,
              currency: true,
              timezone: true,
              logoStorageKey: true,
              faviconStorageKey: true,
            },
          },
        },
      },
    },
  });

  if (!user) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, "Akun pengguna tidak ditemukan.");
  }

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      clerkUserId: user.clerkUserId,
    },
    memberships: user.memberships.map((m) => ({
      id: m.id,
      organizationId: m.organizationId,
      role: m.role,
      status: m.status,
      organization: {
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        currency: m.organization.currency,
        timezone: m.organization.timezone,
        hasLogo: Boolean(m.organization.logoStorageKey),
        hasFavicon: Boolean(m.organization.faviconStorageKey),
        logoVersion: extractStorageKeyVersion(m.organization.logoStorageKey),
        faviconVersion: extractStorageKeyVersion(
          m.organization.faviconStorageKey ?? m.organization.logoStorageKey
        ),
      },
    })),
  };
}

export async function loginWithPassword(
  email: string,
  password: string
): Promise<{
  token: string;
  user: AuthUser;
  memberships: AuthMembershipSummary[];
}> {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      name: true,
      passwordHash: true,
      clerkUserId: true,
    },
  });

  if (!user || !user.passwordHash) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, "Email atau password salah.");
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, "Email atau password salah.");
  }

  const token = createSessionToken({ id: user.id, email: user.email });
  const profile = await getUserWithMemberships(user.id);

  return {
    token,
    user: profile.user,
    memberships: profile.memberships,
  };
}

export async function getDevAccounts() {
  if (!isDevLoginAllowed()) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      "Fitur dev quick login dinonaktifkan pada environment ini."
    );
  }

  const users = await prisma.user.findMany({
    where: {
      passwordHash: { not: null },
    },
    orderBy: { email: "asc" },
    select: {
      id: true,
      email: true,
      name: true,
      memberships: {
        where: { status: "ACTIVE" },
        select: {
          role: true,
          organization: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },
    },
  });

  return users.map((u) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    memberships: u.memberships.map((m) => ({
      role: m.role,
      organizationId: m.organization.id,
      organizationName: m.organization.name,
      organizationSlug: m.organization.slug,
    })),
  }));
}

export function getAuthProviderInfo() {
  const clerkActive = isClerkConfigured();
  return {
    activeProvider: clerkActive ? "clerk" : "local-session-adapter",
    migrationTarget: "clerk",
    clerkConfigured: clerkActive,
    devLoginEnabled: isDevLoginAllowed(),
  };
}
