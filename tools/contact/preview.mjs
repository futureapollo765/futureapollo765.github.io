// Run with "node tools/contact/preview.mjs". Only the local server swaps in
// the mail simulator. It has no Google credentials, outbox or message log.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { simulate } from "./simulate.mjs";

const port = Number(process.env.PORT || 8743);
const host = "127.0.0.1";
const origin = "http://" + host + ":" + port;
const screening = process.argv.includes("--screening");
const types = {
  ".html":"text/html", ".js":"text/javascript", ".css":"text/css",
  ".webp":"image/webp", ".svg":"image/svg+xml", ".png":"image/png", ".jpg":"image/jpeg",
  ".woff2":"font/woff2", ".json":"application/json", ".mp4":"video/mp4", ".webm":"video/webm"
};

createServer(async (request, response) => {
  const reply = (code, body = "", type = "text/plain") => {
    response.writeHead(code, {"Content-Type": type, "Cache-Control":"no-store"});
    response.end(body);
  };
  try {
    if (request.headers.host !== host + ":" + port) return reply(403);
    const {pathname} = new URL(request.url, origin);
    if (request.method === "POST" && pathname === "/__contact") {
      if (request.headers.origin !== origin) return reply(403);
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 65536) return reply(413);
      }
      // Discard the simulated outbox after each request. Browser tests must
      // never exhaust another visitor's demo quota or retain their message.
      const app = simulate({DOT_ENABLED: String(screening), DOT_TO: "review@example.invalid"});
      const result = app.post(body, {postData:{type:request.headers["content-type"], length:body.length}});
      return reply(200, JSON.stringify(result), "application/json");
    }
    if (request.method !== "GET" && request.method !== "HEAD") return reply(405);
    if (pathname === "/__source") {
      return reply(200, await readFile(new URL("./Code.gs", import.meta.url)), "text/plain; charset=utf-8");
    }
    if (pathname === "/contact-config.js") {
      return reply(200, 'export const endpoint = "/__contact"; export const offerScreening = ' + screening + ';', types[".js"]);
    }
    const file = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));
    if (file.split("/").some(segment => segment.startsWith(".") || segment.includes("\\")) ||
        !/^(?:index\.html|[\w-]+\.(?:js|css)|(?:assets|locales)\/.*)$/.test(file)) return reply(404);
    const data = await readFile(new URL("../../" + file, import.meta.url));
    reply(200, data, types[extname(file)] || "application/octet-stream");
  } catch {
    reply(404);
  }
}).listen(port, host, () => console.log("Contact preview (simulated delivery only) " + origin + "/#contact"));
