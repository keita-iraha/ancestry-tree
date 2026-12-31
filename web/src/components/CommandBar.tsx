import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  Eye,
  GitFork,
  Grid2x2,
  KeyRound,
  Maximize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Table2,
  UnfoldVertical,
  Users,
  X,
} from "lucide-react";
import type { MemberNode, ParseWarning, ViewMode } from "../types";
import { getBranchTheme } from "../utils/lineage";

export interface BranchOption {
  id: string; // canonical branch string e.g. "1系統 (山内)"
  title: string; // intuitive family title e.g. "山内家" / "当真つぐお家"
  subtitle: string; // Gen 2 couple first names e.g. "きよひで・けいこ"
  count: number;
}

interface CommandBarProps {
  members: MemberNode[];
  matchedMembers: MemberNode[];
  branches: BranchOption[];
  branchFilter: string;
  onBranchFilterChange: (branch: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectMember: (id: string, recenter?: boolean) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  lastSyncedAt: string;
  serverSupportsEdit: boolean;
  isEditUnlocked: boolean;
  isReloading: boolean;
  warnings: ParseWarning[];
  collapsedCount: number;
  onReload: () => void;
  onOpenSettings: () => void;
  onOpenEditUnlock: () => void;
  onLockEdit: () => void;
  onOpenAddMember: () => void;
  onFitView: () => void;
  onResetZoom: () => void;
  onExpandAll: () => void;
  onExportImage: (format: "png" | "svg") => void;
}

export const CommandBar: React.FC<CommandBarProps> = ({
  members,
  matchedMembers,
  branches,
  branchFilter,
  onBranchFilterChange,
  searchQuery,
  onSearchChange,
  onSelectMember,
  viewMode,
  onViewModeChange,
  lastSyncedAt,
  serverSupportsEdit,
  isEditUnlocked,
  isReloading,
  warnings,
  collapsedCount,
  onReload,
  onOpenSettings,
  onOpenEditUnlock,
  onLockEdit,
  onOpenAddMember,
  onFitView,
  onResetZoom,
  onExpandAll,
  onExportImage,
}) => {
  const [searchFocused, setSearchFocused] = useState(false);
  const [showWarnings, setShowWarnings] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const formattedSyncTime = useMemo(() => {
    if (!lastSyncedAt) return "--:--";
    const d = new Date(lastSyncedAt);
    if (Number.isNaN(d.getTime())) return lastSyncedAt;
    return d.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", hour12: false });
  }, [lastSyncedAt]);

  const quickResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return matchedMembers.slice(0, 8);
  }, [matchedMembers, searchQuery]);

  return (
    <header className="safe-top relative z-30 border-b border-slate-200 bg-white shadow-xs">
      {/* Row 1: Main Command Controls (clean stacked rows on mobile, single row on desktop) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2">
        {/* Brand */}
        <div className="order-1 flex shrink-0 items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
            <GitFork className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <h1 className="text-xs font-bold whitespace-nowrap text-slate-900 sm:text-sm">
              しけいとうま 家系図
            </h1>
            <p className="text-[10px] text-slate-500 sm:text-[11px]">{members.length}名</p>
          </div>
        </div>

        {/* Incremental Search: full-width dedicated row on mobile, inline flex-1 on desktop */}
        <div className="relative order-3 w-full min-w-0 md:order-2 md:max-w-sm md:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && quickResults.length > 0) {
                onSelectMember(quickResults[0].id, true);
                setSearchFocused(false);
              } else if (e.key === "Escape") {
                onSearchChange("");
                searchInputRef.current?.blur();
              }
            }}
            placeholder="氏名・系統・年齢・グループで検索..."
            className="w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-16 pl-8 text-base text-slate-800 placeholder-slate-400 transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100 focus:outline-none md:text-xs"
          />
          {searchQuery && (
            <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                {matchedMembers.length}件
              </span>
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
                title="クリア"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {searchFocused && searchQuery.trim().length > 0 && (
            <div className="absolute top-full right-0 left-0 z-50 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
              {quickResults.length === 0 ? (
                <div className="px-3 py-2 text-xs text-slate-500">一致するメンバーがいません</div>
              ) : (
                <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
                  {quickResults.map((m) => {
                    const theme = getBranchTheme(m.branch);
                    return (
                      <li key={m.id}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            onSelectMember(m.id, true);
                            setSearchFocused(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-indigo-50"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-800">{m.name}</div>
                            <div className="truncate text-[10px] text-slate-500">
                              {m.meta["グループ"] ?? "-"} ・ {m.meta["年齢"] ?? "-"}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${theme.badgeBg} ${theme.badgeText}`}
                          >
                            {m.branch ?? "-"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* View Switcher */}
        <div className="order-2 flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 md:order-3">
          {(
            [
              { id: "tree", label: "ツリー", icon: GitFork },
              { id: "matrix", label: "マトリクス", icon: Grid2x2 },
              { id: "table", label: "一覧表", icon: Table2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onViewModeChange(id)}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition sm:px-2.5 sm:text-xs ${
                  active
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="hidden h-3.5 w-3.5 shrink-0 sm:block" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Controls */}
        <div className="order-4 flex w-full flex-wrap items-center justify-between gap-1.5 md:w-auto md:justify-end">
          {viewMode === "tree" && (
            <div className="flex items-center gap-1 border-r border-slate-200 pr-1.5">
              <button
                type="button"
                onClick={onFitView}
                className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                title="全体表示 (Fit)"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">全体</span>
              </button>
              <button
                type="button"
                onClick={onResetZoom}
                className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                title="ズームリセット"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              {collapsedCount > 0 && (
                <button
                  type="button"
                  onClick={onExpandAll}
                  className="flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                  title="折りたたみ全解除"
                >
                  <UnfoldVertical className="h-3.5 w-3.5" />
                  <span>展開({collapsedCount})</span>
                </button>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowExportMenu((v) => !v)}
                  onBlur={() => setTimeout(() => setShowExportMenu(false), 160)}
                  className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                  title="画像出力 (PNG / SVG)"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">出力</span>
                </button>
                {showExportMenu && (
                  <div className="absolute right-0 z-50 mt-1 w-32 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setShowExportMenu(false);
                        onExportImage("png");
                      }}
                      className="block w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                    >
                      PNG で保存
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setShowExportMenu(false);
                        onExportImage("svg");
                      }}
                      className="block w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                    >
                      SVG で保存
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Warnings */}
          {warnings.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowWarnings((v) => !v)}
                className="flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                title="データ警告一覧"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                <span>{warnings.length}</span>
              </button>
              {showWarnings && (
                <div className="absolute right-0 z-50 mt-1.5 w-80 overflow-hidden rounded-xl border border-amber-200 bg-white shadow-xl">
                  <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50 px-3 py-2">
                    <span className="text-xs font-bold text-amber-900">
                      読み込み警告 ({warnings.length}件)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowWarnings(false)}
                      className="rounded p-0.5 text-amber-700 hover:bg-amber-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto text-xs">
                    {warnings.map((w, idx) => (
                      <li key={`${w.row}-${w.code}-${idx}`} className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            Row {w.row}
                          </span>
                          <span className="font-mono text-[10px] font-semibold text-amber-700">
                            {w.code}
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-700">{w.message}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Mode Badge / Edit Unlock */}
          {serverSupportsEdit ? (
            isEditUnlocked ? (
              <button
                type="button"
                onClick={onLockEdit}
                className="flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                title="クリックして閲覧専用に戻す"
              >
                <KeyRound className="h-3 w-3 text-emerald-600" />
                <span>編集可</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenEditUnlock}
                className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                title="編集パスコードを入力して編集を有効化"
              >
                <Eye className="h-3 w-3" />
                <span>閲覧専用</span>
              </button>
            )
          ) : (
            <div
              className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600"
              title="Google スプレッドシートから最新データを読み取り専用で表示中"
            >
              <Eye className="h-3 w-3" />
              <span>閲覧</span>
              <span className="hidden font-mono text-[10px] opacity-75 md:inline">
                {formattedSyncTime}
              </span>
            </div>
          )}

          {/* Manual Reload */}
          <button
            type="button"
            onClick={onReload}
            disabled={isReloading}
            className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            title="Google スプレッドシートから最新データを再読込"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isReloading ? "animate-spin" : ""}`} />
            <span className="hidden lg:inline">更新</span>
          </button>

          {/* Add Member (only when edit mode unlocked) */}
          {isEditUnlocked && (
            <button
              type="button"
              onClick={onOpenAddMember}
              className="flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">追加</span>
            </button>
          )}

          {/* GAS Connection Settings */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            title="GAS 接続URL設定"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Row 2: Intuitive Visual Branch Selector Bar */}
      {branches.length > 0 && (
        <div className="no-scrollbar flex items-stretch gap-2 overflow-x-auto border-t border-slate-100 bg-slate-50/90 px-3 py-2">
          {/* Show All Card Button */}
          <button
            type="button"
            onClick={() => onBranchFilterChange("ALL")}
            className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition ${
              branchFilter === "ALL"
                ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100"
            }`}
          >
            <Users
              className={`h-4 w-4 shrink-0 ${
                branchFilter === "ALL" ? "text-white" : "text-slate-400"
              }`}
            />
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <span>全員表示</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                    branchFilter === "ALL"
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {members.length}名
                </span>
              </div>
              <div
                className={`text-[10px] ${
                  branchFilter === "ALL" ? "text-slate-300" : "text-slate-400"
                }`}
              >
                すべての系統
              </div>
            </div>
          </button>

          {/* Branch Cards matched to Tree Colors */}
          {branches.map((b) => {
            const theme = getBranchTheme(b.id);
            const active = branchFilter === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onBranchFilterChange(active ? "ALL" : b.id)}
                style={
                  active
                    ? { backgroundColor: theme.accent, borderColor: theme.accent }
                    : { borderLeftColor: theme.accent, borderLeftWidth: 4 }
                }
                className={`group flex shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition ${
                  active
                    ? "text-white shadow-md ring-2 ring-slate-900/10"
                    : "border-slate-200 bg-white text-slate-800 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-xs"
                }`}
                title={active ? "クリックで全員表示に戻す" : `${b.title}だけを表示`}
              >
                <div className="min-w-0 leading-tight">
                  <div className="flex items-center gap-1.5">
                    {active ? (
                      <Check className="h-3.5 w-3.5 shrink-0 stroke-[3] text-white" />
                    ) : (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: theme.dot }}
                      />
                    )}
                    <span className="truncate text-xs font-bold">{b.title}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                        active
                          ? "bg-white/25 text-white"
                          : `${theme.badgeBg} ${theme.badgeText}`
                      }`}
                    >
                      {b.count}名
                    </span>
                  </div>
                  {b.subtitle && (
                    <div
                      className={`mt-0.5 truncate pl-4 text-[10px] ${
                        active ? "text-white/90" : "text-slate-500"
                      }`}
                    >
                      {b.subtitle}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
