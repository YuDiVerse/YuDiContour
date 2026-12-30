import { findPackageJSON } from 'node:module'
import { join } from 'node:path'

/** Where the letters of other alphabets are. In the clean copy that is checked before a push, the packages are farther up. */
const own = new URL('../package.json', import.meta.url)
export const fontParts = { 'font-parts': join(findPackageJSON('@mathjax/mathjax-stix2-font', own)!, '../mjs/svg/dynamic') }
