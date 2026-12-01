import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const files = new Map([
  ["/index.html", "text/html; charset=utf-8"],
  ["/LICENSE.md", "text/plain; charset=utf-8"],
  ["/styles.css", "text/css; charset=utf-8"],
  ["/dist/app.js", "text/javascript; charset=utf-8"],
  ["/dist/core.js", "text/javascript; charset=utf-8"],
  ["/dist/touch-debug.js", "text/javascript; charset=utf-8"],
  ["/assets/club.svg", "image/svg+xml"],
  ["/assets/calculator.svg", "image/svg+xml"],
]);
const port = Number(process.env.PORT ?? 4173);
createServer(async (req, res) => {
  const path = req.url?.split("?")[0];
  const file = path === "/" ? "/index.html" : path;
  if (!files.has(file)) {
    res.writeHead(404).end("Not found");
    return;
  }
  try {
    const body = await readFile(new URL(`.${file}`, import.meta.url));
    res.writeHead(200, { "Content-Type": files.get(file) }).end(body);
  } catch (error) {
    console.error(`Cannot serve ${file}:`, error.message);
    res.writeHead(500).end("Missing app file. Run npm run build first.");
  }
}).listen(port, "127.0.0.1", () => console.log(`Table Club: http://127.0.0.1:${port}`));
