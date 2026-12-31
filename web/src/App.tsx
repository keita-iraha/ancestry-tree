import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, KeyRound, Link2, X } from "lucide-react";
import {
  GasApiError,
  gasClient,
  getConfiguredGasUrl,
  getStoredEditToken,
  saveGasUrl,
  setStoredEditToken,
} from "./api/client";
import { CommandBar, type BranchOption } from "./components/CommandBar";
import { InspectorDrawer, type AddMemberPreset } from "./components/InspectorDrawer";
import { MatrixView } from "./components/MatrixView";
import { TableView } from "./components/TableView";
import { TreeCanvas } from "./components/TreeCanvas";
import type { MembersPayload, MetaValue, ViewMode } from "./types";
import { computeLineage, getGenerationNumber, matchesSearch } from "./utils/lineage";

interface ToastMessage {
  id: number;
  kind: "success" | "error" | "info";
  text: string;
}

export const App: React.FC = () => {
  const [gasUrl, setGasUrl] = useState<string>(() => getConfiguredGasUrl());
  const [urlDraft, setUrlDraft] = useState<string>(() => getConfiguredGasUrl());
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const [editToken, setEditToken] = useState<string>(() => getStoredEditToken());
  const [tokenDraft, setTokenDraft] = useState("");
  const [showTokenModal, setShowTokenModal] = useState(false);
  const [verifyingToken, setVerifyingToken] = useState(false);

  const [payload, setPayload] = useState<MembersPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>("tree");
  const [branchFilter, setBranchFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [addPreset, setAddPreset] = useState<AddMemberPreset | null>(null);
  const [focusRootMemberId, setFocusRootMemberId] = useState<string | null>(null);
  const [collapsedUnitIds, setCollapsedUnitIds] = useState<Set<string>>(() => new Set());

  const [isReloading, setIsReloading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [fitTrigger, setFitTrigger] = useState(0);
  const [resetTrigger, setResetTrigger] = useState(0);
  const [recenterTarget, setRecenterTarget] = useState<{ id: string; seq: number } | null>(null);
  const [exportRequest, setExportRequest] = useState<{
    format: "png" | "svg";
    seq: number;
  } | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const seqRef = useRef(1);

  const showToast = useCallback((kind: ToastMessage["kind"], text: string) => {
    const id = ++seqRef.current;
    setToast({ id, kind, text });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 5500);
  }, []);

  const fetchMembers = useCallback(
    async (targetUrl?: string, silent = false) => {
      const effectiveUrl = (targetUrl ?? gasUrl).trim();
      if (!effectiveUrl) {
        setLoading(false);
        setLoadError(null);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const data = await gasClient.fetchMembers(effectiveUrl);
        setPayload(data);
        setLoadError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (err instanceof GasApiError && err.code === "MISSING_URL") {
          setLoadError(null);
        } else {
          setLoadError(msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [gasUrl]
  );

  useEffect(() => {
    void fetchMembers(gasUrl, false);
  }, [fetchMembers, gasUrl]);

  const members = payload?.members ?? [];
  const edges = payload?.edges ?? [];
  const headers = payload?.headers ?? [];
  const warnings = payload?.warnings ?? [];
  const serverSupportsEdit = Boolean(payload?.canEdit);
  const isEditUnlocked = serverSupportsEdit && editToken.length > 0;

  const branches = useMemo<BranchOption[]>(() => {
    const byBranch = new Map<string, typeof members>();
    for (const m of members) {
      if (getGenerationNumber(m.generation) === 1) continue;
      const b = m.branch ?? "未分類";
      const list = byBranch.get(b) ?? [];
      list.push(m);
      byBranch.set(b, list);
    }

    // Count Gen 2 surnames to decide "山内家" vs "当真つぐお家"
    const gen2ByBranch = new Map<string, typeof members>();
    const surnameFreq = new Map<string, number>();
    for (const [b, list] of byBranch.entries()) {
      const gen2 = list.filter((m) => getGenerationNumber(m.generation) === 2);
      gen2ByBranch.set(b, gen2);
      const surname = String(gen2[0]?.meta["氏"] ?? "").trim();
      if (surname) surnameFreq.set(surname, (surnameFreq.get(surname) ?? 0) + 1);
    }

    return Array.from(byBranch.entries())
      .sort(([a], [b]) => a.localeCompare(b, "ja"))
      .map(([id, list]) => {
        const gen2 = gen2ByBranch.get(id) ?? [];
        const surname = String(gen2[0]?.meta["氏"] ?? "").trim();
        const firstNames = gen2
          .map((m) => String(m.meta["名"] ?? "").trim())
          .filter(Boolean);

        let title = id;
        if (surname) {
          title =
            (surnameFreq.get(surname) ?? 0) > 1 && firstNames[0]
              ? `${surname}${firstNames[0]}家`
              : `${surname}家`;
        }
        const subtitle = firstNames.join("・");
        return { id, title, subtitle, count: list.length };
      });
  }, [members]);

  const activeBranchTitle = useMemo(
    () => branches.find((b) => b.id === branchFilter)?.title ?? null,
    [branches, branchFilter]
  );

  const matchedMembers = useMemo(
    () => members.filter((m) => matchesSearch(m, searchQuery)),
    [members, searchQuery]
  );
  const matchedIds = useMemo(() => new Set(matchedMembers.map((m) => m.id)), [matchedMembers]);

  const lineage = useMemo(
    () => computeLineage(selectedId, members, edges),
    [selectedId, members, edges]
  );

  const selectedMember = useMemo(
    () => (selectedId ? members.find((m) => m.id === selectedId) ?? null : null),
    [members, selectedId]
  );

  const handleSelectMember = useCallback(
    (id: string | null, recenter = false) => {
      setIsAdding(false);
      setSelectedId(id);
      if (id && recenter) {
        const target = members.find((m) => m.id === id);
        if (
          target &&
          branchFilter !== "ALL" &&
          getGenerationNumber(target.generation) !== 1 &&
          target.branch !== branchFilter
        ) {
          setBranchFilter("ALL");
        }
        setRecenterTarget({ id, seq: ++seqRef.current });
      }
    },
    [members, branchFilter]
  );

  const handleToggleCollapse = useCallback((unitId: string) => {
    setCollapsedUnitIds((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  }, []);

  const handleReload = useCallback(async () => {
    setIsReloading(true);
    try {
      const data = await gasClient.fetchMembers(gasUrl);
      setPayload(data);
      setLoadError(null);
      showToast("success", `Google スプレッドシートから ${data.members.length}名 を最新化しました`);
    } catch (err) {
      showToast("error", `再読込エラー: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsReloading(false);
    }
  }, [gasUrl, showToast]);

  const handleSaveGasUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlDraft.trim();
    if (!/^https:\/\/script\.google\.com\/.+\/exec(\?.*)?$/.test(trimmed)) {
      showToast(
        "error",
        "GAS ウェブアプリ URL（https://script.google.com/macros/s/.../exec）を入力してください"
      );
      return;
    }
    saveGasUrl(trimmed);
    setGasUrl(trimmed);
    setShowSettingsModal(false);
    setLoadError(null);
    await fetchMembers(trimmed, false);
  };

  const handleUnlockEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tokenDraft.trim();
    if (!trimmed) return;
    setVerifyingToken(true);
    try {
      const ok = await gasClient.verifyEditToken(trimmed, gasUrl);
      if (ok) {
        setStoredEditToken(trimmed);
        setEditToken(trimmed);
        setTokenDraft("");
        setShowTokenModal(false);
        showToast("success", "編集モードを有効にしました（このタブを閉じるまで有効）");
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setVerifyingToken(false);
    }
  };

  const handleAddMember = useCallback(
    async (meta: Record<string, MetaValue>) => {
      setIsSaving(true);
      try {
        const res = await gasClient.addMember(meta, editToken, gasUrl);
        setPayload(res.payload);
        setIsAdding(false);
        showToast(
          "success",
          `スプレッドシートへ追加しました${res.backupSheet ? `（バックアップ: ${res.backupSheet}）` : ""}`
        );
      } finally {
        setIsSaving(false);
      }
    },
    [editToken, gasUrl, showToast]
  );

  const handleUpdateMember = useCallback(
    async (row: number, meta: Record<string, MetaValue>) => {
      setIsSaving(true);
      try {
        const res = await gasClient.updateMember(row, meta, editToken, gasUrl);
        setPayload(res.payload);
        showToast(
          "success",
          `スプレッドシートへ保存しました${res.backupSheet ? `（バックアップ: ${res.backupSheet}）` : ""}`
        );
      } finally {
        setIsSaving(false);
      }
    },
    [editToken, gasUrl, showToast]
  );

  const handleDeleteMember = useCallback(
    async (row: number, expectedName: string) => {
      setIsSaving(true);
      try {
        const res = await gasClient.deleteMember(row, expectedName, editToken, gasUrl);
        setPayload(res.payload);
        setSelectedId(null);
        setFocusRootMemberId(null);
        showToast(
          "success",
          `「${res.deletedName ?? expectedName}」を削除しました${
            res.backupSheet ? `（バックアップ: ${res.backupSheet}）` : ""
          }`
        );
      } catch (err) {
        showToast("error", `削除失敗: ${err instanceof Error ? err.message : String(err)}`);
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [editToken, gasUrl, showToast]
  );

  // Initial Setup Screen when GAS URL is not configured yet
  if (!gasUrl) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-md">
          <div className="flex items-center gap-2 text-indigo-700">
            <Link2 className="h-5 w-5" />
            <h1 className="text-base font-bold">GAS ウェブアプリ URL を接続</h1>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Google スプレッドシートにデプロイした GAS ウェブアプリ URL（末尾が{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">/exec</code>
            ）を入力すると、家系図データを読み込みます。
          </p>
          <form onSubmit={handleSaveGasUrl} className="mt-4 space-y-3">
            <input
              type="url"
              required
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-base focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none sm:text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              接続して家系図を表示
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (loading && !payload) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
          <p className="mt-3 text-sm font-medium text-slate-600">
            Google スプレッドシートから読み込み中...
          </p>
        </div>
      </div>
    );
  }

  if (loadError && !payload) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-6 shadow-md">
          <div className="flex items-center gap-2 text-rose-600">
            <AlertCircle className="h-5 w-5" />
            <h2 className="text-base font-bold">GAS からデータを取得できませんでした</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-700">{loadError}</p>

          <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
            <div className="font-semibold text-slate-700">現在の接続先 URL:</div>
            <div className="mt-0.5 break-all font-mono text-[10px] text-slate-500">{gasUrl}</div>
            <a
              href={`${gasUrl}${gasUrl.includes("?") ? "&" : "?"}action=members`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 inline-block font-semibold text-indigo-600 underline hover:text-indigo-800"
            >
              この GAS URL を別タブで開いてテスト →
            </a>
          </div>

          <form onSubmit={handleSaveGasUrl} className="mt-4 space-y-2.5">
            <label className="block text-xs">
              <span className="font-semibold text-slate-600">GAS ウェブアプリ URL を変更して再接続</span>
              <input
                type="url"
                required
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void fetchMembers(gasUrl, false)}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                再試行
              </button>
              <button
                type="submit"
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                この URL で保存して接続
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50">
      <CommandBar
        members={members}
        matchedMembers={matchedMembers}
        branches={branches}
        branchFilter={branchFilter}
        onBranchFilterChange={(b) => {
          setFocusRootMemberId(null);
          setBranchFilter(b);
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectMember={handleSelectMember}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        lastSyncedAt={payload?.lastSyncedAt ?? ""}
        serverSupportsEdit={serverSupportsEdit}
        isEditUnlocked={isEditUnlocked}
        isReloading={isReloading}
        warnings={warnings}
        collapsedCount={collapsedUnitIds.size}
        onReload={() => void handleReload()}
        onOpenSettings={() => {
          setUrlDraft(gasUrl);
          setShowSettingsModal(true);
        }}
        onOpenEditUnlock={() => {
          setTokenDraft("");
          setShowTokenModal(true);
        }}
        onLockEdit={() => {
          setStoredEditToken("");
          setEditToken("");
          setIsAdding(false);
          showToast("info", "閲覧専用モードに戻しました");
        }}
        onOpenAddMember={() => {
          setSelectedId(null);
          setAddPreset({ mode: "child" });
          setIsAdding(true);
        }}
        onFitView={() => setFitTrigger((v) => v + 1)}
        onResetZoom={() => setResetTrigger((v) => v + 1)}
        onExpandAll={() => setCollapsedUnitIds(new Set())}
        onExportImage={(format) => setExportRequest({ format, seq: ++seqRef.current })}
      />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="min-w-0 flex-1 overflow-hidden">
          {viewMode === "tree" && (
            <TreeCanvas
              members={members}
              edges={edges}
              branchFilter={branchFilter}
              activeBranchTitle={activeBranchTitle}
              selectedId={selectedId}
              lineage={lineage}
              searchQuery={searchQuery}
              matchedIds={matchedIds}
              collapsedUnitIds={collapsedUnitIds}
              focusRootMemberId={focusRootMemberId}
              fitTrigger={fitTrigger}
              resetTrigger={resetTrigger}
              recenterTarget={recenterTarget}
              exportRequest={exportRequest}
              onSelectMember={(id) => handleSelectMember(id, false)}
              onToggleCollapse={handleToggleCollapse}
              onBranchFilterChange={(b) => {
                setFocusRootMemberId(null);
                setBranchFilter(b);
              }}
              onClearFocusRoot={() => setFocusRootMemberId(null)}
              onExportComplete={(msg) => showToast("info", msg)}
            />
          )}

          {viewMode === "matrix" && (
            <MatrixView
              members={members}
              branchFilter={branchFilter}
              selectedId={selectedId}
              lineage={lineage}
              searchQuery={searchQuery}
              matchedIds={matchedIds}
              onSelectMember={(id) => handleSelectMember(id, false)}
            />
          )}

          {viewMode === "table" && (
            <TableView
              headers={headers}
              members={members}
              branchFilter={branchFilter}
              warnings={warnings}
              selectedId={selectedId}
              lineage={lineage}
              matchedIds={matchedIds}
              searchQuery={searchQuery}
              onSelectMember={(id) => handleSelectMember(id, false)}
            />
          )}
        </main>

        <InspectorDrawer
          member={selectedMember}
          members={members}
          edges={edges}
          headers={headers}
          isAdding={isAdding}
          addPreset={addPreset}
          canEdit={isEditUnlocked}
          isSaving={isSaving}
          focusRootMemberId={focusRootMemberId}
          onClose={() => {
            setSelectedId(null);
            setIsAdding(false);
            setAddPreset(null);
          }}
          onSelectMember={handleSelectMember}
          onRecenter={(id) => {
            if (viewMode !== "tree") setViewMode("tree");
            setRecenterTarget({ id, seq: ++seqRef.current });
          }}
          onToggleFocusRoot={(id) => {
            if (viewMode !== "tree") setViewMode("tree");
            setBranchFilter("ALL");
            setFocusRootMemberId((curr) => (curr === id ? null : id));
          }}
          onQuickAddRelative={(preset) => {
            setAddPreset(preset);
            setIsAdding(true);
          }}
          onUpdateMember={handleUpdateMember}
          onAddMember={handleAddMember}
          onDeleteMember={handleDeleteMember}
        />
      </div>

      {/* GAS URL Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">GAS 接続設定</h2>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveGasUrl} className="mt-3 space-y-3">
              <label className="block text-xs">
                <span className="font-semibold text-slate-600">GAS ウェブアプリ URL</span>
                <input
                  type="url"
                  required
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  保存して再読込
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Passcode Unlock Modal */}
      {showTokenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">編集モードを解除</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowTokenModal(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              GAS のスクリプトプロパティに設定した編集パスコード（`EDIT_TOKEN`）を入力してください。
            </p>
            <form onSubmit={handleUnlockEdit} className="mt-3 space-y-3">
              <input
                type="password"
                required
                autoFocus
                value={tokenDraft}
                onChange={(e) => setTokenDraft(e.target.value)}
                placeholder="編集パスコード"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTokenModal(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={verifyingToken}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {verifyingToken ? "確認中..." : "解除する"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 left-1/2 z-50 flex max-w-lg -translate-x-1/2 items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg ${
            toast.kind === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : toast.kind === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-indigo-200 bg-indigo-50 text-indigo-800"
          }`}
        >
          {toast.kind === "error" ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 rounded p-0.5 opacity-60 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
