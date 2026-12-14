import { expect } from 'vitest'
import { createHandler } from '@table/handler.ts'
import { ApiError, type TableApi } from '../src/table/api.ts'
import { playerIdFromLeaveKey } from '../src/room/code.ts'
import type { ConnectRoom, TransportHandlers } from '../src/room/transport.ts'

export const ADMIN_KEY = 'khoa-cua-chu-game'

/** Phòng giả với trọng tài thật: mọi tin tới sau một nhịp, như mạng thật. */
export class FakeServer {
  readonly members = new Map<string, unknown>()
  readonly clients = new Map<string, TransportHandlers>()
  /** Mọi thứ đã đi qua kênh chung, để kiểm tra lộ bài. */
  readonly wire: string[] = []
  /** Số yêu cầu trọng tài chưa trả lời. Mã hóa chạy thật nên thời gian không cố định. */
  pending = 0
  private readonly handler

  constructor(readonly room: string) {
    this.handler = createHandler({
      secret: 'k'.repeat(32),
      adminKey: ADMIN_KEY,
      publish: async (_room, message) => this.toAll((c, m) => c.onTable(m, false), message),
    })
  }

  connect: ConnectRoom = (_code, id, handlers) => {
    this.online(id, handlers)
    return {
      track: (payload) => {
        this.members.set(id, structuredClone(payload))
        this.wire.push(JSON.stringify(payload))
        this.sync()
      },
      relayTable: (message) => this.toAll((c, m) => c.onTable(m, true), message),
      say: (index) => {
        for (const [other, c] of this.clients) if (other !== id) c.onSpeech({ id, index })
      },
      hello: () => this.hello(id),
      refresh: () => {
        this.online(id, handlers)
      },
      close: (leaveKey) => {
        this.drop(id)
        if (!leaveKey) return
        expect(playerIdFromLeaveKey(leaveKey)).toBe(id)
        setTimeout(() => this.clients.forEach((c) => c.onLeft(id, leaveKey)))
      },
    }
  }

  private online(id: string, handlers: TransportHandlers) {
    setTimeout(() => {
      this.clients.set(id, handlers)
      handlers.onConnected(true)
      this.sync()
      this.hello(id)
    })
  }

  private hello(id: string) {
    for (const [other, c] of this.clients) if (other !== id) setTimeout(() => c.onHello())
  }

  api: TableApi = async (request) => {
    this.pending++
    const { response, body } = await this.ask(JSON.stringify(request)).finally(() => this.pending--)
    if (!response.ok) throw new ApiError(body.error)
    return body
  }

  private async ask(body: string) {
    const response = await this.handler(new Request('http://x', { method: 'POST', body }))
    return { response, body: await response.json() }
  }

  drop(id: string) {
    this.clients.delete(id)
    this.members.delete(id)
    this.sync()
  }

  private toAll(deliver: (c: TransportHandlers, message: unknown) => void, message: object) {
    this.wire.push(JSON.stringify(message))
    setTimeout(() => this.clients.forEach((c) => deliver(c, structuredClone(message))))
  }

  private sync() {
    setTimeout(() => this.clients.forEach((c) => c.onMembers(new Map(this.members))))
  }
}

export function memoryStore() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}
