import { getConsoleData } from "../../../db/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await getConsoleData());
  } catch (error) {
    const message = error instanceof Error ? error.message : "后台数据加载失败";
    return Response.json({ error: message }, { status: 500 });
  }
}
