import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Public browser-safe configuration ONLY.
// NEVER place SUPABASE_SERVICE_ROLE_KEY or database passwords in VITE_* variables.
const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? "";
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? "";
export const DEFAULT_WORKSPACE_NAME =
  ((import.meta.env.VITE_LOOPI_WORKSPACE_NAME as string | undefined)?.trim() || "Loopi Studio");

export function isValidSupabaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || (parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"));
  } catch {
    return false;
  }
}

export const isCloudConfigured = Boolean(rawUrl && rawAnonKey && isValidSupabaseUrl(rawUrl));

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isCloudConfigured) return null;
  if (!cachedClient) {
    cachedClient = createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false, // Hash-routing PWA; avoid clobbering #/route
      },
    });
  }
  return cachedClient;
}

export type WorkspaceSummary = {
  workspace_id: string;
  workspace_name: string;
  role: string;
  current_server_seq: number;
  restore_epoch: number;
};

export async function bootstrapWorkspace(): Promise<WorkspaceSummary> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error("Cloud workspace is not configured in this build.");
  }

  const { data, error } = await client.rpc("ensure_default_workspace", {
    p_name: DEFAULT_WORKSPACE_NAME,
  });

  if (error) {
    throw new Error(error.message || "Could not load your Loopi cloud workspace.");
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !row.workspace_id) {
    throw new Error("Workspace bootstrap returned an empty response.");
  }

  return row as WorkspaceSummary;
}
