import type { Card } from '@game/cards.ts'
import type { Action } from '@game/round.ts'
import type { RuleConfig } from '@game/rules.ts'
import {
  TIMEOUT_GRACE_MS,
  type TableMessage,
  type TableReply,
  type TableView,
} from '@table/protocol.ts'
import { parseTableMessage, shouldAccept } from './accept.ts'
import { ApiError, type ApiErrorCode, type TableApi } from './api.ts'

const RETRY_MS = 2000
/** Hẹn giờ chạy trễ hơn bấy lâu nghĩa là máy vừa ngủ, trạng thái đang giữ có thể đã cũ. */
const SLEPT_MS = 3000

export interface TableSnapshot {
  /** Ván hiện tại, đã lật bài của mình. null khi chưa chơi ván nào. */
  readonly view: TableView | null
  /** Mốc hết giờ theo đồng hồ máy này. */
  readonly localDeadline: number
  readonly busy: boolean
  readonly error: ApiErrorCode | null
}

export interface TableClientOptions {
  readonly room: string
  readonly secret: string
  readonly selfId: string
  readonly api: TableApi
  readonly hostId: () => string | null
  /** Thứ tự của máy này khi báo hết giờ, để không phải ai cũng gọi cùng lúc. */
  readonly rank: () => number
  /** Giấy ủy quyền của người đã rời phòng. */
  readonly leaveKeyOf: (playerId: string) => string | undefined
  /** Trạng thái đang giữ có thể đã cũ, cần hỏi lại cả phòng. */
  readonly onStale: () => void
  /** Mình vừa bị đánh thay vì hết giờ. */
  readonly onTimedOut: () => void
  readonly onChange: (snapshot: TableSnapshot) => void
}

export interface StartOptions {
  readonly dealerId: string
  readonly players: readonly { readonly playerId: string; readonly bet: number }[]
  readonly rules: RuleConfig
}

function cardCount(view: TableView, playerId: string): number | null {
  if (view.dealer.playerId === playerId) return view.dealer.cards.length
  return view.players.find((p) => p.playerId === playerId)?.cards.length ?? null
}

function withOwnCards(view: TableView, playerId: string, cards: readonly Card[]): TableView {
  return {
    ...view,
    dealer: view.dealer.playerId === playerId ? { ...view.dealer, cards } : view.dealer,
    players: view.players.map((p) => (p.playerId === playerId ? { ...p, cards } : p)),
  }
}

/** Giữ ván đang chơi của một người và nói chuyện với trọng tài. */
export class TableClient {
  private readonly options: TableClientOptions
  private current: TableMessage | null = null
  /** Ván mới bị từ chối vì chưa biết người mở là chủ phòng; xét lại khi phòng đổi chủ. */
  private waiting: TableMessage | null = null
  private own: { roundNo: number; cards: readonly Card[] } | null = null
  private localDeadline = 0
  private busy = false
  private peeking = false
  private error: ApiErrorCode | null = null
  private closed = false
  private timeoutTimer: ReturnType<typeof setTimeout> | undefined
  private retryTimer: ReturnType<typeof setTimeout> | undefined

  constructor(options: TableClientOptions) {
    this.options = options
  }

  /** Bản mới nhất để gửi lại cho người vừa vào phòng. */
  get message(): TableMessage | null {
    return this.current
  }

  get snapshot(): TableSnapshot {
    const view = this.current?.view ?? null
    const own = view && this.own?.roundNo === view.roundNo ? this.own.cards : null
    return {
      view:
        view && own && own.length === cardCount(view, this.options.selfId)
          ? withOwnCards(view, this.options.selfId, own)
          : view,
      localDeadline: this.localDeadline,
      busy: this.busy,
      error: this.error,
    }
  }

  receive(raw: unknown, relayed: boolean): void {
    const message = parseTableMessage(raw, this.options.room)
    if (!message || this.closed) return
    const current = this.current?.view ?? null
    if (!shouldAccept(current, message.view, { relayed, hostId: this.options.hostId() })) {
      if (message.view.version === 1) this.waiting = message
      return
    }
    const timedOut =
      message.view.auto &&
      message.view.prevId === current?.id &&
      current?.turn === this.options.selfId
    this.current = message
    this.waiting = null
    this.error = null
    this.setDeadline(message.view)
    this.refreshOwn()
    this.emit()
    if (timedOut) this.options.onTimedOut()
  }

  /** Gọi khi người trong phòng thay đổi. */
  lobbyChanged(): void {
    if (this.waiting) this.receive(this.waiting, false)
  }

  /** Gọi khi có người rời: nếu đang tới lượt họ thì đánh thay ngay. */
  playerLeft(playerId: string): void {
    const view = this.current?.view
    if (view && view.turn === playerId) this.scheduleTimeout(view)
  }

  async start(options: StartOptions): Promise<void> {
    const { room, secret } = this.options
    await this.send(() =>
      this.options.api({
        op: 'bat-dau',
        room,
        secret,
        prev: this.current?.sealed ?? null,
        ...options,
      }),
    )
  }

  async act(action: Action): Promise<void> {
    const sealed = this.current?.sealed
    if (!sealed) return
    const { room, secret } = this.options
    await this.send(() => this.options.api({ op: 'hanh-dong', room, secret, sealed, action }))
  }

  /** Trả về mã lỗi, null nếu cả phòng đã nhận. */
  async addMoney(playerId: string, amount: number, adminKey: string): Promise<ApiErrorCode | null> {
    const sealed = this.current?.sealed
    if (!sealed) return 'van-chua-xong'
    const { room, secret, api } = this.options
    try {
      const reply = await api({ op: 'them-tien', room, secret, sealed, adminKey, playerId, amount })
      this.take(reply)
      // Ván mới vừa mở cùng lúc thì lần thêm này không được tính.
      const { view } = reply.table
      const lost = this.current?.view.roundNo !== view.roundNo
      return lost ? 'van-chua-xong' : null
    } catch (error) {
      if (!(error instanceof ApiError)) console.error(error)
      return error instanceof ApiError ? error.code : 'loi-may-chu'
    }
  }

  close(): void {
    this.closed = true
    clearTimeout(this.timeoutTimer)
    clearTimeout(this.retryTimer)
  }

  private async send(request: () => Promise<TableReply>): Promise<void> {
    if (this.busy || this.closed) return
    this.busy = true
    this.error = null
    this.emit()
    try {
      this.take(await request())
    } catch (error) {
      this.error = error instanceof ApiError ? error.code : 'loi-may-chu'
      if (!(error instanceof ApiError)) console.error(error)
    }
    this.busy = false
    this.refreshOwn()
    this.emit()
  }

  /** Nhận trả lời của trọng tài. Bài chỉ dùng nếu đúng là trạng thái cả phòng đang theo. */
  private take({ table, own }: TableReply): void {
    if (this.closed) return
    const { view } = table
    const { selfId } = this.options
    if (own) {
      const current = this.current?.view ?? null
      const accepted =
        current?.id === view.id ||
        shouldAccept(current, view, { relayed: false, hostId: this.options.hostId() })
      if (accepted) this.own = { roundNo: view.roundNo, cards: own }
    }
    this.receive(table, false)
    if (this.current?.view.id === view.id) this.setDeadline(view)
    if (this.own && cardCount(view, selfId) === null) this.own = null
  }

  /** Vừa chia bài, vừa tải lại trang hoặc bị đánh thay thì phải hỏi trọng tài bài của mình. */
  private refreshOwn(): void {
    // Đang chờ trả lời thì bài sẽ về cùng trả lời đó.
    if (this.busy || this.peeking || this.closed || !this.current) return
    const { view, sealed } = this.current
    const count = cardCount(view, this.options.selfId)
    const known = this.own?.roundNo === view.roundNo && this.own.cards.length === count
    if (count === null || known) return

    const { room, secret, api } = this.options
    this.peeking = true
    clearTimeout(this.retryTimer)
    api({ op: 'xem', room, secret, sealed }).then(
      (reply) => {
        this.peeking = false
        this.take(reply)
        this.refreshOwn()
        if (!this.closed) this.emit()
      },
      () => {
        this.peeking = false
        if (!this.closed) this.retryTimer = setTimeout(() => this.refreshOwn(), RETRY_MS)
      },
    )
  }

  private setDeadline(view: TableView): void {
    this.localDeadline = Date.now() + view.deadline - view.now
    this.scheduleTimeout(view)
  }

  private scheduleTimeout(view: TableView): void {
    clearTimeout(this.timeoutTimer)
    if (this.closed || view.phase === 'ket-thuc' || view.turn === null) return
    const rank = this.options.rank()
    const wait = this.options.leaveKeyOf(view.turn)
      ? 300 + rank * 400
      : Math.max(0, this.localDeadline - Date.now()) + TIMEOUT_GRACE_MS + 200 + rank * 1500
    this.waitTimeout(view.id, wait)
  }

  private waitTimeout(id: string, wait: number): void {
    const due = Date.now() + wait
    this.timeoutTimer = setTimeout(() => {
      if (Date.now() - due > SLEPT_MS) {
        this.options.onStale()
        this.waitTimeout(id, RETRY_MS)
      } else {
        void this.reportTimeout(id)
      }
    }, wait)
  }

  private async reportTimeout(id: string): Promise<void> {
    if (this.closed || !this.current || this.current.view.id !== id) return
    const { sealed, view } = this.current
    const { room, secret, api, leaveKeyOf } = this.options
    const leaveKey = (view.turn && leaveKeyOf(view.turn)) || null
    try {
      this.take(await api({ op: 'het-gio', room, secret, sealed, leaveKey }))
    } catch {
      if (!this.closed && this.current?.view.id === id) this.waitTimeout(id, RETRY_MS)
      return
    }
    if (!this.closed) this.emit()
  }

  private emit(): void {
    if (!this.closed) this.options.onChange(this.snapshot)
  }
}
