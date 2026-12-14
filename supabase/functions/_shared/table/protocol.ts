import type { Card } from '../game/cards.ts'
import type { Action, GameErrorCode, PlayerResult } from '../game/round.ts'
import type { RuleConfig } from '../game/rules.ts'

/** Hết giờ thêm bấy lâu mới đánh thay, để lượt bấm vào giây cuối kịp tới nơi. */
export const TIMEOUT_GRACE_MS = 2000

export interface SeatView {
  readonly playerId: string
  readonly bet: number
  /** null là lá úp. */
  readonly cards: readonly (Card | null)[]
  readonly status: 'cho' | 'dan' | 'da-xet'
  readonly result: PlayerResult | null
}

/** Phần của ván mà cả phòng được xem. */
export interface TableView {
  readonly room: string
  readonly roundNo: number
  readonly version: number
  readonly id: string
  /** Mã của trạng thái liền trước, để phát hiện nhánh bị tráo. */
  readonly prevId: string | null
  /** Bước này do hết giờ, không phải người chơi bấm. */
  readonly auto: boolean
  readonly startedBy: string
  readonly phase: 'nha-con' | 'nha-cai' | 'ket-thuc'
  readonly turn: string | null
  readonly rules: RuleConfig
  readonly dealer: { readonly playerId: string; readonly cards: readonly (Card | null)[] }
  readonly players: readonly SeatView[]
  /** Tiền ảo của từng người đã chơi. Ai chưa có tên thì còn nguyên số ban đầu. */
  readonly money: Readonly<Record<string, number>>
  /** Chủ game vừa thêm tiền cho ai ở bước này. */
  readonly gift: { readonly playerId: string; readonly amount: number } | null
  /** Hai mốc này đều theo đồng hồ server. */
  readonly deadline: number
  readonly now: number
}

/** Tin gửi cho cả phòng. `sealed` là trạng thái đầy đủ, chỉ server mở được. */
export interface TableMessage {
  readonly view: TableView
  readonly sealed: string
}

export interface TableReply {
  readonly table: TableMessage
  /** Bài của người gọi, null nếu không có trong ván. */
  readonly own: readonly Card[] | null
}

export type TableRequest =
  | {
      readonly op: 'bat-dau'
      readonly room: string
      readonly secret: string
      /** Ván trước, để giữ tiền của mọi người. */
      readonly prev: string | null
      readonly dealerId: string
      readonly players: readonly { readonly playerId: string; readonly bet: number }[]
      readonly rules: RuleConfig
    }
  | {
      readonly op: 'hanh-dong'
      readonly room: string
      readonly secret: string
      readonly sealed: string
      readonly action: Action
    }
  | {
      readonly op: 'het-gio'
      readonly room: string
      readonly secret: string
      readonly sealed: string
      /** Giấy ủy quyền của người đang tới lượt, nếu họ đã rời phòng: đánh thay ngay, khỏi chờ hết giờ. */
      readonly leaveKey: string | null
    }
  | {
      /** Chỉ chủ game có `adminKey` mới thêm được tiền, và chỉ giữa hai ván. */
      readonly op: 'them-tien'
      readonly room: string
      readonly secret: string
      readonly sealed: string
      readonly adminKey: string
      readonly playerId: string
      readonly amount: number
    }
  | {
      readonly op: 'xem'
      readonly room: string
      readonly secret: string
      readonly sealed: string
    }

export type TableErrorCode =
  | GameErrorCode
  | 'yeu-cau-khong-hop-le'
  | 'khong-doc-duoc-van'
  | 'khong-co-trong-van'
  | 'van-chua-xong'
  | 'chua-het-gio'
  | 'khong-gui-duoc'
  | 'khong-du-tien'
  | 'sai-khoa-chu-game'
  | 'chua-bat-them-tien'
  | 'loi-may-chu'
