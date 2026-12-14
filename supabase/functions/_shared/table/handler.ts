import { createDeck, shuffle, type RandomInt } from '../game/cards.ts'
import { applyAction, autoPlay, GameError, startRound, type Action } from '../game/round.ts'
import { MAX_SEATS, parseRules } from '../game/rules.ts'
import {
  TIMEOUT_GRACE_MS,
  type TableErrorCode,
  type TableMessage,
  type TableReply,
} from './protocol.ts'
import { addScores, ownCards, publicView, type TableState } from './table.ts'
import { playerIdOf, playerIdOfLeaveKey, secureRandomInt, Vault } from './vault.ts'

export interface HandlerOptions {
  /** Khóa niêm phong ván. Đổi khóa thì mọi ván đang chơi không mở được nữa. */
  readonly secret: string
  /** Gửi tin cho cả phòng. Phải ném lỗi nếu gửi không được. */
  readonly publish: (room: string, message: TableMessage, request: Request) => Promise<void>
  readonly now?: () => number
  readonly randomInt?: RandomInt
}

const MAX_BODY = 64 * 1024
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'apikey, authorization, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-max-age': '86400',
}

class TableError extends Error {
  readonly code: TableErrorCode
  readonly status: number

  constructor(code: TableErrorCode, status = 400) {
    super(code)
    this.code = code
    this.status = status
  }
}

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function text(value: unknown, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value)) throw new TableError('yeu-cau-khong-hop-le')
  return value
}

const PLAYER_ID = /^[0-9a-f]{32}$/
const SEALED = /^[\w-]{40,60000}$/

function parseAction(raw: unknown): Action {
  if (isRecord(raw)) {
    if (raw.type === 'rut' || raw.type === 'dan' || raw.type === 'xet-het') return { type: raw.type }
    if (raw.type === 'xet') return { type: 'xet', targetId: text(raw.targetId, PLAYER_ID) }
  }
  throw new TableError('yeu-cau-khong-hop-le')
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text()
  if (raw.length > MAX_BODY) throw new TableError('yeu-cau-khong-hop-le', 413)
  try {
    const body: unknown = JSON.parse(raw)
    if (isRecord(body)) return body
  } catch {
    // Rơi xuống lỗi chung bên dưới.
  }
  throw new TableError('yeu-cau-khong-hop-le')
}

/** Trọng tài không giữ gì giữa các lần gọi: trạng thái đi kèm từng yêu cầu dưới dạng niêm phong. */
export function createHandler({
  secret,
  publish,
  now = Date.now,
  randomInt = secureRandomInt,
}: HandlerOptions): (request: Request) => Promise<Response> {
  const vault = new Vault(secret)

  async function open(sealed: unknown, room: string): Promise<TableState> {
    const state = await vault.open(text(sealed, SEALED), room)
    if (state === null) throw new TableError('khong-doc-duoc-van', 409)
    return state as TableState
  }

  async function commit(
    state: TableState,
    playerId: string,
    request: Request,
  ): Promise<TableReply> {
    const table = { view: publicView(state, now()), sealed: await vault.seal(state, state.room) }
    // Phải báo cả phòng xong mới trả bài cho người rút. Nếu không, có thể xem trộm lá
    // vừa rút rồi gửi lại trạng thái cũ để chọn nước khác.
    try {
      await publish(state.room, table, request)
    } catch (error) {
      console.error('Không gửi được tin cho phòng:', error)
      throw new TableError('khong-gui-duoc', 502)
    }
    return { table, own: ownCards(state, playerId) }
  }

  async function start(
    body: Record<string, unknown>,
    room: string,
    playerId: string,
  ): Promise<TableState> {
    const prev = body.prev === null ? null : await open(body.prev, room)
    if (prev && prev.round.phase !== 'ket-thuc') throw new TableError('van-chua-xong', 409)
    if (!Array.isArray(body.players) || body.players.length >= MAX_SEATS) {
      throw new TableError('so-nguoi-khong-hop-le')
    }
    const dealerId = text(body.dealerId, PLAYER_ID)
    const players = body.players.map((p: unknown) => {
      if (!isRecord(p)) throw new TableError('yeu-cau-khong-hop-le')
      return { playerId: text(p.playerId, PLAYER_ID), bet: typeof p.bet === 'number' ? p.bet : 0 }
    })
    if (playerId !== dealerId && !players.some((p) => p.playerId === playerId)) {
      throw new TableError('khong-co-trong-van', 403)
    }
    const round = startRound({
      dealerId,
      players,
      deck: shuffle(createDeck(), randomInt),
      rules: parseRules(body.rules),
    })
    const roundNo = (prev?.roundNo ?? 0) + 1
    return {
      room,
      roundNo,
      id: await vault.stateId(room, roundNo, crypto.randomUUID()),
      prevId: prev?.id ?? null,
      auto: false,
      startedBy: playerId,
      deadline: now() + round.rules.turnSeconds * 1000,
      scores: addScores(prev?.scores ?? {}, round),
      round,
    }
  }

  async function step(
    state: TableState,
    actor: { playerId: string; action: Action } | 'het-gio',
  ): Promise<TableState> {
    const auto = actor === 'het-gio'
    const round = auto
      ? autoPlay(state.round)
      : applyAction(state.round, actor.playerId, actor.action)
    return {
      ...state,
      id: await vault.stateId(state.id, auto ? actor : actor.action),
      prevId: state.id,
      auto,
      deadline: now() + round.rules.turnSeconds * 1000,
      scores: addScores(state.scores, round),
      round: auto ? { ...round, version: state.round.version + 1 } : round,
    }
  }

  async function handle(request: Request): Promise<TableReply> {
    const body = await readBody(request)
    const room = text(body.room, /^[A-Z2-9]{6}$/)
    const playerId = await playerIdOf(text(body.secret, /^[0-9a-f]{32,64}$/))

    if (body.op === 'bat-dau') return commit(await start(body, room, playerId), playerId, request)

    const state = await open(body.sealed, room)
    const own = ownCards(state, playerId)

    // Người đứng xem cũng được báo hết giờ, để ván không kẹt khi mọi người trong ván đã rời.
    if (body.op === 'het-gio') {
      const { turn } = state.round
      const turnLeft =
        typeof body.leaveKey === 'string' && (await playerIdOfLeaveKey(body.leaveKey)) === turn
      if (!turnLeft && now() < state.deadline + TIMEOUT_GRACE_MS) {
        throw new TableError('chua-het-gio', 409)
      }
      return commit(await step(state, 'het-gio'), playerId, request)
    }

    if (own === null) throw new TableError('khong-co-trong-van', 403)
    switch (body.op) {
      case 'xem':
        return { table: { view: publicView(state, now()), sealed: body.sealed as string }, own }
      case 'hanh-dong': {
        const action = parseAction(body.action)
        return commit(await step(state, { playerId, action }), playerId, request)
      }
      default:
        throw new TableError('yeu-cau-khong-hop-le')
    }
  }

  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    if (request.method !== 'POST') return reply({ error: 'yeu-cau-khong-hop-le' }, 405)
    try {
      return reply(await handle(request))
    } catch (error) {
      if (error instanceof TableError) return reply({ error: error.code }, error.status)
      if (error instanceof GameError) return reply({ error: error.code }, 409)
      console.error(error)
      return reply({ error: 'loi-may-chu' }, 500)
    }
  }
}

/** Gửi qua REST của Supabase Realtime, dùng chính khóa công khai mà trình duyệt gửi kèm. */
export function realtimePublisher(supabaseUrl: string): HandlerOptions['publish'] {
  return async (room, message, request) => {
    const response = await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        apikey: request.headers.get('apikey') ?? '',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        messages: [{ topic: `phong:${room}`, event: 'van', payload: message, private: false }],
      }),
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) throw new Error(`Realtime trả về ${response.status}: ${await response.text()}`)
  }
}
