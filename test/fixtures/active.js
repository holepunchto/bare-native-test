const { spawnSync } = require('bare-subprocess')

console.log('1..1')

let attempts = 0

check()

// The app is activated as part of launching it, which it may not have finished.
function check() {
  if (frontmost() === Bare.pid) console.log('ok 1 - is active')
  else if (++attempts === 50) console.log('not ok 1 - is active')
  else setTimeout(check, 100)
}

function frontmost() {
  const front = spawnSync('/usr/bin/lsappinfo', ['front']).stdout.toString().trim()

  const info = spawnSync('/usr/bin/lsappinfo', ['info', '-only', 'pid', front]).stdout.toString()

  const match = info.match(/pid"?\s*=\s*(\d+)/)

  return match ? Number(match[1]) : -1
}
