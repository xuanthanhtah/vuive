import { describe, expect, it } from 'vitest'
import { HEARD_TTL_MS, Roster } from '../src/room/roster.ts'

const presence = (entries: Record<string, [seq: number, data: unknown]>) =>
  new Map(Object.entries(entries).map(([id, [seq, data]]) => [id, { seq, data }]))
const shown = (roster: Roster, now = 0) => Object.fromEntries(roster.present(now).members)

describe('gộp Broadcast và Presence', () => {
  it('Presence tới trễ không ghi đè trạng thái mới hơn', () => {
    const roster = new Roster()
    roster.synced(presence({ a: [1, 'cũ'] }))
    roster.heard('a', { seq: 2, data: 'mới' }, 0)
    roster.synced(presence({ a: [1, 'cũ'] }))
    expect(shown(roster)).toEqual({ a: 'mới' })
  })

  it('Presence bù được khi Broadcast bị mất', () => {
    const roster = new Roster()
    roster.heard('a', { seq: 1, data: 'cũ' }, 0)
    roster.synced(presence({ a: [2, 'mới'] }))
    expect(shown(roster)).toEqual({ a: 'mới' })
  })

  it('người mới nghe qua Broadcast được giữ tạm tới khi Presence theo kịp', () => {
    const roster = new Roster()
    roster.heard('a', { seq: 1, data: 'a' }, 0)
    roster.synced(new Map())
    expect(roster.present(0).recheckAt).toBe(HEARD_TTL_MS)
    expect(shown(roster, HEARD_TTL_MS - 1)).toEqual({ a: 'a' })
    expect(shown(roster, HEARD_TTL_MS)).toEqual({})
  })

  it('người đã rời không hiện lại vì Presence cũ, nhưng vào lại được', () => {
    const roster = new Roster()
    roster.synced(presence({ a: [1, 'a'] }))
    roster.left('a', 2)
    roster.synced(presence({ a: [1, 'a'] }))
    expect(shown(roster)).toEqual({})
    roster.heard('a', { seq: 3, data: 'quay lại' }, 0)
    expect(shown(roster)).toEqual({ a: 'quay lại' })
  })

  it('rớt mạng không báo trước thì biến mất khi Presence báo', () => {
    const roster = new Roster()
    roster.heard('a', { seq: 1, data: 'a' }, 0)
    roster.synced(presence({ a: [1, 'a'] }))
    expect(shown(roster, HEARD_TTL_MS * 2)).toEqual({ a: 'a' })
    roster.synced(new Map())
    expect(shown(roster, HEARD_TTL_MS * 2)).toEqual({})
  })

  it('bỏ qua dữ liệu sai dạng', () => {
    const roster = new Roster()
    roster.heard('a', { data: 'a' }, 0)
    roster.left('a', 'x')
    roster.synced(new Map([['b', null]]))
    expect(shown(roster)).toEqual({})
  })
})
