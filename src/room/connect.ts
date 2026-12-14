import { tableApi, type TableApi } from '../table/api.ts'
import { supabaseTransport, type ConnectRoom } from './transport.ts'

export interface Backend {
  readonly connect: ConnectRoom
  readonly table: TableApi
}

function createBackend(): Backend | null {
  const url = import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, '')
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return null
  // Khi phát triển, trọng tài chạy ngay trong Vite (xem vite.config.ts).
  const path = '/functions/v1/van-bai'
  return {
    connect: supabaseTransport(url, key),
    table: tableApi(import.meta.env.DEV ? path : `${url}${path}`, key),
  }
}

/** null khi thiếu cấu hình Supabase. */
export const backend = createBackend()
