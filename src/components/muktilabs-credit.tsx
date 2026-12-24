import React from "react";

export function MuktilabsCredit({
  className = "",
  printLight = false,
}: {
  className?: string;
  printLight?: boolean;
}) {
  return (
    <div
      className={`inline-flex items-center gap-2 font-mono text-[10px] tracking-wide ${
        printLight
          ? "text-zinc-500 print:text-zinc-700"
          : "text-zinc-500"
      } ${className}`}
    >
      <span>Created by</span>
      <span
        className={`inline-flex items-center gap-1.5 font-semibold ${
          printLight
            ? "text-zinc-300 print:text-black"
            : "text-zinc-300"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo/muktilabs.png"
          alt="Muktilabs"
          className="h-4 w-4 rounded-sm object-contain"
        />
        <span>Muktilabs</span>
      </span>
    </div>
  );
}
