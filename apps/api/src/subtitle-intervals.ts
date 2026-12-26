// The speech matcher needs time ranges only. Never feed pixels or style overrides to it.
type Interval = [number, number]
const maxCues = 60_000

function pgsIntervals(data: Buffer) {
  const cues: Interval[] = []
  let visible: number | undefined
  for (let pos = 0; pos < data.length;) {
    // SUP has a 13-byte header per segment. Only presentation compositions
    // change what is visible. An empty composition clears the previous frame.
    if (pos + 13 > data.length || data.readUInt16BE(pos) !== 0x5047) return []
    const size = data.readUInt16BE(pos + 11)
    if (pos + 13 + size > data.length) return []
    if (data[pos + 10] === 0x16) {
      if (size < 11) return []
      const time = Math.round(data.readUInt32BE(pos + 2) / 90)
      if (visible !== undefined && time > visible) cues.push([visible, time])
      if (cues.length > maxCues) return []
      visible = data[pos + 23] ? time : undefined
    }
    pos += 13 + size
  }
  return cues
}

function assTime(value: string) {
  const match = /^(\d{1,2}):([0-5]\d):([0-5]\d)[.](\d{1,3})$/.exec(value.trim())
  if (!match) return NaN
  return (
    ((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) *
      1000 +
    Number(match[4].padEnd(3, '0'))
  )
}

function assIntervals(data: Buffer) {
  const cues: Interval[] = []
  let start = 1,
    end = 2
  for (const line of data.toString('utf8').split(/\r?\n/)) {
    if (/^Format:/i.test(line)) {
      const fields = line
        .slice(7)
        .toLowerCase()
        .split(',')
        .map((field) => field.trim())
      if (fields.includes('start') && fields.includes('end')) {
        start = fields.indexOf('start')
        end = fields.indexOf('end')
      }
    } else if (/^Dialogue:/i.test(line)) {
      const fields = line.slice(9).split(',', Math.max(start, end) + 1)
      const a = assTime(fields[start] ?? '')
      const b = assTime(fields[end] ?? '')
      if (b > a && b < 86400000) cues.push([a, b])
      if (cues.length > maxCues) return []
    }
  }
  return cues.sort(([a], [b]) => a - b)
}

function timestamp(ms: number) {
  return new Date(ms).toISOString().slice(11, 23).replace('.', ',')
}

export function timingSubtitle(data: Buffer, format: string): Buffer {
  if (format !== 'sup' && format !== 'ass') return data
  const intervals = format === 'sup' ? pgsIntervals(data) : assIntervals(data)
  return Buffer.from(
    intervals
      .map(
        ([start, end], i) =>
          `${i + 1}\n${timestamp(start)} --> ${timestamp(end)}\nSpeech\n\n`,
      )
      .join(''),
  )
}
