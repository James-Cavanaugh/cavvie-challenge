/**
 * Invite links: /join#ABCD-EFGH-JKLM opens sign-up with the code filled in.
 * The code sits after "#", which browsers never send, so it stays out of server logs.
 */
export const inviteLink = (code: string, origin = window.location.origin) => `${origin}/join#${code}`;

/** The code in an invite link's "#" part, or "" when there is none. */
export function codeFromHash(hash: string): string {
  const raw = hash.replace(/^#/, "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  return raw.length === 12 ? raw.replace(/(.{4})(?=.)/g, "$1-") : "";
}
