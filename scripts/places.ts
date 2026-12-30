/** Where the app runs on Cloudflare. The names of the Workers and the databases are in `wrangler.jsonc`. */

export interface Place {
  app: string
  /** Python runs here. No other page may use this address, and nobody sets a cookie for the domain of both. */
  sandbox: string
  /** From the settings of the Firebase project, see docs/accounts.md. All of it is public. The key only names the project and allows nothing. */
  firebase: { project: string; key: string; domain: string }
}

const firebase = (project: string, key: string): Place['firebase'] => ({ project, key, domain: `${project}.firebaseapp.com` })

/**
 * Each has its own Firebase project. Deleting an account deletes the Firebase user, and with a shared project
 * that would leave a row in the database of the other place that nobody can delete any more.
 */
export const PLACES: Record<'preview' | 'production', Place> = {
  production: { app: 'https://contour.yudiverse.tech', sandbox: 'https://contour-sandbox.yudiverse.tech', firebase: firebase('yudiverse-contour-prod', 'AIzaSyDyJKv4AU1To7708B-DLqWJg24KGsKgRhQ') },
  preview: { app: 'https://contour-preview.yudiverse.tech', sandbox: 'https://contour-preview-sandbox.yudiverse.tech', firebase: firebase('yudiverse-contour-preview', 'AIzaSyCZ7hiyOvZjPYPME8hLKyRMBL-eAbWjeF4') },
}

/** The trial of the formula editor, phase 23, is not for visitors. `app` is the origin that a build is for, and nothing on this computer. */
export const hasTrial = (app: string | undefined) => app !== PLACES.production.app
