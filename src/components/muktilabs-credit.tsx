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
      className={`inline-flex items-center gap-2.5 font-mono text-[11px] tracking-wide transition-opacity hover:opacity-100 opacity-90 ${
        printLight
          ? "text-zinc-500 print:text-zinc-700"
          : "text-zinc-500"
      } ${className}`}
    >
      <span>Created by</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo/muktilabs-trimmed.png"
        alt="Muktilabs"
        width={954}
        height={135}
        className="h-5 w-auto object-contain sm:h-6"
      />
    </a>
  );
}
