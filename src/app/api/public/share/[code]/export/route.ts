import { NextResponse } from "next/server";
import { fail } from "@/lib/api-response";
import { assertRateLimit } from "@/lib/rate-limit";
import { exportPublicShareCsv } from "@/modules/share/share-service";

interface Params {
  params: Promise<{ code: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    assertRateLimit(request, "public-share-export", {
      maxRequests: 30,
      windowMs: 60 * 1000,
    });
    const { code } = await params;
    const { filename, csv } = await exportPublicShareCsv(code);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return fail(error);
  }
}
