// The files of the app that the Worker uses too are made for Vite.

/** The source of the drawing functions as text, see `rules` in wrangler.jsonc. */
declare module '*.py?raw' {
  const text: string
  export default text
}

interface ImportMeta { readonly env: { readonly BASE_URL: string } }
