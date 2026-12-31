import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Crosshair,
  Edit3,
  Focus,
  Heart,
  Save,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { MemberNode, MetaValue, RelationEdge } from "../types";
import { formatOtoshidama, getBranchTheme, getGenerationNumber } from "../utils/lineage";

interface InspectorDrawerProps {
  member: MemberNode | null;
  members: MemberNode[];
  edges: RelationEdge[];
  headers: string[];
  isAdding: boolean;
  canEdit: boolean;
  isSaving: boolean;
  focusRootMemberId: string | null;
  onClose: () => void;
  onSelectMember: (id: string, recenter?: boolean) => void;
  onRecenter: (id: string) => void;
  onToggleFocusRoot: (id: string) => void;
  onUpdateMember: (row: number, meta: Record<string, MetaValue>) => Promise<void>;
  onAddMember: (meta: Record<string, MetaValue>) => Promise<void>;
}

const FORMULA_HEADERS = new Set(["＃", "グループ", "年齢", "属性", "お年玉金額", "Concatinate"]);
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
    if (!FORMULA_HEADERS.has(h) && !CORE_EDIT_HEADERS.has(h)) {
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
  canEdit,
  isSaving,
  focusRootMemberId,
  onClose,
  onSelectMember,
  onRecenter,
  onToggleFocusRoot,
  onUpdateMember,
  onAddMember,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState<FormState>(() => buildFormFromMember(member, headers));
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setForm(buildFormFromMember(isAdding ? null : member, headers));
    setIsEditing(canEdit && isAdding);
    setFormError(null);
  }, [member, isAdding, canEdit, headers]);

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const lastName = form.lastName.trim();
    const firstName = form.firstName.trim();
    if (!lastName && !firstName) {
      setFormError("氏または名を入力してください。");
      return;
    }

    const genNum = Number.parseInt(form.generation, 10);
    const parseDigit = (s: string) => {
      const n = Number.parseInt(s, 10);
      return Number.isFinite(n) ? n : 0;
    };
    const birthTrim = form.birthYear.trim();
    const birthVal: MetaValue =
      /^\d{4}$/.test(birthTrim) ? Number.parseInt(birthTrim, 10) : birthTrim || "-";

    const meta: Record<string, MetaValue> = {
      氏: lastName || null,
      名: firstName || null,
      生まれ年: birthVal,
      マスタF: form.masterFlag.trim() || "4年制",
      "1世代": parseDigit(form.g1),
      "2世代": parseDigit(form.g2),
      "3世代": parseDigit(form.g3),
      "4世代": parseDigit(form.g4),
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
                <h2 className="text-sm font-bold text-slate-900">新規メンバー追加（スプレッドシートへ保存）</h2>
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

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-semibold text-slate-600">氏</span>
                  <input
                    type="text"
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-base focus:border-indigo-500 focus:outline-none sm:text-xs"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600">名</span>
                  <input
                    type="text"
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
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
                    placeholder="例: 1992 または -"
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
                ※ 保存時にスプレッドシート内へ隠しバックアップシート（`_backup_日時`）が自動作成され、数式列はそのまま保持されます。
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
                  <h3 className="mb-2 text-xs font-bold text-slate-700">全属性・スプレッドシート情報</h3>
                  <dl className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 text-xs">
                    {Object.entries(member.meta)
                      .filter(([k]) => !k.startsWith("_"))
                      .map(([k, v]) => {
                        const display =
                          k === "お年玉金額"
                            ? formatOtoshidama(v) ?? (v !== null ? String(v) : "-")
                            : v !== null && v !== undefined
                              ? String(v)
                              : "-";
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
              </div>
            )
          )}
        </div>
      </aside>
    </>
  );
};
