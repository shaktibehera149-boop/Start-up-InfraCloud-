"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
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

export function CostBreakdownChart({
  byService,
  byRegion,
}: {
  byService: { service: string; monthlyUsd: number }[];
  byRegion: { region: string; monthlyUsd: number }[];
}) {
  if (byService.length === 0) {
    return (
      <div className="flex h-[240px] items-center justify-center text-[12.5px] text-muted-foreground">
        No priced components yet.
      </div>
    );
  }

  const data = byService.map((item) => ({
    name: item.service,
    value: Number(item.monthlyUsd.toFixed(2)),
  }));

  const regionData = byRegion.map((item) => ({
    name: item.region,
    value: Number(item.monthlyUsd.toFixed(2)),
  }));

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          Monthly cost by service (USD)
        </div>
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 8, right: 8, bottom: 0, left: -12 }}
            >
              <defs>
                <linearGradient id="costBlue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--brand-blue)" stopOpacity={0.95} />
                  <stop
                    offset="100%"
                    stopColor="var(--brand-purple)"
                    stopOpacity={0.6}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
                vertical={false}
                opacity={0.4}
              />
              <XAxis
                dataKey="name"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickFormatter={(value) => `$${value}`}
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
                formatter={(value) => [`$${Number(value).toFixed(2)} USD`, "Monthly"]}
              />
              <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={70}>
                {data.map((entry, index) => (
                  <Cell
                    key={entry.name}
                    fill={index === 0 ? "url(#costBlue)" : COLORS[index % COLORS.length]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div>
        <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          Monthly cost by region (USD)
        </div>
        <div className="h-[180px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={regionData}
              layout="vertical"
              margin={{ top: 4, right: 16, bottom: 0, left: 8 }}
            >
              <XAxis
                type="number"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickFormatter={(value) => `$${value}`}
              />
              <YAxis
                type="category"
                dataKey="name"
                tickLine={false}
                axisLine={false}
                width={104}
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
                formatter={(value) => [`$${Number(value).toFixed(2)} USD`, "Monthly"]}
              />
              <Bar dataKey="value" radius={[0, 8, 8, 0]} maxBarSize={22}>
                {regionData.map((entry, index) => (
                  <Cell
                    key={entry.name}
                    fill={COLORS[index % COLORS.length]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
