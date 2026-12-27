export type MobileStatus = {
  /** The setting is on. */
  enabled: boolean
  /** The server is listening on the Tailscale address. */
  running: boolean
  address: string
  /** Pairing link with the token in the fragment, so it never reaches a server log. */
  url: string
  /** Why the server is not running while the setting is on. */
  reason: string
  /** Phones connected right now. */
  clients: number
}
