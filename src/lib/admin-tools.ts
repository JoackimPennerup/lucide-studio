export function isAdminToolsEnabled(userImage?: string | null) {
  if (process.env.NEXT_PUBLIC_ALLOW_CONVERT_SVG_DEV === "true") {
    return true;
  }

  return JSON.parse(userImage || "{}").role === "admin";
}
