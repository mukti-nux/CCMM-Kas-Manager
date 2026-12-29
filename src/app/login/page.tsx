import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import { MuktilabsCredit } from "@/components/muktilabs-credit";
import { BrandMark } from "@/components/ui-static";

export default function LoginPage() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#09090B] px-4 py-10 bg-tech-grid">
      {/* Subtle electric yellow radial glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[380px] w-[760px] -translate-x-1/2 rounded-full opacity-20 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(250,204,21,0.38) 0%, rgba(9,9,11,0) 70%)",
        }}
      />

      <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <BrandMark className="items-center" />
          <p className="max-w-xs text-xs text-zinc-400">
            Kelola kas masuk, keluar, event, dan laporan organisasi secara aman dan teraudit.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="h-[420px] w-full animate-pulse rounded-xl border border-[#242429] bg-[#111114]" />
          }
        >
          <SignIn
            routing="hash"
            signUpUrl="/sign-up"
            fallbackRedirectUrl="/dashboard"
          />
        </Suspense>

        <footer className="pt-2">
          <MuktilabsCredit />
        </footer>
      </div>
    </div>
  );
}
