import React, { useMemo } from "react";
import { Coins, Crown, Users } from "lucide-react";
import type { MemberNode } from "../types";
import {
  formatOtoshidama,
  getBranchTheme,
  getGenerationNumber,
  parseOtoshidamaNumber,
  type LineageSet,
} from "../utils/lineage";

interface MatrixViewProps {
  members: MemberNode[];
  branchFilter: string;
  selectedId: string | null;
  lineage: LineageSet | null;
  searchQuery: string;
  matchedIds: Set<string>;
  onSelectMember: (id: string) => void;
}

interface BranchColumn {
  branch: string;
  gen2Members: MemberNode[];
  gen3Families: {
    groupCode: string;
    parents: MemberNode[];
    children: MemberNode[];
  }[];
  otoshidamaTotal: number;
  memberCount: number;
}

export const MatrixView: React.FC<MatrixViewProps> = ({
  members,
  branchFilter,
  selectedId,
  lineage,
  searchQuery,
  matchedIds,
  onSelectMember,
}) => {
  const hasSearch = searchQuery.trim().length > 0;

  const { gen1Members, branchColumns, orphanMembers, grandOtoshidama } = useMemo(() => {
    const gen1: MemberNode[] = [];
    const byBranch = new Map<string, MemberNode[]>();
    const orphans: MemberNode[] = [];

    for (const m of members) {
      const g = getGenerationNumber(m.generation);
      if (g === 1) {
        gen1.push(m);
      } else if (!m.branch || m.branch === "未分類") {
        orphans.push(m);
      } else {
        const list = byBranch.get(m.branch) ?? [];
        list.push(m);
        byBranch.set(m.branch, list);
      }
    }

    const sortedBranches = Array.from(byBranch.keys()).sort((a, b) => a.localeCompare(b, "ja"));

    const columns: BranchColumn[] = sortedBranches.map((branch) => {
      const bMembers = byBranch.get(branch)!;
      const gen2Members: MemberNode[] = [];
      const gen3Map = new Map<string, MemberNode[]>();
      const gen4List: MemberNode[] = [];

      for (const m of bMembers) {
        const g = getGenerationNumber(m.generation);
        const gc = String(m.meta["グループ"] ?? `g${g}-${m.id}`);
        if (g === 2) {
          gen2Members.push(m);
        } else if (g === 3) {
          const arr = gen3Map.get(gc) ?? [];
          arr.push(m);
          gen3Map.set(gc, arr);
        } else {
          gen4List.push(m);
        }
      }

      const gen3Families = Array.from(gen3Map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([groupCode, parents]) => {
          const parentIds = new Set(parents.map((p) => p.id));
          const children = gen4List
            .filter((child) => child.parentIds.some((pid) => parentIds.has(pid)))
            .sort((a, b) =>
              String(a.meta["グループ"] ?? a.id).localeCompare(String(b.meta["グループ"] ?? b.id))
            );
          return { groupCode, parents, children };
        });

      const assignedGen4 = new Set(gen3Families.flatMap((f) => f.children.map((c) => c.id)));
      const unassignedGen4 = gen4List.filter((c) => !assignedGen4.has(c.id));
      if (unassignedGen4.length > 0) {
        gen3Families.push({ groupCode: "未接続", parents: [], children: unassignedGen4 });
      }

      const otoshidamaTotal = bMembers.reduce(
        (sum, m) => sum + parseOtoshidamaNumber(m.meta["お年玉金額"]),
        0
      );

      return {
        branch,
        gen2Members,
        gen3Families,
        otoshidamaTotal,
        memberCount: bMembers.length,
      };
    });

    const total = members.reduce((sum, m) => sum + parseOtoshidamaNumber(m.meta["お年玉金額"]), 0);
    return {
      gen1Members: gen1,
      branchColumns: columns,
      orphanMembers: orphans,
      grandOtoshidama: total,
    };
  }, [members]);

  const visibleColumns =
    branchFilter === "ALL"
      ? branchColumns
      : branchColumns.filter((c) => c.branch === branchFilter);

  const renderMemberChip = (member: MemberNode) => {
    const theme = getBranchTheme(member.branch);
    const isSelected = member.id === selectedId;
    const isHighlighted = lineage?.allHighlighted.has(member.id) ?? false;
    const isMatch = matchedIds.has(member.id);
    const isDimmed =
      (lineage !== null && !isHighlighted) || (lineage === null && hasSearch && !isMatch);

    const age = member.meta["年齢"];
    const attr = member.meta["属性"];
    const otoshidama = formatOtoshidama(member.meta["お年玉金額"]);

    return (
      <button
        key={member.id}
        type="button"
        onClick={() => onSelectMember(member.id)}
        className={`w-full rounded-lg border px-3 py-2 text-left transition ${
          isSelected
            ? "border-indigo-600 bg-indigo-50 ring-2 ring-indigo-300"
            : isMatch && hasSearch
              ? "border-amber-400 bg-amber-50 ring-2 ring-amber-200"
              : `border-slate-200 bg-white hover:${theme.border} hover:bg-slate-50`
        } ${isDimmed ? "opacity-25" : "opacity-100"}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-bold text-slate-900">{member.name}</span>
          <span className="shrink-0 font-mono text-[10px] text-slate-400">
            {String(member.meta["グループ"] ?? `#${member.id}`)}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
          {age && age !== "-" && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{String(age)}</span>
          )}
          {attr && attr !== "-" && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
              {String(attr)}
            </span>
          )}
          {otoshidama && (
            <span className="ml-auto rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
              {otoshidama}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="h-full overflow-auto bg-slate-50 p-4">
      <div className="mx-auto max-w-[1600px] space-y-4">
        {/* Gen 1 + Grand Otoshidama Summary */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-indigo-200 bg-white p-4 shadow-xs">
          <div className="min-w-[260px] flex-1">
            <div className="mb-2 flex items-center gap-2">
              <Crown className="h-4 w-4 text-indigo-600" />
              <h2 className="text-xs font-bold text-indigo-900">1世代 — 本家（ルート）</h2>
            </div>
            <div className="grid max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
              {gen1Members.map((m) => renderMemberChip(m))}
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
            <Coins className="h-4 w-4 text-amber-600" />
            <span>お年玉合計: {grandOtoshidama.toLocaleString("ja-JP")}円</span>
          </div>
        </section>

        {/* Branch Columns */}
        <div
          className={`grid grid-cols-1 gap-4 ${
            visibleColumns.length === 1
              ? "max-w-lg"
              : "md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5"
          }`}
        >
          {visibleColumns.map((col) => {
            const theme = getBranchTheme(col.branch);
            return (
              <section
                key={col.branch}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
              >
                <div
                  className="border-b border-slate-100 px-3.5 py-2.5"
                  style={{ borderTop: `4px solid ${theme.accent}` }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{col.branch}</h3>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {col.memberCount}名
                    </span>
                  </div>
                  {col.otoshidamaTotal > 0 && (
                    <p className="mt-0.5 text-[11px] font-medium text-amber-700">
                      お年玉小計: {col.otoshidamaTotal.toLocaleString("ja-JP")}円
                    </p>
                  )}
                </div>

                <div className={`border-b border-slate-100 p-3 ${theme.bg}`}>
                  <div className="mb-1.5 text-[10px] font-bold text-slate-500">2世代</div>
                  <div className="space-y-1.5">{col.gen2Members.map((m) => renderMemberChip(m))}</div>
                </div>

                <div className="flex-1 divide-y divide-slate-100 p-3">
                  {col.gen3Families.map((fam) => (
                    <div key={fam.groupCode} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-500">
                          3世代（{fam.groupCode}）
                        </span>
                        <span className="text-[10px] text-slate-400">
                          子 {fam.children.length}名
                        </span>
                      </div>
                      {fam.parents.length > 0 && (
                        <div className="space-y-1.5">
                          {fam.parents.map((p) => renderMemberChip(p))}
                        </div>
                      )}
                      {fam.children.length > 0 ? (
                        <div className="mt-2 ml-3 border-l-2 border-slate-200 pl-2.5">
                          <div className="mb-1 text-[10px] font-semibold text-slate-400">4世代</div>
                          <div className="space-y-1.5">
                            {fam.children.map((child) => renderMemberChip(child))}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1.5 pl-1 text-[10px] text-slate-400">4世代: —</div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {orphanMembers.length > 0 && (
          <section className="rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/50 p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold text-amber-800">
              <Users className="h-4 w-4" />
              <span>孤立・未分類ノード ({orphanMembers.length}名)</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
              {orphanMembers.map((m) => renderMemberChip(m))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
