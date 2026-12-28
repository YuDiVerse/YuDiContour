/** What a board may contain. Checked for every import, load and change, so one place decides. */
/** Pixels for a unit of the board at a zoom of 100%. Texts have their size by this too. */
export const UNIT_PIXELS = 50

export const LIMITS = {
  /** Of somebody without an account. They are only in one browser, so only the app counts them */
  guestBoards: 2,
  /** Of an account, and as many again in its trash. The server counts them with the number that the account has */
  accountBoards: 25,
  /** Of an account, at the same time. The server counts them */
  sharedBoards: 3,
  frames: 100,
  /** Frames inside each other */
  depth: 10,
  codeBytes: 50 * 1024,
  boardBytes: 512 * 1024,
  parameters: 50,
  lessonSteps: 30,
  /** Of the title and of the text of one step */
  lessonTitle: 100,
  lessonText: 2_000,
  nameLength: 100,
  frameNameLength: 60,
  /** The largest coordinate. Far beyond it, numbers cannot tell two neighbouring units apart */
  coordinate: 1e12,
  /** Pixels for one unit */
  boardZoom: [1e-6, 1e6],
  /** How much larger a frame shows its content */
  frameZoom: [1e-6, 1e6],
  /** From a 3D camera to the point it looks at, in units */
  cameraDistance: [1e-6, 1e9],
  gridStep: [0.25, 20],
  /** Of one formula of a mapping, in characters */
  mappingLength: 300,
  logarithmBase: [1.01, 1000],
  objectsPerRun: 2000,
  pointsPerRun: 500_000,
  /** Of the animation of a frame: how long it is, how many times it plays something, and how many states all of its things have */
  animationSeconds: 600,
  animationSteps: 500,
  animationStates: 20_000,
  /** Of all frames together, see `amount.ts` */
  objectsPerBoard: 4000,
  pointsPerBoard: 1_000_000,
  /** Of all formulas and texts of a run, and of a board. Making the outlines of 10,000 can take a second, a part of it for each picture */
  textCharacters: 50_000,
  /** Of the LaTeX of one formula, or of one text */
  formulaLength: 5_000,
  /** Of the parts of a formula that have a colour, a frame or a name for an animation */
  formulaParts: 50,
  /** From a point to its text, in pixels */
  textDistance: 1_000,
  /** Of the text that says what one call drew */
  aboutLength: 200,
  /** Of one text in a legend, and of everything that it explains */
  legendText: 60,
  legendEntries: 12,
  legendColours: 16,
  /** Numbers at a bent grid */
  gridLabels: 200,
  /** Tables of data, which lie beside the board. The bytes are those of the file, and of the text that is kept */
  tables: 10,
  dataBytes: 10 * 1024 * 1024,
  /** Of all data in one account */
  accountData: 50 * 1024 * 1024,
  dataRows: 100_000,
  dataColumns: 100,
  tableName: 40,
  columnName: 60,
  dataCell: 200,
  /** The code of a frame stops after this time. Loading packages does not count */
  runSeconds: 10,
  loadSeconds: 60,
} as const

export const byteLength = (text: string) => new TextEncoder().encode(text).length
