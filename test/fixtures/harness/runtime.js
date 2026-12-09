const os = require('bare-os')

const platform = os.platform()

const runtime = require(
  {
    darwin: 'bare-app-kit/runtime',
    linux: 'bare-gtk/runtime',
    win32: 'bare-win-ui/runtime'
  }[platform]
)

exports.prebuilds = runtime.prebuilds

exports.harness = {
  [platform]: require.resolve('./setup')
}
