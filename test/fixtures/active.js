const Application = require('bare-app-kit/application')

console.log('1..1')

let attempts = 0

check()

// The app is activated as part of launching it, which it may not have finished.
function check() {
  if (Application.active) console.log('ok 1 - is active')
  else if (++attempts === 50) console.log('not ok 1 - is active')
  else setTimeout(check, 100)
}
