import React from "react";
import { AppShell } from "@/components/app-shell";
import { ClerkShell } from "@/components/clerk-shell";
import { OrgProvider } from "@/components/org-context";
import { ToastProvider } from "@/components/ui";

export default function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ClerkShell>
      <ToastProvider>
        <OrgProvider>
          <AppShell>{children}</AppShell>
        </OrgProvider>
      </ToastProvider>
    </ClerkShell>
  );
}
