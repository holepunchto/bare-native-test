#!/usr/bin/env node
const fs = require('fs')
const path = require('path')
const { command, arg, flag, summary, footer, argv } = require('paparam')
const pkg = require('./package')
const program = require('#runtime')
const run = require('.')

const cmd = command(
  pkg.name,
  summary(pkg.description),
  arg('<entry>', 'The entry point of the tests'),
  flag('--version|-v', 'Print the current version'),
  flag('--build-config <path>', 'Read bare-build options from a module'),
  flag('--before <path>', 'A module to run on this machine before the app is launched'),
  flag('--after <path>', 'A module to run on this machine after the run'),
  flag('--platform <name>', 'The platform to run on (default: the current platform)'),
  flag('--device|-d <name>', 'The name of the device to run on'),
  flag('--runtime <specifier>', 'The runtime to use (default: bare-native/runtime)'),
  flag('--out|-o <dir>', 'The output directory (default: build/test)'),
  flag('--defer <specifier>', 'A module specifier to defer resolution of').multiple(),
  flag(
    '--env <NAME=VALUE>',
    'An environment variable to set for the app, or @<path> or - to read them from a file or stdin'
  ).multiple(),
  flag('--timeout <ms>', 'Give up on a run that stops making progress for this long'),
  footer('Arguments after -- are passed to the app.'),
  async ({ args, flags }) => {
    const { version, platform, device, runtime, out, defer, env } = flags

    if (version) return console.log(`v${pkg.version}`)

    const build = configure(flags.buildConfig)
    const before = hook(flags.before, '--before')
    const after = hook(flags.after, '--after')

    const { ok } = await run(args.entry, {
      platform,
      device,
      runtime,
      out,
      defer,
      env: variables(env),
      args: passthrough,
      build,
      before,
      after,
      timeout: milliseconds(flags.timeout)
    })

    program.exitCode = ok ? 0 : 1
  }
)

function variables(entries = []) {
  const result = {}

  for (const entry of entries) {
    for (const line of expand(entry)) {
      const i = line.indexOf('=')

      if (i === -1) throw new Error(`Expected NAME=VALUE, got '${line}'`)

      result[line.slice(0, i)] = line.slice(i + 1)
    }
  }

  return result
}

function expand(entry) {
  if (entry === '-') return lines(stdin())
  if (entry.startsWith('@')) return lines(fs.readFileSync(entry.slice(1), 'utf8'))
  return [entry]
}

function lines(input) {
  return input.split(/\r?\n/).filter((line) => line !== '' && !line.startsWith('#'))
}

function stdin() {
  const chunks = []
  const buffer = Buffer.alloc(65536)

  let length

  while ((length = fs.readSync(0, buffer)) > 0) {
    chunks.push(Buffer.from(buffer.subarray(0, length)))
  }

  return Buffer.concat(chunks).toString()
}

function milliseconds(value) {
  if (value === undefined) return undefined

  const result = Number(value)

  if (!Number.isFinite(result) || result < 0) {
    throw new Error(`Expected a number of milliseconds for \`--timeout\`, got '${value}'`)
  }

  return result
}

// Paths in a configuration module are relative to the module itself, rather
// than to the directory the command runs in, as they are for bare-build.
function configure(specifier) {
  if (!specifier) return undefined

  const file = path.resolve(specifier)
  const config = load(file)

  if (typeof config !== 'function') return resolvePaths(config, path.dirname(file))

  return async (context) => resolvePaths(await config(context), path.dirname(file))
}

// The bare-build options that take paths, other than those that the run sets
// itself.
const pathOptions = ['icon', 'preflight', 'link']

const platformPathOptions = [
  'icon',
  'assetCatalog',
  'infoPlist',
  'provisioningProfile',
  'entitlements',
  'manifest',
  'resources',
  'keystore',
  'desktopEntry',
  'appxManifest'
]

const platforms = ['darwin', 'ios', 'android', 'linux', 'win32']

function resolvePaths(config, dir) {
  const resolve = (value) => (typeof value === 'string' ? path.resolve(dir, value) : value)

  const resolveAll = (options, names) => {
    const result = { ...options }

    for (const name of names) {
      if (result[name] === undefined) continue

      result[name] = Array.isArray(result[name]) ? result[name].map(resolve) : resolve(result[name])
    }

    return result
  }

  const result = resolveAll(config, pathOptions)

  for (const platform of platforms) {
    if (result[platform]) result[platform] = resolveAll(result[platform], platformPathOptions)
  }

  return result
}

function hook(specifier, flag) {
  const hook = load(specifier)

  if (hook !== undefined && typeof hook !== 'function') {
    throw new Error(`Module '${specifier}' given to \`${flag}\` must export a function`)
  }

  return hook
}

function load(specifier) {
  if (!specifier) return undefined

  const module = require(path.resolve(specifier))

  return 'default' in module ? module.default : module
}

// Everything after `--` is passed to the app as it is, rather than parsed.
const input = argv()
const separator = input.indexOf('--')
const passthrough = separator === -1 ? [] : input.slice(separator + 1)

cmd.parse(separator === -1 ? input : input.slice(0, separator))
