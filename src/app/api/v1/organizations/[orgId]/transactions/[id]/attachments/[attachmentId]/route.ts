import { fail, ok } from "@/lib/api-response";
import { createBinaryStreamResponse } from "@/lib/binary-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import {
  deleteTransactionAttachment,
  getTransactionAttachmentObject,
} from "@/modules/transactions/transaction-service";

interface Params {
  params: Promise<{ orgId: string; id: string; attachmentId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId, id, attachmentId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.TRANSACTIONS_READ);
    const asset = await getTransactionAttachmentObject(ctx, id, attachmentId, {
      ifNoneMatch: request.headers.get("if-none-match"),
    });

    return createBinaryStreamResponse(asset, {
      cacheControl: "private, max-age=86400, immutable",
    });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const { orgId, id, attachmentId } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.TRANSACTIONS_UPDATE_METADATA
    );
    const result = await deleteTransactionAttachment(
      ctx,
      id,
      attachmentId,
      getRequestId(request)
    );
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}
