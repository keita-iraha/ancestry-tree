export type MetaValue = string | number | boolean | null;

export interface MemberNode {
  id: string;
  name: string;
  generation?: number | string;
  parentIds: string[];
  spouseIds: string[];
  branch?: string;
  meta: Record<string, MetaValue>;
}

export interface RelationEdge {
  id: string;
  source: string;
  target: string;
  type: "parent-child" | "spouse";
}

export interface ParseWarning {
  row: number;
  code: string;
  message: string;
}

export interface MembersPayload {
  headers: string[];
  members: MemberNode[];
  edges: RelationEdge[];
  warnings: ParseWarning[];
  lastSyncedAt: string;
  canEdit: boolean;
}

export interface MemberWriteMeta {
  meta: Record<string, MetaValue>;
}

export type ViewMode = "tree" | "matrix" | "table";
