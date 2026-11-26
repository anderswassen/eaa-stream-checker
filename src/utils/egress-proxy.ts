import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { resolveAllowedHost } from "./ssrf.js";

/**
 * A loopback-only forward proxy that the headless browser is launched behind.
 *
 * Playwright's `route()` only sees the first hop of a request: HTTP redirects
 * are followed inside the browser without calling the handler, and the browser
 * resolves DNS on its own (so a hostname could answer differently the second
 * time). Putting every connection through this proxy closes both gaps: the
 * proxy resolves the name itself, refuses private, loopback, link-local and
 * other reserved addresses, and then connects to exactly the address it
 * checked. That holds for redirects, subresources, fetch/XHR, caption file
 * downloads and WebSockets alike.
 */
export interface EgressProxy {
  url: string;
  close(): Promise<void>;
}

const CONNECT_TIMEOUT_MS = 15_000;

function deny(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export async function startEgressProxy(): Promise<EgressProxy> {
  const server = http.createServer(async (req, res) => {
    // Plain-http request in absolute form: GET http://host/path HTTP/1.1
    let target: URL;
    try {
      target = new URL(req.url ?? "");
      if (target.protocol !== "http:") throw new Error("unsupported");
    } catch {
      res.writeHead(400).end();
      return;
    }
    let address: string;
    try {
      ({ address } = await resolveAllowedHost(target.hostname));
    } catch {
      res.writeHead(403).end();
      return;
    }
    const headers = { ...req.headers };
    delete headers["proxy-connection"];
    delete headers["proxy-authorization"];
    const upstream = http.request(
      {
        host: address,
        port: target.port ? Number(target.port) : 80,
        method: req.method,
        path: `${target.pathname}${target.search}`,
        headers,
        timeout: CONNECT_TIMEOUT_MS,
      },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      }
    );
    upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    res.on("close", () => upstream.destroy());
    req.pipe(upstream);
  });

  // HTTPS and WebSocket traffic arrives as CONNECT host:port
  server.on("connect", async (req, clientSocket, head) => {
    clientSocket.on("error", () => {});
    const match = /^(\[[^\]]+\]|[^:]+):(\d+)$/.exec(req.url ?? "");
    if (!match) return deny(clientSocket, "400 Bad Request");
    const port = Number(match[2]);
    let address: string;
    try {
      ({ address } = await resolveAllowedHost(match[1]));
    } catch {
      return deny(clientSocket, "403 Forbidden");
    }
    let established = false;
    const upstream = net.connect({ host: address, port, timeout: CONNECT_TIMEOUT_MS });
    upstream.on("connect", () => {
      established = true;
      upstream.setTimeout(0);
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length > 0) upstream.write(head);
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });
    upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
    upstream.on("error", () => {
      if (established) clientSocket.destroy();
      else deny(clientSocket, "502 Bad Gateway");
    });
    clientSocket.on("close", () => upstream.destroy());
    upstream.on("close", () => {
      if (established) clientSocket.destroy();
    });
  });

  server.on("clientError", (_err, socket) => socket.destroy());

  await new Promise<void>((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolveListen());
  });
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections?.();
        server.close(() => done());
      }),
  };
}
