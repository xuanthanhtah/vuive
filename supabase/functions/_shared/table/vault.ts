import type { RandomInt } from '../game/cards.ts'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

const toHex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')

const sha256 = async (text: string) =>
  toHex(await crypto.subtle.digest('SHA-256', encoder.encode(text)))

/**
 * Mã người chơi là băm hai lần của khóa riêng: khóa riêng → giấy ủy quyền → mã.
 * Ai cũng thấy mã, nhưng chỉ người giữ khóa mới hành động được, nên không cần tài khoản hay database.
 * Khi rời phòng, người chơi công bố giấy ủy quyền: đủ để chứng minh họ đã rời, nhưng không
 * suy ngược được khóa riêng nên không ai xem bài hay chọn nước thay họ.
 */
export async function playerIdOf(secret: string): Promise<string> {
  return playerIdOfLeaveKey(await sha256(`roi:${secret}`))
}

export async function playerIdOfLeaveKey(leaveKey: string): Promise<string> {
  return (await sha256(leaveKey)).slice(0, 32)
}

/** So qua băm để thời gian so không để lộ khóa đúng được mấy ký tự. */
export async function sameSecret(a: string, b: string): Promise<boolean> {
  return (await sha256(a)) === (await sha256(b))
}

/** Nguồn ngẫu nhiên an toàn để xáo bài, không lệch về số nào. */
export const secureRandomInt: RandomInt = (maxExclusive) => {
  const limit = 2 ** 32 - (2 ** 32 % maxExclusive)
  const buffer = new Uint32Array(1)
  do crypto.getRandomValues(buffer)
  while (buffer[0]! >= limit)
  return buffer[0]! % maxExclusive
}

/** Niêm phong trạng thái ván bằng AES-GCM. Sửa một byte hay đem sang phòng khác đều không mở được. */
export class Vault {
  private readonly aes: Promise<CryptoKey>
  private readonly mac: Promise<CryptoKey>

  constructor(secret: string) {
    const derive = (label: string) =>
      crypto.subtle.digest('SHA-256', encoder.encode(`xidanh:${label}:${secret}`))
    this.aes = derive('niem-phong').then((raw) =>
      crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']),
    )
    this.mac = derive('ma-trang-thai').then((raw) =>
      crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
    )
  }

  async seal(value: unknown, room: string): Promise<string> {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const body = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(room) },
      await this.aes,
      encoder.encode(JSON.stringify(value)),
    )
    const out = new Uint8Array(iv.length + body.byteLength)
    out.set(iv)
    out.set(new Uint8Array(body), iv.length)
    return toBase64Url(out)
  }

  /** null nếu bản niêm phong bị sửa, sai phòng hoặc do khóa khác tạo ra. */
  async open(sealed: string, room: string): Promise<unknown> {
    try {
      const bytes = fromBase64Url(sealed)
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: encoder.encode(room) },
        await this.aes,
        bytes.slice(12),
      )
      return JSON.parse(decoder.decode(plain))
    } catch {
      return null
    }
  }

  /** Cùng trạng thái trước và cùng hành động thì ra cùng mã, nên gửi trùng không tạo nhánh mới. */
  async stateId(...parts: readonly unknown[]): Promise<string> {
    const mac = await crypto.subtle.sign(
      'HMAC',
      await this.mac,
      encoder.encode(JSON.stringify(parts)),
    )
    return toHex(mac).slice(0, 24)
  }
}
