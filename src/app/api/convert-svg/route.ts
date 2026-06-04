import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

function isConvertSvgDevBypassEnabled() {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.ALLOW_CONVERT_SVG_DEV === "true"
  );
}

export const POST = auth(async function GET(req) {
  const allowDevBypass = isConvertSvgDevBypassEnabled();

  if (!allowDevBypass && !req.auth) {
    return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  }

  if (
    !allowDevBypass &&
    JSON.parse(req.auth?.user?.image || "{}").role !== "admin"
  ) {
    return NextResponse.json(
      { message: "You are not role admin" },
      { status: 403 },
    );
  }

  if (!process.env.HOOK_URL) {
    return NextResponse.json(
      { message: "HOOK_URL is not set" },
      { status: 500 },
    );
  }

  if (!process.env.HOOK_SIGNATURE && !allowDevBypass) {
    return NextResponse.json(
      { message: "Hook signature is not set" },
      { status: 500 },
    );
  }

  const actions = req.nextUrl.searchParams.get("actions");
  if (!actions) {
    return NextResponse.json(
      { message: "actions query parameter is required" },
      { status: 400 },
    );
  }

  const url = new URL(`${process.env.HOOK_URL}/convert-svg`);
  url.searchParams.set("actions", actions);

  const headers: HeadersInit = {};
  if (process.env.HOOK_SIGNATURE) {
    headers["X-Hook-Signature"] = process.env.HOOK_SIGNATURE;
  }

  const externalResponse = await fetch(url, {
    method: "POST",
    body: await req.text(),
    headers,
  });

  const response = new NextResponse(await externalResponse.text(), {
    status: externalResponse.status,
  });
  response.headers.set(
    "Content-Type",
    externalResponse.ok ? "image/svg+xml" : "text/plain; charset=utf-8",
  );
  return response;
}) as any;
