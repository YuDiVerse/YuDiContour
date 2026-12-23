/**
 * Takes away what the code of a user could use to reach something outside. The content policy already
 * forbids other addresses. This closes what the policy cannot: the storage of this origin, where one
 * board could leave something for the next one, and more workers.
 *
 * It is a list of what stays, so a new function of a browser is closed without a change here.
 */

const KEPT = new Set((
  // The language
  'globalThis undefined NaN Infinity Object Function Array Number String Boolean Symbol BigInt Math JSON Intl Reflect Proxy Promise ' +
  'RegExp Date Map Set WeakMap WeakSet WeakRef FinalizationRegistry Iterator Atomics Temporal parseFloat parseInt isNaN isFinite ' +
  'escape unescape encodeURI encodeURIComponent decodeURI decodeURIComponent eval ' +
  'Error EvalError RangeError ReferenceError SyntaxError TypeError URIError AggregateError SuppressedError ' +
  'DisposableStack AsyncDisposableStack ArrayBuffer SharedArrayBuffer DataView Int8Array Uint8Array Uint8ClampedArray ' +
  'Int16Array Uint16Array Int32Array Uint32Array Float16Array Float32Array Float64Array BigInt64Array BigUint64Array ' +
  // What Pyodide and this worker use
  'WebAssembly TextEncoder TextDecoder URL Blob Response Headers AbortController AbortSignal DOMException Event EventTarget MessageEvent ' +
  'MessageChannel MessagePort console crypto performance self location navigator constructor onmessage onerror ' +
  'setTimeout clearTimeout setInterval clearInterval queueMicrotask structuredClone atob btoa ' +
  'addEventListener removeEventListener dispatchEvent'
).split(' '))
const KEPT_OF_NAVIGATOR = new Set(['constructor', 'userAgent', 'language', 'hardwareConcurrency'])

/** Removes everything else from the object and from what it inherits from. */
function keepOnly(object: object, names: Set<string>): void {
  for (let level: object | null = object; level && level !== Object.prototype; level = Object.getPrototypeOf(level) as object | null) {
    for (const name of Object.getOwnPropertyNames(level)) {
      if (names.has(name) || Reflect.deleteProperty(level, name)) continue
      // Some cannot be deleted, but have no use without a value
      Reflect.defineProperty(level, name, { value: undefined })
    }
  }
}

/** Closes them for good, except `fetch`, which the result gives back for the time of its task. */
export function closeDoors(scope: typeof globalThis): <T>(task: () => Promise<T>) => Promise<T> {
  const { fetch } = scope
  keepOnly(scope.navigator, KEPT_OF_NAVIGATOR)
  keepOnly(scope, KEPT)
  return async task => {
    scope.fetch = fetch
    try {
      return await task()
    } finally {
      Reflect.deleteProperty(scope, 'fetch')
    }
  }
}

/**
 * What `import js` gives in Python. Pyodide itself needs the timers. This is not a border, because
 * other objects lead to the rest. It only keeps the names of the browser out of the way.
 */
export const allowedGlobals = ({ setTimeout, clearTimeout, setInterval, clearInterval, Object, Array, Map, Set, Math, Date, Promise, Uint8Array, Float64Array }: typeof globalThis) =>
  ({
    setTimeout: setTimeout.bind(globalThis), clearTimeout: clearTimeout.bind(globalThis),
    setInterval: setInterval.bind(globalThis), clearInterval: clearInterval.bind(globalThis),
    Object, Array, Map, Set, Math, Date, Promise, Uint8Array, Float64Array,
  })
