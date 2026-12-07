// Moves the moov atom of an MP4 in front of mdat ("faststart"), so playback starts
// without a second request for the end of the file. Lossless, same result as
//   ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4
// Usage: node scripts/capture/faststart.mjs <file.mp4>...   (rewrites the files in place)
import { readFile, writeFile } from 'node:fs/promises';

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);

function boxes(buf, start = 0, end = buf.length) {
  const out = [];
  for (let pos = start; pos + 8 <= end;) {
    let size = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    let header = 8;
    if (size === 1) { size = Number(buf.readBigUInt64BE(pos + 8)); header = 16; }
    else if (size === 0) size = end - pos;
    if (size < header || pos + size > end) throw new Error(`Broken box "${type}" at ${pos}`);
    out.push({ type, pos, size, header });
    pos += size;
  }
  return out;
}

// Adds `delta` to every chunk offset (stco, co64) below `parent`.
function shiftOffsets(buf, parent, delta) {
  for (const b of boxes(buf, parent.pos + parent.header, parent.pos + parent.size)) {
    if (CONTAINERS.has(b.type)) shiftOffsets(buf, b, delta);
    else if (b.type === 'stco' || b.type === 'co64') {
      const wide = b.type === 'co64';
      const count = buf.readUInt32BE(b.pos + b.header + 4);
      for (let i = 0; i < count; i++) {
        const at = b.pos + b.header + 8 + i * (wide ? 8 : 4);
        if (wide) buf.writeBigUInt64BE(buf.readBigUInt64BE(at) + BigInt(delta), at);
        else {
          const v = buf.readUInt32BE(at) + delta;
          if (v > 0xffffffff) throw new Error('stco overflow, the file needs co64');
          buf.writeUInt32BE(v, at);
        }
      }
    }
  }
}

export function faststart(input) {
  const top = boxes(input);
  const moov = top.find((b) => b.type === 'moov');
  const mdat = top.find((b) => b.type === 'mdat');
  if (!moov || !mdat) throw new Error('No moov or mdat atom');
  if (moov.pos < mdat.pos) return null; // already faststart
  const ftyp = top.find((b) => b.type === 'ftyp');
  const insertAt = ftyp ? ftyp.pos + ftyp.size : 0;
  const moovBuf = Buffer.from(input.subarray(moov.pos, moov.pos + moov.size));
  shiftOffsets(moovBuf, { pos: 0, size: moov.size, header: moov.header }, moov.size);
  return Buffer.concat([input.subarray(0, insertAt), moovBuf, input.subarray(insertAt, moov.pos), input.subarray(moov.pos + moov.size)]);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  for (const file of process.argv.slice(2)) {
    const out = faststart(await readFile(file));
    if (out) await writeFile(file, out);
    console.log(`${file}: ${out ? 'moved moov to the front' : 'already faststart'}`);
  }
}
