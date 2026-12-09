const test = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const { pathToFileURL } = require('bare-url')
const os = require('bare-os')
const { spawn } = require('bare-subprocess')

const timeout = 5 * 60 * 1000

// The runtimes are used directly rather than through bare-native, which itself
// depends on this module.
const runtime = {
  darwin: 'bare-app-kit/runtime',
  linux: 'bare-gtk/runtime',
  win32: 'bare-win-ui/runtime'
}[os.platform()]

test('passing tests', { timeout }, async (t) => {
  const { status, stdout } = await cli(t, 'pass')

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - passes'))
})

test('failing tests', { timeout }, async (t) => {
  const { status, stdout } = await cli(t, 'fail')

  t.is(status, 1)
  t.ok(stdout.includes('not ok 1 - fails'))
})

test('the harness of the runtime is loaded before the tests', { timeout }, async (t) => {
  const { status, stdout } = await cli(t, 'harnessed', [
    '--runtime',
    './test/fixtures/harness/runtime.js'
  ])

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - is harnessed'))
})

test('env', { timeout }, async (t) => {
  const { status, stdout } = await cli(t, 'env', ['--env', 'BARE_NATIVE_TEST=env'])

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - sees env'))
})

test('args after -- are passed to the app', { timeout }, async (t) => {
  const { status, stdout } = await cli(t, 'args', [], null, __dirname, ['--', '--flag', 'a b'])

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - sees args'))
})

test('env from stdin', { timeout }, async (t) => {
  const { status, stdout } = await cli(
    t,
    'env',
    ['--env', '-'],
    '# Comment\nBARE_NATIVE_TEST=env\n'
  )

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - sees env'))
})

test('env from file', { timeout }, async (t) => {
  const { status, stdout } = await cli(t, 'env', [
    '--env',
    '@' + path.join('test', 'fixtures', 'env.env')
  ])

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - sees env'))
})

test('later env takes precedence over stdin', { timeout }, async (t) => {
  const { status, stdout } = await cli(
    t,
    'env',
    ['--env', '-', '--env', 'BARE_NATIVE_TEST=env'],
    'BARE_NATIVE_TEST=stdin\n'
  )

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - sees env'))
})

test('paths in the configuration are relative to it', { timeout }, async (t) => {
  const { status, stdout } = await cli(t, 'pass', [
    '--build-config',
    path.join('test', 'fixtures', 'config', 'paths.js')
  ])

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - passes'))
})

test('the configuration cannot change the format', { timeout }, async (t) => {
  const { status, stdout } = await cli(t, 'pass', [
    '--build-config',
    path.join('test', 'fixtures', 'config', 'format.js')
  ])

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - passes'))
})

test('the configuration adds to the deferred modules', { timeout }, async (t) => {
  const { status, stdout } = await cli(t, 'defer', [
    '--defer',
    'missing-from-flag',
    '--build-config',
    path.join('test', 'fixtures', 'config', 'defer.js')
  ])

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - passes'))
})

// The tests reach neither the toolkit nor the runtime from where they are, as
// when both are dependencies of a dependency.
test('the harness is found from the runtime', { timeout }, async (t) => {
  const cwd = await passing(t)

  const url = pathToFileURL(require.resolve(runtime)).href

  const { status, stdout } = await cli(t, 'pass', ['--runtime', url], null, cwd)

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - passes'))
})

test('runs tests in a ESM package', { timeout }, async (t) => {
  const cwd = await passing(t)

  fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ type: 'module' }))

  const url = pathToFileURL(require.resolve(runtime)).href

  const { status, stdout } = await cli(t, 'pass', ['--runtime', url], null, cwd)

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - passes'))
})

// Another app may be in front, as one is when the run starts from a terminal.
test('a macOS app is launched active', { timeout, skip: os.platform() !== 'darwin' }, async (t) => {
  const { status, stdout } = await cli(t, 'active')

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - is active'))
})

// The runtime is linked into the tests, as a package manager links a
// dependency whose own dependencies are next to it rather than inside of it.
test('the harness is found from where the runtime really is', { timeout }, async (t) => {
  const cwd = await passing(t)

  const name = runtime.split('/')[0]

  fs.mkdirSync(path.join(cwd, 'node_modules'))
  fs.symlinkSync(
    path.dirname(require.resolve(name + '/package')),
    path.join(cwd, 'node_modules', name),
    'junction'
  )

  const { status, stdout } = await cli(t, 'pass', ['--runtime', runtime], null, cwd)

  t.is(status, 0)
  t.ok(stdout.includes('ok 1 - passes'))
})

// A directory of its own holding only the passing fixture.
async function passing(t) {
  const cwd = await t.tmp()

  const fixture = path.join(cwd, 'test', 'fixtures', 'pass.js')

  fs.mkdirSync(path.dirname(fixture), { recursive: true })
  fs.copyFileSync(path.join(__dirname, 'test', 'fixtures', 'pass.js'), fixture)

  return cwd
}

function cli(t, fixture, flags = [], input = null, cwd = __dirname, args = []) {
  const subprocess = spawn(
    os.execPath(),
    [
      path.join(__dirname, 'bin.js'),
      '--out',
      path.join('build', 'test', fixture),
      ...(flags.includes('--runtime') ? [] : ['--runtime', runtime]),
      ...flags,
      path.join('test', 'fixtures', fixture + '.js'),
      ...args
    ],
    { cwd, stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'inherit'] }
  )

  if (input !== null) subprocess.stdin.end(input)

  let stdout = ''

  subprocess.stdout.on('data', (data) => {
    stdout += data.toString()
  })

  return new Promise((resolve) => {
    subprocess.on('exit', (status) => {
      for (const line of stdout.split('\n')) {
        if (line !== '') t.comment(line)
      }

      resolve({ status, stdout })
    })
  })
}
