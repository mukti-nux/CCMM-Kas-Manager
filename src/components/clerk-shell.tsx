import React from "react";
import { ClerkProvider } from "@clerk/nextjs";

const clerkAppearance = {
  variables: {
    colorPrimary: "#FACC15",
    colorPrimaryForeground: "#09090B",
    colorBackground: "#111114",
    colorForeground: "#F4F4F5",
    colorMuted: "#18181C",
    colorMutedForeground: "#A1A1AA",
    colorBorder: "#242429",
    colorInput: "#0B0B0E",
    colorInputForeground: "#F4F4F5",
    fontFamily: "var(--font-inter), sans-serif",
  },
};

export function ClerkShell({ children }: { children: React.ReactNode }) {
  const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  if (!clerkConfigured) {
    return <>{children}</>;
  }

  return <ClerkProvider appearance={clerkAppearance}>{children}</ClerkProvider>;
}
