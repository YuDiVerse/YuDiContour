import { createApp } from './app'
import { FIREBASE } from './firebase'
import { googleKeys } from './keys'
import { checkToken } from './token'

const findKey = googleKeys()

export default createApp({ firebase: FIREBASE, readToken: (token, project) => checkToken(token, project, findKey) })
