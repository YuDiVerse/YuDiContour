import { packContent, type Content } from '../../src/core/board/content'
import { joinShare } from '../../src/core/board/shareFile'
import { packScenes } from '../../src/core/board/snapshot'
import { jpeg, webpOf } from '../core/board/images'

/** What the browser of the owner sends to share a board. */
export const shareFileOf = async (content: Content, data: Uint8Array<ArrayBuffer> | null = null) => joinShare({ data,
  content: await packContent(content), scenes: (await packScenes({ a: [{ type: 'vector', color: '#ff0000', start: [0, 0], end: [1, 1] }] }))!,
  light: webpOf(960, 600), dark: webpOf(960, 599), card: jpeg(1200, 630),
})
export const MARK = 'a'.repeat(64)
