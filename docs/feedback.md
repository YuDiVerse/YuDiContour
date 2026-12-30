# Feedback of 26 December 2026

The owner tested the preview and wrote ten wishes into the notebook, space "YuDiVerse Contour", note "Features". This page says what is there already, what was found out, and which phase does the rest. The owner decided on the same day that **all of it comes before the launch**.

## The wishes

| # | Wish | Today | Phase |
|---|---|---|---|
| 1 | Drag objects on the frame | **Done in phase 20.** The tip of a vector, a point, a text and the columns of a matrix move with mouse, finger and keys, in 2D and 3D, and the numbers in the code follow. A new vector needs two clicks | [20](phases/phase-20-drag-and-place.md) |
| 2 | Other coordinate systems | **Done in phase 19.** Polar, logarithmic, cylindrical and spherical coordinates, and own formulas. Everything drawn in the frame follows, and a button shows the same with straight axes | [19](phases/phase-19-coordinates.md) |
| 3 | No older versions without an account | **Done in phase 16.** The button appears only for a board that is in an account, a test checks it, and the help says why | [16](phases/phase-16-limits-and-links.md) |
| 4 | Better text overlay | Texts are elements of the page above the picture, so nothing can ever hide them | [18](phases/phase-18-text.md) |
| 5 | Shared links with a preview or an iframe | **Done in phase 16.** A pasted link becomes the board itself on every website that asks for oEmbed, such as WordPress. Share shows how the link looks in a messenger, and has the code for a page of one's own. Other websites see it only after the launch, because the preview is behind a login | [16](phases/phase-16-limits-and-links.md) |
| 6 | Storage for the administrator, used and free | **Done in phase 16.** `/admin` shows both bars without a click, and the accounts that use most. The one for the files needs a token, see step 15 in [accounts.md](accounts.md) | [16](phases/phase-16-limits-and-links.md) |
| 7 | Formula editor with a circle at the pointer | Nothing. Formulas are typed | [23](phases/phase-23-formula-editor-trial.md), then [24](phases/phase-24-formula-editor.md) |
| 8 | Animation in Python, in the style of Manim | Since phase 21 `play` moves, turns, colours and changes objects, and a player below the board goes both ways. Since phase 22 formulas change into others sign by sign, the space, the axes, the view and the camera can move, a form does it without Python, and nearly every lesson has animations | [21](phases/phase-21-animation.md), [22](phases/phase-22-animation-forms.md) |
| 9 | Limits: guests, accounts, objects | **Done in phase 16.** 2 boards for guests and 25 for accounts, with a question before the next one. All frames of a board together have at most 4,000 objects and 1,000,000 points | [16](phases/phase-16-limits-and-links.md) |
| 10 | IntelliSense | **Done in phase 17.** Completes modules, own variables and functions, and members such as `np.linalg.` and `a.`, shows the arguments while one types, says what a name means, and marks mistakes before a run. Also knows SciPy, SymPy, pandas and scikit-learn, before a run too | [17](phases/phase-17-intellisense.md) |

## What the owner decided

- **Dragging** moves what is there. For something new one chooses what it is, and then sets the point where it belongs.
- **Coordinates**: polar, cylindrical, spherical, logarithmic, and a mapping of one's own.
- **Texts** have to be real objects that can be behind others, with another font and more control, also in 3D.
- **Guests** have 2 boards of their own. They can play with a lesson and read its code, but not change it.
- **Accounts** have 25 boards. A changed lesson counts as one. When the account is full, lessons are read-only. They can share 3 boards at a time, until there are subscriptions.
- **Animation** gets functions of our own in the style of Manim. Code of Manim itself does not run.

## What was found out

Measured on the development computer on 26 December 2026. These were short trials and no benchmarks.

**Texts.** The lessons show numbers of an axis that are crossed out by the base vector, a legend that covers a number, and a label on the tip of its arrow. KaTeX is not the reason, but it only makes elements for the page ([options](https://katex.org/docs/options)), and these cannot be behind anything. [MathJax 4](https://docs.mathjax.org/en/latest/output/svg.html) gives the outline of each sign:

| | KaTeX 0.19 | MathJax 4.1, with only the parts that we need |
|---|---|---|
| Time for a formula, median | 0.2 ms | 0.8 ms |
| Download, compressed | 77 KB and up to 296 KB of fonts | about 130 KB and 155 KB for the font Fira |
| Result | Elements of the page | Outlines, and each part says which LaTeX it is (`data-latex`) |
| Fonts | One, with serifs | Eleven. Fira has no serifs and fits the app |

The outlines serve three wishes at once: texts as objects, formulas that change into others, and parts of a formula that one can drag. So phase 18 comes before those.

**IntelliSense.** Jedi is a part of Pyodide and has 1.7 MB. Pyright for the browser (`browser-basedpyright`) has 3.2 MB compressed and would be one more worker. In Pyodide, Jedi needs 0.2 to 1.2 seconds for the first question about something and mostly 1 to 120 ms after that. From the text alone it knows nothing about `np.array(...)`. With the values of the last run it offers all 166 members of an array.

**Links.** Slack and Discord show a card and never an iframe ([Slack](https://docs.slack.dev/messaging/unfurling-links-in-messages), [Discord](https://docs.discord.com/developers/link-previews/overview.md)). WordPress makes an iframe of a pasted link when the page offers [oEmbed](https://oembed.com/), and [locks it in a sandbox](https://developer.wordpress.org/advanced-administration/wordpress/oembed/). Notion asks the service [Iframely](https://iframely.com/docs/providers). Google Sites takes the address of any page that allows it. Embedly wants $99 once, so it is not in the plan.

**Animation.** [manim-web](https://github.com/maloyan/manim-web) is a port to TypeScript with its own renderer and no Python, so it does not fit into frames, sliders and our 3D. When Python describes the states and the app calculates what lies between them, the picture at each time is known. Going back, jumping and playing in a shared board without Python follow from that.

**A ring at the pointer.** The hand finds a direction quickly, but [accuracy falls with more than 8 entries](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/11/Zone-Polygon-Menus-CHI-2006.pdf). [MathLive](https://github.com/arnog/mathlive) is a finished formula field (230 KB compressed), and its description says nothing about dragging parts.
