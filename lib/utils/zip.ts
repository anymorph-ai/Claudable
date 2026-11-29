/**
 * Zero-dependency PKZIP archive builder for project export.
 * Uses Node's built-in zlib (deflateRawSync) and IEEE 802.3 CRC-32.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  '.cache',
  '.vercel',
  '.idea',
  '.vscode',
]);

const EXCLUDED_FILES = new Set(['.DS_Store', 'Thumbs.db']);

const MAX_EXPORT_BYTES = 50 * 1024 * 1024; // 50MB uncompressed cap
const MAX_EXPORT_FILES = 5000;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

export interface ZipEntryInput {
  name: string;
  data: Buffer;
  mtime?: Date;
}

export function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const normalizedName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(normalizedName, 'utf8');
    const uncompressed = entry.data;
    const checksum = crc32(uncompressed);
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime ?? new Date());

    // Use deflate when smaller; fall back to store (method 0) for tiny/incompressible files
    const deflated = zlib.deflateRawSync(uncompressed, { level: 6 });
    const useDeflate = deflated.length < uncompressed.length;
    const payload = useDeflate ? deflated : uncompressed;
    const compressionMethod = useDeflate ? 8 : 0;

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(compressionMethod, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(compressionMethod, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuffer = Buffer.concat(centralParts);
  const endOfCentralDir = Buffer.alloc(22);
  endOfCentralDir.writeUInt32LE(0x06054b50, 0); // EOCD signature
  endOfCentralDir.writeUInt16LE(0, 4); // disk number
  endOfCentralDir.writeUInt16LE(0, 6); // start disk
  endOfCentralDir.writeUInt16LE(entries.length, 8);
  endOfCentralDir.writeUInt16LE(entries.length, 10);
  endOfCentralDir.writeUInt32LE(centralDirBuffer.length, 12);
  endOfCentralDir.writeUInt32LE(offset, 16);
  endOfCentralDir.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDirBuffer, endOfCentralDir]);
}

export async function createProjectZipBuffer(repoRoot: string): Promise<{
  buffer: Buffer;
  fileCount: number;
  totalBytes: number;
}> {
  const realRoot = await fs.realpath(repoRoot);
  const entries: ZipEntryInput[] = [];
  let totalBytes = 0;

  async function walk(currentDir: string, relativePrefix: string): Promise<void> {
    const dirEntries = await fs.readdir(currentDir, { withFileTypes: true });
    for (const entry of dirEntries) {
      if (entry.isSymbolicLink()) continue;

      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        const nextPrefix = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name;
        await walk(path.join(currentDir, entry.name), nextPrefix);
        continue;
      }

      if (!entry.isFile() || EXCLUDED_FILES.has(entry.name)) continue;
      if (entries.length >= MAX_EXPORT_FILES) {
        throw new Error(`Project exceeds maximum export limit of ${MAX_EXPORT_FILES} files`);
      }

      const fullPath = path.join(currentDir, entry.name);
      const realFullPath = await fs.realpath(fullPath);
      if (!realFullPath.startsWith(realRoot + path.sep)) {
        continue;
      }

      const stats = await fs.stat(realFullPath);
      if (totalBytes + stats.size > MAX_EXPORT_BYTES) {
        throw new Error('Project exceeds maximum export size (50MB)');
      }

      const data = await fs.readFile(realFullPath);
      totalBytes += data.length;
      const relPath = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name;
      entries.push({
        name: relPath,
        data,
        mtime: stats.mtime,
      });
    }
  }

  await walk(realRoot, '');
  entries.sort((a, b) => a.name.localeCompare(b.name));

  return {
    buffer: buildZipBuffer(entries),
    fileCount: entries.length,
    totalBytes,
  };
}
