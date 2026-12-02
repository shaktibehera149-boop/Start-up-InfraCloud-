"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { Cloud, ShieldCheck } from "lucide-react";

import { NAV_GROUPS, NAV_ITEMS } from "@/lib/nav";
import { cn } from "@/lib/utils";

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="glass-strong hidden h-screen w-[264px] shrink-0 flex-col border-r lg:flex">
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-5">
        <div className="brand-gradient relative flex h-9 w-9 items-center justify-center rounded-xl shadow-lg shadow-blue-950/40">
          <Cloud className="h-5 w-5 text-white" strokeWidth={2.2} />
          <div className="absolute inset-0 rounded-xl ring-1 ring-white/20" />
        </div>
        <div className="leading-tight">
          <div className="text-[15px] font-semibold tracking-tight">
            <span className="gradient-text">Infra</span>Cloud
          </div>
          <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Intelligence Platform
          </div>
        </div>
      </div>

      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((item) => item.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="mb-5">
              <div className="px-3 pb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground/70">
                {group}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const active =
                    pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] transition-colors",
                        active
                          ? "text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {active ? (
                        <motion.span
                          layoutId="nav-active"
                          className="absolute inset-0 rounded-lg border border-brand-blue/30 bg-brand-blue/12"
                          transition={{ type: "spring", stiffness: 320, damping: 30 }}
                        />
                      ) : null}
                      <Icon
                        className={cn(
                          "relative h-4 w-4 shrink-0",
                          active ? "text-brand-blue" : "text-muted-foreground",
                        )}
                      />
                      <span className="relative flex-1 truncate">{item.label}</span>
                      {item.status === "planned" ? (
                        <span className="relative rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-amber-300/90">
                          Next
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-4">
        <div className="rounded-xl border border-sidebar-border bg-background/40 p-3">
          <div className="flex items-center gap-2 text-[12px] font-medium">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Read-only mode
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            InfraCloud only issues Describe/List calls. No resource is created,
            modified or deleted.
          </p>
        </div>
        <div className="mt-3 text-[11px] text-muted-foreground">
          <div className="font-medium text-foreground/90">Acme Cloud Co.</div>
          <div className="text-muted-foreground/70">Local development tenant</div>
        </div>
      </div>
    </aside>
  );
}
