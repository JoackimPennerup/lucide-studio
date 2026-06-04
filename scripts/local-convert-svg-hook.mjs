#!/usr/bin/env node
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const host = process.env.HOOK_HOST || "127.0.0.1";
const port = Number(process.env.HOOK_PORT || 9000);
const inkscapeBin = process.env.INKSCAPE_BIN || "inkscape";
const hookSignature = process.env.HOOK_SIGNATURE;
const maxBodyBytes = Number(process.env.HOOK_MAX_BODY_BYTES || 1024 * 1024);

const allowedActions = new Set([
  "object-stroke-to-path",
  "path-combine",
  "path-cut",
  "select-all",
]);

function send(res, status, body, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": contentType });
  res.end(body);
}

function parseActions(value) {
  if (!value) {
    throw new Error("Missing required actions query parameter.");
  }

  return value.split(",").map((action) => action.trim()).filter(Boolean).map((action) => {
    if (allowedActions.has(action)) {
      return action;
    }

    if (/^select-by-selector:[#.a-zA-Z0-9_ -]+$/.test(action)) {
      return action;
    }

    throw new Error(
      `Unsupported Inkscape action: ${action}. Supported actions are ${[
        ...allowedActions,
        "select-by-selector:<css-selector>",
      ].join(", ")}.`,
    );
  });
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBodyBytes) {
        reject(new Error(`Request body is too large. Limit is ${maxBodyBytes} bytes.`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function runInkscape(inputFile, outputFile, actions) {
  return new Promise((resolve, reject) => {
    const actionList = [...actions, `export-filename:${outputFile}`, "export-do"].join(";");
    const child = spawn(inkscapeBin, ["--batch-process", `--actions=${actionList}`, inputFile], {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      if (error.code === "ENOENT") {
        reject(
          new Error(
            `Inkscape CLI was not found at '${inkscapeBin}'. Install Inkscape or set INKSCAPE_BIN to the executable path.`,
          ),
        );
        return;
      }
      reject(error);
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }

      reject(
        new Error(
          [
            `Inkscape failed with exit code ${code}.`,
            `Actions: ${actions.join(",")}`,
            stderr.trim() ? `stderr:\n${stderr.trim()}` : undefined,
            stdout.trim() ? `stdout:\n${stdout.trim()}` : undefined,
          ]
            .filter(Boolean)
            .join("\n\n"),
        ),
      );
    });
  });
}

async function handleConvertSvg(req, res, url) {
  if (hookSignature && req.headers["x-hook-signature"] !== hookSignature) {
    send(res, 401, "Invalid or missing X-Hook-Signature header.");
    return;
  }

  let actions;
  try {
    actions = parseActions(url.searchParams.get("actions"));
  } catch (error) {
    send(res, 400, error.message);
    return;
  }

  let svg;
  try {
    svg = await readRequestBody(req);
  } catch (error) {
    send(res, 413, error.message);
    return;
  }

  if (!/<svg[\s>]/.test(svg)) {
    send(res, 400, "Request body must be raw SVG text containing an <svg> element.");
    return;
  }

  const workDir = await mkdtemp(join(tmpdir(), "lucide-studio-convert-svg-"));
  const inputFile = join(workDir, "input.svg");
  const outputFile = join(workDir, "output.svg");

  try {
    await writeFile(inputFile, svg, "utf8");
    await runInkscape(inputFile, outputFile, actions);
    const output = await readFile(outputFile, "utf8");
    send(res, 200, output, "image/svg+xml; charset=utf-8");
  } catch (error) {
    send(res, 500, error.message || String(error));
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || `${host}:${port}`}`);

  if (req.method === "GET" && url.pathname === "/healthz") {
    send(res, 200, "ok");
    return;
  }

  if (req.method === "POST" && url.pathname === "/hooks/convert-svg") {
    await handleConvertSvg(req, res, url);
    return;
  }

  send(res, 404, "Not found. Expected POST /hooks/convert-svg?actions=...");
});

server.listen(port, host, () => {
  console.log(`lucide-studio convert-svg hook listening at http://${host}:${port}/hooks`);
  console.log(`Using Inkscape executable: ${inkscapeBin}`);
  console.log(hookSignature ? "HOOK_SIGNATURE validation is enabled." : "HOOK_SIGNATURE is not set; signature validation is disabled.");
});
