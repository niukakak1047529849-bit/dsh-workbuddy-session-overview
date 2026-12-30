// Minimal read-only LevelDB file scanner (log + SSTable/.ldb + raw Snappy).
// Used on temporary snapshots of Chromium/Electron IndexedDB directories.
// No native bindings, no writes, no external calls.
import fs from 'node:fs';

function readVarint(buf, pos) {
  let result = 0;
  let shift = 0;
  while (pos < buf.length) {
    const b = buf[pos++];
    result |= (b & 0x7f) * Math.pow(2, shift);
    if ((b & 0x80) === 0) return [result, pos];
    shift += 7;
    if (shift > 63) break;
  }
  throw new Error('invalid varint');
}

function decodeVarintBig(buf, pos) {
  let result = 0n;
  let shift = 0n;
  while (pos < buf.length) {
    const b = buf[pos++];
    result |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) return [result, pos];
    shift += 7n;
    if (shift > 70n) break;
  }
  throw new Error('invalid varint');
}

function snappyDecompress(input) {
  let p = 0;
  let expected;
  try {
    [expected, p] = readVarint(input, p);
  } catch {
    return null;
  }
  const out = Buffer.allocUnsafe(Math.max(0, Math.min(expected, 64 * 1024 * 1024)));
  let o = 0;
  while (p < input.length && o < out.length) {
    const tag = input[p++];
    const kind = tag & 3;
    if (kind === 0) {
      let n = tag >> 2;
      if (n >= 60) {
        const extra = n - 59;
        if (p + extra > input.length) return null;
        n = 0;
        for (let i = 0; i < extra; i++) n += input[p + i] * Math.pow(256, i);
        p += extra;
        n += 1;
      } else {
        n += 1;
      }
      if (p + n > input.length || o + n > out.length) return null;
      input.copy(out, o, p, p + n);
      p += n;
      o += n;
    } else if (kind === 1) {
      if (p >= input.length) return null;
      const len = 4 + ((tag >> 2) & 7);
      const offset = ((tag & 0xe0) << 3) | input[p++];
      if (offset <= 0 || offset > o || o + len > out.length) return null;
      for (let i = 0; i < len; i++) out[o++] = out[o - offset];
    } else if (kind === 2) {
      if (p + 2 > input.length) return null;
      const len = 1 + (tag >> 2);
      const offset = input[p] | (input[p + 1] << 8);
      p += 2;
      if (offset <= 0 || offset > o || o + len > out.length) return null;
      for (let i = 0; i < len; i++) out[o++] = out[o - offset];
    } else {
      if (p + 4 > input.length) return null;
      const len = 1 + (tag >> 2);
      const offset = input.readUInt32LE(p);
      p += 4;
      if (offset <= 0 || offset > o || o + len > out.length) return null;
      for (let i = 0; i < len; i++) out[o++] = out[o - offset];
    }
  }
  return o === expected ? out.subarray(0, o) : null;
}

function parseBlock(raw) {
  if (raw.length < 4) return [];
  const compression = raw[raw.length - 1];
  let data = raw.subarray(0, raw.length - 1);
  if (compression === 1) {
    const decoded = snappyDecompress(data);
    if (!decoded) return [];
    data = decoded;
  } else if (compression !== 0) {
    return [];
  }
  const restartCount = data.readUInt32LE(data.length - 4);
  const entriesEnd = data.length - 4 - restartCount * 4;
  if (entriesEnd < 0) return [];
  const entries = [];
  let pos = 0;
  let key = Buffer.alloc(0);
  while (pos < entriesEnd) {
    let shared, nonShared, valueLen;
    try {
      [shared, pos] = readVarint(data, pos);
      [nonShared, pos] = readVarint(data, pos);
      [valueLen, pos] = readVarint(data, pos);
    } catch {
      break;
    }
    if (shared > key.length || pos + nonShared + valueLen > entriesEnd) break;
    const next = Buffer.allocUnsafe(shared + nonShared);
    key.copy(next, 0, 0, shared);
    data.copy(next, shared, pos, pos + nonShared);
    key = next;
    pos += nonShared;
    const value = data.subarray(pos, pos + valueLen);
    pos += valueLen;
    entries.push([key, value]);
  }
  return entries;
}

function readHandle(buf, pos) {
  try {
    const [offset, p1] = decodeVarintBig(buf, pos);
    const [length, p2] = decodeVarintBig(buf, p1);
    return { offset: Number(offset), length: Number(length), next: p2 };
  } catch {
    return null;
  }
}

function readLdb(file) {
  const out = [];
  const footer = file.subarray(Math.max(0, file.length - 48));
  const magic = Buffer.from('db4775248b80fb57', 'hex');
  let magicPos = -1;
  for (let i = 0; i <= footer.length - 8; i++) {
    if (footer.subarray(i, i + 8).equals(magic)) {
      magicPos = i;
      break;
    }
  }
  if (magicPos < 8) return out;
  const handle = readHandle(footer, magicPos - 16);
  if (!handle || handle.offset + handle.length > file.length) return out;
  for (const [, value] of parseBlock(file.subarray(handle.offset, handle.offset + handle.length))) {
    const block = readHandle(value, 0);
    if (!block || block.offset + block.length > file.length) continue;
    for (const entry of parseBlock(file.subarray(block.offset, block.offset + block.length))) {
      out.push(entry);
    }
  }
  return out;
}

function readLog(file) {
  const out = [];
  const BLOCK = 32768;
  let fragments = [];
  function flush() {
    if (!fragments.length) return;
    const record = Buffer.concat(fragments);
    fragments = [];
    if (record.length < 12) return;
    let pos = 12; // 8-byte sequence + 4-byte count
    while (pos + 1 <= record.length) {
      const type = record[pos++];
      if (type === 0) break;
      let klen, vlen;
      try {
        [klen, pos] = readVarint(record, pos);
        const key = record.subarray(pos, pos + klen);
        pos += klen;
        if (type === 1) {
          [vlen, pos] = readVarint(record, pos);
          const value = record.subarray(pos, pos + vlen);
          pos += vlen;
          out.push([key, value]);
        }
      } catch {
        break;
      }
    }
  }
  for (let base = 0; base < file.length; base += BLOCK) {
    const block = file.subarray(base, Math.min(base + BLOCK, file.length));
    let pos = 0;
    while (pos + 7 <= block.length) {
      const length = block.readUInt16LE(pos + 4);
      const type = block[pos + 6];
      pos += 7;
      if (pos + length > block.length) break;
      const payload = block.subarray(pos, pos + length);
      pos += length;
      if (type === 1) {
        fragments = [payload];
        flush();
      } else if (type === 2) {
        fragments = [payload];
      } else if (type === 3) {
        fragments.push(payload);
      } else if (type === 4) {
        fragments.push(payload);
        flush();
      }
    }
  }
  return out;
}

// Returns a Map<string, Buffer> of key -> value for all live-ish files in dir.
// Newer file numbers win over older ones; .log files win over .ldb files.
export function readLevelDb(dir) {
  const files = fs.readdirSync(dir).filter((n) => /^\d+\.(ldb|log)$/.test(n));
  const ldb = files.filter((n) => n.endsWith('.ldb')).sort((a, b) => num(a) - num(b));
  const logs = files.filter((n) => n.endsWith('.log')).sort((a, b) => num(a) - num(b));
  const map = new Map();
  for (const name of [...ldb, ...logs]) {
    const buf = fs.readFileSync(`${dir}/${name}`);
    const entries = name.endsWith('.ldb') ? readLdb(buf) : readLog(buf);
    for (const [key, value] of entries) map.set(key.toString('binary'), value);
  }
  return map;
}

function num(name) {
  return Number(name.split('.')[0]);
}
