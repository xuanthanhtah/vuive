import type { TableErrorCode, TableReply, TableRequest } from '@table/protocol.ts'

export type ApiErrorCode = TableErrorCode | 'khong-noi-duoc'

export class ApiError extends Error {
  readonly code: ApiErrorCode

  constructor(code: ApiErrorCode) {
    super(code)
    this.code = code
  }
}

export type TableApi = (request: TableRequest) => Promise<TableReply>

export function tableApi(url: string, key: string): TableApi {
  return async (request) => {
    let response: Response
    let body: TableReply | { error?: TableErrorCode }
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { apikey: key, 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(10_000),
      })
      body = await response.json()
    } catch {
      throw new ApiError('khong-noi-duoc')
    }
    if (response.ok && 'table' in body) return body
    // Lỗi từ cổng Supabase không có mã của trọng tài, ví dụ khi chưa deploy function.
    throw new ApiError(('error' in body && body.error) || 'khong-noi-duoc')
  }
}
