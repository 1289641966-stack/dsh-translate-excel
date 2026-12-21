/** Error with a stable code and a user-safe message for the HTTP bridge. */
export class PluginError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'PluginError'
    this.code = code
    this.status = status
  }
}
