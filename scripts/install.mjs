#!/usr/bin/env node
/**
 * Installs (or removes) the Grill Me plugin for a DSH profile.
 *
 * The plugin is a profile bundle: DSH finds it because its name is listed in
 * `dsh.profile.bundles` inside the profile's package.json, and the package
 * itself lives in `<profile>/node_modules/dsh-grill-panel`. No package manager and
 * no network access is involved — the package has no dependencies.
 *
 * Usage:
 *   node scripts/install.mjs                    # DSH_PROFILE_DIR, else ~/.dsh/profiles/<DSH_PROFILE|desktop>
 *   node scripts/install.mjs --profile <dir>    # explicit profile directory
 *   node scripts/install.mjs --uninstall        # remove it again
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const NAME = 'dsh-grill-panel'
const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const COPY = ['package.json', 'cordis.patch.yml', 'README.md', 'README.zh.md', 'LICENSE', 'lib', 'locale']

function argValue(flag) {
  const index = process.argv.indexOf(flag)
  if (index < 0) return undefined
  const value = process.argv[index + 1]
  return value && !value.startsWith('--') ? value : undefined
}

function resolveProfile() {
  const explicit = argValue('--profile')
  if (explicit) return path.resolve(explicit)
  if (process.env.DSH_PROFILE_DIR) return path.resolve(process.env.DSH_PROFILE_DIR)
  const profileName = process.env.DSH_PROFILE || 'desktop'
  return path.join(os.homedir(), '.dsh', 'profiles', profileName)
}

function fail(message) {
  console.error(`dsh-grill-panel: ${message}`)
  process.exit(1)
}

function readManifest(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    fail(`cannot read ${file}: ${error.message}`)
  }
}

function bundleList(manifest) {
  const profile = manifest.dsh && manifest.dsh.profile
  return profile && Array.isArray(profile.bundles) ? profile.bundles : []
}

function writeManifest(file, manifest) {
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`)
}

const profile = resolveProfile()
const manifestPath = path.join(profile, 'package.json')
if (!fs.existsSync(manifestPath)) {
  fail(`no DSH profile at ${profile} (expected a package.json there).\n`
    + '  Pass --profile <dir> or set DSH_PROFILE_DIR.')
}
const destination = path.join(profile, 'node_modules', NAME)
const uninstall = process.argv.includes('--uninstall')

if (uninstall) {
  if (fs.existsSync(destination)) {
    fs.rmSync(destination, { recursive: true, force: true })
    console.log(`removed ${destination}`)
  } else {
    console.log(`nothing to remove at ${destination}`)
  }
  const manifest = readManifest(manifestPath)
  const bundles = bundleList(manifest)
  const next = bundles.filter((name) => name !== NAME)
  if (next.length !== bundles.length) {
    manifest.dsh.profile.bundles = next
    writeManifest(manifestPath, manifest)
    console.log(`unregistered ${NAME} from ${manifestPath}`)
  }
  console.log('Restart DeepSeek Harness to finish unloading the plugin.')
  process.exit(0)
}

for (const entry of COPY) {
  if (!fs.existsSync(path.join(PACKAGE_ROOT, entry))) fail(`package is incomplete: missing ${entry}`)
}
if (!fs.existsSync(path.join(PACKAGE_ROOT, 'lib', 'client.js'))) {
  fail('lib/client.js is missing — run `node scripts/build-client.mjs` first')
}

fs.mkdirSync(destination, { recursive: true })
for (const entry of COPY) {
  fs.cpSync(path.join(PACKAGE_ROOT, entry), path.join(destination, entry), { recursive: true })
}
console.log(`copied the package to ${destination}`)

const manifest = readManifest(manifestPath)
manifest.dsh = manifest.dsh || {}
manifest.dsh.profile = manifest.dsh.profile || {}
const bundles = bundleList(manifest)
if (!bundles.includes(NAME)) {
  manifest.dsh.profile.bundles = bundles.concat([NAME])
  writeManifest(manifestPath, manifest)
  console.log(`registered ${NAME} in ${manifestPath}`)
} else {
  console.log(`${NAME} is already registered in ${manifestPath}`)
}

console.log('')
console.log('Next: restart DeepSeek Harness, then run /grill-me in a conversation.')
console.log('Uninstall later with: node scripts/install.mjs --uninstall')
