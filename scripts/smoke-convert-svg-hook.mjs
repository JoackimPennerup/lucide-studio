#!/usr/bin/env node
const hookUrl = process.env.HOOK_URL || "http://localhost:9000/hooks";
const hookSignature = process.env.HOOK_SIGNATURE;

const url = new URL(`${hookUrl.replace(/\/$/, "")}/convert-svg`);
url.searchParams.set("actions", "select-all,path-cut");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16"/><path d="M12 0v24" id="mask"/></svg>`;

const headers = { "Content-Type": "image/svg+xml" };
if (hookSignature) {
  headers["X-Hook-Signature"] = hookSignature;
}

const response = await fetch(url, {
  method: "POST",
  headers,
  body: svg,
});

const text = await response.text();
if (!response.ok) {
  console.error(text);
  process.exit(1);
}

if (!text.includes("<svg") || !text.includes("viewBox")) {
  console.error("Hook response did not look like SVG:");
  console.error(text);
  process.exit(1);
}

console.log(`convert-svg hook smoke test passed (${response.status}).`);
