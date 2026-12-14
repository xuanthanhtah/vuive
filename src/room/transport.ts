import { RealtimeClient, type RealtimeChannel } from '@supabase/realtime-js'
import { playerIdFromLeaveKey } from './code.ts'
import { Roster, type Envelope } from './roster.ts'

export interface TransportHandlers {
  /** Toàn bộ người đang có mặt, khóa là mã người chơi. */
  onMembers(members: ReadonlyMap<string, unknown>): void
  onConnected(connected: boolean): void
  /** Tin về ván bài, chưa kiểm tra. `relayed` là do người chơi gửi lại, không phải từ trọng tài. */
  onTable(message: unknown, relayed: boolean): void
  /** Câu nói nhanh, chưa kiểm tra. */
  onSpeech(message: unknown): void
  /** Người này đã bấm rời phòng, kèm giấy ủy quyền đã kiểm tra. */
  onLeft(id: string, leaveKey: string): void
  /** Có người mới vào hoặc vừa nối lại, cần được gửi lại ván đang chơi. */
  onHello(): void
}

export interface RoomTransport {
  /** Công bố trạng thái của mình cho cả phòng. */
  track(payload: object): void
  /** Gửi lại ván đang chơi cho người vừa vào. */
  relayTable(message: object): void
  say(index: number): void
  /** Nhờ mọi người gửi lại trạng thái phòng và ván đang chơi. */
  hello(): void
  /** Bỏ kết nối cũ (có thể đã chết mà chưa biết) và nối mới. */
  refresh(): void
  /** Có `leaveKey` là rời hẳn; không có thì chỉ ngắt, ví dụ khi tải lại trang. */
  close(leaveKey?: string): void
}

export type ConnectRoom = (
  code: string,
  selfId: string,
  handlers: TransportHandlers,
) => RoomTransport

/**
 * Supabase đóng hẳn kênh của máy gửi quá khoảng 5 lệnh Presence liên tiếp,
 * nên chỉ cập nhật Presence thưa thớt. Trạng thái tức thời đã có Broadcast lo.
 */
const PRESENCE_GAP_MS = 10_000
const REOPEN_MIN_MS = 1000
const REOPEN_MAX_MS = 15_000

/**
 * Trạng thái đi qua Broadcast (~0,1 giây). Presence trên Supabase có thể trễ ~3 giây,
 * nên chỉ dùng để biết ai còn kết nối và bù khi Broadcast bị mất.
 */
export function supabaseTransport(url: string, key: string): ConnectRoom {
  return (code, selfId, handlers) => {
    const endpoint = new URL('realtime/v1', url.endsWith('/') ? url : `${url}/`)
    endpoint.protocol = endpoint.protocol.replace('http', 'ws')
    let client: RealtimeClient
    let channel: RealtimeChannel
    /** Tăng mỗi lần mở lại kênh, để bỏ qua tin báo của kênh cũ. */
    let generation = 0
    const roster = new Roster()
    let own: Envelope | null = null
    let seq = 0
    let connected = false
    let closed = false
    let recheck: ReturnType<typeof setTimeout> | undefined
    let presenceTimer: ReturnType<typeof setTimeout> | undefined
    let presenceAt = -Infinity
    let reopenTimer: ReturnType<typeof setTimeout> | undefined
    let reopenDelay = REOPEN_MIN_MS

    // Theo đồng hồ để vẫn tăng sau khi tải lại trang.
    const nextSeq = () => (seq = Math.max(seq + 1, Date.now()))
    const report = (sending: Promise<string>) =>
      sending
        .then((result) => {
          if (result !== 'ok' && !closed) console.error('Không gửi được trạng thái:', result)
        })
        .catch((error: unknown) => console.error('Không gửi được trạng thái:', error))
    const broadcast = (event: string, payload: object) =>
      channel.send({ type: 'broadcast', event, payload })
    const sendOwn = () => {
      if (own && connected) void report(broadcast('trang-thai', { id: selfId, ...own }))
    }
    const trackPresence = () => {
      clearTimeout(presenceTimer)
      if (!own || !connected || closed) return
      const wait = presenceAt + PRESENCE_GAP_MS - Date.now()
      if (wait > 0) {
        presenceTimer = setTimeout(trackPresence, wait)
        return
      }
      presenceAt = Date.now()
      void report(channel.track({ ...own }))
    }
    const emit = () => {
      if (closed) return
      clearTimeout(recheck)
      const { members, recheckAt } = roster.present(Date.now())
      if (recheckAt !== null) recheck = setTimeout(emit, recheckAt - Date.now())
      handlers.onMembers(members)
    }

    const open = () => {
      const mine = ++generation
      client = new RealtimeClient(endpoint.href, { params: { apikey: key } })
      const current = client.channel(`phong:${code}`, { config: { presence: { key: selfId } } })
      channel = current
      current
        .on('presence', { event: 'sync' }, () => {
          const presence = new Map<string, unknown>()
          for (const [id, metas] of Object.entries(current.presenceState())) {
            presence.set(id, metas.at(-1))
          }
          roster.synced(presence)
          emit()
        })
        .on('broadcast', { event: 'trang-thai' }, ({ payload }) => {
          if (typeof payload?.id !== 'string') return
          roster.heard(payload.id, payload, Date.now())
          emit()
        })
        .on('broadcast', { event: 'roi' }, ({ payload }) => {
          const { id, seq: at, leaveKey } = payload ?? {}
          // Phải có giấy ủy quyền khớp mã, nếu không ai cũng đuổi được người khác.
          if (typeof leaveKey !== 'string' || playerIdFromLeaveKey(leaveKey) !== id) return
          roster.left(id, at)
          if (!closed) handlers.onLeft(id, leaveKey)
          emit()
        })
        // Người mới chào thì mọi người gửi lại trạng thái của mình.
        .on('broadcast', { event: 'chao' }, () => {
          sendOwn()
          if (!closed) handlers.onHello()
        })
        .on('broadcast', { event: 'van' }, ({ payload }) => {
          if (!closed) handlers.onTable(payload, false)
        })
        .on('broadcast', { event: 'van-cu' }, ({ payload }) => {
          if (!closed) handlers.onTable(payload, true)
        })
        .on('broadcast', { event: 'noi' }, ({ payload }) => {
          if (!closed) handlers.onSpeech(payload)
        })
        .subscribe((status, error) => {
          if (closed || generation !== mine) return
          if (error) console.error('Kênh phòng gặp lỗi:', error)
          connected = status === 'SUBSCRIBED'
          if (connected) {
            reopenDelay = REOPEN_MIN_MS
            presenceAt = -Infinity
            void report(broadcast('chao', {}))
          }
          // Lỗi mạng thì thư viện tự nối lại, nhưng kênh bị server đóng thì không.
          if (status === 'CLOSED') {
            clearTimeout(reopenTimer)
            reopenTimer = setTimeout(reopen, reopenDelay)
            reopenDelay = Math.min(reopenDelay * 2, REOPEN_MAX_MS)
          }
          handlers.onConnected(connected)
        })
    }
    const reopen = () => {
      if (closed) return
      clearTimeout(reopenTimer)
      generation++
      // Không chờ server xác nhận: kết nối cũ có thể đã chết và sẽ không bao giờ trả lời.
      void client.disconnect()
      if (connected) {
        connected = false
        handlers.onConnected(false)
      }
      open()
    }
    open()

    return {
      track(payload) {
        if (closed) return
        own = { seq: nextSeq(), data: payload }
        sendOwn()
        trackPresence()
      },
      relayTable(message) {
        if (connected && !closed) void report(broadcast('van-cu', message))
      },
      say(index) {
        if (connected && !closed) void report(broadcast('noi', { id: selfId, index }))
      },
      hello() {
        if (connected && !closed) void report(broadcast('chao', {}))
      },
      refresh: reopen,
      close(leaveKey) {
        if (closed) return
        closed = true
        clearTimeout(recheck)
        clearTimeout(presenceTimer)
        clearTimeout(reopenTimer)
        if (connected && leaveKey) void broadcast('roi', { id: selfId, seq: nextSeq(), leaveKey })
        void client.removeAllChannels().finally(() => client.disconnect())
      },
    }
  }
}
