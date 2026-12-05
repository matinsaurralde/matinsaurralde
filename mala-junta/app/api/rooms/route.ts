import { body, handle } from "@/lib/http";
import { createParty } from "@/lib/rooms";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(async () => createParty((await body(req)) as never));
}
