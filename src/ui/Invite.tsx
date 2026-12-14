import { QRCodeSVG } from 'qrcode.react'
import { useRef, useState } from 'react'

export function Invite({ code }: { code: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [message, setMessage] = useState('')
  const link = `${window.location.origin}${window.location.pathname}?phong=${code}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setMessage('Đã sao chép link.')
    } catch {
      setMessage('Máy không cho sao chép. Giữ vào link ở trên để chép tay.')
    }
  }
  const share = async () => {
    try {
      await navigator.share({ title: 'Xì Dách Tết', text: `Vào phòng ${code} chơi xì dách`, url: link })
    } catch (error) {
      // Người dùng tự đóng bảng chia sẻ thì không phải lỗi.
      if ((error as Error).name !== 'AbortError') await copy()
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMessage('')
          dialog.current?.showModal()
        }}
        className="btn btn-mai px-3"
      >
        Rủ thêm
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="moi"
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl bg-giay p-0 text-muc backdrop:bg-muc/70"
      >
        <div className="flex flex-col items-center gap-4 p-5 text-center">
          <h2 id="moi" className="font-semibold">
            Quét mã để vào phòng
          </h2>
          <QRCodeSVG value={link} size={184} bgColor="#fbf1dc" fgColor="#3a0f0a" title={`Mã QR vào phòng ${code}`} />
          <p className="font-display text-3xl tracking-wider text-son">{code}</p>
          <p className="max-w-full text-sm break-all select-all">{link}</p>
          <div className="flex w-full gap-2">
            <button type="button" onClick={copy} className="btn btn-son flex-1">
              Sao chép link
            </button>
            {'share' in navigator && (
              <button type="button" onClick={share} className="btn btn-vien flex-1">
                Chia sẻ
              </button>
            )}
          </div>
          <p role="status" className="min-h-5 text-sm">
            {message}
          </p>
          <button type="button" onClick={() => dialog.current?.close()} className="btn btn-vien w-full">
            Đóng
          </button>
        </div>
      </dialog>
    </>
  )
}
