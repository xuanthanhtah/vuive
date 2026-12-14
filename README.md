# Xì Dách Tết

Web chơi xì dách miền Nam theo phòng, đồng bộ qua Supabase Realtime. Không dùng database, chỉ chơi tiền ảo.

## Chạy trên máy

```bash
cp .env.example .env   # điền URL và publishable key của Supabase
pnpm install
pnpm dev
```

Khi `pnpm dev`, trọng tài chạy ngay trong Vite nên chưa cần deploy Edge Function.

```bash
pnpm test
pnpm build
```

## Deploy trọng tài

```bash
pnpm dlx supabase login
pnpm dlx supabase secrets set GAME_SECRET="$(openssl rand -hex 32)" --project-ref <project-ref>
pnpm dlx supabase functions deploy van-bai --use-api --project-ref <project-ref>
```

`GAME_SECRET` niêm phong bộ bài. Đừng đưa nó vào `.env` hay tiền tố `VITE_`. Đổi khóa thì các ván đang chơi không đọc được nữa.

## Tiền ảo

Mỗi người có 100.000đ khi vào phòng (`START_MONEY` trong `rules.ts`). Số dư nằm trong trạng thái niêm phong, chỉ trọng tài sửa được; phòng tan thì hết. Rời phòng rồi vào lại là người mới với 100.000đ mới.

Không có chức năng nạp. Chủ game đặt khóa riêng (ít nhất 16 ký tự), không đặt thì không ai thêm được tiền:

```bash
pnpm dlx supabase secrets set ADMIN_KEY="..." --project-ref <project-ref>
```

Mở trang một lần với `?chu-game` ở cuối địa chỉ, sau mỗi ván máy đó sẽ có ô "Thêm tiền".

Không ai âm tiền: thua chỉ mất tới hết số đang có. Cái không đủ trả thì nhà thắng chia nhau theo tỉ lệ.

## Deploy trang web

`pnpm build` tạo thư mục `dist` chỉ gồm file tĩnh, đặt ở đâu cũng được (Cloudflare Pages, Netlify, Vercel…). Cần HTTPS để sao chép link và chia sẻ hoạt động.

Với Vercel (cấu hình sẵn trong `vercel.json`):

```bash
pnpm dlx vercel login
pnpm dlx vercel link
pnpm dlx vercel env add VITE_SUPABASE_URL --environment production --no-sensitive --yes --value "$(grep '^VITE_SUPABASE_URL=' .env | cut -d= -f2-)"
pnpm dlx vercel env add VITE_SUPABASE_PUBLISHABLE_KEY --environment production --no-sensitive --yes --value "$(grep '^VITE_SUPABASE_PUBLISHABLE_KEY=' .env | cut -d= -f2-)"
pnpm dlx vercel deploy --prod
```

Nếu để dịch vụ tự build thì khai báo `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY`. Không khai báo `GAME_SECRET` ở đó.

## Cách hoạt động

- `supabase/functions/_shared/game`: luật chơi, không phụ thuộc gì.
- `supabase/functions/_shared/table`: trọng tài. Nhận hành động kèm trạng thái niêm phong, kiểm tra luật, báo cả phòng rồi mới trả bài riêng cho người gọi.
- `src/room`: phòng chờ. Trạng thái đi qua Broadcast, Presence chỉ để biết ai còn kết nối.
- `src/table`: giữ ván ở phía người chơi và chọn trạng thái hợp lệ.

Mỗi người có một khóa riêng trong tab; mã người chơi là băm của khóa đó, nên không cần tài khoản.

## Giới hạn đã biết

- Ai có mã phòng đều nghe và gửi được trên kênh phòng. Người rành kỹ thuật không xem được bài úp, nhưng có thể gửi tin giả để phá phòng hoặc giả làm chủ phòng.
- Mọi người cùng rời thì phòng và tiền mất.
- Bấm rời giữa ván: trọng tài đánh thay ngay khi tới lượt. Tắt máy không bấm rời thì chờ hết giờ.
- Hết giờ một lần thì tự nghỉ ván sau, tới khi bấm Sẵn sàng lại. Chủ phòng chia được khi có từ 2 người sẵn sàng.
- Chủ phòng nhường quyền trong Tùy chọn. Hết ván, ai cũng xin làm cái được; chủ phòng là người duyệt.
- Chủ phòng vẫn mở trang nhưng không làm gì thì cả phòng phải chờ.
