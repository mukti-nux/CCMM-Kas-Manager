import React from "react";
import { AppShell } from "@/components/app-shell";
import { OrgProvider } from "@/components/org-context";
import { ToastProvider } from "@/components/ui";

export default function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ToastProvider>
      <OrgProvider>
        <AppShell>{children}</AppShell>
      </OrgProvider>
    </ToastProvider>
  );
}
