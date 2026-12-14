import type { Card } from '@game/cards.ts'
import type { TableView } from '@table/protocol.ts'
import { useState } from 'react'

export interface HandControl {
  /** null khi mình không có trong ván. Lá null là lá trọng tài chưa trả về. */
  readonly cards: readonly (Card | null)[] | null
  /** Chỉ có khi đã biết hết bài mình. */
  readonly known: readonly Card[] | null
  readonly allOpen: boolean
  isOpen(index: number): boolean
  open(index: number): void
  openAll(): void
}

function ownCards(view: TableView | null, id: string) {
  if (!view) return null
  if (view.dealer.playerId === id) return view.dealer.cards
  return view.players.find((p) => p.playerId === id)?.cards ?? null
}

/** Theo dõi lá nào của mình đã nặn. Tải lại trang giữa ván thì coi như đã mở hết. */
export function useOwnHand(view: TableView | null, selfId: string, squeeze: boolean): HandControl {
  const cards = ownCards(view, selfId)
  const roundNo = view?.roundNo ?? 0
  const [opened, setOpened] = useState<{ roundNo: number; indexes: readonly number[] } | null>(null)
  if (view && !opened) {
    // Ván đầu tiên trang này thấy mà đã đi được vài bước, tức là vừa tải lại trang.
    const indexes = view.version > 1 ? (cards ?? []).map((_, i) => i) : []
    setOpened({ roundNo, indexes })
  }

  const settled =
    view !== null &&
    (view.phase === 'ket-thuc' ||
      view.players.some((p) => p.playerId === selfId && p.status === 'da-xet'))
  const indexes = opened?.roundNo === roundNo ? opened.indexes : []
  const isOpen = (index: number) => !squeeze || settled || indexes.includes(index)
  const openMany = (more: readonly number[]) =>
    setOpened((before) => ({
      roundNo,
      indexes: [...new Set([...(before?.roundNo === roundNo ? before.indexes : []), ...more])],
    }))

  const open = cards?.filter((c) => c !== null) ?? []
  return {
    cards,
    known: cards && open.length === cards.length ? open : null,
    allOpen: cards?.every((_, i) => isOpen(i)) ?? true,
    isOpen,
    open: (index) => openMany([index]),
    openAll: () => openMany((cards ?? []).map((_, i) => i)),
  }
}
