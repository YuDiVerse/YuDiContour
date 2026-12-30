/** Enough of a picture for the checks of the server. */
export const webp = (size = 20) => Uint8Array.from([...new TextEncoder().encode('RIFF0000WEBP'), ...Array<number>(size).fill(1)])
