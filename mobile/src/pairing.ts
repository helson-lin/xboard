import { extractHostLabel, normalizeBaseUrl } from './api';

export interface ParsedPairing {
  name?: string;
  baseUrl: string;
  remoteUrl?: string;
  apiToken?: string;
}

const PAIRING_URI_RE = /xboard:\/\/connect\?[^\s"'<>]+/i;

/**
 * Parse an `xboard://connect?url=...&remote=...&token=...&name=...` pairing link
 * or a JSON object exported from XBoard Web Settings.
 */
export function parsePairingPayload(raw: string): ParsedPairing | null {
  const text = (raw ?? '').trim();
  if (!text) return null;

  // 1. xboard://connect?... URI (standalone or inside pasted text)
  const uriMatch = PAIRING_URI_RE.exec(text);
  if (uriMatch) {
    try {
      const normalized = uriMatch[0].replace(/^xboard:\/\//i, 'https://');
      const parsed = new URL(normalized);
      const rawUrl = parsed.searchParams.get('url') ?? '';
      const rawRemote = parsed.searchParams.get('remote') ?? '';
      const rawToken = parsed.searchParams.get('token') ?? '';
      const rawName = parsed.searchParams.get('name') ?? '';

      const baseUrl = normalizeBaseUrl(rawUrl || rawRemote);
      if (!baseUrl) return null;
      const remoteNorm =
        rawUrl && rawRemote ? normalizeBaseUrl(rawRemote) : undefined;
      return {
        name: rawName.trim() || extractHostLabel(baseUrl),
        baseUrl,
        remoteUrl:
          remoteNorm && remoteNorm !== baseUrl ? remoteNorm : undefined,
        apiToken: rawToken.trim() || undefined,
      };
    } catch {
      return null;
    }
  }

  // 2. JSON payload fallback
  if (text.startsWith('{') && text.endsWith('}')) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      const rawUrl = String(obj.baseUrl ?? obj.url ?? '').trim();
      const rawRemote = String(obj.remoteUrl ?? obj.remote ?? '').trim();
      const rawToken = String(obj.apiToken ?? obj.token ?? '').trim();
      const rawName = String(obj.name ?? '').trim();
      const baseUrl = normalizeBaseUrl(rawUrl || rawRemote);
      if (!baseUrl) return null;
      const remoteNorm =
        rawUrl && rawRemote ? normalizeBaseUrl(rawRemote) : undefined;
      return {
        name: rawName || extractHostLabel(baseUrl),
        baseUrl,
        remoteUrl:
          remoteNorm && remoteNorm !== baseUrl ? remoteNorm : undefined,
        apiToken: rawToken || undefined,
      };
    } catch {
      return null;
    }
  }

  return null;
}
