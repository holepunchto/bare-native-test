console.log('1..1')
console.log(
  JSON.stringify(Bare.argv.slice(-2)) === '["--flag","a b"]'
    ? 'ok 1 - sees args'
    : 'not ok 1 - sees args'
)
