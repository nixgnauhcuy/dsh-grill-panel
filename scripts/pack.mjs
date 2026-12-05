#!/usr/bin/env node
/**
 * Builds a distributable zip of this package: dist/dsh-grill-panel-<version>.zip
 *
 * The archive contains the package folder itself, so unzipping yields
 * `dsh-grill-panel/…` with `scripts/install.mjs` inside it. Nothing else is
 * needed on the target machine — the package has no dependencies and `lib/`
 * is already built.
 *
 * Usage: node scripts/pack.mjs [--out <dir>]
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const NAME = 'dsh-grill-panel'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const FILES = ['package.json', 'cordis.patch.yml', 'README.md', 'README.zh.md', 'LICENSE', 'lib', 'locale', 'scripts/install.mjs']

function argValue(flag) {
  const index = process.argv.indexOf(flag)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function fail(message) {
  console.error(`dsh-grill-panel pack: ${message}`)
  process.exit(1)
}

function collect(relative) {
  const absolute = path.join(ROOT, relative)
  if (!fs.existsSync(absolute)) fail(`missing ${relative}`)
  if (fs.statSync(absolute).isFile()) return [relative]
  return fs.readdirSync(absolute)
    .flatMap((entry) => collect(path.join(relative, entry)))
    .filter((entry) => fs.statSync(path.join(ROOT, entry)).isFile())
}

const table = new Int32Array(256).map((_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  return value
})

function crc32(buffer) {
  let crc = -1
  for (const byte of buffer) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ -1) >>> 0
}

function dosStamp(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, day }
}

const entries = FILES.flatMap(collect).map((relative) => {
  const absolute = path.join(ROOT, relative)
  const data = fs.readFileSync(absolute)
  const stat = fs.statSync(absolute)
  const name = `${NAME}/${relative.split(path.sep).join('/')}`
  return { name, data, compressed: zlib.deflateRawSync(data, { level: 9 }), crc: crc32(data), stamp: dosStamp(stat.mtime) }
})

const locals = []
const centrals = []
let offset = 0
for (const entry of entries) {
  const name = Buffer.from(entry.name, 'utf8')
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(0x0800, 6)
  local.writeUInt16LE(8, 8)
  local.writeUInt16LE(entry.stamp.time, 10)
  local.writeUInt16LE(entry.stamp.day, 12)
  local.writeUInt32LE(entry.crc, 14)
  local.writeUInt32LE(entry.compressed.length, 18)
  local.writeUInt32LE(entry.data.length, 22)
  local.writeUInt16LE(name.length, 26)
  local.writeUInt16LE(0, 28)
  locals.push(local, name, entry.compressed)

  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(20, 4)
  central.writeUInt16LE(20, 6)
  central.writeUInt16LE(0x0800, 8)
  central.writeUInt16LE(8, 10)
  central.writeUInt16LE(entry.stamp.time, 12)
  central.writeUInt16LE(entry.stamp.day, 14)
  central.writeUInt32LE(entry.crc, 16)
  central.writeUInt32LE(entry.compressed.length, 20)
  central.writeUInt32LE(entry.data.length, 24)
  central.writeUInt16LE(name.length, 28)
  central.writeUInt32LE(offset, 42)
  centrals.push(central, name)

  offset += local.length + name.length + entry.compressed.length
}

const directory = Buffer.concat(centrals)
const end = Buffer.alloc(22)
end.writeUInt32LE(0x06054b50, 0)
end.writeUInt16LE(entries.length, 8)
end.writeUInt16LE(entries.length, 10)
end.writeUInt32LE(directory.length, 12)
end.writeUInt32LE(offset, 16)

const outputDir = path.resolve(argValue('--out') || path.join(ROOT, 'dist'))
fs.mkdirSync(outputDir, { recursive: true })
const target = path.join(outputDir, `${NAME}-${MANIFEST.version}.zip`)
fs.writeFileSync(target, Buffer.concat([...locals, directory, end]))

console.log(`${target}`)
console.log(`${entries.length} files, ${fs.statSync(target).size} bytes`)
console.log('')
console.log('On the target machine: unzip it, then run')
console.log(`  node ${NAME}/scripts/install.mjs --profile <profile dir>`)
