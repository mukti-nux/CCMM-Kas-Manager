import React from "react";

export function MuktilabsCredit({
  className = "",
  printLight = false,
}: {
  className?: string;
  printLight?: boolean;
}) {
  return (
    <a
      href="https://www.muktilabs.my.id"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Created by Muktilabs"
      className={`inline-flex items-center gap-2 font-mono text-[10px] tracking-wide transition-opacity hover:opacity-100 opacity-85 ${
        printLight
          ? "text-zinc-500 print:text-zinc-700"
          : "text-zinc-500"
      } ${className}`}
    >
      <span>Created by</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo/muktilabs.png"
        alt="Muktilabs"
        className="h-6 w-auto object-contain sm:h-7"
      />
    </a>
  );
}
