import { getStore } from "@/lib/store";
export const dynamic = "force-dynamic";
export async function GET() {
  let kind = "none";
  try {
    const store = getStore();
    kind = store.kind;
    await store.get("ZZZZ");
    return Response.json({ ok: true, store: kind });
  } catch (e) {
    return Response.json({ ok: false, store: kind, error: String(e) }, { status: 500 });
  }
}
