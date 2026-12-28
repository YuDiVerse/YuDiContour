import { TOOLS } from './tools'

/** The keys of the board in words, for the dialog "Keyboard and mouse". What they do is in `keys.ts`. */

export const SHORTCUTS: readonly { title: string; keys: readonly { keys: readonly string[]; text: string }[] }[] = [
  {
    title: 'Make', keys: [
      { keys: ['1', '…', String(TOOLS.length)], text: 'Take a tool' },
      { keys: ['Ctrl', 'Enter'], text: 'Run the code' },
      { keys: ['R'], text: 'Run the code' },
      { keys: ['Ctrl', 'Z'], text: 'Undo' },
      { keys: ['Ctrl', 'Shift', 'Z'], text: 'Redo' },
      { keys: ['Del'], text: 'Delete the selected object, or else the frame' },
      { keys: ['Esc'], text: 'Close the form, make the panel small, go back to the board, or select nothing' },
    ],
  },
  {
    title: 'Look around', keys: [
      { keys: ['W', 'A', 'S', 'D'], text: 'Move over the board, or turn a selected 3D frame' },
      { keys: ['Shift', 'W', 'A', 'S', 'D'], text: 'Move inside a 3D frame' },
      { keys: ['E'], text: 'Nearer' },
      { keys: ['Q'], text: 'Further away' },
      { keys: ['0'], text: 'Show everything' },
      { keys: ['M'], text: 'Fill the board with the selected frame' },
    ],
  },
  {
    title: 'Frames', keys: [
      { keys: ['N'], text: 'Select the next frame' },
      { keys: ['Shift', 'N'], text: 'Select the frame before' },
      { keys: ['←', '↑', '→', '↓'], text: 'Move the selected frame, when the board has the focus' },
      { keys: ['Shift', '←', '↑', '→', '↓'], text: 'Change its size' },
    ],
  },
  {
    title: 'Animation', keys: [
      { keys: ['Space'], text: 'Play or pause, when the board has the focus' },
      { keys: ['←', '→'], text: 'One step back or on, when no frame is selected or it fills the board' },
    ],
  },
  {
    title: 'Objects', keys: [
      { keys: ['←', '↑', '→', '↓'], text: 'Move the selected object, or the new one' },
      { keys: ['Shift', '↑', '↓'], text: 'Move it up and down in 3D' },
      { keys: ['Enter'], text: 'Put it there, or take its next point' },
      { keys: ['Esc'], text: 'Put it back' },
      { keys: ['Alt'], text: 'Hold it while you drag, and nothing pulls the point' },
      { keys: ['Shift'], text: 'Hold it while you drag in 3D, and the point goes up and down' },
    ],
  },
  {
    title: 'Code', keys: [
      { keys: ['Ctrl', 'Space'], text: 'Show the names that fit' },
      { keys: ['Ctrl', 'I'], text: 'Say what the name at the cursor means' },
      { keys: ['Ctrl', 'F'], text: 'Search' },
    ],
  },
  {
    title: 'Windows', keys: [
      { keys: ['\\'], text: 'Open or close the panel' },
      { keys: ['?'], text: 'This list' },
      { keys: ['Esc', 'Tab'], text: 'Leave the code editor. Tab alone writes spaces there' },
    ],
  },
]
