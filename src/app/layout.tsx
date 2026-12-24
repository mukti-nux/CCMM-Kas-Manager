import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Muktilabs Kas Manager",
  description: "Sistem manajemen kas masuk dan keluar multi-organisasi berbasis ledger.",
};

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  return (
    <html
      lang="id"
      className={`${inter.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="min-h-screen bg-[#09090B] font-sans text-zinc-100 antialiased selection:bg-[#FACC15]/30 selection:text-[#FACC15]">
        {clerkConfigured ? (
          <ClerkProvider appearance={clerkAppearance}>{children}</ClerkProvider>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
