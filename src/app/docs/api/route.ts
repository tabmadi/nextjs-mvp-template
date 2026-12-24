import { apiDocsPage } from "@/server/http/api-docs";

export const dynamic = "force-static";

export function GET() {
  return new Response(apiDocsPage, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
