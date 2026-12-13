const ALLOWED_EXACT_PATHS = new Set(["tx/submit", "network", "genesis"]);
const ALLOWED_PREFIXES = [
  "epochs/",
  "addresses/",
  "txs/",
  "utils/txs/evaluate",
  "scripts/",
  "assets/",
  "blocks/",
  "accounts/",
  "metadata/",
];

function isAllowedPath(subpath) {
  if (ALLOWED_EXACT_PATHS.has(subpath)) return true;
  return ALLOWED_PREFIXES.some((prefix) => subpath.startsWith(prefix));
}

function resolveNetwork(projectId) {
  if (projectId) {
    for (const net of ["preprod", "preview", "mainnet"]) {
      if (projectId.startsWith(net)) return net;
    }
  }
  const configured = (process.env.CARDANO_NETWORK || "preprod").trim();
  if (configured === "preview" || configured === "mainnet") {
    return configured;
  }
  return "preprod";
}

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

async function handleProxy(request) {
  const url = new URL(request.url);
  const rawParam = url.searchParams.get("__path");
  url.searchParams.delete("__path");

  const rawSubpath =
    rawParam !== null
      ? rawParam
      : url.pathname.replace(/^\/api\/blockfrost\/?/, "");
  const subpath = rawSubpath.replace(/^\/+/, "");

  if (
    !subpath ||
    subpath.includes("..") ||
    subpath.includes("://") ||
    subpath.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(subpath)
  ) {
    return jsonResponse({ error: "Invalid Cardano provider path." }, 400);
  }

  if (!isAllowedPath(subpath)) {
    return jsonResponse({ error: "Path not permitted by provider proxy." }, 403);
  }

  const blockfrostId = (process.env.BLOCKFROST_PROJECT_ID || "").trim();
  const demeterKey = (process.env.DEMETER_API_KEY || "").trim();

  if (!blockfrostId && !demeterKey) {
    return jsonResponse(
      { error: "Cardano provider secret is not configured on the server." },
      503,
    );
  }

  const network = resolveNetwork(blockfrostId);
  const upstreamBase = blockfrostId
    ? `https://cardano-${network}.blockfrost.io/api/v0/`
    : `https://${demeterKey}.cardano-${network}.blockfrost-m1.demeter.run/api/v0/`;

  const qs = url.searchParams.toString();
  const targetUrl = `${upstreamBase}${subpath}${qs ? `?${qs}` : ""}`;

  const headers = {};
  if (blockfrostId) {
    headers.project_id = blockfrostId;
  }

  const init = { method: request.method, headers };
  if (request.method === "POST") {
    const incomingType = request.headers.get("content-type");
    if (incomingType) {
      headers["content-type"] = incomingType;
    }
    init.body = await request.arrayBuffer();
  }

  try {
    const upstream = await fetch(targetUrl, init);
    const payload = await upstream.arrayBuffer();
    const responseHeaders = new Headers({ "cache-control": "no-store" });
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) {
      responseHeaders.set("content-type", upstreamType);
    }
    return new Response(payload, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return jsonResponse(
      { error: "Upstream Cardano provider request failed." },
      502,
    );
  }
}

export async function GET(request) {
  return handleProxy(request);
}

export async function POST(request) {
  return handleProxy(request);
}
