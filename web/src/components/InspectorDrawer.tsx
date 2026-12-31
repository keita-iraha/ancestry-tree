import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Baby,
  Check,
  Crosshair,
  Edit3,
  Focus,
  Heart,
  Save,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { MemberNode, MetaValue, RelationEdge } from "../types";
import {
  computeChildGroupCode,
  computeSpouseGroupCode,
  getBranchTheme,
  getGenerationNumber,
} from "../utils/lineage";

export interface AddMemberPreset {
  mode: "child" | "spouse" | "manual";
  targetMemberId?: string;
}

interface InspectorDrawerProps {
  member: MemberNode | null;
  members: MemberNode[];
  edges: RelationEdge[];
  headers: string[];
  isAdding: boolean;
  addPreset: AddMemberPreset | null;
  canEdit: boolean;
  isSaving: boolean;
  focusRootMemberId: string | null;
  onClose: () => void;
  onSelectMember: (id: string, recenter?: boolean) => void;
  onRecenter: (id: string) => void;
  onToggleFocusRoot: (id: string) => void;
  onQuickAddRelative: (preset: AddMemberPreset) => void;
  onUpdateMember: (row: number, meta: Record<string, MetaValue>) => Promise<void>;
  onAddMember: (meta: Record<string, MetaValue>) => Promise<void>;
  onDeleteMember: (row: number, expectedName: string) => Promise<void>;
}

const FORMULA_HEADERS = new Set(["＃", "グループ", "年齢", "Concatinate"]);
const IGNORED_HEADERS = new Set(["属性", "お年玉金額"]);
const CORE_EDIT_HEADERS = new Set([
  "氏",
  "名",
  "生まれ年",
  "マスタF",
  "1世代",
  "2世代",
  "3世代",
  "4世代",
  "世代",
]);

interface FormState {
  lastName: string;
  firstName: string;
  birthYear: string;
  masterFlag: string;
  g1: string;
  g2: string;
  g3: string;
  g4: string;
  generation: string;
  extraMeta: Record<string, string>;
}

function buildFormFromMember(member: MemberNode | null, headers: string[]): FormState {
  const extraMeta: Record<string, string> = {};
  for (const h of headers) {
    if (!FORMULA_HEADERS.has(h) && !CORE_EDIT_HEADERS.has(h) && !IGNORED_HEADERS.has(h)) {
      const val = member?.meta[h];
      extraMeta[h] = val !== null && val !== undefined ? String(val) : "";
    }
  }

  return {
    lastName: String(member?.meta["氏"] ?? ""),
    firstName: String(member?.meta["名"] ?? ""),
    birthYear:
      member?.meta["生まれ年"] !== null && member?.meta["生まれ年"] !== undefined
        ? String(member.meta["生まれ年"])
        : "-",
    masterFlag: String(member?.meta["マスタF"] ?? "4年制"),
    g1: String(member?.meta["1世代"] ?? "1"),
    g2: String(member?.meta["2世代"] ?? "0"),
    g3: String(member?.meta["3世代"] ?? "0"),
    g4: String(member?.meta["4世代"] ?? "0"),
    generation: String(member ? getGenerationNumber(member.generation) : 4),
    extraMeta,
  };
}

export const InspectorDrawer: React.FC<InspectorDrawerProps> = ({
  member,
  members,
  edges,
  headers,
  isAdding,
  addPreset,
  canEdit,
  isSaving,
  focusRootMemberId,
  onClose,
  onSelectMember,
  onRecenter,
  onToggleFocusRoot,
  onQuickAddRelative,
  onUpdateMember,
  onAddMember,
  onDeleteMember,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [addMode, setAddMode] = useState<"child" | "spouse" | "manual">("child");
  const [targetMemberId, setTargetMemberId] = useState<string>("");
  const [form, setForm] = useState<FormState>(() => buildFormFromMember(member, headers));
  const [formError, setFormError] = useState<string | null>(null);

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  // Parent candidates (generations 1..3, deduplicated by group code for clean dropdown)
  const parentCandidates = useMemo(() => {
    const byGroup = new Map<string, MemberNode[]>();
    for (const m of members) {
      if (getGenerationNumber(m.generation) >= 4) continue;
      const gc = String(m.meta["グループ"] ?? m.id);
      const list = byGroup.get(gc) ?? [];
      list.push(m);
      byGroup.set(gc, list);
    }
    return Array.from(byGroup.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([groupCode, ms]) => ({
        representativeId: ms[0].id,
        allIds: ms.map((x) => x.id),
        groupCode,
        generation: getGenerationNumber(ms[0].generation),
        label: `${ms.map((x) => x.name).join("・")}（${getGenerationNumber(ms[0].generation)}世代 / ${groupCode}）`,
      }));
  }, [members]);

  // Spouse candidates (sorted by generation & group)
  const spouseCandidates = useMemo(() => {
    return [...members]
      .sort((a, b) => {
        const ga = getGenerationNumber(a.generation);
        const gb = getGenerationNumber(b.generation);
        if (ga !== gb) return ga - gb;
        return String(a.meta["グループ"] ?? "").localeCompare(String(b.meta["グループ"] ?? ""));
      })
      .map((m) => ({
        id: m.id,
        label: `${m.name}（${getGenerationNumber(m.generation)}世代 / ${String(m.meta["グループ"] ?? "-")}${
          m.spouseIds.length > 0 ? "・既婚" : ""
        }）`,
      }));
  }, [members]);

  // Initialize form when switching selected member or opening Add mode
  useEffect(() => {
    setFormError(null);
    setConfirmingDelete(false);
    if (isAdding) {
      const mode = addPreset?.mode ?? "child";
      setAddMode(mode);
      setIsEditing(canEdit);

      let initialTarget = addPreset?.targetMemberId ?? "";
      if (mode === "child") {
        // Normalize target to representative ID of its couple group if available
        const matchedCouple = parentCandidates.find((c) => c.allIds.includes(initialTarget));
        initialTarget = matchedCouple?.representativeId ?? parentCandidates[0]?.representativeId ?? "";
      } else if (mode === "spouse" && !initialTarget) {
        initialTarget =
          members.find((m) => m.spouseIds.length === 0)?.id ?? spouseCandidates[0]?.id ?? "";
      }
      setTargetMemberId(initialTarget);

      const base = buildFormFromMember(null, headers);
      const targetNode = initialTarget ? memberById.get(initialTarget) : undefined;
      if (mode === "child" && targetNode) {
        const auto = computeChildGroupCode(targetNode, members);
        base.lastName = auto.suggestedLastName;
        base.g1 = String(auto.levels[0]);
        base.g2 = String(auto.levels[1]);
        base.g3 = String(auto.levels[2]);
        base.g4 = String(auto.levels[3]);
        base.generation = String(auto.generation);
      } else if (mode === "spouse" && targetNode) {
        const auto = computeSpouseGroupCode(targetNode);
        base.lastName = auto.suggestedLastName;
        base.g1 = String(auto.levels[0]);
        base.g2 = String(auto.levels[1]);
        base.g3 = String(auto.levels[2]);
        base.g4 = String(auto.levels[3]);
        base.generation = String(auto.generation);
      }
      setForm(base);
    } else {
      setForm(buildFormFromMember(member, headers));
      setIsEditing(false);
    }
  }, [member, isAdding, addPreset, canEdit, headers, members, memberById, parentCandidates, spouseCandidates]);

  // Live auto-computed group code preview when in Add mode (child / spouse)
  const autoGroupResult = useMemo(() => {
    if (!isAdding || addMode === "manual") return null;
    const targetNode = targetMemberId ? memberById.get(targetMemberId) : undefined;
    if (!targetNode) return null;
    return addMode === "child"
      ? computeChildGroupCode(targetNode, members)
      : computeSpouseGroupCode(targetNode);
  }, [isAdding, addMode, targetMemberId, memberById, members]);

  const handleAddModeChange = (nextMode: "child" | "spouse" | "manual") => {
    setAddMode(nextMode);
    if (nextMode === "child") {
      const nextTarget = parentCandidates[0]?.representativeId ?? "";
      setTargetMemberId(nextTarget);
      const node = nextTarget ? memberById.get(nextTarget) : undefined;
      if (node) {
        const auto = computeChildGroupCode(node, members);
        setForm((prev) => ({
          ...prev,
          lastName: prev.lastName || auto.suggestedLastName,
          g1: String(auto.levels[0]),
          g2: String(auto.levels[1]),
          g3: String(auto.levels[2]),
          g4: String(auto.levels[3]),
          generation: String(auto.generation),
        }));
      }
    } else if (nextMode === "spouse") {
      const nextTarget =
        members.find((m) => m.spouseIds.length === 0)?.id ?? spouseCandidates[0]?.id ?? "";
      setTargetMemberId(nextTarget);
      const node = nextTarget ? memberById.get(nextTarget) : undefined;
      if (node) {
        const auto = computeSpouseGroupCode(node);
        setForm((prev) => ({
          ...prev,
          lastName: prev.lastName || auto.suggestedLastName,
          g1: String(auto.levels[0]),
          g2: String(auto.levels[1]),
          g3: String(auto.levels[2]),
          g4: String(auto.levels[3]),
          generation: String(auto.generation),
        }));
      }
    }
  };

  const handleTargetMemberChange = (nextId: string) => {
    setTargetMemberId(nextId);
    const node = memberById.get(nextId);
    if (!node) return;
    const auto =
      addMode === "child" ? computeChildGroupCode(node, members) : computeSpouseGroupCode(node);
    setForm((prev) => ({
      ...prev,
      lastName: auto.suggestedLastName || prev.lastName,
      g1: String(auto.levels[0]),
      g2: String(auto.levels[1]),
      g3: String(auto.levels[2]),
      g4: String(auto.levels[3]),
      generation: String(auto.generation),
    }));
  };

  const relatives = useMemo(() => {
    if (!member) return { parents: [], spouses: [], children: [] };
    const parents = member.parentIds
      .map((id) => memberById.get(id))
      .filter((m): m is MemberNode => Boolean(m));
    const spouses = member.spouseIds
      .map((id) => memberById.get(id))
      .filter((m): m is MemberNode => Boolean(m));
    const childIds = new Set<string>();
    for (const e of edges) {
      if (e.type === "parent-child" && e.source === member.id) {
        childIds.add(e.target);
      }
    }
    const children = Array.from(childIds)
      .map((id) => memberById.get(id))
      .filter((m): m is MemberNode => Boolean(m));
    return { parents, spouses, children };
  }, [member, memberById, edges]);

  if (!member && !isAdding) return null;

  const theme = getBranchTheme(member?.branch);
  const isFocusRoot = member !== null && focusRootMemberId === member.id;
  const memberGenNum = member ? getGenerationNumber(member.generation) : 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const lastName = form.lastName.trim();
    const firstName = form.firstName.trim();
    if (!lastName && !firstName) {
      setFormError("氏または名を入力してください。");
      return;
    }

    const parseDigit = (s: string) => {
      const n = Number.parseInt(s, 10);
      return Number.isFinite(n) ? n : 0;
    };

    // Always use live auto-computed hierarchy when in child/spouse add mode
    const levels = autoGroupResult
      ? autoGroupResult.levels
      : ([parseDigit(form.g1), parseDigit(form.g2), parseDigit(form.g3), parseDigit(form.g4)] as [
          number,
          number,
          number,
          number,
        ]);
    const genNum = autoGroupResult
      ? autoGroupResult.generation
      : Number.parseInt(form.generation, 10);

    const birthTrim = form.birthYear.trim();
    const birthVal: MetaValue =
      /^\d{4}$/.test(birthTrim) ? Number.parseInt(birthTrim, 10) : birthTrim || "-";

    const meta: Record<string, MetaValue> = {
      氏: lastName || null,
      名: firstName || null,
      生まれ年: birthVal,
      マスタF: form.masterFlag.trim() || "4年制",
      "1世代": levels[0],
      "2世代": levels[1],
      "3世代": levels[2],
      "4世代": levels[3],
      世代: Number.isFinite(genNum) ? `${genNum}世代` : form.generation,
    };

    for (const [k, v] of Object.entries(form.extraMeta)) {
      meta[k] = v.trim() === "" ? null : v.trim();
    }

    try {
      if (isAdding) {
        await onAddMember(meta);
      } else if (member && typeof member.meta._row === "number") {
        await onUpdateMember(member.meta._row, meta);
        setIsEditing(false);
      } else {
        setFormError("行番号 (_row) が取得できないため更新できません。");
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-30 bg-slate-900/35 backdrop-blur-[1px] sm:hidden"
        aria-hidden="true"
      />
      <aside className="fixed inset-x-0 top-14 bottom-0 z-40 flex w-full shrink-0 flex-col rounded-t-2xl border-l border-slate-200 bg-white shadow-2xl sm:static sm:inset-auto sm:z-20 sm:h-full sm:w-96 sm:rounded-none sm:shadow-lg">
        {/* Header */}
        <div
          className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3"
          style={!isAdding ? { borderTop: `4px solid ${theme.accent}` } : undefined}
        >
          <div className="min-w-0">
            {isAdding ? (
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">新規メンバー追加</h2>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${theme.badgeBg} ${theme.badgeText}`}
                  >
                    {member?.branch ?? "未分類"}
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                    ID:{member?.id} / {String(member?.meta["グループ"] ?? "-")}
                  </span>
                </div>
                <h2 className="mt-1 truncate text-lg font-bold text-slate-900">{member?.name}</h2>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title="閉じる"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick Actions Bar */}
        {!isAdding && member && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-4 py-2">
            <button
              type="button"
              onClick={() => onRecenter(member.id)}
              className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Crosshair className="h-3.5 w-3.5 text-indigo-600" />
              <span>中央表示</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleFocusRoot(member.id)}
              className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                isFocusRoot
                  ? "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Focus className="h-3.5 w-3.5" />
              <span>{isFocusRoot ? "ルート解除" : "ルートに設定"}</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setIsEditing((v) => !v)}
                className={`ml-auto flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                  isEditing
                    ? "border-slate-300 bg-slate-200 text-slate-800"
                    : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                }`}
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>{isEditing ? "閲覧に戻る" : "編集"}</span>
              </button>
            )}
          </div>
        )}

        {/* Body */}
        <div className="safe-bottom flex-1 overflow-y-auto px-4 py-3">
          {isEditing && canEdit ? (
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                  {formError}
                </div>
              )}

              {/* Smart Relationship & Auto Group Code Selector (when adding) */}
              {isAdding && (
                <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                    <span>追加パターン（グループ自動採番）</span>
                  </div>

                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-white p-1 ring-1 ring-indigo-100">
                    {(
                      [
                        { id: "child", label: "子どもを追加", icon: Baby },
                        { id: "spouse", label: "配偶者を追加", icon: Heart },
                        { id: "manual", label: "手動指定", icon: Edit3 },
                      ] as const
                    ).map(({ id, label, icon: Icon }) => {
                      const active = addMode === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleAddModeChange(id)}
                          className={`flex items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-semibold transition ${
                            active
                              ? "bg-indigo-600 text-white shadow-xs"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          <Icon className="h-3 w-3 shrink-0" />
                          <span className="truncate">{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {addMode === "child" && (
                    <label className="block">
                      <span className="font-semibold text-indigo-900">親（夫婦）を選択</span>
                      <select
                        value={targetMemberId}
                        onChange={(e) => handleTargetMemberChange(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                      >
                        {parentCandidates.map((p) => (
                          <option key={p.groupCode} value={p.representativeId}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {addMode === "spouse" && (
                    <label className="block">
                      <span className="font-semibold text-indigo-900">配偶者の相手を選択</span>
                      <select
                        value={targetMemberId}
                        onChange={(e) => handleTargetMemberChange(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                      >
                        {spouseCandidates.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {/* Auto-Generated Group Code Preview Badge */}
                  {autoGroupResult && (
                    <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-indigo-200/80">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-600">
                          自動生成グループ
                        </span>
                        <span className="rounded-md bg-indigo-600 px-2 py-0.5 font-mono text-xs font-bold text-white">
                          {autoGroupResult.groupCode}（{autoGroupResult.generation}世代）
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-500">
                        {autoGroupResult.note}（1〜4世代: {autoGroupResult.levels.join(" / ")}）
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-semibold text-slate-600">氏</span>
                  <input
                    type="text"
                    required
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    placeholder="例: 伊良波"
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600">名</span>
                  <input
                    type="text"
                    required
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    placeholder="例: はなこ"
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-semibold text-slate-600">生まれ年</span>
                  <input
                    type="text"
                    value={form.birthYear}
                    onChange={(e) => setForm({ ...form, birthYear: e.target.value })}
                    placeholder="例: 2026 または -"
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600">マスタF</span>
                  <select
                    value={form.masterFlag}
                    onChange={(e) => setForm({ ...form, masterFlag: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                  >
                    <option value="2年制">2年制</option>
                    <option value="4年制">4年制</option>
                    <option value="6年制">6年制</option>
                  </select>
                </label>
              </div>

              {/* Manual Hierarchy Fields (shown when editing existing member or manual add mode) */}
              {(!isAdding || addMode === "manual") && (
                <>
                  <div>
                    <span className="font-semibold text-slate-600">階層コード（1〜4世代）</span>
                    <div className="mt-1 grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { key: "g1", label: "1世代" },
                          { key: "g2", label: "2世代" },
                          { key: "g3", label: "3世代" },
                          { key: "g4", label: "4世代" },
                        ] as const
                      ).map(({ key, label }) => (
                        <label key={key} className="block">
                          <span className="text-[10px] text-slate-500">{label}</span>
                          <input
                            type="number"
                            min={0}
                            value={form[key]}
                            onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                            className="mt-0.5 w-full rounded-md border border-slate-300 px-2 py-1 font-mono text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  <label className="block">
                    <span className="font-semibold text-slate-600">世代（数値）</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={form.generation}
                      onChange={(e) => setForm({ ...form, generation: e.target.value })}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                    />
                  </label>
                </>
              )}

              {Object.keys(form.extraMeta).length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <div className="mb-1.5 font-semibold text-slate-600">その他の列</div>
                  {Object.entries(form.extraMeta).map(([k, v]) => (
                    <label key={k} className="mb-1.5 block last:mb-0">
                      <span className="text-[10px] text-slate-500">{k}</span>
                      <input
                        type="text"
                        value={v}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            extraMeta: { ...prev.extraMeta, [k]: e.target.value },
                          }))
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1"
                      />
                    </label>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-slate-500">
                ※ 保存時にスプレッドシート内へ隠しバックアップ（`_backup_日時`）が自動作成され、`グループ`・`年齢` 等の数式列も自動計算されます。
              </p>

              <button
                type="submit"
                disabled={isSaving}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2.5 font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
              >
                {isAdding ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                <span>
                  {isSaving
                    ? "スプレッドシートへ保存中..."
                    : isAdding
                      ? "スプレッドシートへ追加"
                      : "スプレッドシートへ保存"}
                </span>
              </button>
            </form>
          ) : (
            member && (
              <div className="space-y-4">
                {/* Quick Add Relative Buttons (when Edit Mode is unlocked) */}
                {canEdit && (
                  <div className="flex flex-wrap gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50/50 p-2.5">
                    {memberGenNum < 4 && (
                      <button
                        type="button"
                        onClick={() =>
                          onQuickAddRelative({ mode: "child", targetMemberId: member.id })
                        }
                        className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
                      >
                        <Baby className="h-3.5 w-3.5" />
                        <span>＋子どもを追加</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onQuickAddRelative({ mode: "spouse", targetMemberId: member.id })
                      }
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Heart className="h-3.5 w-3.5" />
                      <span>＋配偶者を追加</span>
                    </button>
                  </div>
                )}

                <div className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Users className="h-3.5 w-3.5 text-indigo-600" />
                    <span>家族関係（タップで移動）</span>
                  </h3>

                  <div>
                    <div className="mb-1 text-[11px] font-medium text-slate-500">親</div>
                    {relatives.parents.length === 0 ? (
                      <span className="text-xs text-slate-400">なし（ルート／未設定）</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {relatives.parents.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onSelectMember(p.id, true)}
                            className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900 hover:bg-sky-100"
                          >
                            {p.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-500">
                      <Heart className="h-3 w-3 text-rose-500" />
                      <span>配偶者</span>
                    </div>
                    {relatives.spouses.length === 0 ? (
                      <span className="text-xs text-slate-400">なし</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {relatives.spouses.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => onSelectMember(s.id, true)}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-900 hover:bg-rose-100"
                          >
                            {s.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="mb-1 text-[11px] font-medium text-slate-500">
                      子 ({relatives.children.length}名)
                    </div>
                    {relatives.children.length === 0 ? (
                      <span className="text-xs text-slate-400">なし</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {relatives.children.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => onSelectMember(c.id, true)}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
                          >
                            {c.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-bold text-slate-700">
                    全属性・スプレッドシート情報
                  </h3>
                  <dl className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 text-xs">
                    {Object.entries(member.meta)
                      .filter(([k]) => !k.startsWith("_") && !IGNORED_HEADERS.has(k))
                      .map(([k, v]) => {
                        const display = v !== null && v !== undefined ? String(v) : "-";
                        const isFormula = FORMULA_HEADERS.has(k);
                        return (
                          <div
                            key={k}
                            className="flex items-center justify-between gap-2 bg-white px-3 py-1.5 odd:bg-slate-50/50"
                          >
                            <dt className="flex items-center gap-1.5 text-slate-500">
                              <span>{k}</span>
                              {isFormula && (
                                <span className="rounded bg-slate-200/80 px-1 text-[9px] text-slate-600">
                                  関数
                                </span>
                              )}
                            </dt>
                            <dd className="font-medium text-slate-900">{display}</dd>
                          </div>
                        );
                      })}
                    {member.meta._row !== undefined && (
                      <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-1.5">
                        <dt className="text-slate-500">シート行番号</dt>
                        <dd className="font-mono text-slate-700">Row {String(member.meta._row)}</dd>
                      </div>
                    )}
                  </dl>
                </div>

                {/* Safe Delete Section (only when Edit Mode is unlocked) */}
                {canEdit && typeof member.meta._row === "number" && (
                  <div className="border-t border-slate-200 pt-3">
                    {!confirmingDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(true)}
                        disabled={isSaving}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>このメンバーを削除</span>
                      </button>
                    ) : (
                      <div className="space-y-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs">
                        <div className="font-bold text-rose-900">
                          「{member.name}」（グループ {String(member.meta["グループ"] ?? "-")} / Row{" "}
                          {String(member.meta._row)}）を削除しますか？
                        </div>

                        {relatives.children.length > 0 && (
                          <div className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <span>
                              このメンバーには子どもが <strong>{relatives.children.length}名</strong>{" "}
                              紐づいています。
                              {relatives.spouses.length === 0
                                ? "削除すると子どもが孤立ノードになる可能性があります。"
                                : "配偶者が残るため親子リンクは維持されますが、内容をご確認ください。"}
                            </span>
                          </div>
                        )}

                        <p className="text-[11px] text-rose-800/80">
                          ※ 削除直前にスプレッドシート内へ隠しバックアップ（`_backup_日時`）が自動作成されます。
                        </p>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmingDelete(false)}
                            disabled={isSaving}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            キャンセル
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={async () => {
                              try {
                                await onDeleteMember(member.meta._row as number, member.name);
                                setConfirmingDelete(false);
                              } catch (err) {
                                setFormError(err instanceof Error ? err.message : String(err));
                                setConfirmingDelete(false);
                              }
                            }}
                            className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{isSaving ? "削除中..." : "削除を実行"}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </aside>
    </>
  );
};
