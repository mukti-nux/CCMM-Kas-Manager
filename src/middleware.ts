import { clerkMiddleware } from "@clerk/nextjs/server";

// Keep clerkMiddleware() bare per Clerk Next.js SDK v7 best practice.
// Route handlers and Server Components enforce auth via `await auth()` / `requireAuthenticatedUser()`.
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip Next.js internals, public share pages, public API routes, and all static files, unless found in search params
    "/((?!_next|share(?:/|$)|api/public(?:/|$)|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for non-public API routes
    "/(api(?!/public(?:/|$))|trpc)(.*)",
  ],
};
