import React from "react";
import { ClerkShell } from "@/components/clerk-shell";

export default function SignUpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ClerkShell>{children}</ClerkShell>;
}
