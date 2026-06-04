# lucide-studio

A Next.js editor for Lucide-style SVG icons.

## Getting started

Install dependencies and start the app:

```bash
pnpm install
cp .env.local.example .env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Local Cut/Cutout geometry setup

The existing Cut, Cutout, and Offify tools call the app route `POST /api/convert-svg?actions=...`. That route intentionally does **not** run Inkscape directly; it proxies raw SVG to an external hook service at `${HOOK_URL}/convert-svg` and forwards `X-Hook-Signature` when `HOOK_SIGNATURE` is configured.

For local development this repository includes a small Node hook service that exposes:

```text
POST /hooks/convert-svg?actions=...
```

It accepts raw SVG, maps the comma-separated `actions` query parameter to Inkscape CLI actions, writes the input to a temporary file, runs Inkscape, exports SVG, returns `image/svg+xml`, and deletes the temporary directory.

### Install Inkscape

Install Inkscape 1.x and make sure the `inkscape` CLI is on your `PATH`.

- macOS with Homebrew:

  ```bash
  brew install --cask inkscape
  ```

- Ubuntu/Debian:

  ```bash
  sudo apt-get update
  sudo apt-get install inkscape
  ```

- Fedora:

  ```bash
  sudo dnf install inkscape
  ```

- Windows:
  Install Inkscape from <https://inkscape.org/release/> and set `INKSCAPE_BIN` in your shell if `inkscape` is not on `PATH`.

Verify the CLI:

```bash
inkscape --version
```

### Environment variables

Copy the local example:

```bash
cp .env.local.example .env.local
```

Important variables:

| Variable | Used by | Purpose |
| --- | --- | --- |
| `HOOK_URL` | Next.js app and smoke test | Base hook URL. For local development use `http://localhost:9000/hooks`. |
| `HOOK_SIGNATURE` | Next.js app and hook service | Shared secret sent as `X-Hook-Signature`. If set in the hook service, incoming requests must match it. |
| `ALLOW_CONVERT_SVG_DEV` | Next.js app route | Development-only bypass for the `/api/convert-svg` authentication/admin checks. Ignored when `NODE_ENV=production`. |
| `NEXT_PUBLIC_ALLOW_CONVERT_SVG_DEV` | Browser UI | Development-only flag to show the admin-only geometry menu items locally. |
| `INKSCAPE_BIN` | Hook service | Optional path to the Inkscape executable. Defaults to `inkscape`. |
| `HOOK_HOST` / `HOOK_PORT` | Hook service | Optional bind host/port. Defaults to `127.0.0.1:9000`. |

### Start the hook service

In one terminal:

```bash
HOOK_SIGNATURE=dev-secret pnpm hook:convert-svg
```

If Inkscape is not on your `PATH`, point to it explicitly:

```bash
INKSCAPE_BIN=/path/to/inkscape HOOK_SIGNATURE=dev-secret pnpm hook:convert-svg
```

### Start lucide-studio

In a second terminal:

```bash
pnpm dev
```

With `.env.local.example` copied to `.env.local`, the app proxies `POST /api/convert-svg` to the local hook and enables the development-only admin escape hatch.

### Verify Cut/Cutout locally

1. Run the hook smoke test while the hook service is running:

   ```bash
   HOOK_URL=http://localhost:9000/hooks HOOK_SIGNATURE=dev-secret pnpm hook:smoke
   ```

2. Open [http://localhost:3000](http://localhost:3000).
3. Load or edit a Lucide-style SVG with `width="24"`, `height="24"`, and `viewBox="0 0 24 24"`.
4. Select one or more paths/segments in the source editor.
5. Use the context menu items **Cutout** or **Cut**.
6. Confirm the editor receives a formatted SVG and does not return an Inkscape or hook error.

### How actions are passed to Inkscape

The client currently sends action strings such as:

```text
select-by-selector:.mask,object-stroke-to-path,path-combine,select-all,path-cut
```

The local hook validates this list against the small set used by the existing geometry tools, converts commas to Inkscape's semicolon-separated action syntax, and appends export actions:

```text
select-by-selector:.mask;object-stroke-to-path;path-combine;select-all;path-cut;export-filename:/tmp/.../output.svg;export-do
```

Then it runs:

```bash
inkscape --batch-process --actions="..." /tmp/.../input.svg
```

The hook intentionally supports only the actions needed by the current Cut, Cutout, and Offify pipeline:

- `select-by-selector:<css-selector>`
- `object-stroke-to-path`
- `path-combine`
- `select-all`
- `path-cut`

This keeps local behavior understandable and avoids introducing a separate geometry library or a broader remote execution surface.

### Assumptions and limitations

- The hook is intended for local development. Keep the external hook architecture for production by setting `HOOK_URL` to your deployed hook service.
- The development auth bypass is off by default and is ignored in production.
- The final SVG cleanup is still performed by the existing client-side formatting/optimization pipeline after the hook returns Inkscape output.
- Inkscape output can vary slightly by Inkscape version. Use Inkscape 1.x and verify results before committing icon changes.
