import React from "react";
import { ClerkShell } from "@/components/clerk-shell";

export default function SignInLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ClerkShell>{children}</ClerkShell>;
}
