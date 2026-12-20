# The Aictors brand

Aictors is a trademark of Turnout Labs Ltd. This page is the source for how Aictors looks and sounds: the landing page (`site/`), Aictors Studio and the viewer (`src/ui.html`), run reports (`src/report.ts`), the marks (`src/brand.ts`) and the plugin icon all follow it. Change it here first, then in those files, in the same pull request.

## The idea

Actors work from a script. An Aictors run is one: an actor with a brief goes through a scene (your product), says what they think, and a director marks the page up in coloured pencil, a pass here, a fail there, with the evidence in the margin.

So the brand borrows from the screenplay and its revision pages, not from software dashboards:

- **Revision colours.** When a film script is revised, the changed pages are printed on coloured paper in a fixed order: white, blue, pink, yellow, green, goldenrod. Aictors uses those colours as tints, one per actor or run, so a stack of runs looks like a stack of revised pages.
- **Pencil marks for verdicts.** Pass, fail and unsure are set like a director's notes: a stamped word in a pencil colour, with the evidence next to it.
- **Courier for script elements only.** Screenplays are set in Courier. Aictors uses it where the content is script-shaped (the run page on the landing page, scene headings), never for interface labels or body text.

Spend the boldness on the script page. Everything around it stays plain: one sans, navy ink, generous space.

## Marks

The glyph is a persona, a head over shoulders, with a check mark in place of a face: an AI user who brings back a verdict.

| File                                                                | Use                                                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `docs/brand/aictors-icon.svg`, `site/favicon.svg`                   | App icon and favicon: the glyph on a navy tile, head in revision blue, shoulders in white. |
| `docs/brand/aictors-icon-512.png`, `plugin/.claude-plugin/icon.png` | The icon as a 512px PNG, for the plugin and anywhere SVG is not accepted.                  |
| `docs/brand/aictors-glyph-ink.svg`, `-paper.svg`                    | The glyph alone in one colour: ink on light grounds, white on dark.                        |
| `docs/brand/aictors-lockup-ink.svg`, `-paper.svg`                   | Glyph and wordmark. The wordmark is `aictors`, lowercase, heavy, tightly set.              |

Rules:

- Do not redraw the glyph, change its proportions, outline it, add effects or put it in another shape.
- One colour per lockup. The two-colour treatment belongs to the icon only.
- Keep clear space around a mark of at least half the glyph's height.
- The minimum size is 16px for the icon and 20px high for the lockup.
- In running text the name is **Aictors**, capitalised. The lowercase `aictors` is the wordmark and the package and command name.

## Colour

| Token              | Hex       | Role                                                          |
| ------------------ | --------- | ------------------------------------------------------------- |
| Ink                | `#1D2340` | Text, primary buttons, the icon tile. Navy, never pure black. |
| Ink soft           | `#545B78` | Secondary text.                                               |
| Paper              | `#FFFFFF` | Cards and the script page's stamps.                           |
| Desk               | `#F5F7FB` | Page background in light mode.                                |
| Rule               | `#DCE1EC` | Borders and dividers.                                         |
| Night              | `#12162B` | Page background in dark mode, the desk at night.              |
| Revision blue      | `#CFE0F5` | The current run, the icon's head, the main tint.              |
| Revision pink      | `#F7D3DD` | Tint.                                                         |
| Revision yellow    | `#F6ECA8` | Tint.                                                         |
| Revision green     | `#D3EBC9` | Tint.                                                         |
| Revision goldenrod | `#EFD38A` | Tint.                                                         |
| Pass               | `#1F7A4D` | Pass verdicts.                                                |
| Fail               | `#C8322B` | Fail verdicts and errors.                                     |
| Unsure             | `#946200` | Inconclusive, skipped and errored checks, warnings.           |
| Pencil             | `#2F5FD0` | Focus rings and links on light grounds; `#8FB0FF` on dark.    |

Rules:

- Revision colours are identity, never status. Do not use green paper to mean pass.
- Verdict colours are for verdicts and errors only.
- The script page stays paper-coloured in dark mode: a sheet on a dark desk.
- Text on a revision colour is always Ink.

The product UI uses the same palette as OKLCH tokens in `src/ui.html` (`--foreground`, `--primary`, `--accent` and the rest), which `src/report.ts` repeats. In dark mode the primary button turns revision blue with ink text.

## Type

| Role    | Stack                                                                         | Setting                                                                           |
| ------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Display | the system sans (`ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto`) | Weight 800, tracking about -0.04em, line height 1 to 1.1.                         |
| Body    | the same sans                                                                 | 15 to 17px, line height 1.5 to 1.6, lines under 80 characters.                    |
| Script  | `Courier Prime, Courier New, Courier, monospace`                              | Script elements only: scene headings (uppercase, bold), character cues, dialogue. |
| Code    | `ui-monospace, SF Mono, Menlo, Consolas`                                      | Commands, paths and file contents.                                                |

Nothing loads a web font: the landing page's content security policy and the package's no-network rule both forbid it.

## Shape and motion

- Radii: 4px for script pages, 5px for verdict stamps, 6 to 10px for controls and cards.
- Script pages may sit slightly rotated in a stack; nothing else is rotated except stamps (about -3 degrees).
- Shadows are navy-tinted and only on paper that sits on the desk.
- Motion answers an action (a press, a drawer opening). Respect reduced motion. No entrance animations.

## Voice

Plain and specific, in the second person, British English in docs and prose. Say what the product does, not how good it is.

- Write for designers and design teams. Lead with what they see and learn, and keep how it works (MCP, ports, file formats) for the reference pages.
- Name things the way the files do: actors, checklists, checks, runs, verdicts, evidence.
- The thing under test is "your product", on "your computer". An actor is "an AI persona", and it "plays" a role: your coding agent or your model plays the actor.
- Commands are written as they are typed: `/aictors:run <checklist>` in Claude Code, `npx aictors studio` in a terminal.
- Sentence case everywhere: headings, buttons, labels.
- A verdict always comes with its evidence: "Fail: Delivery £4.95 first appears on the payment step."
- Buttons say what happens: "Run checklist", "Open report".
- Errors say what went wrong and how to fix it, without apology.
- No em dashes. Use commas, colons, parentheses or full stops.

## Where it lives

| Surface                       | File                                  |
| ----------------------------- | ------------------------------------- |
| Landing page, aictors.app     | `site/index.html`, `site/favicon.svg` |
| Aictors Studio and the viewer | `src/ui.html` (tokens at the top)     |
| Run reports                   | `src/report.ts` (`CSS`)               |
| Marks in code                 | `src/brand.ts`                        |
| Plugin icon                   | `plugin/.claude-plugin/icon.png`      |
| Diagram                       | `docs/images/how-it-fits.svg`         |
