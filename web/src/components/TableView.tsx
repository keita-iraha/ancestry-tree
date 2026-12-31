import React, { useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp } from "lucide-react";
import type { MemberNode, ParseWarning } from "../types";
import { getBranchTheme, type LineageSet } from "../utils/lineage";

interface TableViewProps {
  headers: string[];
  members: MemberNode[];
  branchFilter: string;
  warnings: ParseWarning[];
  selectedId: string | null;
  lineage: LineageSet | null;
  matchedIds: Set<string>;
  searchQuery: string;
  onSelectMember: (id: string) => void;
}

export const TableView: React.FC<TableViewProps> = ({
  headers,
  members,
  branchFilter,
  warnings,
  selectedId,
  lineage,
  matchedIds,
  searchQuery,
  onSelectMember,
}) => {
  const [sortCol, setSortCol] = useState<string>("＃");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const hasSearch = searchQuery.trim().length > 0;

  const warningsByRow = useMemo(() => {
    const map = new Map<number, ParseWarning[]>();
    for (const w of warnings) {
      const list = map.get(w.row) ?? [];
      list.push(w);
      map.set(w.row, list);
    }
    return map;
  }, [warnings]);

  const sortedMembers = useMemo(() => {
    let list = hasSearch ? members.filter((m) => matchedIds.has(m.id)) : [...members];
    if (branchFilter !== "ALL") {
      list = list.filter((m) => m.branch === branchFilter);
    }
    list.sort((a, b) => {
      const va = sortCol === "__branch" ? a.branch ?? "" : a.meta[sortCol] ?? "";
      const vb = sortCol === "__branch" ? b.branch ?? "" : b.meta[sortCol] ?? "";
      const na = Number(va);
      const nb = Number(vb);
      let cmp = 0;
      if (va !== "" && vb !== "" && Number.isFinite(na) && Number.isFinite(nb)) {
        cmp = na - nb;
      } else {
        cmp = String(va).localeCompare(String(vb), "ja");
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [members, matchedIds, hasSearch, branchFilter, sortCol, sortDir]);

  const toggleSort = (col: string) => {
    if (sortCol === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  return (
    <div className="h-full overflow-auto bg-slate-50 p-4">
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-100 text-left text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2.5">状態</th>
                <th
                  onClick={() => toggleSort("__branch")}
                  className="cursor-pointer px-3 py-2.5 whitespace-nowrap hover:bg-slate-200/70"
                >
                  <span className="inline-flex items-center gap-1">
                    系統
                    {sortCol === "__branch" &&
                      (sortDir === "asc" ? (
                        <ArrowUp className="h-3 w-3" />
                      ) : (
                        <ArrowDown className="h-3 w-3" />
                      ))}
                  </span>
                </th>
                    {headers
                      .filter((h) => h !== "属性" && h !== "お年玉金額")
                      .map((h) => (
                        <th
                          key={h}
                          onClick={() => toggleSort(h)}
                          className="cursor-pointer px-3 py-2.5 whitespace-nowrap hover:bg-slate-200/70"
                        >
                          <span className="inline-flex items-center gap-1">
                            {h}
                            {sortCol === h &&
                              (sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3" />
                              ) : (
                                <ArrowDown className="h-3 w-3" />
                              ))}
                          </span>
                        </th>
                      ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {sortedMembers.map((m) => {
                const isSelected = m.id === selectedId;
                const isInLineage = lineage?.allHighlighted.has(m.id) ?? false;
                const excelRow = typeof m.meta._row === "number" ? m.meta._row : 0;
                const rowWarnings = warningsByRow.get(excelRow) ?? [];
                const theme = getBranchTheme(m.branch);

                return (
                  <tr
                    key={m.id}
                    onClick={() => onSelectMember(m.id)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? "bg-indigo-50 font-medium"
                        : isInLineage
                          ? "bg-sky-50/50 hover:bg-sky-50"
                          : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="sticky left-0 bg-inherit px-3 py-2 whitespace-nowrap">
                      {rowWarnings.length > 0 ? (
                        <span
                          title={rowWarnings.map((w) => w.message).join("\n")}
                          className="inline-flex items-center text-amber-600"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <span className="text-slate-300">●</span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${theme.badgeBg} ${theme.badgeText}`}
                      >
                        {m.branch ?? "-"}
                      </span>
                    </td>
                    {headers
                      .filter((h) => h !== "属性" && h !== "お年玉金額")
                      .map((h) => {
                        const raw = m.meta[h];
                        const display = raw !== null && raw !== undefined ? String(raw) : "-";
                        return (
                          <td
                            key={h}
                            className={`px-3 py-2 whitespace-nowrap ${
                              h === "グループ" || h === "＃" || h === "生まれ年"
                                ? "font-mono text-slate-600"
                                : "text-slate-800"
                            }`}
                          >
                            {display}
                          </td>
                        );
                      })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
