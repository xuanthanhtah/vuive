export type Sound = 'chia' | 'rut' | 'luot' | 'thang' | 'thua' | 'phao' | 'dem'

/** Một nốt gảy ngắn, như tiếng đàn tranh. */
function note(ctx: BaseAudioContext, at: number, frequency: number, length: number, volume: number) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, at)
  gain.gain.linearRampToValueAtTime(volume, at + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  gain.connect(ctx.destination)
  for (const [ratio, type] of [[1, 'triangle'], [2.01, 'sine']] as const) {
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.value = frequency * ratio
    osc.connect(gain)
    osc.start(at)
    osc.stop(at + length)
  }
}

/** Tiếng xoẹt hoặc nổ từ tạp âm, lọc quanh một tần số. */
function burst(ctx: BaseAudioContext, at: number, frequency: number, length: number, volume: number) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
  const source = ctx.createBufferSource()
  source.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = frequency
  filter.Q.value = 0.8
  const gain = ctx.createGain()
  gain.gain.value = volume
  source.connect(filter).connect(gain).connect(ctx.destination)
  source.start(at)
}

// Ngũ cung đô rê mi sol la.
const [DO, RE, MI, SOL, LA, DO2] = [523.25, 587.33, 659.25, 783.99, 880, 1046.5] as const

/** Vẽ một âm vào ngữ cảnh, bắt đầu từ `at`. */
export function render(ctx: BaseAudioContext, sound: Sound, at: number): void {
  switch (sound) {
    case 'chia':
      for (let i = 0; i < 4; i++) burst(ctx, at + i * 0.09, 2600, 0.07, 0.5)
      break
    case 'rut':
      burst(ctx, at, 2200, 0.1, 0.5)
      break
    case 'luot':
      note(ctx, at, SOL, 0.35, 0.2)
      note(ctx, at + 0.13, DO2, 0.5, 0.2)
      break
    case 'dem':
      note(ctx, at, LA, 0.09, 0.12)
      break
    case 'thang':
      ;[DO, MI, SOL, LA, DO2].forEach((f, i) => note(ctx, at + i * 0.09, f, 0.5, 0.16))
      break
    case 'thua':
      ;[MI, RE, DO / 1.5].forEach((f, i) => note(ctx, at + i * 0.17, f, 0.5, 0.14))
      break
    case 'phao':
      for (let i = 0; i < 14; i++) {
        burst(ctx, at + i * 0.055 + Math.random() * 0.03, 700 + Math.random() * 1500, 0.09, 0.75)
      }
      break
  }
}

let context: AudioContext | null = null

/** Trình duyệt chỉ cho phát tiếng sau khi người dùng chạm vào trang. */
function unlock() {
  context ??= new AudioContext()
  if (context.state !== 'running') void context.resume()
}

/** Gọi một lần khi mở app. Nghe mãi vì iOS ngắt tiếng mỗi khi rời trang. */
export function listenForUnlock(): void {
  for (const event of ['pointerup', 'keydown'] as const) window.addEventListener(event, unlock)
}

export function play(sound: Sound, delay = 0): void {
  if (context?.state === 'running') render(context, sound, context.currentTime + delay)
}
