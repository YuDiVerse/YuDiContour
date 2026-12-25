import type { Start } from './starter'
import type { ColumnAbout } from './table'

/** The data that everybody has. The files are in `sandbox/datasets`. */

export interface Dataset {
  name: string
  title: string
  text: string
  /** Who made it, and where it is. */
  source: string
  address: string
  licence: string
  rows: number
  /** The first picture of it. */
  start: Start
  columns: readonly ColumnAbout[]
}

const numbers = (...names: string[]): ColumnAbout[] => names.map(name => ({ name, kind: 'number' }))
const text = (name: string): ColumnAbout => ({ name, kind: 'text' })

export const DATASETS: readonly Dataset[] = [
  {
    name: 'penguins', title: 'Penguins of the Palmer islands', rows: 344,
    text: 'Three species with the size of the bill in mm, of the flippers in mm, and the mass in g. Some values are missing.',
    source: 'A. M. Horst, A. P. Hill and K. B. Gorman: palmerpenguins, 2020', address: 'https://allisonhorst.github.io/palmerpenguins/', licence: 'CC0',
    start: { x: [172, 231], y: [2700, 6300], code: [
      "data = dataset('penguins')",
      "scatter(data['flipper length'], data['body mass'], group=data['species'])",
      "name_axes('flipper length in mm', 'body mass in g')",
    ].join('\n') },
    columns: [text('species'), text('island'), ...numbers('bill length', 'bill depth', 'flipper length', 'body mass'), text('sex')],
  },
  {
    name: 'co2', title: 'Carbon dioxide in the air', rows: 67,
    text: 'The mean of each year on Mauna Loa in parts per million, from 1959 to 2025.',
    source: 'X. Lan (NOAA GML) and R. Keeling (Scripps Institution of Oceanography)', address: 'https://gml.noaa.gov/ccgg/trends/', licence: 'Free for everybody',
    start: { x: [1959, 2025], y: [315.98, 427.35], code: [
      "data = dataset('co2')",
      "scatter(data['year'], data['ppm'])",
      "name_axes('year', 'carbon dioxide in ppm')",
    ].join('\n') },
    columns: numbers('year', 'ppm'),
  },
  {
    name: 'wine', title: 'Wines from three kinds of grape', rows: 178,
    text: 'Thirteen measured values in very different units. Good for principal components.',
    source: 'S. Aeberhard and M. Forina: Wine, UCI Machine Learning Repository, 1992', address: 'https://archive.ics.uci.edu/dataset/109/wine', licence: 'CC BY 4.0',
    start: { x: [11.03, 14.83], y: [0.34, 5.08], code: [
      "data = dataset('wine')",
      "scatter(data['alcohol'], data['flavanoids'], group=data['cultivar'], title='Grape')",
      "name_axes('alcohol in %', 'flavanoids')",
    ].join('\n') },
    columns: [text('cultivar'), ...numbers(
      'alcohol', 'malic acid', 'ash', 'alcalinity of ash', 'magnesium', 'total phenols', 'flavanoids', 'nonflavanoid phenols', 'proanthocyanins',
      'color intensity', 'hue', 'od280/od315', 'proline',
    )],
  },
  {
    name: 'tumors', title: 'Cells of breast tumors', rows: 569,
    text: 'Ten measured values of cells under a microscope, and whether the tumor was malignant. 357 were benign and 212 malignant.',
    source: 'W. Wolberg, O. Mangasarian, N. Street and W. Street: Breast Cancer Wisconsin (Diagnostic), UCI Machine Learning Repository, 1993. Only the ten means',
    address: 'https://archive.ics.uci.edu/dataset/17/breast+cancer+wisconsin+diagnostic', licence: 'CC BY 4.0',
    start: { x: [6.981, 28.11], y: [0, 0.2012], code: [
      "data = dataset('tumors')",
      "scatter(data['radius'], data['concave points'], group=data['diagnosis'])",
      "name_axes('radius', 'concave points')",
    ].join('\n') },
    columns: [text('diagnosis'), ...numbers(
      'radius', 'texture', 'perimeter', 'area', 'smoothness', 'compactness', 'concavity', 'concave points', 'symmetry', 'fractal dimension',
    )],
  },
  {
    name: 'anscombe', title: 'Four sets of Anscombe', rows: 44,
    text: 'Four small sets with the same means, variances, correlation and line, and very different pictures.',
    source: 'F. J. Anscombe: Graphs in Statistical Analysis, The American Statistician 27, 1973', address: 'https://doi.org/10.1080/00031305.1973.10478966', licence: 'Numbers from a paper',
    start: { x: [3, 15], y: [1, 14], code: [
      "data = dataset('anscombe')",
      "one = data.where(data['set'] == 'I')",
      "scatter(one['x'], one['y'])",
      "draw_regression(one['x'], one['y'])",
      "name_axes('x', 'y')",
    ].join('\n') },
    columns: [text('set'), ...numbers('x', 'y')],
  },
]
