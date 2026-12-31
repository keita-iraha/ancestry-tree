import type { MemberNode, RelationEdge } from "../types";

export interface BranchTheme {
  accent: string;
  border: string;
  bg: string;
  badgeBg: string;
  badgeText: string;
  dot: string;
}

const BRANCH_PALETTE: BranchTheme[] = [
  {
    accent: "#4f46e5",
    border: "border-indigo-300",
    bg: "bg-indigo-50/70",
    badgeBg: "bg-indigo-100",
    badgeText: "text-indigo-800",
    dot: "#4f46e5",
  },
  {
    accent: "#059669",
    border: "border-emerald-300",
    bg: "bg-emerald-50/70",
    badgeBg: "bg-emerald-100",
    badgeText: "text-emerald-800",
    dot: "#059669",
  },
  {
    accent: "#0284c7",
    border: "border-sky-300",
    bg: "bg-sky-50/70",
    badgeBg: "bg-sky-100",
    badgeText: "text-sky-800",
    dot: "#0284c7",
  },
  {
    accent: "#d97706",
    border: "border-amber-300",
    bg: "bg-amber-50/70",
    badgeBg: "bg-amber-100",
    badgeText: "text-amber-800",
    dot: "#d97706",
  },
  {
    accent: "#7c3aed",
    border: "border-violet-300",
    bg: "bg-violet-50/70",
    badgeBg: "bg-violet-100",
    badgeText: "text-violet-800",
    dot: "#7c3aed",
  },
  {
    accent: "#e11d48",
    border: "border-rose-300",
    bg: "bg-rose-50/70",
    badgeBg: "bg-rose-100",
    badgeText: "text-rose-800",
    dot: "#e11d48",
  },
  {
    accent: "#0d9488",
    border: "border-teal-300",
    bg: "bg-teal-50/70",
    badgeBg: "bg-teal-100",
    badgeText: "text-teal-800",
    dot: "#0d9488",
  },
];

export function getBranchIndex(branch?: string): number {
  if (!branch || branch.includes("本家") || branch.includes("ルート")) return 0;
  const match = branch.match(/^(\d+)/);
  if (match) {
    const n = Number.parseInt(match[1], 10);
    if (Number.isFinite(n) && n >= 0) return n % BRANCH_PALETTE.length;
  }
  let hash = 0;
  for (let i = 0; i < branch.length; i++) {
    hash = (hash * 31 + branch.charCodeAt(i)) % BRANCH_PALETTE.length;
  }
  return Math.abs(hash) % BRANCH_PALETTE.length;
}

export function getBranchTheme(branch?: string): BranchTheme {
  return BRANCH_PALETTE[getBranchIndex(branch)];
}

export function getGenerationNumber(gen?: number | string): number {
  if (typeof gen === "number" && Number.isFinite(gen)) return gen;
  if (typeof gen === "string") {
    const m = gen.match(/(\d+)/);
    if (m) return Number.parseInt(m[1], 10);
  }
  return 1;
}

export function formatOtoshidama(val: unknown): string | null {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) {
    return `${val.toLocaleString("ja-JP")}円`;
  }
  if (typeof val === "string") {
    const cleaned = val.replace(/[,円\s]/g, "");
    if (/^\d+$/.test(cleaned) && Number(cleaned) > 0) {
      return `${Number(cleaned).toLocaleString("ja-JP")}円`;
    }
  }
  return null;
}

export function parseOtoshidamaNumber(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const cleaned = val.replace(/[,円\s]/g, "");
    if (/^\d+$/.test(cleaned)) return Number(cleaned);
  }
  return 0;
}

export function matchesSearch(member: MemberNode, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  const tokens = query.split(/\s+/).filter(Boolean);
  const haystackParts: string[] = [
    member.id,
    member.name,
    member.branch ?? "",
    member.generation !== undefined ? `${member.generation}世代` : "",
  ];
  for (const [k, v] of Object.entries(member.meta)) {
    if (k.startsWith("_")) continue;
    if (v !== null && v !== undefined) haystackParts.push(String(v));
  }
  const haystack = haystackParts.join(" ").toLowerCase();
  return tokens.every((t) => haystack.includes(t));
}

export interface LineageSet {
  selectedId: string;
  ancestors: Set<string>;
  descendants: Set<string>;
  spouses: Set<string>;
  allHighlighted: Set<string>;
}

export function computeLineage(
  selectedId: string | null,
  members: MemberNode[],
  edges: RelationEdge[]
): LineageSet | null {
  if (!selectedId) return null;
  const byId = new Map(members.map((m) => [m.id, m]));
  if (!byId.has(selectedId)) return null;

  const childrenMap = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.type === "parent-child") {
      const set = childrenMap.get(edge.source) ?? new Set<string>();
      set.add(edge.target);
      childrenMap.set(edge.source, set);
    }
  }

  const ancestors = new Set<string>();
  const descendants = new Set<string>();
  const spouses = new Set<string>();

  const root = byId.get(selectedId)!;
  for (const sid of root.spouseIds) {
    if (byId.has(sid)) spouses.add(sid);
  }

  const upQueue = [...root.parentIds];
  const upVisited = new Set<string>([selectedId]);
  while (upQueue.length > 0) {
    const curr = upQueue.shift()!;
    if (upVisited.has(curr)) continue;
    upVisited.add(curr);
    const node = byId.get(curr);
    if (!node) continue;
    ancestors.add(curr);
    for (const sid of node.spouseIds) {
      if (byId.has(sid) && sid !== selectedId) ancestors.add(sid);
    }
    for (const pid of node.parentIds) {
      if (!upVisited.has(pid)) upQueue.push(pid);
    }
  }

  const downSeeds = new Set<string>([selectedId, ...spouses]);
  const downQueue = Array.from(downSeeds).flatMap((id) => Array.from(childrenMap.get(id) ?? []));
  const downVisited = new Set<string>(downSeeds);
  while (downQueue.length > 0) {
    const curr = downQueue.shift()!;
    if (downVisited.has(curr)) continue;
    downVisited.add(curr);
    const node = byId.get(curr);
    if (!node) continue;
    descendants.add(curr);
    for (const sid of node.spouseIds) {
      if (byId.has(sid) && !downVisited.has(sid)) {
        descendants.add(sid);
        downVisited.add(sid);
        for (const childId of childrenMap.get(sid) ?? []) {
          if (!downVisited.has(childId)) downQueue.push(childId);
        }
      }
    }
    for (const childId of childrenMap.get(curr) ?? []) {
      if (!downVisited.has(childId)) downQueue.push(childId);
    }
  }

  const allHighlighted = new Set<string>([selectedId, ...ancestors, ...descendants, ...spouses]);
  return { selectedId, ancestors, descendants, spouses, allHighlighted };
}

/**
 * Compact Couple-Unit Hierarchical Tree Layout.
 * Couples are rendered inside ONE unified stacked card (186px wide instead of 374px),
 * cutting total tree width nearly in half so text remains large & legible on both PC and iPhone.
 */
export interface FamilyUnit {
  unitId: string;
  members: MemberNode[];
  generation: number;
  branch: string;
  parentUnitId: string | null;
  childUnitIds: string[];
  isOrphan: boolean;
  groupCode: string;
}

export interface CompactLayoutResult {
  unitPositions: Map<string, { x: number; y: number }>;
  unitSizes: Map<string, { width: number; height: number }>;
  units: Map<string, FamilyUnit>;
  memberToUnitId: Map<string, string>;
  visibleUnitIds: Set<string>;
  hiddenDescendantCountByUnit: Map<string, number>;
  orphanAreaBounds: { x: number; y: number; width: number; height: number } | null;
}

export const COUPLE_CARD_WIDTH = 188;
export const SINGLE_CARD_WIDTH = 152;
export const COUPLE_CARD_HEIGHT = 128;
export const SINGLE_CARD_HEIGHT = 86;
export const SIBLING_GAP = 22;
export const ROW_HEIGHT = 190;

export function buildCompactFamilyLayout(
  members: MemberNode[],
  collapsedUnitIds: Set<string>,
  focusRootMemberId: string | null,
  branchFilter: string
): CompactLayoutResult {
  const byId = new Map(members.map((m) => [m.id, m]));

  // Optional branch filter (retains Gen 1 root + selected branch members)
  const scopedMembers =
    branchFilter !== "ALL" && !focusRootMemberId
      ? members.filter(
          (m) => getGenerationNumber(m.generation) === 1 || m.branch === branchFilter
        )
      : members;

  const visited = new Set<string>();
  const units = new Map<string, FamilyUnit>();
  const memberToUnitId = new Map<string, string>();

  const sortedMembers = [...scopedMembers].sort((a, b) => {
    const ga = getGenerationNumber(a.generation);
    const gb = getGenerationNumber(b.generation);
    if (ga !== gb) return ga - gb;
    const gca = String(a.meta["グループ"] ?? "");
    const gcb = String(b.meta["グループ"] ?? "");
    if (gca !== gcb) return gca.localeCompare(gcb);
    return Number(a.id) - Number(b.id) || a.id.localeCompare(b.id);
  });

  const scopedIdSet = new Set(scopedMembers.map((m) => m.id));

  for (const member of sortedMembers) {
    if (visited.has(member.id)) continue;
    const groupMembers: MemberNode[] = [member];
    visited.add(member.id);

    for (const sid of member.spouseIds) {
      if (!visited.has(sid) && scopedIdSet.has(sid) && byId.has(sid)) {
        groupMembers.push(byId.get(sid)!);
        visited.add(sid);
      }
    }

    const groupCode = String(member.meta["グループ"] ?? groupMembers.map((m) => m.id).join("+"));
    const unitId = `unit:${groupMembers.map((m) => m.id).sort().join("_")}`;
    const generation = Math.min(...groupMembers.map((m) => getGenerationNumber(m.generation)));

    const unit: FamilyUnit = {
      unitId,
      members: groupMembers,
      generation,
      branch: member.branch ?? "未分類",
      parentUnitId: null,
      childUnitIds: [],
      isOrphan: false,
      groupCode,
    };
    units.set(unitId, unit);
    for (const gm of groupMembers) {
      memberToUnitId.set(gm.id, unitId);
    }
  }

  // Link parentUnitId -> childUnitIds
  for (const unit of units.values()) {
    const parentUnits = new Set<string>();
    for (const m of unit.members) {
      for (const pid of m.parentIds) {
        const pu = memberToUnitId.get(pid);
        if (pu && pu !== unit.unitId) parentUnits.add(pu);
      }
    }
    const chosenParent = Array.from(parentUnits)[0] ?? null;
    if (chosenParent) {
      unit.parentUnitId = chosenParent;
      units.get(chosenParent)!.childUnitIds.push(unit.unitId);
    }
  }

  for (const unit of units.values()) {
    unit.childUnitIds.sort((a, b) => {
      const ua = units.get(a)!;
      const ub = units.get(b)!;
      return ua.groupCode.localeCompare(ub.groupCode) || ua.unitId.localeCompare(ub.unitId);
    });
  }

  const allRootUnits = Array.from(units.values()).filter((u) => u.parentUnitId === null);
  const minGen = allRootUnits.length > 0 ? Math.min(...allRootUnits.map((u) => u.generation)) : 1;

  let primaryRoots: FamilyUnit[] = [];
  let orphanRoots: FamilyUnit[] = [];

  if (focusRootMemberId && memberToUnitId.has(focusRootMemberId)) {
    primaryRoots = [units.get(memberToUnitId.get(focusRootMemberId)!)!];
    orphanRoots = [];
  } else {
    for (const r of allRootUnits) {
      if (r.generation > minGen && allRootUnits.some((other) => other.generation === minGen)) {
        r.isOrphan = true;
        orphanRoots.push(r);
      } else {
        primaryRoots.push(r);
      }
    }
    if (primaryRoots.length === 0) {
      primaryRoots = orphanRoots;
      orphanRoots = [];
    }
  }

  const countDescendants = (unitId: string, seen = new Set<string>()): number => {
    const u = units.get(unitId);
    if (!u || seen.has(unitId)) return 0;
    seen.add(unitId);
    let total = 0;
    for (const cid of u.childUnitIds) {
      if (seen.has(cid)) continue;
      const cu = units.get(cid);
      if (cu) total += cu.members.length + countDescendants(cid, seen);
    }
    return total;
  };

  const hiddenDescendantCountByUnit = new Map<string, number>();
  for (const unit of units.values()) {
    if (unit.childUnitIds.length > 0) {
      hiddenDescendantCountByUnit.set(unit.unitId, countDescendants(unit.unitId));
    }
  }

  const unitSizes = new Map<string, { width: number; height: number }>();
  for (const u of units.values()) {
    const isCouple = u.members.length > 1;
    unitSizes.set(u.unitId, {
      width: isCouple ? COUPLE_CARD_WIDTH : SINGLE_CARD_WIDTH,
      height: isCouple ? COUPLE_CARD_HEIGHT : SINGLE_CARD_HEIGHT,
    });
  }

  const subtreeWidths = new Map<string, number>();
  const visitedWidth = new Set<string>();

  const measureSubtree = (unitId: string): number => {
    if (subtreeWidths.has(unitId)) return subtreeWidths.get(unitId)!;
    if (visitedWidth.has(unitId)) return SINGLE_CARD_WIDTH;
    visitedWidth.add(unitId);

    const u = units.get(unitId)!;
    const ownW = unitSizes.get(unitId)!.width;
    if (collapsedUnitIds.has(unitId) || u.childUnitIds.length === 0) {
      subtreeWidths.set(unitId, ownW);
      return ownW;
    }

    const childWidths = u.childUnitIds.map((cid) => measureSubtree(cid));
    const totalChildrenW =
      childWidths.reduce((acc, w) => acc + w, 0) +
      Math.max(0, childWidths.length - 1) * SIBLING_GAP;
    const width = Math.max(ownW, totalChildrenW);
    subtreeWidths.set(unitId, width);
    return width;
  };

  const unitPositions = new Map<string, { x: number; y: number }>();
  const visibleUnitIds = new Set<string>();
  const placedUnits = new Set<string>();

  const baseGen =
    focusRootMemberId && memberToUnitId.has(focusRootMemberId)
      ? units.get(memberToUnitId.get(focusRootMemberId)!)!.generation
      : minGen;

  const placeSubtree = (unitId: string, leftX: number, depthFallback: number) => {
    if (placedUnits.has(unitId)) return;
    placedUnits.add(unitId);

    const u = units.get(unitId)!;
    const ownW = unitSizes.get(unitId)!.width;
    const subW = subtreeWidths.get(unitId) ?? ownW;
    const unitX = leftX + (subW - ownW) / 2;
    const rowIdx = Math.max(0, u.generation - baseGen);
    const y = (Number.isFinite(rowIdx) ? rowIdx : depthFallback) * ROW_HEIGHT;

    unitPositions.set(unitId, { x: unitX, y });
    visibleUnitIds.add(unitId);

    if (collapsedUnitIds.has(unitId) || u.childUnitIds.length === 0) return;

    const childWidths = u.childUnitIds.map(
      (cid) => subtreeWidths.get(cid) ?? unitSizes.get(cid)!.width
    );
    const totalChildrenW =
      childWidths.reduce((acc, w) => acc + w, 0) +
      Math.max(0, childWidths.length - 1) * SIBLING_GAP;
    let cursorX = leftX + (subW - totalChildrenW) / 2;

    u.childUnitIds.forEach((cid, i) => {
      placeSubtree(cid, cursorX, depthFallback + 1);
      cursorX += childWidths[i] + SIBLING_GAP;
    });
  };

  let cursorX = 0;
  for (const root of primaryRoots) {
    const w = measureSubtree(root.unitId);
    placeSubtree(root.unitId, cursorX, 0);
    cursorX += w + SIBLING_GAP * 2;
  }

  let orphanAreaBounds: { x: number; y: number; width: number; height: number } | null = null;
  if (orphanRoots.length > 0) {
    const orphanStartX = cursorX + 80;
    let orphanCursorX = orphanStartX + 24;
    let maxOrphanY = COUPLE_CARD_HEIGHT;
    for (const or of orphanRoots) {
      const w = measureSubtree(or.unitId);
      placeSubtree(or.unitId, orphanCursorX, 0);
      const pos = unitPositions.get(or.unitId);
      const sz = unitSizes.get(or.unitId)!;
      if (pos) maxOrphanY = Math.max(maxOrphanY, pos.y + sz.height);
      orphanCursorX += w + SIBLING_GAP;
    }
    orphanAreaBounds = {
      x: orphanStartX,
      y: -36,
      width: Math.max(220, orphanCursorX - orphanStartX + 16),
      height: maxOrphanY + 72,
    };
  }

  return {
    unitPositions,
    unitSizes,
    units,
    memberToUnitId,
    visibleUnitIds,
    hiddenDescendantCountByUnit,
    orphanAreaBounds,
  };
}

/**
 * Extract 4-level numeric hierarchy `[g1, g2, g3, g4]` from a MemberNode's meta.
 */
export function getMemberLevels(member: MemberNode): [number, number, number, number] {
  const keys = ["1世代", "2世代", "3世代", "4世代"] as const;
  const nums = keys.map((k) => {
    const v = member.meta[k];
    if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
    if (typeof v === "string" && /^\d+$/.test(v.trim())) return Number.parseInt(v.trim(), 10);
    return null;
  });

  if (nums.every((n) => n !== null)) {
    return nums as [number, number, number, number];
  }

  const gc = String(member.meta["グループ"] ?? "").trim();
  if (/^\d{4}$/.test(gc)) {
    return gc.split("").map((ch) => Number.parseInt(ch, 10)) as [number, number, number, number];
  }

  return [1, 0, 0, 0];
}

export interface AutoGroupResult {
  levels: [number, number, number, number];
  generation: number;
  groupCode: string;
  suggestedLastName: string;
  note: string;
}

/**
 * Automatically compute the next child group code under `parentMember`.
 * Example: parent `1310` (gen 3) with existing children `1311`, `1312` -> `1313` (gen 4).
 */
export function computeChildGroupCode(
  parentMember: MemberNode,
  allMembers: MemberNode[]
): AutoGroupResult {
  const parentLevels = getMemberLevels(parentMember);
  const parentGen = getGenerationNumber(parentMember.generation);
  const childGen = Math.min(4, Math.max(2, parentGen + 1));
  const targetIdx = childGen - 1; // 0-based index into [g1, g2, g3, g4]

  let maxSibling = 0;
  for (const m of allMembers) {
    const lv = getMemberLevels(m);
    let prefixMatches = true;
    for (let i = 0; i < targetIdx; i++) {
      if (lv[i] !== parentLevels[i]) {
        prefixMatches = false;
        break;
      }
    }
    if (!prefixMatches) continue;

    // Must be at childGen (digits after targetIdx are 0)
    let trailingZero = true;
    for (let j = targetIdx + 1; j < 4; j++) {
      if (lv[j] !== 0) {
        trailingZero = false;
        break;
      }
    }
    if (trailingZero && lv[targetIdx] > maxSibling) {
      maxSibling = lv[targetIdx];
    }
  }

  const nextLevels: [number, number, number, number] = [...parentLevels];
  nextLevels[targetIdx] = maxSibling + 1;
  for (let j = targetIdx + 1; j < 4; j++) {
    nextLevels[j] = 0;
  }

  const groupCode = nextLevels.every((n) => n >= 0 && n <= 9)
    ? nextLevels.join("")
    : nextLevels.join("-");
  const suggestedLastName = String(parentMember.meta["氏"] ?? "").trim();

  return {
    levels: nextLevels,
    generation: childGen,
    groupCode,
    suggestedLastName,
    note: `${parentMember.name} の第${maxSibling + 1}子として自動採番`,
  };
}

/**
 * Automatically compute the spouse group code for `partnerMember` (identical hierarchy & generation).
 */
export function computeSpouseGroupCode(partnerMember: MemberNode): AutoGroupResult {
  const levels = getMemberLevels(partnerMember);
  const generation = getGenerationNumber(partnerMember.generation);
  const groupCode = levels.every((n) => n >= 0 && n <= 9) ? levels.join("") : levels.join("-");
  const suggestedLastName = String(partnerMember.meta["氏"] ?? "").trim();

  return {
    levels,
    generation,
    groupCode,
    suggestedLastName,
    note: `${partnerMember.name} の配偶者として同一グループを設定`,
  };
}

