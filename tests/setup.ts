import fs from "node:fs";
import { fileURLToPath } from "node:url";

const origFetch = globalThis.fetch;
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url =
    input instanceof URL
      ? input.href
      : typeof input === "string"
        ? input
        : input.url;
  if (url.startsWith("file://")) {
    const bytes = fs.readFileSync(fileURLToPath(url));
    return new Response(bytes, {
      status: 200,
      headers: { "content-type": "application/wasm" },
    });
  }
  return origFetch(input, init);
};
