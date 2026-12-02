"use client";

import { useEffect, useMemo, useState } from "react";
import { Network, Search, Loader2 } from "lucide-react";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Panel } from "@/components/infra/ui";
import { Input } from "@/components/ui/input";
import type { DiscoveredResource, ResourceRelation } from "@/lib/aws/types";

const NODE_W = 176;
const NODE_H = 58;
const COL_GAP = 132;
const ROW_GAP = 20;

const COLUMNS: { type: string; label: string }[] = [
  { type: "ec2.vpc", label: "VPC" },
  { type: "ec2.subnet", label: "Subnet" },
  { type: "ec2.security-group", label: "Security group" },
  { type: "ec2.instance", label: "EC2 instance" },
  { type: "ec2.volume", label: "EBS volume" },
  { type: "rds.instance", label: "RDS instance" },
  { type: "s3.bucket", label: "S3 bucket" },
];

type Snapshot = {
  accountId: string;
  accountLabel: string;
  scannedAt: string;
  resources: DiscoveredResource[];
  relations: ResourceRelation[];
};

type Placed = {
  resource: DiscoveredResource;
  x: number;
  y: number;
};

export default function ArchitecturePage() {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<DiscoveredResource | null>(null);

  useEffect(() => {
    fetch("/api/discovery/resources")
      .then((r) => r.json())
      .then((data) => setSnapshots(data.snapshots ?? []))
      .finally(() => setLoading(false));
  }, []);

  const resources = useMemo(
    () => snapshots.flatMap((snapshot) => snapshot.resources),
    [snapshots],
  );
  const relations = useMemo(
    () => snapshots.flatMap((snapshot) => snapshot.relations),
    [snapshots],
  );

  const { placed, width, height } = useMemo(() => {
    const query = search.trim().toLowerCase();
    const visible = resources.filter((resource) => {
      if (!query) return true;
      return (
        resource.id.toLowerCase().includes(query) ||
        resource.name.toLowerCase().includes(query)
      );
    });

    const placedMap = new Map<string, Placed>();
    let maxRows = 0;
    COLUMNS.forEach((column, columnIndex) => {
      const columnResources = visible.filter(
        (resource) => resource.type === column.type,
      );
      maxRows = Math.max(maxRows, columnResources.length);
      columnResources.forEach((resource, rowIndex) => {
        placedMap.set(resource.id, {
          resource,
          x: 24 + columnIndex * (NODE_W + COL_GAP),
          y: 24 + rowIndex * (NODE_H + ROW_GAP),
        });
      });
    });

    return {
      placed: placedMap,
      width: 24 + COLUMNS.length * (NODE_W + COL_GAP),
      height: 48 + maxRows * (NODE_H + ROW_GAP),
    };
  }, [resources, search]);

  const visibleRelations = relations.filter(
    (relation) =>
      placed.has(relation.sourceId) && placed.has(relation.targetId),
  );

  return (
    <>
      <PageIntro
        title="Architecture explorer"
        description="Topology drawn from discovered resource fields only. Solid edges are proven by an explicit AWS attribute; dashed edges are inferred relationships."
      />

      <Panel
        title="Resource topology"
        description="Select a node to inspect the attributes AWS returned for it."
        action={
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filter nodes…"
              className="h-8 pl-8 text-[12.5px]"
            />
          </div>
        }
      >
        {loading ? (
          <div className="flex items-center gap-2 py-10 text-[13px] text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading topology…
          </div>
        ) : resources.length === 0 ? (
          <EmptyState
            icon={Network}
            title="No topology available"
            description="The explorer renders only discovered resources. Run a discovery job to build the graph."
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="overflow-auto rounded-xl border border-border/60 bg-background/25 p-2 scrollbar-thin">
              <div
                className="relative"
                style={{ width, height, minWidth: width }}
              >
                <svg
                  className="pointer-events-none absolute inset-0"
                  width={width}
                  height={height}
                >
                  {visibleRelations.map((relation, index) => {
                    const source = placed.get(relation.sourceId);
                    const target = placed.get(relation.targetId);
                    if (!source || !target) return null;
                    const x1 = source.x + NODE_W;
                    const y1 = source.y + NODE_H / 2;
                    const x2 = target.x;
                    const y2 = target.y + NODE_H / 2;
                    return (
                      <g key={`${relation.sourceId}-${relation.targetId}-${index}`}>
                        <path
                          d={`M ${x1} ${y1} C ${x1 + 60} ${y1}, ${x2 - 60} ${y2}, ${x2} ${y2}`}
                          fill="none"
                          stroke={relation.inferred ? "var(--brand-purple)" : "var(--brand-blue)"}
                          strokeWidth={relation.inferred ? 1 : 1.4}
                          strokeDasharray={relation.inferred ? "4 4" : undefined}
                          opacity={0.55}
                        />
                        <text
                          x={(x1 + x2) / 2}
                          y={(y1 + y2) / 2 - 4}
                          textAnchor="middle"
                          fontSize={9}
                          fill="var(--muted-foreground)"
                        >
                          {relation.inferred ? `${relation.label} (inferred)` : relation.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {COLUMNS.map((column) => {
                  const columnResources = resources.filter(
                    (resource) => resource.type === column.type,
                  );
                  if (columnResources.length === 0) return null;
                  return (
                    <div
                      key={column.type}
                      className="absolute text-[10px] uppercase tracking-[0.16em] text-muted-foreground"
                      style={{
                        left: 24 + COLUMNS.indexOf(column) * (NODE_W + COL_GAP),
                        top: 2,
                      }}
                    >
                      {column.label}
                    </div>
                  );
                })}

                {[...placed.values()].map(({ resource, x, y }) => (
                  <button
                    key={`${resource.type}-${resource.id}`}
                    onClick={() => setSelected(resource)}
                    style={{ left: x, top: y, width: NODE_W, height: NODE_H }}
                    className={`absolute rounded-xl border px-3 py-2 text-left transition-colors ${
                      selected?.id === resource.id
                        ? "border-brand-blue/70 bg-brand-blue/15"
                        : "border-border/70 bg-card/80 hover:border-brand-blue/45"
                    }`}
                  >
                    <div className="truncate font-mono text-[11.5px]">{resource.id}</div>
                    <div className="truncate text-[10.5px] text-muted-foreground">
                      {resource.region}
                      {resource.state ? ` · ${resource.state}` : ""}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <aside className="rounded-xl border border-border/60 bg-background/35 p-4">
              <h4 className="text-[13px] font-medium">Node details</h4>
              {!selected ? (
                <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
                  Click a node to see the attributes InfraCloud received from
                  AWS for that resource.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  <div className="font-mono text-[12px]">{selected.id}</div>
                  <div className="text-[11.5px] text-muted-foreground">
                    {selected.type} · {selected.region}
                  </div>
                  <dl className="mt-3 space-y-1.5">
                    {Object.entries(selected.attributes).map(([key, value]) => (
                      <div key={key} className="grid grid-cols-[110px_1fr] gap-2">
                        <dt className="truncate text-[11px] text-muted-foreground">
                          {key}
                        </dt>
                        <dd className="break-words font-mono text-[11px]">
                          {typeof value === "object"
                            ? JSON.stringify(value)
                            : String(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </aside>
          </div>
        )}
      </Panel>
    </>
  );
}
