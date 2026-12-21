import { deflateSync } from 'node:zlib'

export function clipboardPng(color: readonly [number, number, number] | ((x: number, y: number) => readonly [number, number, number]) = [20, 180, 100]) {
  const crc = (bytes: Buffer) => { let value = 0xffffffff; for (const byte of bytes) { value ^= byte; for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0) } return (value ^ 0xffffffff) >>> 0 }
  const chunk = (name: string, data: Buffer) => { const type = Buffer.from(name), length = Buffer.alloc(4), checksum = Buffer.alloc(4); length.writeUInt32BE(data.length); checksum.writeUInt32BE(crc(Buffer.concat([type, data]))); return Buffer.concat([length, type, data, checksum]) }
  const header = Buffer.alloc(13); header.writeUInt32BE(160); header.writeUInt32BE(80, 4); header[8] = 8; header[9] = 2
  const pixels = Buffer.alloc(80 * (1 + 160 * 3)); for (let row = 0; row < 80; row++) for (let column = 0; column < 160; column++) { const at = row * 481 + 1 + column * 3, pixel = typeof color === 'function' ? color(column, row) : color; pixels[at] = pixel[0]; pixels[at + 1] = pixel[1]; pixels[at + 2] = pixel[2] }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))])
}
