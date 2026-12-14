import { createHandler, realtimePublisher } from '../_shared/table/handler.ts'

function required(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Thiếu biến môi trường ${name}`)
  return value
}

const secret = required('GAME_SECRET')
if (secret.length < 32) throw new Error('GAME_SECRET phải dài ít nhất 32 ký tự')

Deno.serve(createHandler({ secret, publish: realtimePublisher(required('SUPABASE_URL')) }))
