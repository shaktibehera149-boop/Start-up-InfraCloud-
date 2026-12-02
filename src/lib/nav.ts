import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Brain,
  Boxes,
  FileText,
  LayoutDashboard,
  Network,
  Plug,
  Radar,
  ScanSearch,
  Settings,
  ShieldAlert,
  Wallet,
  Wand2,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  group: string;
  /** status: live = working now, planned = clearly labelled future stage. */
  status: "live" | "planned";
};

export const NAV_ITEMS: NavItem[] = [
  {
    href: "/overview",
    label: "Overview",
    description: "Executive dashboard of connected infrastructure",
    icon: LayoutDashboard,
    group: "Command",
    status: "live",
  },
  {
    href: "/accounts",
    label: "Cloud Accounts",
    description: "Connect, verify and manage AWS accounts",
    icon: Plug,
    group: "Command",
    status: "live",
  },
  {
    href: "/discovery",
    label: "Infrastructure Discovery",
    description: "Read-only inventory across regions and services",
    icon: ScanSearch,
    group: "Command",
    status: "live",
  },
  {
    href: "/intelligence",
    label: "Infrastructure Intelligence",
    description: "Complexity, workload classification, readiness",
    icon: Brain,
    group: "Analyze",
    status: "live",
  },
  {
    href: "/architecture",
    label: "Architecture Explorer",
    description: "Interactive resource topology from discovered data",
    icon: Network,
    group: "Analyze",
    status: "live",
  },
  {
    href: "/costs",
    label: "Cost Intelligence",
    description: "Region-based monthly cost estimation",
    icon: Wallet,
    group: "Analyze",
    status: "live",
  },
  {
    href: "/planner",
    label: "Migration Planner",
    description: "Phased migration plan and cutover checklist",
    icon: Radar,
    group: "Plan",
    status: "live",
  },
  {
    href: "/risks",
    label: "Risk Intelligence",
    description: "Evidence-backed migration and configuration risks",
    icon: ShieldAlert,
    group: "Plan",
    status: "live",
  },
  {
    href: "/advisor",
    label: "AI Migration Advisor",
    description: "Grounded Q&A over discovered infrastructure",
    icon: Wand2,
    group: "Plan",
    status: "live",
  },
  {
    href: "/terraform",
    label: "Terraform Generator",
    description: "Reviewed-as-code templates from the inventory",
    icon: Boxes,
    group: "Deliver",
    status: "live",
  },
  {
    href: "/reports",
    label: "Reports",
    description: "Exportable assessment packs",
    icon: FileText,
    group: "Deliver",
    status: "live",
  },
  {
    href: "/monitoring",
    label: "Monitoring",
    description: "Post-migration health and drift tracking",
    icon: Activity,
    group: "Operate",
    status: "live",
  },
  {
    href: "/settings",
    label: "Team and Settings",
    description: "Organisation, members, credentials and audit log",
    icon: Settings,
    group: "Operate",
    status: "live",
  },
];

export const NAV_GROUPS = ["Command", "Analyze", "Plan", "Deliver", "Operate"];
