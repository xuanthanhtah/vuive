import type { Card } from '@game/cards.ts'
import { evaluateHand } from '@game/hand.ts'
import type { RuleConfig } from '@game/rules.ts'
import type { ApiErrorCode } from '../table/api.ts'

/** null khi còn lá úp. */
export function handText(cards: readonly (Card | null)[], rules: RuleConfig): string | null {
  const open = cards.filter((c) => c !== null)
  if (open.length < cards.length) return null
  const { kind, total } = evaluateHand(open, rules)
  switch (kind) {
    case 'xi-bang':
      return 'Xì bàng'
    case 'xi-dach':
      return 'Xì dách'
    case 'ngu-linh':
      return 'Ngũ linh'
    case 'quac':
      return `Quắc ${total}`
    case 'thuong':
      return `${total} điểm`
  }
}

export function signed(points: number): string {
  return points > 0 ? `+${points}` : points < 0 ? `−${-points}` : '0'
}

const ERRORS: Partial<Record<ApiErrorCode, string>> = {
  'khong-noi-duoc': 'Không gọi được trọng tài. Kiểm tra mạng rồi thử lại.',
  'khong-gui-duoc': 'Chưa báo được cho cả phòng. Thử lại.',
  'khong-doc-duoc-van': 'Không đọc được ván này. Tạo phòng mới để chơi tiếp.',
  'chua-toi-luot': 'Chưa tới lượt bạn.',
  'chua-du-tuoi': 'Chưa đủ tuổi, phải rút thêm.',
  'khong-the-rut': 'Không rút thêm được nữa.',
  'khong-the-xet': 'Nhà này đã xét rồi.',
  'van-da-ket-thuc': 'Ván đã xong.',
  'van-chua-xong': 'Ván trước chưa xong.',
}

export function errorText(code: ApiErrorCode): string {
  return ERRORS[code] ?? 'Trọng tài gặp lỗi. Thử lại.'
}
