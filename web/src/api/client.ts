import type { MembersPayload, MetaValue } from "../types";

const STORAGE_URL_KEY = "ancestry_tree_gas_url";
const SESSION_TOKEN_KEY = "ancestry_tree_edit_token";

export class GasApiError extends Error {
  code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "GasApiError";
    this.code = code;
  }
}

export function getConfiguredGasUrl(): string {
  // 1. Query param `?api=https://script.google.com/...` overrides & persists
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get("api")?.trim();
    if (fromQuery && /^https:\/\/script\.google\.com\//.test(fromQuery)) {
      localStorage.setItem(STORAGE_URL_KEY, fromQuery);
      return fromQuery;
    }
    const stored = localStorage.getItem(STORAGE_URL_KEY)?.trim();
    if (stored) return stored;
  }
  // 2. Build-time GitHub Actions variable `VITE_GAS_API_URL`
  const fromEnv = (import.meta.env.VITE_GAS_API_URL as string | undefined)?.trim() ?? "";
  return fromEnv;
}

export function saveGasUrl(url: string): void {
  const cleaned = url.trim();
  if (!cleaned) {
    localStorage.removeItem(STORAGE_URL_KEY);
  } else {
    localStorage.setItem(STORAGE_URL_KEY, cleaned);
  }
}

export function getStoredEditToken(): string {
  if (typeof window === "undefined") return "";
  return sessionStorage.getItem(SESSION_TOKEN_KEY) ?? "";
}

export function setStoredEditToken(token: string): void {
  if (typeof window === "undefined") return;
  if (!token) sessionStorage.removeItem(SESSION_TOKEN_KEY);
  else sessionStorage.setItem(SESSION_TOKEN_KEY, token);
}

function buildActionUrl(baseUrl: string, action: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set("action", action);
  url.searchParams.set("_t", String(Date.now()));
  return url.toString();
}

async function parseGasJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new GasApiError(
      "GAS から JSON 以外の応答が返されました。ウェブアプリのアクセス権が「全員」になっているか、URL が `/exec` で終わっているか確認してください。"
    );
  }
  const obj = data as { ok?: boolean; error?: string; code?: string };
  if (obj.ok === false || obj.error) {
    throw new GasApiError(obj.error ?? "GAS API エラーが発生しました", obj.code);
  }
  return data as T;
}

export const gasClient = {
  async fetchMembers(gasUrl?: string): Promise<MembersPayload> {
    const target = (gasUrl ?? getConfiguredGasUrl()).trim();
    if (!target) {
      throw new GasApiError("GAS ウェブアプリ URL が未設定です", "MISSING_URL");
    }
    const res = await fetch(buildActionUrl(target, "members"), {
      method: "GET",
      redirect: "follow",
    });
    if (!res.ok) {
      throw new GasApiError(`GAS への接続に失敗しました (HTTP ${res.status})`);
    }
    return parseGasJson<MembersPayload>(res);
  },

  async verifyEditToken(token: string, gasUrl?: string): Promise<boolean> {
    const target = (gasUrl ?? getConfiguredGasUrl()).trim();
    if (!target) throw new GasApiError("GAS URL が未設定です", "MISSING_URL");
    // Use `text/plain` to avoid CORS preflight (OPTIONS) against GAS Web Apps
    const res = await fetch(target, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "verifyToken", token }),
    });
    const parsed = await parseGasJson<{ ok: boolean; verified?: boolean }>(res);
    return Boolean(parsed.verified);
  },

  async addMember(
    meta: Record<string, MetaValue>,
    token: string,
    gasUrl?: string
  ): Promise<{ ok: boolean; backupSheet?: string; payload: MembersPayload }> {
    const target = (gasUrl ?? getConfiguredGasUrl()).trim();
    if (!target) throw new GasApiError("GAS URL が未設定です", "MISSING_URL");
    const res = await fetch(target, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "addMember", token, meta }),
    });
    return parseGasJson(res);
  },

  async updateMember(
    row: number,
    meta: Record<string, MetaValue>,
    token: string,
    gasUrl?: string
  ): Promise<{ ok: boolean; backupSheet?: string; payload: MembersPayload }> {
    const target = (gasUrl ?? getConfiguredGasUrl()).trim();
    if (!target) throw new GasApiError("GAS URL が未設定です", "MISSING_URL");
    const res = await fetch(target, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "updateMember", token, row, meta }),
    });
    return parseGasJson(res);
  },

  async deleteMember(
    row: number,
    expectedName: string,
    token: string,
    gasUrl?: string
  ): Promise<{ ok: boolean; deletedName?: string; backupSheet?: string; payload: MembersPayload }> {
    const target = (gasUrl ?? getConfiguredGasUrl()).trim();
    if (!target) throw new GasApiError("GAS URL が未設定です", "MISSING_URL");
    const res = await fetch(target, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "deleteMember", token, row, expectedName }),
    });
    return parseGasJson(res);
  },
};
