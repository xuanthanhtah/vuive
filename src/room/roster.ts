/** Trạng thái một người gửi đi. `seq` luôn tăng để biết bản nào mới hơn. */
export interface Envelope {
  readonly seq: number
  readonly data: unknown
}

interface Entry extends Envelope {
  readonly inPresence: boolean
  readonly heardAt: number
}

/** Nghe qua Broadcast thì tin trong bấy lâu, đủ để Presence (trễ tới ~3 giây) theo kịp. */
export const HEARD_TTL_MS = 8000

function isEnvelope(value: unknown): value is Envelope {
  return typeof value === 'object' && value !== null && Number.isSafeInteger((value as Envelope).seq)
}

/**
 * Gộp hai nguồn: Broadcast tới nhanh nhưng có thể mất, Presence chậm nhưng
 * chắc chắn biết ai còn kết nối.
 */
export class Roster {
  private entries = new Map<string, Entry>()
  private readonly leftAt = new Map<string, number>()

  heard(id: string, envelope: unknown, now: number): void {
    if (!isEnvelope(envelope) || this.isStale(id, envelope.seq)) return
    const inPresence = this.entries.get(id)?.inPresence ?? false
    this.entries.set(id, { seq: envelope.seq, data: envelope.data, inPresence, heardAt: now })
  }

  left(id: string, seq: unknown): void {
    if (!Number.isSafeInteger(seq) || this.isStale(id, seq as number)) return
    this.leftAt.set(id, seq as number)
    this.entries.delete(id)
  }

  synced(presence: ReadonlyMap<string, unknown>): void {
    const next = new Map<string, Entry>()
    for (const [id, entry] of this.entries) next.set(id, { ...entry, inPresence: presence.has(id) })
    for (const [id, envelope] of presence) {
      if (!isEnvelope(envelope) || this.isStale(id, envelope.seq)) continue
      const heardAt = next.get(id)?.heardAt ?? -Infinity
      next.set(id, { seq: envelope.seq, data: envelope.data, inPresence: true, heardAt })
    }
    this.entries = next
  }

  /** Những người đang có mặt, và thời điểm sớm nhất cần kiểm tra lại. */
  present(now: number): { members: Map<string, unknown>; recheckAt: number | null } {
    const members = new Map<string, unknown>()
    let recheckAt: number | null = null
    for (const [id, entry] of this.entries) {
      const expiresAt = entry.heardAt + HEARD_TTL_MS
      if (!entry.inPresence) {
        if (expiresAt <= now) {
          this.entries.delete(id)
          continue
        }
        recheckAt = Math.min(recheckAt ?? Infinity, expiresAt)
      }
      members.set(id, entry.data)
    }
    return { members, recheckAt }
  }

  private isStale(id: string, seq: number): boolean {
    return seq <= (this.leftAt.get(id) ?? -1) || seq < (this.entries.get(id)?.seq ?? -1)
  }
}
