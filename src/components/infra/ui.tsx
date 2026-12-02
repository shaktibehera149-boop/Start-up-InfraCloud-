import type { ReactNode } from "react";
import { AlertTriangle, Info, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export function Panel({
  title,
  description,
  action,
  className,
  children,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "glass rounded-2xl p-5 shadow-xl shadow-black/20",
        className,
      )}
    >
      {title ? (
        <header className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
            {description ? (
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "blue",
  trend,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  accent?: "blue" | "purple" | "cyan" | "emerald" | "amber";
  trend?: string;
}) {
  const accents: Record<string, string> = {
    blue: "text-brand-blue bg-brand-blue/12 border-brand-blue/25",
    purple: "text-brand-purple bg-brand-purple/12 border-brand-purple/25",
    cyan: "text-brand-cyan bg-brand-cyan/12 border-brand-cyan/25",
    emerald: "text-emerald-400 bg-emerald-400/12 border-emerald-400/25",
    amber: "text-amber-300 bg-amber-400/12 border-amber-400/25",
  };

  return (
    <div className="glass group relative overflow-hidden rounded-2xl p-4 transition-colors hover:border-brand-blue/35">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            {label}
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
            {value}
          </div>
          {hint ? (
            <div className="mt-1 truncate text-[11px] text-muted-foreground/80">
              {hint}
            </div>
          ) : null}
        </div>
        {Icon ? (
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
              accents[accent],
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
        ) : null}
      </div>
      {trend ? (
        <div className="mt-3 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
          {trend}
        </div>
      ) : null}
      <div className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-brand-blue/10 blur-2xl transition-opacity group-hover:bg-brand-purple/20" />
    </div>
  );
}

export function StatusPill({
  status,
  label,
}: {
  status: "ok" | "warn" | "error" | "idle" | "info";
  label: string;
}) {
  const map: Record<string, string> = {
    ok: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    warn: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    error: "border-red-500/30 bg-red-500/10 text-red-300",
    idle: "border-border bg-muted/40 text-muted-foreground",
    info: "border-brand-blue/30 bg-brand-blue/10 text-brand-cyan",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        map[status],
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-background/30 px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-blue/25 bg-brand-blue/10">
        <Icon className="h-5 w-5 text-brand-blue" />
      </div>
      <h4 className="mt-4 text-[15px] font-semibold">{title}</h4>
      <p className="mt-1.5 max-w-md text-[12.5px] leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warn";
  title: string;
  children: ReactNode;
}) {
  const Icon = tone === "warn" ? AlertTriangle : Info;
  return (
    <div
      className={cn(
        "flex gap-3 rounded-xl border p-4 text-[12.5px] leading-relaxed",
        tone === "warn"
          ? "border-amber-500/30 bg-amber-500/8 text-amber-100/90"
          : "border-brand-blue/25 bg-brand-blue/8 text-foreground/85",
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0 opacity-80" />
      <div>
        <div className="font-medium">{title}</div>
        <div className="mt-1 text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}

export function PlannedState({
  module,
  phase,
  what,
}: {
  module: string;
  phase: string;
  what: string[];
}) {
  return (
    <div className="glass rounded-2xl p-8">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-amber-300/80">
        <AlertTriangle className="h-3.5 w-3.5" />
        Planned stage — not implemented yet
      </div>
      <h3 className="mt-3 text-xl font-semibold tracking-tight">{module}</h3>
      <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        {what[0]}
      </p>
      <ul className="mt-5 grid gap-2 sm:grid-cols-2">
        {what.slice(1).map((item) => (
          <li
            key={item}
            className="rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-[12.5px] text-muted-foreground"
          >
            {item}
          </li>
        ))}
      </ul>
      <p className="mt-5 text-[11.5px] text-muted-foreground/70">
        Delivery phase: {phase}. This module is intentionally not faked — it
        activates only when its engine is implemented and verified against
        discovered data.
      </p>
    </div>
  );
}
