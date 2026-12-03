const fs = require('fs')
const path = require('path')
const { fileURLToPath, pathToFileURL } = require('url')
const resolve = require('bare-module-resolve')
const bareBuild = require('bare-build')
const { find } = require('bare-device')
const TAPResult = require('./lib/tap')

const platforms = {
  darwin: require('./lib/platform/darwin'),
  ios: {},
  android: {},
  linux: require('./lib/platform/linux'),
  win32: require('./lib/platform/win32')
}

module.exports = async function run(entry, opts = {}) {
  const {
    base = path.resolve('.'),
    device: query = null,
    runtime = 'bare-native/runtime',
    defer = [],
    env = {},
    build = {},
    before = null,
    after = null,
    timeout = 5 * 60 * 1000
  } = opts

  const out = path.resolve(base, opts.out || path.join('build', 'test'))

  const device = await find({ platform: opts.platform, name: query })

  const platform = platforms[device.platform]

  if (platform === undefined) throw new Error(`Unsupported platform '${device.platform}'`)

  const app = await buildApp(entry, {
    platform,
    host: device.host,
    runtime,
    defer,
    build: typeof build === 'function' ? await build({ device }) : build,
    base,
    out
  })

  if (app === null) return { ok: false, planned: null, count: 0, failed: 0 }

  await device.install(app, { grant: true })

  const state = before ? await before({ device, app }) : undefined

  let result

  try {
    result = await report(
      await device.launch(app, {
        args: platform.args,
        activate: platform.activate,
        ignore: platform.ignore,
        env
      }),
      timeout
    )
  } finally {
    if (after) await after({ device, app }, state)
  }

  const { ok, planned, count, failed } = result

  return { ok, planned, count, failed }
}

async function generate(entry, platform, runtime, base, out) {
  fs.mkdirSync(out, { recursive: true })

  const wrapper = path.join(out, 'entry.js')

  let source = platform.setup ? await platform.setup(resolver(runtime, base)) : ''

  source += `\nrequire(${JSON.stringify(relative(out, path.resolve(base, entry)))})\n`

  fs.writeFileSync(wrapper, source)

  return wrapper
}

// The setup reaches into the toolkit of the runtime, which the runtime depends
// on but the tests need not, so it is resolved from the runtime. A runtime given
// as a module rather than a specifier has no location to resolve from.
function resolver(runtime, base) {
  if (typeof runtime !== 'string') return (specifier) => Promise.resolve(specifier)

  let parent = null

  return async function (specifier) {
    if (parent === null) parent = await locate(runtime, pathToFileURL(base + '/'))

    return (await locate(specifier, parent)).href
  }
}

async function locate(specifier, parentURL) {
  for await (const candidate of resolve(specifier, parentURL, readPackage)) {
    // As the module loader does, so that what the module requires is found
    // from where it really is.
    if (isFile(candidate)) return pathToFileURL(fs.realpathSync(fileURLToPath(candidate)))
  }

  throw new Error(`Cannot find module '${specifier}' imported from '${parentURL.href}'`)
}

function readPackage(url) {
  try {
    return JSON.parse(fs.readFileSync(url))
  } catch {
    return null
  }
}

function isFile(url) {
  try {
    return fs.statSync(url).isFile()
  } catch {
    return false
  }
}

// A specifier is separated by `/` on every platform.
function relative(from, to) {
  const result = path.relative(from, to).split(path.sep).join('/')

  return result.startsWith('.') ? result : './' + result
}

async function buildApp(entry, opts) {
  const { platform, host, runtime, defer, build = {}, base, out } = opts

  try {
    let app = null

    const options = {
      name: 'Tests',
      identifier: 'to.holepunch.bare.native.test',
      ...build,
      defer: [...defer, ...(build.defer || [])],
      // The run depends on these, so the build options cannot change them.
      base,
      hosts: [host],
      runtime,
      out,
      format: 'app'
    }

    for await (const resource of bareBuild(
      await generate(entry, platform, runtime, base, out),
      options
    )) {
      if (resource.type === 'app') app = resource.path
    }

    if (app === null) throw new Error('The build did not produce an app')

    return app
  } catch (err) {
    console.log('Bail out! The test app did not build')

    comment(err.stack)

    return null
  }
}

// The run is judged by its TAP output, never by how the app exits.
async function report(app, timeout) {
  const result = new TAPResult()

  let finish
  const finished = new Promise((resolve) => {
    finish = resolve
  })

  const ended = lines(app.stdout, (line) => {
    console.log(line)

    result.push(line)

    if (result.done) finish()
  })

  lines(app.stderr, (line) => comment(line))

  Promise.all([app.exited, ended]).then(finish)

  // Each case has a timeout of its own, so this only catches a stalled run.
  const timer = setTimeout(() => {
    console.log(`Bail out! Timed out after ${timeout} ms`)

    result.bailed = true

    finish()
  }, timeout)

  await finished

  clearTimeout(timer)

  if (!result.done) {
    console.log('Bail out! The app stopped before the end of its plan')

    comment(status(await app.exited))

    result.bailed = true
  }

  await app.close()

  return result
}

function lines(stream, online) {
  return new Promise((resolve) => {
    let buffered = ''

    stream
      .setEncoding('utf8')
      .on('data', (data) => {
        const parts = (buffered + data).split(/\r?\n/)

        buffered = parts.pop()

        for (const line of parts) online(line)
      })
      .on('end', () => {
        if (buffered !== '') online(buffered)

        resolve()
      })
  })
}

// A platform that does not report how an app exits leaves both unset. Windows
// reports a crash as an NTSTATUS code, which is looked up in hex.
function status({ code, signal }) {
  if (signal !== null) return `The app was killed by ${signal}`

  if (code === null) return ''

  if (code > 0xff) return `The app exited with code 0x${code.toString(16).toUpperCase()}`

  return `The app exited with code ${code}`
}

function comment(output) {
  for (const line of output.split('\n')) {
    if (line !== '') console.log('# ' + line)
  }
}
