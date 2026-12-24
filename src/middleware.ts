import { clerkMiddleware } from "@clerk/nextjs/server";

// Keep clerkMiddleware() bare per Clerk Next.js SDK v7 best practice.
// Route handlers and Server Components enforce auth via `await auth()` / `requireAuthenticatedUser()`.
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
