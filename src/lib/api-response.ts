import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, ERROR_CODES, type ErrorCode } from "./errors";

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export interface OkResponseInit {
  status?: number;
  headers?: HeadersInit;
}

export function ok<T>(
  data: T,
  statusOrInit: number | OkResponseInit = 200
): NextResponse<ApiSuccessResponse<T>> {
  const init: ResponseInit =
    typeof statusOrInit === "number"
      ? { status: statusOrInit }
      : {
          status: statusOrInit.status ?? 200,
          ...(statusOrInit.headers ? { headers: statusOrInit.headers } : {}),
        };
  return NextResponse.json({ success: true, data }, init);
}

export function fail(error: unknown): NextResponse<ApiErrorResponse> {
  if (error instanceof AppError) {
    const payload: ApiErrorResponse = {
      success: false,
      error: {
        code: error.code,
        message: error.message,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
    };
    return NextResponse.json(payload, { status: error.status });
  }

  if (error instanceof ZodError) {
    const payload: ApiErrorResponse = {
      success: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: "Data yang dikirim tidak valid.",
        details: error.flatten().fieldErrors,
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  console.error("[API_ERROR]", error);

  const payload: ApiErrorResponse = {
    success: false,
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: "Terjadi kesalahan pada server.",
    },
  };
  return NextResponse.json(payload, { status: 500 });
}
