import { verifyWebhook } from "@clerk/nextjs/webhooks";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(request: NextRequest) {
  let evt;
  try {
    evt = await verifyWebhook(request);
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHENTICATED", message: "Invalid webhook signature." } },
      { status: 400 }
    );
  }

  try {
    if (evt.type === "user.created" || evt.type === "user.updated") {
      const clerkUserId = evt.data.id;
      const primaryEmailId = evt.data.primary_email_address_id;
      const emailObj =
        evt.data.email_addresses.find((e) => e.id === primaryEmailId) ??
        evt.data.email_addresses[0];
      const email = emailObj?.email_address?.trim().toLowerCase();

      if (!email) {
        return NextResponse.json({ success: true, ignored: "no_email" });
      }

      const fullName = [evt.data.first_name, evt.data.last_name]
        .filter(Boolean)
        .join(" ")
        .trim();
      const displayName = fullName || email.split("@")[0] || "Pengguna";

      const existingByClerk = await prisma.user.findUnique({
        where: { clerkUserId },
        select: { id: true },
      });

      if (existingByClerk) {
        await prisma.user.update({
          where: { id: existingByClerk.id },
          data: { email, name: displayName },
        });
      } else {
        const existingByEmail = await prisma.user.findUnique({
          where: { email },
          select: { id: true, name: true },
        });

        if (existingByEmail) {
          // Link existing local/seeded user to Clerk ID so memberships & RBAC stay intact
          await prisma.user.update({
            where: { id: existingByEmail.id },
            data: { clerkUserId, name: existingByEmail.name || displayName },
          });
        } else {
          await prisma.user.create({
            data: { clerkUserId, email, name: displayName },
          });
        }
      }
    } else if (evt.type === "user.deleted") {
      const clerkUserId = evt.data.id;
      if (clerkUserId) {
        // Never hard-delete User records referenced by financial audit/transactions.
        // Mark their memberships INACTIVE and detach clerkUserId instead.
        const existing = await prisma.user.findUnique({
          where: { clerkUserId },
          select: { id: true },
        });
        if (existing) {
          await prisma.$transaction([
            prisma.organizationMember.updateMany({
              where: { userId: existing.id, status: "ACTIVE" },
              data: { status: "INACTIVE" },
            }),
            prisma.user.update({
              where: { id: existing.id },
              data: { clerkUserId: null },
            }),
          ]);
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Clerk webhook sync error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Webhook sync failed." } },
      { status: 500 }
    );
  }
}
