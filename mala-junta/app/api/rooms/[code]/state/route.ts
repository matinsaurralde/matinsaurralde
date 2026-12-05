import { handle } from "@/lib/http";
import { getView } from "@/lib/rooms";

export const dynamic = "force-dynamic";

// Credentials travel in headers (not the URL) so they don't land in logs.
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  return handle(() => getView(code, req.headers.get("x-player"), req.headers.get("x-token")));
}
