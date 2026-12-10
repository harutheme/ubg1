/**
 * Cloudflare Pages Function: /vcsky/fetched/*
 * (Used when deploying `gta-vice-city/` as its own Cloudflare Pages project with Root directory = `gta-vice-city`)
 */

const UPSTREAM_BASE = "https://w8.snokido.com/games/unity-webgl/gta-vice-city/vcsky/fetched/";
const UPSTREAM_REFERER = "https://www.snokido.com/";
const UPSTREAM_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;
const ONE_YEAR_TTL = 17280000;

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range",
    "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
    ...extra,
  };
}

export async function onRequest(context) {
  const { request, params } = context;
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: corsHeaders({ Allow: "GET, HEAD, OPTIONS" }),
    });
  }

  const rawSegments = Array.isArray(params.path)
    ? params.path
    : params.path
      ? [params.path]
      : [];

  if (
    rawSegments.length === 0 ||
    rawSegments.some((seg) => !seg || seg === "." || seg === ".." || !SAFE_SEGMENT.test(seg))
  ) {
    return new Response("Not Found", { status: 404, headers: corsHeaders() });
  }

  const upstreamPath = rawSegments.map((s) => encodeURIComponent(s)).join("/");
  const upstreamUrl = UPSTREAM_BASE + upstreamPath;
  const rangeHeader = request.headers.get("Range");

  let cache = null;
  let cacheKey = null;
  if (method === "GET" && !rangeHeader && typeof caches !== "undefined" && caches.default) {
    try {
      cache = caches.default;
      cacheKey = new Request(upstreamUrl, { method: "GET" });
      const cached = await cache.match(cacheKey);
      if (cached) {
        return cached;
      }
    } catch (_) {
      cache = null;
    }
  }

  const fetchHeaders = new Headers({
    Referer: UPSTREAM_REFERER,
    "User-Agent": UPSTREAM_UA,
  });
  if (rangeHeader) {
    fetchHeaders.set("Range", rangeHeader);
  }

  let upstreamRes;
  try {
    upstreamRes = await fetch(upstreamUrl, {
      method,
      headers: fetchHeaders,
      cf: {
        cacheEverything: true,
        cacheTtl: ONE_YEAR_TTL,
      },
    });
  } catch (err) {
    return new Response("Upstream Fetch Error", {
      status: 502,
      headers: corsHeaders({ "Content-Type": "text/plain; charset=utf-8" }),
    });
  }

  const outHeaders = new Headers(corsHeaders());
  for (const h of [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
  ]) {
    const v = upstreamRes.headers.get(h);
    if (v) outHeaders.set(h, v);
  }

  if (upstreamRes.status === 200 || upstreamRes.status === 206) {
    outHeaders.set("Cache-Control", `public, max-age=${ONE_YEAR_TTL}, immutable`);
  } else if (upstreamRes.status === 404) {
    outHeaders.set("Cache-Control", "public, max-age=300");
  } else {
    outHeaders.set("Cache-Control", "no-store");
  }
  outHeaders.set("X-Robots-Tag", "noindex, nofollow, noarchive");

  const finalResponse = new Response(method === "HEAD" ? null : upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: outHeaders,
  });

  if (cache && cacheKey && upstreamRes.status === 200) {
    try {
      context.waitUntil(cache.put(cacheKey, finalResponse.clone()));
    } catch (_) {
      // Non-fatal if cache API is unavailable in local dev
    }
  }

  return finalResponse;
}
