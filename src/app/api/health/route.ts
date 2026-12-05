// GitHub Pages has no server process or PostgreSQL connection. The application
// already stores all user data in IndexedDB, with its localStorage fallback.
// Export a deployment-health document rather than querying an unused server DB.
export const dynamic = "force-static";

export function GET() {
  return Response.json({ ok: true, mode: "static", storage: "browser" });
}
