import type { Layout } from '../core/board/layout'
import { isText, latexOf, type Scene, type TextObject } from '../core/board/scene'
import { formulaNow } from '../text/formulas'
import { mathElement } from '../text/page'
import type { ScreenSpace } from '../render3d/screen'

/** All texts of the visible frames for a screen reader, in the order of the picture. Nobody sees this list. */
export function createSpokenTexts(list: HTMLElement) {
  let last: readonly unknown[] = []

  function write(object: TextObject): Node {
    if (object.type === 'text') return document.createTextNode(object.text)
    const formula = formulaNow(latexOf(object))
    if (!formula) return document.createTextNode(object.formula)
    return 'problem' in formula ? document.createTextNode(formula.problem) : mathElement(formula.meaning)
  }

  return {
    update({ frames }: Layout, spaces: readonly ScreenSpace[], scenes: Readonly<Record<string, Scene>>) {
      const texts = frames.filter(({ clip }) => clip)
        .flatMap(placed => spaces.find(one => one.placed === placed)?.frames.map(({ frame }) => frame.id) ?? [placed.frame.id])
        .flatMap(id => (scenes[id] ?? []).filter(isText))
      const ready = texts.map(object => (object.type === 'text' ? object.text : formulaNow(latexOf(object)) ?? object.formula))
      if (ready.length === last.length && ready.every((one, index) => one === last[index])) return
      last = ready
      // A list without anything in it would be announced for nothing
      list.hidden = texts.length === 0
      list.replaceChildren(...texts.map(object => {
        const item = document.createElement('li')
        item.append(write(object))
        return item
      }))
    },
  }
}
