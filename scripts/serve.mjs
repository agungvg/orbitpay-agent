// Zero-dependency static server for the web demo: npm run demo
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../web/index.html", import.meta.url));
createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(html);
}).listen(4173, () => console.log("OrbitPay demo at http://localhost:4173"));
