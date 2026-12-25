/**
 * How users reach us, and whether a lawyer has checked the texts. `npm run deploy` for visitors reads both, and stops while
 * something is missing. The preview works without them.
 */
export const LEGAL = {
  /** An email address that somebody reads. */
  contact: null as string | null,
  /** The person or company behind the app, with a postal address. Many countries ask for it. */
  operator: null as string | null,
  /** The day from which the texts are valid, as `1 March 2027`. Null: they are drafts. */
  validFrom: null as string | null,
}

export const missingLegal = ({ contact, operator, validFrom }: typeof LEGAL): string[] => [
  ...contact === null ? ['a contact address'] : [], ...operator === null ? ['the name and address of who runs the app'] : [], ...validFrom === null ? ['terms and a privacy policy that a lawyer has checked'] : [],
]
