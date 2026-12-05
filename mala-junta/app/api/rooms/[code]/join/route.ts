import { body, handle } from "@/lib/http";
import { joinParty } from "@/lib/rooms";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  return handle(async () => joinParty(code, await body(req)));
}
