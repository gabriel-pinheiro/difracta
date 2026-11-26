import type { IncomingMessage, ServerResponse } from "node:http";

import { hostInfo, nodeAt, OSC_ATTRIBUTES, type OscNode } from "./osc-tree.ts";

/** OSCQuery over HTTP: the tree or a node, one attribute of it, or HOST_INFO. */
export function serveOscQuery(
  request: IncomingMessage,
  response: ServerResponse,
  name: string,
  port: number,
  tree: () => OscNode,
): void {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.writeHead(405).end();
    return;
  }
  const url = new URL(request.url ?? "/", "http://difracta.local");
  const attributes = [...url.searchParams.keys()];
  const json = (body: unknown): void => {
    response.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    });
    response.end(JSON.stringify(body));
  };
  if (attributes.includes("HOST_INFO")) {
    json(hostInfo(name, port));
    return;
  }
  if (attributes.length > 1 || attributes.some((a) => !OSC_ATTRIBUTES.has(a))) {
    response.writeHead(400).end();
    return;
  }
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  const node = nodeAt(tree(), path);
  if (node === undefined) {
    response.writeHead(404).end();
    return;
  }
  const attribute = attributes[0];
  if (attribute === undefined) {
    json(node);
    return;
  }
  if (!(attribute in node)) {
    response.writeHead(204).end();
    return;
  }
  json({
    [attribute]: (node as unknown as Record<string, unknown>)[attribute],
  });
}
