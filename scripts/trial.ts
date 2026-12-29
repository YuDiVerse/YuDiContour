// Adds the trial of the formula editor (phase 23) to a build that is not for visitors. It is a build of its own: as one
// more page of the app it would split the code of the board into more files, and the board would start later.
import { build } from 'vite'
import { hasTrial } from './places.ts'

if (hasTrial(process.env.VITE_APP_ORIGIN)) await build({ mode: 'trial' })
