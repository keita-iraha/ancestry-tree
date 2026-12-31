import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { toPng, toSvg } from "html-to-image";
import {
  ChevronDown,
  ChevronRight,
  Focus,
  Heart,
  Map as MapIcon,
  Users,
  X,
  ZoomIn,
} from "lucide-react";
import type { MemberNode, RelationEdge } from "../types";
import {
  buildCompactFamilyLayout,
  getBranchTheme,
  type FamilyUnit,
  type LineageSet,
} from "../utils/lineage";

interface FamilyUnitCardData extends Record<string, unknown> {
  unit: FamilyUnit;
  width: number;
  selectedId: string | null;
  lineage: LineageSet | null;
  matchedIds: Set<string>;
  hasSearchActive: boolean;
  isCollapsed: boolean;
  hiddenDescendants: number;
  canQuickFocusBranch: boolean;
  onSelectMember: (id: string) => void;
  onToggleCollapse: (unitId: string) => void;
  onQuickFocusBranch: (branch: string) => void;
}

const FamilyUnitNode: React.FC<NodeProps<Node<FamilyUnitCardData>>> = ({ data }) => {
  const {
    unit,
    width,
    selectedId,
    lineage,
    matchedIds,
    hasSearchActive,
    isCollapsed,
    hiddenDescendants,
    canQuickFocusBranch,
    onSelectMember,
    onToggleCollapse,
    onQuickFocusBranch,
  } = data;

  const theme = getBranchTheme(unit.branch);
  const isCouple = unit.members.length > 1;
  const hasChildren = unit.childUnitIds.length > 0;

  const unitHasSelected = unit.members.some((m) => m.id === selectedId);
  const unitHasHighlighted =
    lineage !== null && unit.members.some((m) => lineage.allHighlighted.has(m.id));
  const unitHasSearchMatch = unit.members.some((m) => matchedIds.has(m.id));

  const isUnitDimmed =
    (lineage !== null && !unitHasHighlighted) ||
    (lineage === null && hasSearchActive && !unitHasSearchMatch);

  return (
    <div
      style={{ width }}
      className={`relative rounded-xl border-2 bg-white shadow-sm transition-all ${
        unitHasSelected
          ? "border-indigo-600 ring-4 ring-indigo-200/80 shadow-md"
          : unitHasSearchMatch && hasSearchActive
            ? "border-amber-500 ring-4 ring-amber-200/80 shadow-md"
            : `${theme.border} hover:shadow-md`
      } ${isUnitDimmed ? "opacity-20 grayscale-[35%]" : "opacity-100"}`}
    >
      {/* Top Branch Accent Bar */}
      <div
        className="h-1.5 w-full rounded-t-[10px]"
        style={{ backgroundColor: theme.accent }}
      />

      <Handle
        type="target"
        position={Position.Top}
        id="top"
        className="!h-2 !w-2 !border-white !bg-slate-400"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="!h-2 !w-2 !border-white !bg-slate-400"
      />

      {/* Card Header: Generation + Group Code + Quick Branch Zoom (Gen 2 in All view) */}
      <div className="flex items-center justify-between gap-1 border-b border-slate-100 px-2.5 py-1">
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${theme.badgeBg} ${theme.badgeText}`}
        >
          {unit.generation}世代
        </span>
        <div className="flex items-center gap-1">
          {canQuickFocusBranch && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickFocusBranch(unit.branch);
              }}
              className={`nodrag nopan inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold transition ${theme.badgeBg} ${theme.badgeText} hover:opacity-80`}
              title="この系統だけ拡大表示"
            >
              <ZoomIn className="h-2.5 w-2.5" />
              <span>拡大</span>
            </button>
          )}
          <span className="font-mono text-[10px] text-slate-400">{unit.groupCode}</span>
        </div>
      </div>

      {/* Member Rows (1 for individual, 2 stacked for couple) */}
      <div className={isCouple ? "divide-y divide-rose-100" : ""}>
        {unit.members.map((member, idx) => {
          const isSelected = member.id === selectedId;
          const isSearchHit = hasSearchActive && matchedIds.has(member.id);
          const age = member.meta["年齢"];
          const birthYear = member.meta["生まれ年"];

          let roleBadge: { label: string; cls: string } | null = null;
          if (lineage) {
            if (member.id === lineage.selectedId) {
              roleBadge = { label: "選択", cls: "bg-indigo-600 text-white" };
            } else if (lineage.spouses.has(member.id)) {
              roleBadge = { label: "配偶者", cls: "bg-rose-500 text-white" };
            } else if (lineage.ancestors.has(member.id)) {
              roleBadge = { label: "祖先", cls: "bg-sky-600 text-white" };
            } else if (lineage.descendants.has(member.id)) {
              roleBadge = { label: "子孫", cls: "bg-emerald-600 text-white" };
            }
          }

          return (
            <button
              key={member.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectMember(member.id);
              }}
              className={`nodrag relative block w-full px-2.5 py-1.5 text-left transition first:rounded-none last:rounded-b-[10px] ${
                isSelected
                  ? "bg-indigo-50/90"
                  : isSearchHit
                    ? "bg-amber-50/80"
                    : "hover:bg-slate-50"
              }`}
            >
              {isCouple && idx === 1 && (
                <span className="pointer-events-none absolute -top-2 right-2.5 inline-flex items-center rounded-full bg-white px-1 text-rose-400">
                  <Heart className="h-2.5 w-2.5 fill-rose-400" />
                </span>
              )}

              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[13px] font-bold text-slate-900" title={member.name}>
                  {member.name}
                </span>
                {roleBadge && (
                  <span
                    className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${roleBadge.cls}`}
                  >
                    {roleBadge.label}
                  </span>
                )}
              </div>

              {(age && age !== "-") || (birthYear && birthYear !== "-") ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                  {age && age !== "-" && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.2 font-medium text-slate-700">
                      {String(age)}
                    </span>
                  )}
                  {birthYear && birthYear !== "-" && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.2 font-mono text-slate-500">
                      {String(birthYear)}年生
                    </span>
                  )}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Collapse / Expand Descendants Button */}
      {hasChildren && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse(unit.unitId);
          }}
          className={`nodrag nopan absolute -bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold shadow-xs transition ${
            isCollapsed
              ? "border-indigo-400 bg-indigo-600 text-white hover:bg-indigo-700"
              : "border-slate-300 bg-white text-slate-600 hover:border-indigo-400 hover:text-indigo-700"
          }`}
          title={isCollapsed ? "この系統を展開" : "この系統を折りたたむ"}
        >
          {isCollapsed ? (
            <>
              <ChevronRight className="h-3 w-3" />
              <span>+{hiddenDescendants}名</span>
            </>
          ) : (
            <ChevronDown className="h-3 w-3" />
          )}
        </button>
      )}
    </div>
  );
};

interface OrphanBoxData extends Record<string, unknown> {
  label: string;
  width: number;
  height: number;
}

const OrphanAreaNode: React.FC<NodeProps<Node<OrphanBoxData>>> = ({ data }) => (
  <div
    style={{ width: data.width, height: data.height }}
    className="pointer-events-none rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/40 p-3"
  >
    <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
      <Users className="h-3.5 w-3.5" />
      <span>{data.label}</span>
    </div>
  </div>
);

const nodeTypes = {
  familyUnit: FamilyUnitNode,
  orphanArea: OrphanAreaNode,
};

export interface TreeCanvasProps {
  members: MemberNode[];
  edges: RelationEdge[];
  branchFilter: string;
  activeBranchTitle?: string | null;
  selectedId: string | null;
  lineage: LineageSet | null;
  searchQuery: string;
  matchedIds: Set<string>;
  collapsedUnitIds: Set<string>;
  focusRootMemberId: string | null;
  fitTrigger: number;
  resetTrigger: number;
  recenterTarget: { id: string; seq: number } | null;
  exportRequest: { format: "png" | "svg"; seq: number } | null;
  onSelectMember: (id: string | null) => void;
  onToggleCollapse: (unitId: string) => void;
  onBranchFilterChange: (branch: string) => void;
  onClearFocusRoot: () => void;
  onExportComplete: (message: string) => void;
}

const TreeCanvasInner: React.FC<TreeCanvasProps> = ({
  members,
  branchFilter,
  activeBranchTitle,
  selectedId,
  lineage,
  searchQuery,
  matchedIds,
  collapsedUnitIds,
  focusRootMemberId,
  fitTrigger,
  resetTrigger,
  recenterTarget,
  exportRequest,
  onSelectMember,
  onToggleCollapse,
  onBranchFilterChange,
  onClearFocusRoot,
  onExportComplete,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [showMiniMap, setShowMiniMap] = useState(false);
  const { fitView, setCenter, setViewport } = useReactFlow();
  const hasSearchActive = searchQuery.trim().length > 0;

  const layout = useMemo(
    () => buildCompactFamilyLayout(members, collapsedUnitIds, focusRootMemberId, branchFilter),
    [members, collapsedUnitIds, focusRootMemberId, branchFilter]
  );

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const rfNodes = useMemo<Node[]>(() => {
    const nodes: Node[] = [];

    if (layout.orphanAreaBounds) {
      nodes.push({
        id: "__orphan_area__",
        type: "orphanArea",
        position: { x: layout.orphanAreaBounds.x, y: layout.orphanAreaBounds.y },
        data: {
          label: "孤立・未接続ノード",
          width: layout.orphanAreaBounds.width,
          height: layout.orphanAreaBounds.height,
        },
        selectable: false,
        draggable: false,
        zIndex: -1,
      });
    }

    for (const unit of layout.units.values()) {
      if (!layout.visibleUnitIds.has(unit.unitId)) continue;
      const pos = layout.unitPositions.get(unit.unitId);
      const size = layout.unitSizes.get(unit.unitId);
      if (!pos || !size) continue;

      nodes.push({
        id: unit.unitId,
        type: "familyUnit",
        position: pos,
        width: size.width,
        height: size.height,
        data: {
          unit,
          width: size.width,
          selectedId,
          lineage,
          matchedIds,
          hasSearchActive,
          isCollapsed: collapsedUnitIds.has(unit.unitId),
          hiddenDescendants: layout.hiddenDescendantCountByUnit.get(unit.unitId) ?? 0,
          canQuickFocusBranch:
            branchFilter === "ALL" && !focusRootMemberId && unit.generation === 2,
          onSelectMember: (id) => onSelectMember(id),
          onToggleCollapse,
          onQuickFocusBranch: (b) => onBranchFilterChange(b),
        } satisfies FamilyUnitCardData,
      });
    }

    return nodes;
  }, [
    layout,
    selectedId,
    lineage,
    matchedIds,
    hasSearchActive,
    collapsedUnitIds,
    branchFilter,
    focusRootMemberId,
    onSelectMember,
    onToggleCollapse,
    onBranchFilterChange,
  ]);

  const rfEdges = useMemo<Edge[]>(() => {
    const out: Edge[] = [];
    for (const unit of layout.units.values()) {
      if (!unit.parentUnitId) continue;
      if (!layout.visibleUnitIds.has(unit.unitId) || !layout.visibleUnitIds.has(unit.parentUnitId)) {
        continue;
      }
      const parentUnit = layout.units.get(unit.parentUnitId);
      if (!parentUnit) continue;

      const parentHighlighted =
        lineage !== null && parentUnit.members.some((m) => lineage.allHighlighted.has(m.id));
      const childHighlighted =
        lineage !== null && unit.members.some((m) => lineage.allHighlighted.has(m.id));
      const isHighlighted = parentHighlighted && childHighlighted;
      const isDimmed = lineage !== null && !isHighlighted;

      const theme = getBranchTheme(unit.branch);

      out.push({
        id: `edge:${parentUnit.unitId}->${unit.unitId}`,
        source: parentUnit.unitId,
        target: unit.unitId,
        sourceHandle: "bottom",
        targetHandle: "top",
        type: "smoothstep",
        animated: isHighlighted,
        style: {
          stroke: isHighlighted ? theme.accent : "#94a3b8",
          strokeWidth: isHighlighted ? 2.8 : 1.7,
          opacity: isDimmed ? 0.15 : 0.9,
        },
      });
    }
    return out;
  }, [layout, lineage]);

  // Auto fit view cleanly when branch filter, focus root, or explicit trigger changes
  useEffect(() => {
    const timer = setTimeout(() => {
      fitView({ padding: 0.12, duration: 280, maxZoom: 1.15 });
    }, 60);
    return () => clearTimeout(timer);
  }, [fitTrigger, focusRootMemberId, branchFilter, fitView]);

  useEffect(() => {
    if (resetTrigger === 0) return;
    setViewport({ x: 32, y: 32, zoom: 0.9 }, { duration: 280 });
  }, [resetTrigger, setViewport]);

  useEffect(() => {
    if (!recenterTarget) return;
    const unitId = layout.memberToUnitId.get(recenterTarget.id);
    if (!unitId) return;
    const pos = layout.unitPositions.get(unitId);
    const size = layout.unitSizes.get(unitId);
    if (!pos || !size) return;
    setCenter(pos.x + size.width / 2, pos.y + size.height / 2, {
      zoom: 1.05,
      duration: 360,
    });
  }, [recenterTarget, layout.memberToUnitId, layout.unitPositions, layout.unitSizes, setCenter]);

  useEffect(() => {
    if (!exportRequest || !containerRef.current) return;
    const viewportEl = containerRef.current.querySelector(".react-flow") as HTMLElement | null;
    if (!viewportEl) return;

    const filter = (node: HTMLElement) => {
      const cls = node.className;
      if (typeof cls === "string") {
        if (
          cls.includes("react-flow__controls") ||
          cls.includes("react-flow__minimap") ||
          cls.includes("react-flow__panel")
        ) {
          return false;
        }
      }
      return true;
    };

    const run = async () => {
      try {
        const dataUrl =
          exportRequest.format === "png"
            ? await toPng(viewportEl, { backgroundColor: "#f8fafc", pixelRatio: 2, filter })
            : await toSvg(viewportEl, { backgroundColor: "#f8fafc", filter });
        const a = document.createElement("a");
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
        a.download = `ancestry-tree_${stamp}.${exportRequest.format}`;
        a.href = dataUrl;
        a.click();
        onExportComplete(`家系図を ${exportRequest.format.toUpperCase()} でエクスポートしました`);
      } catch (err) {
        onExportComplete(
          `画像出力に失敗しました: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    };
    void run();
  }, [exportRequest, onExportComplete]);

  const focusRootMember = focusRootMemberId ? memberById.get(focusRootMemberId) : null;

  return (
    <div ref={containerRef} className="relative h-full w-full bg-slate-50">
      {focusRootMember && (
        <div className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-indigo-200 bg-white/95 px-4 py-1.5 text-xs shadow-md backdrop-blur">
          <Focus className="h-3.5 w-3.5 text-indigo-600" />
          <span className="font-semibold text-slate-800">
            ルート表示中: {focusRootMember.name}
          </span>
          <button
            type="button"
            onClick={onClearFocusRoot}
            className="flex items-center gap-0.5 rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 hover:bg-indigo-100"
          >
            <X className="h-3 w-3" />
            <span>全体に戻す</span>
          </button>
        </div>
      )}

      {!focusRootMember && branchFilter !== "ALL" && (
        <div className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-4 py-1.5 text-xs shadow-md backdrop-blur">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: getBranchTheme(branchFilter).dot }}
          />
          <span className="font-bold text-slate-800">
            {activeBranchTitle ?? branchFilter} を表示中
          </span>
          <button
            type="button"
            onClick={() => onBranchFilterChange("ALL")}
            className="flex items-center gap-0.5 rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-200"
          >
            <X className="h-3 w-3" />
            <span>全員表示に戻す</span>
          </button>
        </div>
      )}

      <div className="absolute bottom-3 left-14 z-10 hidden items-center gap-3 rounded-lg border border-slate-200 bg-white/90 px-3 py-1.5 text-[11px] text-slate-600 shadow-xs backdrop-blur md:flex">
        <span className="flex items-center gap-1">
          <Heart className="h-3 w-3 fill-rose-400 text-rose-400" />
          夫婦ペア
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-sky-600" />
          祖先
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600" />
          子孫
        </span>
        <span className="text-slate-400">名前タップで系譜ハイライト・上の系統タブで拡大表示</span>
        <button
          type="button"
          onClick={() => setShowMiniMap((v) => !v)}
          className={`ml-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
            showMiniMap
              ? "bg-indigo-100 text-indigo-700"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          }`}
          title="ミニマップの表示切替"
        >
          <MapIcon className="h-3 w-3" />
          <span>ミニマップ</span>
        </button>
      </div>

      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        onPaneClick={() => onSelectMember(null)}
        fitView
        fitViewOptions={{ padding: 0.12, maxZoom: 1.15 }}
        minZoom={0.2}
        maxZoom={2.2}
        nodesDraggable={false}
        nodesConnectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#cbd5e1" />
        <Controls showInteractive={false} className="!mb-3 sm:!mb-0" />
        {showMiniMap && (
          <MiniMap
            pannable
            zoomable
            maskColor="rgba(15, 23, 42, 0.08)"
            nodeColor={(node) => {
              if (node.id === "__orphan_area__") return "#fde68a";
              const d = node.data as FamilyUnitCardData | undefined;
              return getBranchTheme(d?.unit?.branch).dot;
            }}
            className="!hidden !rounded-lg !border !border-slate-200 !bg-white/95 !shadow-md sm:!block"
          />
        )}
      </ReactFlow>
    </div>
  );
};

export const TreeCanvas: React.FC<TreeCanvasProps> = (props) => (
  <ReactFlowProvider>
    <TreeCanvasInner {...props} />
  </ReactFlowProvider>
);
