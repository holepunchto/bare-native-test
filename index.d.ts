import { AppDevice, Device } from 'bare-device'
import { BuildOptions as BareBuildOptions, Runtime } from 'bare-build'

/**
 * The `bare-build` options that a run takes, without those that it sets itself. The app is named
 * `Tests` and identified as `to.holepunch.bare.native.test` unless they say otherwise.
 */
type BuildOptions = Omit<BareBuildOptions, 'base' | 'hosts' | 'runtime' | 'out' | 'format'>

interface Options<State = void> {
  /** The directory that `entry` and `out` are relative to. Defaults to the working directory. */
  base?: string
  /** The platform to run on, such as `darwin` or `ios`. Defaults to the current platform. */
  platform?: string
  /**
   * The device to run on, or its name. Defaults to this machine, or to a device of `platform`
   * that is already running.
   */
  device?: AppDevice | string | null
  /**
   * The runtime to build the app with, as a specifier or as the module it names. Defaults to
   * `bare-native/runtime`.
   */
  runtime?: string | Runtime
  /** Where to write the entry point and the app. Defaults to `build/test`. */
  out?: string
  /**
   * Module specifiers to defer resolution of, for modules the tests pull in but that cannot be
   * bundled, such as a coverage reporter that imports Node builtins. Joined with those of `build`.
   */
  defer?: string[]
  /** Environment variables to set for the app. This machine only, and ignored elsewhere. */
  env?: Record<string, string>
  /** Arguments to launch the app with, which follow `Bare.argv[0]` and any the platform needs. */
  args?: string[]
  /**
   * Further options for `bare-build`, for an app that has to be built in a way the other options
   * do not cover, such as one signed with a provisioning profile for an iOS device, which also
   * fixes its `identifier`. A function is called with the device the app is built for, so the
   * options can depend on it.
   */
  build?: BuildOptions | ((context: { device: Device }) => BuildOptions | Promise<BuildOptions>)
  /**
   * Run on this machine once the app is installed, before it is launched, with the device and
   * the app. What it resolves with is handed to `after`.
   */
  before?: (context: { device: Device; app: string }) => State | Promise<State>
  /**
   * Run on this machine once the run is over, whether it completed or bailed, with the device,
   * the app and what `before` resolved with.
   */
  after?: (context: { device: Device; app: string }, state: State) => unknown
  /**
   * Give up on a run that stops making progress for this many milliseconds. Each case has a
   * timeout of its own, so this is only a backstop. Defaults to 5 minutes.
   */
  timeout?: number
}

interface Result {
  /** Whether the run completed its plan with no failures. */
  ok: boolean
  /** The number of tests the run planned, or `null` if it never reported a plan. */
  planned: number | null
  /** The number of tests that reported a result. */
  count: number
  /** The number of tests that failed, not counting those marked as todo. */
  failed: number
}

/**
 * Build the tests at `entry` into an app for a device, launch it there, and stream its TAP output.
 * Resolves with the result of the run, which is `ok` if the TAP output reports a complete run with
 * no failures. How the app itself exits is not taken into account.
 */
declare function run<State = void>(entry: string, opts?: Options<State>): Promise<Result>

declare namespace run {
  export { type BuildOptions, type Options, type Result }
}

export = run
