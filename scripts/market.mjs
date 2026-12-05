#!/usr/bin/env node
/**
 * Regenerate market/index.json — the DSH plugin market index (format 1).
 *
 *   node scripts/market.mjs                      # add the current version at HEAD
 *   node scripts/market.mjs --check              # fail unless HEAD is listed
 *   node scripts/market.mjs --version 0.2.0 --commit <sha> --time <unix-seconds>
 *
 * The index is a plain JSON document; every field it carries is validated by
 * @deepseek-ai/dsh-plugin-market-index on the reader side. Keep display copy in
 * this script (one place), and let git supply version, commit, and publish time.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packagePath = join(repoRoot, 'package.json')
const indexPath = join(repoRoot, 'market', 'index.json')
const pkg = JSON.parse(readFileSync(packagePath, 'utf8'))

const REPOSITORY = 'https://github.com/nixgnauhcuy/dsh-grill-panel'
const INDEX_URL = 'https://raw.githubusercontent.com/nixgnauhcuy/dsh-grill-panel/main/market/index.json'

/** Everything about the entry except the versions list. */
const ENTRY = {
  name: pkg.name,
  title: { en: 'Grill Me panel', zh: 'Grill Me 面板' },
  description: {
    en: 'Turns a Grill Me / grilling round in the right sidebar into a real answer panel: radio and checkbox choices, a custom-answer box, and one serialized reply that leaves your composer draft untouched.',
    zh: '把右侧栏里的 Grill Me / grilling 访谈变成可点选的答题面板：单选、多选、自定义回答，一次结构化发回，且不碰输入框里的草稿。',
  },
  author: 'nixgnauhcuy',
  homepage: `${REPOSITORY}#readme`,
  repository: { url: REPOSITORY },
  metadata: {
    category: 'workflow',
    keywords: ['grill-me', 'grilling', 'interview', 'sidebar', 'questions'],
    labels: [],
    sortKeys: {},
  },
}

/** Index-level declarations: category titles shown in Discover. */
const INDEX = {
  format: 1,
  title: { en: 'nixgnauhcuy plugins', zh: 'nixgnauhcuy 的 DSH 插件' },
  description: { en: 'DSH plugins by nixgnauhcuy.', zh: 'nixgnauhcuy 的 DSH 插件。' },
  metadata: {
    categories: {
      workflow: { title: { en: 'Workflow & Automation', zh: '工作流与自动化' } },
    },
    labels: {},
    sortKeys: {},
  },
}

const argv = process.argv.slice(2)
const flagValue = (name) => {
  const index = argv.indexOf(name)
  return index >= 0 ? argv[index + 1] : undefined
}
const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch {
    console.error(`git ${args.join(' ')} failed — is this a git checkout with that commit?`)
    process.exit(1)
  }
}

const version = flagValue('--version') ?? pkg.version
const commit = flagValue('--commit') ?? git('rev-parse', 'HEAD')
const checkOnly = argv.includes('--check')
const ancestorOf = flagValue('--ancestor-of')
const explicitTime = Number(flagValue('--time') ?? 0)
const publishTimestamp = checkOnly ? explicitTime : explicitTime || Number(git('show', '-s', '--format=%ct', commit))

/** Whether `ancestor` is reachable from `descendant` in this checkout. */
function isAncestor(ancestor, descendant) {
  if (typeof ancestor !== 'string' || ancestor === '' || typeof descendant !== 'string' || descendant === '') return false
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], {
      cwd: repoRoot,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    return true
  } catch {
    return false
  }
}

/** Ascending SemVer precedence, good enough for the versions this repo publishes. */
function compareVersions(left, right) {
  const parse = (value) => {
    const [core, pre] = value.split('-', 2)
    return { parts: core.split('.').map(Number), pre: pre ?? '' }
  }
  const a = parse(left)
  const b = parse(right)
  for (let i = 0; i < 3; i += 1) {
    if (a.parts[i] !== b.parts[i]) return a.parts[i] - b.parts[i]
  }
  if (a.pre === b.pre) return 0
  if (a.pre === '') return 1
  if (b.pre === '') return -1
  return a.pre < b.pre ? -1 : 1
}

const previous = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : undefined
const previousVersions = previous?.plugins?.[0]?.versions ?? []

if (checkOnly) {
  const listed = previousVersions.find((entry) => entry.version === version)
  const ok = listed !== undefined && (ancestorOf === undefined
    ? listed.source?.commit === commit
    : isAncestor(listed.source?.commit, ancestorOf))
  if (!ok) {
    console.error(ancestorOf === undefined
      ? `market/index.json does not list ${pkg.name}@${version} at ${commit}.\n` +
        'Run `node scripts/market.mjs` and commit market/index.json before tagging, or pass --version/--commit.'
      : `market/index.json does not list ${pkg.name}@${version} at or before ${ancestorOf}.\n` +
        'Commit the release code, run `node scripts/market.mjs` so the index pins that commit, commit the index, then tag.')
    process.exit(1)
  }
  console.log(ancestorOf === undefined
    ? `market/index.json lists ${pkg.name}@${version} at ${commit}`
    : `market/index.json lists ${pkg.name}@${version} at ${listed.source.commit} (ancestor of ${ancestorOf})`)
  process.exit(0)
}

if (!Number.isInteger(publishTimestamp) || publishTimestamp <= 0) {
  console.error(`publishTimestamp must be a positive integer, got ${String(publishTimestamp)}`)
  process.exit(1)
}

const entry = {
  version,
  publishTimestamp,
  source: { type: 'git', url: REPOSITORY, commit },
  engines: pkg.engines?.dsh === undefined ? {} : { dsh: pkg.engines.dsh },
}

const versions = [entry, ...previousVersions.filter((old) => old.version !== version)]
  .sort((left, right) => compareVersions(right.version, left.version))
  .map(({ version: listedVersion, publishTimestamp: listedTime, source, engines }) => ({
    version: listedVersion,
    publishTimestamp: listedTime,
    source,
    engines,
  }))

const index = {
  format: 1,
  title: INDEX.title,
  description: INDEX.description,
  metadata: INDEX.metadata,
  plugins: [{ ...ENTRY, versions }],
}

mkdirSync(dirname(indexPath), { recursive: true })
writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`, 'utf8')
console.log(`wrote market/index.json — ${pkg.name}@${version} at ${commit}`)
console.log(`serve it from ${INDEX_URL}`)
