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

export interface DashboardCashflowPoint {
  label: string;
  incomeValue: number;
  expenseValue: number;
  incomeRaw: string;
  expenseRaw: string;
}

export function DashboardCashflowChart({
  data,
}: {
  data: DashboardCashflowPoint[];
}) {
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#242429" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#71717A", fontSize: 11, fontFamily: "var(--font-mono)" }}
            axisLine={{ stroke: "#242429" }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: "#71717A", fontSize: 11, fontFamily: "var(--font-mono)" }}
            axisLine={false}
            tickLine={false}
            width={54}
            tickFormatter={(v: number) =>
              v >= 1_000_000
                ? `${(v / 1_000_000).toFixed(1)}jt`
                : v >= 1_000
                ? `${Math.round(v / 1_000)}rb`
                : String(v)
            }
          />
          <Tooltip
            cursor={{ fill: "rgba(250, 204, 21, 0.06)" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0]?.payload as {
                incomeRaw: string;
                expenseRaw: string;
              };
              return (
                <div className="rounded-lg border border-[#32323A] bg-[#0B0B0E]/95 px-3 py-2 shadow-2xl">
                  <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FACC15]">
                    {label}
                  </p>
                  <div className="space-y-1 font-mono text-xs tabular-nums">
                    <p className="flex items-center justify-between gap-4 text-[#4ADE80]">
                      <span>Masuk</span>
                      <span>{formatRupiah(row.incomeRaw)}</span>
                    </p>
                    <p className="flex items-center justify-between gap-4 text-[#FB7185]">
                      <span>Keluar</span>
                      <span>{formatRupiah(row.expenseRaw)}</span>
                    </p>
                  </div>
                </div>
              );
            }}
          />
          <Bar
            dataKey="incomeValue"
            name="Masuk"
            fill="#22C55E"
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
          />
          <Bar
            dataKey="expenseValue"
            name="Keluar"
            fill="#F43F5E"
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
