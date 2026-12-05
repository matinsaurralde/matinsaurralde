import { body, handle } from "@/lib/http";
import { act } from "@/lib/rooms";
import type { Action } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  return handle(async () => {
    const b = await body(req);
    return act(code, req.headers.get("x-player"), req.headers.get("x-token"), b.action as Action);
  });
}
