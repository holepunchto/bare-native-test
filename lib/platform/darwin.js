// An app that went down unexpectedly can be offered its windows back on the
// next launch, behind a modal prompt that blocks the run.
exports.args = ['-ApplePersistenceIgnoreState', 'YES']

// AppKit reports the flag above on every launch.
exports.ignore = [/ApplePersistenceIgnoreState:/]

// AppKit only delivers a press to a window that can become key while the app is
// active, and an app launched in the background cannot activate itself while
// another app is in front.
exports.activate = true
