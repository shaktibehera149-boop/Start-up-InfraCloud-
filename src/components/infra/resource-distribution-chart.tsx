"use client";

import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const COLORS = [
  "var(--brand-blue)",
  "var(--brand-purple)",
  "var(--brand-cyan)",
  "var(--chart-4)",
  "var(--chart-5)",
];

export function ResourceDistributionChart({
  data,
}: {
  data: { name: string; value: number }[];
}) {
  const total = data.reduce((acc, item) => acc + item.value, 0);

  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="barBlue" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand-blue)" stopOpacity={0.95} />
              <stop offset="100%" stopColor="var(--brand-purple)" stopOpacity={0.55} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="name"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{
              background: "oklch(0.18 0.03 262)",
              border: "1px solid oklch(0.35 0.05 262)",
              borderRadius: 12,
              fontSize: 12,
              color: "var(--foreground)",
            }}
            formatter={(value) => [
              `${Number(value)} (${total ? Math.round((Number(value) / total) * 100) : 0}% of inventory)`,
              "Resources",
            ]}
          />
          <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={54}>
            {data.map((_entry, index) => (
              <Cell
                key={_entry.name}
                fill={index === 0 ? "url(#barBlue)" : COLORS[index % COLORS.length]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
