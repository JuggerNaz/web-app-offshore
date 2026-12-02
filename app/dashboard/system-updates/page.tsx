import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  Clock,
  FileText,
  GitBranch,
  GitCommit,
  Tag,
} from "lucide-react";
import { getChangelogEntries } from "@/utils/changelog-server";
import { formatChangelogDate, type ChangelogEntry } from "@/utils/changelog";
import { ChangelogCard } from "./changelog-card";

interface VersionGroup {
  version: string;
  latestDate?: string;
  entries: ChangelogEntry[];
}

function groupByVersion(entries: ChangelogEntry[]): VersionGroup[] {
  const map = new Map<string, VersionGroup>();

  for (const entry of entries) {
    const version = entry.metadata.version?.trim() || "Unversioned";
    const existing = map.get(version);
    if (existing) {
      existing.entries.push(entry);
      if (
        entry.metadata.date &&
        (!existing.latestDate ||
          new Date(entry.metadata.date).getTime() > new Date(existing.latestDate).getTime())
      ) {
        existing.latestDate = entry.metadata.date;
      }
    } else {
      map.set(version, {
        version,
        latestDate: entry.metadata.date,
        entries: [entry],
      });
    }
  }

  // Sort version groups by newest release date first
  return Array.from(map.values()).sort((a, b) => {
    const tA = a.latestDate ? new Date(a.latestDate).getTime() : 0;
    const tB = b.latestDate ? new Date(b.latestDate).getTime() : 0;
    return tB - tA;
  });
}

export default async function SystemUpdatesPage() {
  const changelogEntries = await getChangelogEntries();
  const versionGroups = groupByVersion(changelogEntries);

  const appVersion = process.env.NEXT_PUBLIC_APP_VERSION || "2.4.0";
  const prodPatchDate = process.env.NEXT_PUBLIC_PROD_PATCH_DATE || "";
  const prodCommit = process.env.NEXT_PUBLIC_PROD_COMMIT || "";

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="container mx-auto py-6 px-4 sm:px-6">
        <div className="mb-6">
        <div className="flex items-center gap-2 mb-3">
          <FileText className="h-8 w-8 text-primary" />
          <h1 className="text-3xl font-bold">System Updates</h1>
        </div>
        <p className="text-muted-foreground text-base">
          Stay informed about official production (<code className="font-mono text-sm">main</code>)
          releases, new features, security updates, and improvements to the Web App Offshore
          platform, organized by version.
        </p>
      </div>

      {/* Live Official Production (main) Release Banner */}
      <div className="mb-8 rounded-xl border bg-muted/30 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold">
                Current Production Version: v{appVersion}
              </span>
              <Badge
                variant="outline"
                className="text-[10px] font-semibold uppercase tracking-wider border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10"
              >
                <GitBranch className="h-3 w-3 mr-1" />
                main
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-3 flex-wrap">
              {prodPatchDate && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  Last production patch: {formatChangelogDate(prodPatchDate)}
                </span>
              )}
              {prodCommit && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <GitCommit className="h-3.5 w-3.5" />
                  {prodCommit}
                </span>
              )}
            </p>
          </div>
        </div>
        <span className="text-xs text-muted-foreground">
          {versionGroups.length} release versions documented
        </span>
      </div>

      {/* Version-Grouped Release Sections */}
      <div className="space-y-10">
        {versionGroups.map((group, groupIndex) => (
          <section key={group.version} className="space-y-4">
            <div className="flex items-center justify-between gap-3 border-b pb-2.5 flex-wrap">
              <div className="flex items-center gap-2.5 flex-wrap">
                <Tag className="h-4 w-4 text-primary" />
                <h2 className="text-xl font-bold font-mono tracking-tight">{group.version}</h2>
                {groupIndex === 0 && (
                  <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[11px]">
                    Latest Production (main)
                  </Badge>
                )}
                <Badge variant="secondary" className="text-xs">
                  {group.entries.length} {group.entries.length === 1 ? "release note" : "updates"}
                </Badge>
              </div>
              {group.latestDate && (
                <span className="text-xs text-muted-foreground">
                  Released {formatChangelogDate(group.latestDate)}
                </span>
              )}
            </div>

            <div className="space-y-4">
              {group.entries.map((entry, entryIndex) => (
                <ChangelogCard
                  key={entry.id}
                  entry={entry}
                  defaultExpanded={groupIndex === 0 && entryIndex === 0}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {changelogEntries.length === 0 && (
        <div className="text-center py-12">
          <FileText className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
          <h3 className="text-lg font-semibold mb-2">No Updates Available</h3>
          <p className="text-muted-foreground">No system updates found. Please check back later.</p>
        </div>
      )}

      <div className="mt-12 p-6 bg-muted/30 rounded-lg">
        <h3 className="font-semibold mb-2">Stay Updated</h3>
        <p className="text-sm text-muted-foreground">
          System updates are released regularly to improve functionality, security, and user
          experience. Check this page periodically for the latest official{" "}
          <code className="font-mono text-xs">main</code> production release notes and version
          history.
        </p>
      </div>
      </div>
    </div>
  );
}
