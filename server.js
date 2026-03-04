const http = require("http");
const fs = require("fs");
const path = require("path");

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 8080);
const ROOT = __dirname;

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8"
};

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(body));
}

async function handleApi(req, res, pathname, searchParams) {
  const match = pathname.match(/^\/api\/subreddit\/([A-Za-z0-9_]+)$/);
  if (!match) {
    sendJson(res, 404, { error: "Not found" });
    return true;
  }

  const subreddit = match[1];
  const allowedSorts = new Set(["hot", "new", "top", "rising", "controversial"]);
  const requestedSort = (searchParams.get("sort") || "hot").toLowerCase();
  const sort = allowedSorts.has(requestedSort) ? requestedSort : "hot";
  const t = sort === "top" || sort === "controversial" ? "week" : null;
  const timeQuery = t ? `&t=${encodeURIComponent(t)}` : "";
  const redditUrl = `https://www.reddit.com/r/${encodeURIComponent(
    subreddit
  )}/${sort}.json?raw_json=1&limit=100${timeQuery}`;

  try {
    const upstream = await fetch(redditUrl, {
      headers: {
        "User-Agent": "reddit-tv-player/1.0"
      }
    });

    const text = await upstream.text();

    res.writeHead(upstream.status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(text);
  } catch (error) {
    sendJson(res, 502, {
      error: "Failed to reach Reddit",
      details: error.message
    });
  }

  return true;
}

function safePathFromUrl(pathname) {
  const clean = pathname === "/" ? "/index.html" : pathname;
  const resolved = path.resolve(ROOT, `.${clean}`);
  if (!resolved.startsWith(ROOT)) {
    return null;
  }
  return resolved;
}

function handleStatic(res, pathname) {
  const filePath = safePathFromUrl(pathname);
  if (!filePath) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  fs.stat(filePath, (statErr, stats) => {
    if (statErr || !stats.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath);
    const type = CONTENT_TYPES[ext] || "application/octet-stream";

    res.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": "no-cache"
    });

    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);

  if (req.method !== "GET") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method not allowed");
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    await handleApi(req, res, url.pathname, url.searchParams);
    return;
  }

  handleStatic(res, url.pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`Reddit TV Player running at http://${HOST}:${PORT}`);
});
