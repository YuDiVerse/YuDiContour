# Project review

Reviewed on 23 December 2026 at commit `74a1111`, about 21,600 lines of components, hooks and utilities. Phases remove items from this list as they fix them.

**Tested** means that the defect was reproduced by running the code. **Read** means that it follows from the source and was not run.

## Verdict

The idea works: frames with their own base vectors, driven by Python, are a good way to teach linear algebra and calculus. The review found four problems that had to be solved before anyone else uses it. All four are solved: code of a board could reach the whole page, several calculations were wrong, an endless loop froze the page, and 3D did not show what the code draws.

Phase 7 replaced the last of the old code. The concept and the names of the functions stayed, and the look is new.

## Reviews before the launch

On 25 December 2026, at commit `72f0ca9`, three reviews looked at the whole app: security, maths and rendering. Those who made the last two did not know the results of earlier reviews. The tables have what was found and fixed. What is open stands below them, and nothing there is critical or high.

A review of the changes themselves then found six more mistakes, all repaired in `e2e5423`: an account at its limit for the day could not end the sharing of a board, one full account could stop a restore, copies of the database could stay too long, a heat map in a very thin frame stopped the drawing, a p-value for a huge count needed all of the memory, and the list of boards did not say that the server rests.

A review of phase 16 on 27 December 2026 found nine mistakes, all repaired in `b8363fc`. The heaviest: many large shared copies at the same time could have used up the memory of the Worker, a weekly copy from before a new column could not be restored, a full account could copy a shared board in a browser that had never seen its list, and a lesson waited up to four seconds for the account.

### Security

Nothing critical. The review used the API as a signed-in user, as a stranger and as the owner, and read the sandbox, the pages of shared boards and the MCP server. The hostile boards of phase 11 still do no harm.

| Found | Weight | Now |
|---|---|---|
| One account could fill the free 500 MB of the database: 200 boards with ten versions each and as many again in the trash | High | An account has room for 20 MB of boards |
| One account could write the free 100,000 rows of a day, with saves below the limit for a minute | High | 5,000 rows a day for each account |
| Two requests to share at the same time left files in R2 that nothing pointed to | Medium | The daily cleaning finds them, and the second request loses |
| Files stayed when an account was deleted while something was being uploaded | Medium | The same cleaning |
| The limits for an address are counted inside the Worker, so refused requests use up the free 100,000 too | Medium | Open, see below |
| How large a request may be was decided by the end of its address. Arrays with holes passed the check of a scene | Low | Each address says it for itself, and holes are refused |
| The files for visitors had no licences of the libraries | Low | `licences.txt` is made by the build, which stops when one is missing |

### Mathematics

Every drawing function was calculated again with SciPy, SymPy or by hand, with other inputs than the tests have. Nothing critical. **Correct:** 3,000 random conics, the transforms of nested and skewed frames, integrals and differential equations with known solutions, and the breaks of plots.

| Found | Weight | Now |
|---|---|---|
| `plot_derivative` gave numbers where the function has no value, such as `log(x)` for x below 0 | High | Nothing is drawn there |
| The limits of a distribution with a million degrees of freedom took 36 seconds | High | Below 0.4 seconds |
| A column with the same number everywhere gave a huge t, a correlation of 1 or a group, because of rounding | High | An error or a message says that it is constant |
| `draw_least_squares` was far beside the best line for years or CO₂ in the thousands | High | The best line |
| The p-value of a chi-squared and an F test took both sides | Medium | The right side, as in textbooks. `side` chooses another one |
| Conics far from 0 got a wrong name, and nearly equal eigenvalues were taken as one | Medium | Both are measured against the error of rounding |
| Messages said "is never zero", also where a fine curve was missed | Medium | They say what was looked at, and that something very small needs a higher resolution |
| The other ones of medium and low weight, on limits, thin densities, impossible counts, `0,123` in tables, tails of Poisson, box plots | – | Fixed, each with a test in `tests/sandbox/edges.test.ts` |

### Rendering

Points were followed from Python to the pixel, and the browser's process for the graphics was ended while the app ran. Nothing critical. **Correct:** picking, numbers at the axes, exported pictures, memory after deleting frames, and an idle board, which draws nothing.

| Found | Weight | Now |
|---|---|---|
| "Show everything" in a frame that fills the window ignored what is in it and its base vectors | High | Fits the content |
| After a restart of the graphics process the board stayed black until somebody touched it | High | It draws itself again |
| 3D frames stayed empty after the same restart | High | They get a new renderer, see `e2e/restart.3d.spec.ts` |
| Formulas vanished in 2D frames with large units | High | Their size follows the frame and not the unit |
| Lines without an end stopped at 100,000 | High | They go 10,000 times farther than what one sees |
| Lines of shared boards were up to 37 pixels off after a deep zoom | High | Objects with up to 100 points keep all digits |
| Transparent curves in 3D were nearly opaque | High | Each pixel is painted once |
| Transparent points hid what is behind them. Small boards stayed tiny in "Show everything". Hidden frames were calculated before visible ones. Arrow keys ignored the base vectors. Cells of heat maps moved after a deep zoom. A zoom built surfaces again. A click took the floor in front in place of the thing behind it | Medium | Fixed |
| Widths of numbers before the font was there, names of turned frames outside of their parent, 3D made again after every setting, screens with other pixels, colours in SVG | Low | Fixed |

## Open

| What | Weight | Why it stays |
|---|---|---|
| Refused requests of one address count for the free 100,000 a day | Medium | Only a rule in the Cloudflare dashboard stops them before the Worker. The steps are in [accounts.md](accounts.md), step 14 |
| Numbers of the y axis lie on the axis and its base vector when the axis is near the left border of its frame, such as in the lesson "Which direction says the most?" from step 4 on. A legend covers numbers in the same lesson | Medium | Phase 18 |
| Texts lie above everything in 3D, also when a surface is in front of them | Medium | Phase 18. They are elements of the page, see decision 31 |
| A hidden shared board can be made again with a new link | Low | An administrator can block the account |
| `hideKeys` looks at a text once for each kind of key, so its time grows with both | Low | 512 KB is the limit of a board, and that takes milliseconds |
| Trusted Types are not turned on | Low | KaTeX, CodeMirror and Three.js would need a policy each. The content policy allows no inline script |
| Seven messages of `npm audit` of medium weight | Low | All of them are in tools of the development, and none is in what visitors get |
| `fit_polynomial(…, 30).coefficients` are useless as powers of x | Low | The curve itself is right, because it is calculated in another way |
| `plot_levels(levels=[])`, and `draw_regions` with only empty values, draw nothing without a message | Low | – |
| `Network.predict` gives a group for a row with an empty value | Low | – |
| `integral` misses a box with a width of 0.0002, and `plot_solution` a pulse of 0.001, without a message | Low | No method that takes samples finds everything |
| Lines of `plot_implicit` that are nearer to each other than the cells are reported, but not drawn | Low | A higher resolution shows them |
| Transparent points of one cloud with several colours are not sorted by distance | Low | It changes the mixture of two colours a little |
| A picture of a part of the board leaves out a frame that lies outside of its parent | Low | – |

## Tests and tools

At the start 10 of 456 unit tests failed. All ten were out of date: the code had changed on purpose and the tests had not. There was no lint configuration and no browser test. This is repaired, see `npm run verify`.

The unit tests hid real defects because many of them only check that something exists. For example, one test accepts either result of a selection. The phases replace them with tests against known answers.

## Not checked

Real phones and tablets, and 3D on another graphics card than the Intel Arc of the development computer. Touch and small screens were only checked in Chromium, with simulated fingers and seven window sizes. No screen reader was used: axe and the tests check names, roles and announcements. 

Firefox and WebKit, the engine of Safari, ran 81 browser tests of the board, 3D, the lessons, data, export, the sandbox and the assistant on 25 December 2026. Firefox passed all of them. WebKit passed 80, and the last one, pinching with two fingers, needs a tool that only Chromium has. The tests of the cloud and of the phone ran in Chromium only. Safari itself, on a Mac or an iPhone, was not tried.
