import { fail, ok } from "@/lib/api-response";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { createTransactionAttachment } from "@/modules/transactions/transaction-service";

interface Params {
  params: Promise<{ orgId: string; id: string }>;
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { orgId, id } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.TRANSACTIONS_UPDATE_METADATA
    );
    const formData = await request.formData();
    const file = formData.get("file");
    const kindRaw = String(formData.get("kind") ?? "RECEIPT").toUpperCase();

    if (kindRaw !== "RECEIPT" && kindRaw !== "ITEM") {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "kind harus bernilai RECEIPT atau ITEM."
      );
    }

    if (!file || !(file instanceof File)) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, "File lampiran wajib diunggah.");
    }

    const attachment = await createTransactionAttachment(
      ctx,
      id,
      kindRaw,
      file,
      getRequestId(request)
    );
    return ok(attachment, 201);
  } catch (error) {
    return fail(error);
  }
}
