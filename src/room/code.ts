import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'

/** Bỏ I, L, O, 0, 1 vì dễ đọc nhầm. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6

export function createRoomCode(): string {
  let code = ''
  const byte = new Uint8Array(1)
  // Bỏ các byte lẻ ở cuối dải để mọi ký tự có xác suất bằng nhau.
  const limit = 256 - (256 % ALPHABET.length)
  while (code.length < CODE_LENGTH) {
    crypto.getRandomValues(byte)
    if (byte[0]! < limit) code += ALPHABET[byte[0]! % ALPHABET.length]
  }
  return code
}

/** Lấy các ký tự hợp lệ từ chữ người dùng gõ hoặc dán. */
export function normalizeCode(text: string): string {
  return [...text.toUpperCase()]
    .filter((char) => ALPHABET.includes(char))
    .join('')
    .slice(0, CODE_LENGTH)
}

export function isRoomCode(text: string): boolean {
  return text.length === CODE_LENGTH && normalizeCode(text) === text
}

/** Khóa riêng của người chơi trong một phòng. Chỉ gửi cho trọng tài, không công bố cho phòng. */
export function createPlayerSecret(): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(16)))
}

/**
 * Mã công khai, phải khớp với `playerIdOf` phía server. Không dùng crypto.subtle vì
 * trình duyệt không cho dùng khi mở web qua http trong mạng nội bộ.
 */
export function playerIdFrom(secret: string): string {
  return playerIdFromLeaveKey(leaveKeyFrom(secret))
}

const hash = (text: string) => bytesToHex(sha256(utf8ToBytes(text)))

/** Công bố khi rời phòng để trọng tài đánh thay ngay. Không suy ngược được khóa riêng. */
export function leaveKeyFrom(secret: string): string {
  return hash(`roi:${secret}`)
}

export function playerIdFromLeaveKey(leaveKey: string): string {
  return hash(leaveKey).slice(0, 32)
}
