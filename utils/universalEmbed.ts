// Only the exact, configured public renderer endpoint may be a top-level document.
// Keep parsing independent of the partial URL implementation in React Native.
type HttpUrl = { origin: string; scheme: "http" | "https"; rest: string };

function parseHttp(value: unknown): HttpUrl | null {
  if (typeof value !== "string" || /[\s\x00-\x1f\x7f\\<>"']/.test(value)) return null;
  const match = /^(https?):\/\/([a-z0-9.-]+)(?::([0-9]{1,5}))?([/?#].*)?$/i.exec(value);
  if (!match) return null;
  const scheme = match[1].toLowerCase() as HttpUrl["scheme"];
  const host = match[2].toLowerCase();
  if (host.length > 253 || host.split(".").some((label) =>
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)
  )) return null;
  // Reject alternate numeric IPv4 forms which browsers may canonicalize differently.
  if (/^[0-9.]+$/.test(host) && !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return null;
  if (/^[0-9.]+$/.test(host) && host.split(".").some((label) =>
    Number(label) > 255 || String(Number(label)) !== label
  )) return null;
  if (/(?:^|\.)0x[0-9a-f]+$/i.test(host)) return null;
  const port = match[3] ? Number(match[3]) : null;
  if (port !== null && (port < 1 || port > 65535)) return null;
  const suffix = port === null || port === (scheme === "https" ? 443 : 80) ? "" : ":" + port;
  return { origin: scheme + "://" + host + suffix, scheme, rest: match[4] || "/" };
}

export type RendererItem = { _id: string; renderMode?: string | null; renderUrl?: string | null; isEnabled?: boolean };
export function isLegacyEmbed(mode: unknown) {
  return mode == null || mode === "legacy";
}

export function resolveRendererUrl(item: RendererItem, apiBase: string, rendererOrigin?: string, development = false): string | null {
  if (item.renderMode !== "isolated" || item.isEnabled === false || !/^[0-9a-f]{24}$/i.test(item._id)) return null;
  const path = "/api/embeds/" + item._id + "/render";
  const api = parseHttp(apiBase);
  const dedicated = parseHttp(rendererOrigin);
  const trusted = new Set<string>();
  if (api && (api.scheme === "https" || development)) trusted.add(api.origin);
  if (dedicated?.scheme === "https" && dedicated.rest === "/") trusted.add(dedicated.origin);
  if (item.renderUrl === path && api && trusted.has(api.origin)) return api.origin + path;
  const url = parseHttp(item.renderUrl);
  return url && trusted.has(url.origin) && url.rest === path ? url.origin + path : null;
}

export function isExpectedRendererUrl(value: unknown, expected: string) {
  const url = parseHttp(value);
  const target = parseHttp(expected);
  return !!url && !!target && url.origin === target.origin && url.rest === target.rest;
}

export function allowRendererNavigation(request: { url: string; isTopFrame?: boolean }, expected: string) {
  if (isExpectedRendererUrl(request.url, expected)) return true;
  if (request.isTopFrame === true) return false;
  // Android WebView does not always include isTopFrame. Main-frame events are
  // separately checked; the hosted sandbox prohibits child top-level navigation.
  return request.url === "about:blank" || request.url === "about:srcdoc" ||
    parseHttp(request.url)?.scheme === "https";
}

export function publicEmbedLink(value: unknown): string | null {
  return parseHttp(value) ? value as string : null;
}

export function universalEmbedHeight(value: unknown) {
  const height = Number(value);
  return Math.max(80, Math.min(4000, Number.isFinite(height) && height > 0 ? Math.round(height) : 250));
}
