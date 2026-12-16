/** What a verified token says about the caller, and nothing the provider could get wrong for us. */
export interface Identity {
  /** The identity provider's stable user id (the token `sub`). Matches `users.external_id`. */
  subject: string;
  /** Lowercased. Trust it only when `emailVerified` is true. */
  email?: string;
  emailVerified: boolean;
  name?: string;
  /** When the token stops being valid. Long-lived connections must end by then. */
  expiresAt: Date;
}
