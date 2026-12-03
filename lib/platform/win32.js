// A case closing its window must not take the app down with it, and WinUI shuts
// down once its last window has closed unless told to wait.
exports.setup = async (resolve) =>
  [
    `const Application = require(${JSON.stringify(await resolve('bare-win-ui/application'))})\n`,
    `Application.current.dispatcherShutdownMode = Application.DISPATCHER_SHUTDOWN_MODE.ON_EXPLICIT_SHUTDOWN\n`
  ].join('')
