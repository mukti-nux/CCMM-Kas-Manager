"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatRupiah } from "@/lib/format-money";

export interface ReportsCategoryPoint {
  name: string;
  type: string;
  value: number;
  raw: string;
}

export function ReportsCategoryChart({
  data,
}: {
  data: ReportsCategoryPoint[];
}) {
  return (
    <div className="h-[220px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 0, right: 12, left: 0, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#242429" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fill: "#71717A", fontSize: 10, fontFamily: "var(--font-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={100}
            tick={{ fill: "#A1A1AA", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(250,204,21,0.06)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0]?.payload as {
                name: string;
                raw: string;
              };
              return (
                <div className="rounded-lg border border-[#32323A] bg-[#0B0B0E] px-3 py-2 text-xs shadow-xl">
                  <p className="font-medium text-zinc-200">{d.name}</p>
                  <p className="mt-0.5 font-mono text-[#FACC15] tabular-nums">
                    {formatRupiah(d.raw)}
                  </p>
                </div>
              );
            }}
          />
          <Bar dataKey="value" fill="#FACC15" radius={[0, 4, 4, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
