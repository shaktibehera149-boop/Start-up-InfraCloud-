"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { Menu, Plus, Search, Zap } from "lucide-react";

import { NAV_ITEMS } from "@/lib/nav";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

type AccountSummary = {
  id: string;
  label: string;
  accountId?: string;
  status: string;
  regions: string[];
};

export function Topbar() {
  const pathname = usePathname();
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetch("/api/accounts")
      .then((r) => r.json())
      .then((data) => setAccounts(data.accounts ?? []))
      .catch(() => setAccounts([]));
  }, []);

  const current =
    NAV_ITEMS.find(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
    ) ?? NAV_ITEMS[0];

  const results = query.trim()
    ? NAV_ITEMS.filter((item) =>
        item.label.toLowerCase().includes(query.trim().toLowerCase()),
      )
    : [];

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/60 bg-background/70 px-4 backdrop-blur-xl lg:px-8">
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className="lg:hidden">
            <Menu className="h-5 w-5" />
            <span className="sr-only">Open navigation</span>
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[280px] p-0">
          <SheetHeader className="border-b border-sidebar-border p-5 text-left">
            <SheetTitle className="text-base">
              <span className="gradient-text">Infra</span>Cloud
            </SheetTitle>
          </SheetHeader>
          <div className="space-y-1 p-3">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-[13px]",
                  pathname === item.href
                    ? "bg-brand-blue/12 text-foreground"
                    : "text-muted-foreground",
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </Link>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
          <Zap className="h-3 w-3 text-brand-cyan" />
          Cloud Intelligence
        </div>
        <h1 className="truncate text-[15px] font-semibold tracking-tight">
          {current.label}
        </h1>
      </div>

      <div className="relative ml-auto hidden max-w-sm flex-1 md:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search modules…"
          className="h-9 w-full rounded-lg border border-border/70 bg-card/50 pl-9 pr-3 text-[13px] outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-brand-blue/60 focus:ring-2 focus:ring-brand-blue/20"
        />
        {results.length > 0 ? (
          <div className="absolute top-11 z-40 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-2xl">
            {results.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setQuery("")}
                className="flex items-center gap-2 px-3 py-2 text-[13px] hover:bg-accent/40"
              >
                <item.icon className="h-4 w-4 text-brand-blue" />
                {item.label}
              </Link>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300/90 sm:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          {accounts.length === 0
            ? "No account connected"
            : `${accounts.length} account${accounts.length > 1 ? "s" : ""} connected`}
        </span>
        <Button asChild size="sm" className="brand-gradient text-white hover:opacity-90">
          <Link href="/accounts">
            <Plus className="mr-1.5 h-4 w-4" />
            Connect AWS
          </Link>
        </Button>
      </div>
    </header>
  );
}

export function PageIntro({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"
    >
      <div className="max-w-2xl">
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      {children ? <div className="flex items-center gap-2">{children}</div> : null}
    </motion.div>
  );
}
