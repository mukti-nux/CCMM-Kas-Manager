import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import { BrandMark } from "@/components/ui-static";

export default function SignInPage() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#09090B] px-4 py-10 bg-tech-grid">
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[360px] w-[720px] -translate-x-1/2 rounded-full opacity-20 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(250,204,21,0.35) 0%, rgba(9,9,11,0) 70%)",
        }}
      />
      <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-6">
        <BrandMark />
        <Suspense
          fallback={
            <div className="h-[420px] w-full animate-pulse rounded-xl border border-[#242429] bg-[#111114]" />
          }
        >
          <SignIn
            routing="path"
            path="/sign-in"
            signUpUrl="/sign-up"
            fallbackRedirectUrl="/dashboard"
          />
        </Suspense>
      </div>
    </div>
  );
}
