// A case closing its window must not take the app down with it, and GTK quits
// an application once it has no windows unless something holds it.
exports.setup = async (resolve) =>
  `require(${JSON.stringify(await resolve('bare-gtk/application'))}).getDefault().hold()\n`
