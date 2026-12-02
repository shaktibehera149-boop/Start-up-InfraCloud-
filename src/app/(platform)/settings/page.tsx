import { PageIntro } from "@/components/shell/topbar";
import { Notice, Panel, StatusPill } from "@/components/infra/ui";
import { store } from "@/lib/store/memory";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const accounts = store.listAccounts();
  const audit = store.listAudit();

  return (
    <>
      <PageIntro
        title="Team and settings"
        description="Tenant configuration, credential posture and the security-relevant action log for this organisation."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Organisation"
          description="Every record in the platform is scoped to an organisation so tenant isolation can be enforced by the data layer."
        >
          <dl className="space-y-3 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Organisation</dt>
              <dd>Acme Cloud Co. (local development tenant)</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Tenant identifier</dt>
              <dd className="font-mono text-[12px]">org_local_dev</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Connected accounts</dt>
              <dd>{accounts.length}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Credential storage</dt>
              <dd className="flex items-center gap-2">
                <StatusPill
                  status={accounts.some((a) => a.credentialMode === "static") ? "warn" : "ok"}
                  label={
                    accounts.some((a) => a.credentialMode === "static")
                      ? "encrypted static keys present"
                      : "profile / role based"
                  }
                />
              </dd>
            </div>
          </dl>

          <div className="mt-5 space-y-3">
            <Notice title="Least-privilege posture">
              InfraCloud only calls Describe* and List* APIs. The recommended
              policy grants read access to ec2:Describe*, ec2:DescribeVolumes,
              s3:ListAllMyBuckets, s3:GetBucketLocation and
              rds:DescribeDBInstances.
            </Notice>
            <Notice tone="warn" title="Authentication roadmap">
              Multi-user authentication and role-based access control land in
              Phase 9. Until then the platform runs as a single local tenant so
              that the discovery engine can be validated first.
            </Notice>
          </div>
        </Panel>

        <Panel
          title="Audit log"
          description="Security-relevant actions recorded in this tenant."
        >
          {audit.length === 0 ? (
            <p className="text-[12.5px] text-muted-foreground">
              No actions recorded yet. Account connections, verification tests
              and discovery runs are logged here.
            </p>
          ) : (
            <ul className="space-y-2">
              {audit.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-lg border border-border/60 bg-background/35 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-[11.5px]">{entry.action}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(entry.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                    {entry.detail}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
