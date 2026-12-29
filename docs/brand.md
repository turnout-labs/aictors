# The Aictors brand

Aictors is a trademark of Turnout Labs Ltd. This page is the source for how Aictors looks and sounds: the landing page (`site/`), Aictors Studio and the viewer (`src/ui.html`), run reports (`src/report.ts`), the marks (`src/brand.ts`) and the plugin icon all follow it. Change it here first, then in those files, in the same pull request.

Open the [visual kit](brand/kit.html) locally alongside its SVG and PNG files. It includes artwork, working form controls, light and dark examples, package layouts and marketing templates. Use [tokens.css](brand/tokens.css) for implementation.

## Visual review

| Surface                 | Finding                                                                                                                               | Decision                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Website                 | The marked checkout page shows the product in use. The original headline implied a human tester and took five lines at desktop size.  | Name the AI test user up front. Lead with one setup action and one worked example.                                              |
| Script and social cards | Red and green evidence on blue both measured 3.96:1. Small italic notes were hard to read.                                            | Ink on blue reaches 11.44:1. Put verdict colour on white stamps, where both reach 5.32:1.                                       |
| Studio and viewer       | A glossy primary button and a light monospaced verdict competed with the evidence. Pale field boundaries disappeared into the desk.   | Use a solid primary action, a bold outcome stamp and a separate input border. Keep the focus outline visible on invalid fields. |
| HTML report             | Rounded labels differed from Studio, skipped checks looked like warnings and long URLs widened the page.                              | Share the stamp, mute skipped results, wrap identifiers and keep the journey map independently scrollable.                      |
| Kit                     | The navigation squeezed the mark on phones and the sample toolbar compressed its controls.                                            | Wrap navigation and actions. Stack check evidence at narrow widths and show both themes together.                               |
| Package and plugin      | The plugin tile was recognisable but absent from the README. A relative diagram path depended on the host resolving repository files. | Pair the tile with a text heading. Use repository image URLs for registry readers. Keep CLI output legible in a monochrome log. |

## The idea

Actors work from a script. An Aictors run is one: an actor with a brief goes through a scene (your product), says what they think, and a director marks the page up in coloured pencil, a pass here, a fail there, with the evidence in the margin.

So the brand borrows from the screenplay and its revision pages, not from software dashboards:

- **Revision colours.** When a film script is revised, the changed pages are printed on coloured paper in a fixed order: white, blue, pink, yellow, green, goldenrod. Aictors uses those colours as tints, one per actor or run, so a stack of runs looks like a stack of revised pages.
- **Pencil marks for verdicts.** Pass, fail and unsure are set like a director's notes: a stamped word in a pencil colour, with the evidence next to it.
- **Courier for script elements only.** Screenplays are set in Courier. Aictors uses it where the content is script-shaped (the run page on the landing page, scene headings), never for interface labels or body text.

Spend the boldness on the script page. Everything around it stays plain: one sans, navy ink, generous space.

## Marks

The glyph is the word "Ai", drawn as a scene. The i is a profile icon: an actor, head and shoulders. The crossbar of the A is a director's tick, the verdict on the performance. The whole mark leans forwards by 10 degrees, and every letter is drawn with a single stroke width: the A, its tick, the actor's shoulders and stem, and the rest of the name. The head is a true circle. In the lockup the glyph is the start of the name, and "ctors" completes it.

The icon puts the glyph on a revision-blue script page, on top of pink and yellow revisions, on a navy desk: the same stack as the landing page's script.

| File                                                                | Use                                                                                                                                                       |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/brand/aictors-icon.svg`, `site/favicon.svg`                   | App icon and favicon: the ink glyph on a stack of revision pages, on a navy tile.                                                                         |
| `docs/brand/aictors-icon-512.png`, `plugin/.claude-plugin/icon.png` | The icon as a 512px PNG, for the plugin and anywhere SVG is not accepted.                                                                                 |
| `docs/brand/aictors-glyph-ink.svg`, `-paper.svg`                    | The glyph alone in one colour: ink on light grounds, white on dark.                                                                                       |
| `docs/brand/aictors-lockup-ink.svg`, `-paper.svg`                   | The full name, Aictors: the glyph followed by "ctors", custom letters in the same slant and stroke width, drawn as outlines. There is no font to install. |

Rules:

- Do not redraw the glyph, change its proportions, outline it, add effects or put it in another shape.
- The lockup already contains the glyph. Do not set the glyph beside the lockup, or the full name directly after the bare glyph.
- One colour per lockup. The coloured pages belong to the icon only, always in the order blue, pink, yellow.
- Keep clear space around a mark of at least half the glyph's height.
- The minimum size is 16px for the icon and 20px high for the lockup.
- In running text the name is **Aictors**, capitalised. The lowercase `aictors` is the package and command name.

## Colour

| Token              | Hex       | Role                                                          |
| ------------------ | --------- | ------------------------------------------------------------- |
| Ink                | `#1D2340` | Text, primary buttons, the icon tile. Navy, never pure black. |
| Ink soft           | `#545B78` | Secondary text.                                               |
| Paper              | `#FFFFFF` | Cards and the script page's stamps.                           |
| Desk               | `#F5F7FB` | Page background in light mode.                                |
| Rule               | `#DCE1EC` | Borders and dividers.                                         |
| Night              | `#12162B` | Page background in dark mode, the desk at night.              |
| Revision blue      | `#CFE0F5` | The current run, the icon's top page, the main tint.          |
| Revision pink      | `#F7D3DD` | Tint.                                                         |
| Revision yellow    | `#F6ECA8` | Tint.                                                         |
| Revision green     | `#D3EBC9` | Tint.                                                         |
| Revision goldenrod | `#EFD38A` | Tint.                                                         |
| Pass               | `#1F7A4D` | Pass verdicts.                                                |
| Fail               | `#C8322B` | Fail verdicts and errors.                                     |
| Unsure             | `#946200` | Inconclusive runs, unjudged checks and warnings.              |
| Pencil             | `#2F5FD0` | Focus rings and links on light grounds; `#8FB0FF` on dark.    |

Rules:

- Revision colours are identity, never status. Do not use green paper to mean pass.
- Verdict colours are for verdicts and errors only.
- The script page stays paper-coloured in dark mode: a sheet on a dark desk.
- Text on a revision colour is always Ink.

## Tokens and the kit

`docs/brand/tokens.css` is the one source for every value on this page, in three layers covering the brand colours above (`--ink`, `--rev-blue`, `--pass`...), semantic tokens that interfaces use (`--background`, `--foreground`, `--primary`, `--muted-foreground`, `--destructive`, `--success-ink`, `--warning-ink`, `--ring`...), and type, spacing, shape and motion. The same block owns the shared stamp, run summary, result meter, script heading and primary action.

- Each semantic token holds its light and dark value with `light-dark()`, so setting `color-scheme: dark` on any element switches everything inside it. In dark mode the primary button turns revision blue with ink text.
- The landing page, Studio and the viewer, run reports and the kit cannot load a stylesheet, so each carries a copy between `brand-tokens` markers. Edit `tokens.css`, run `pnpm brand:sync`; `pnpm test` fails while a copy differs.
- Use semantic tokens in interfaces and brand tokens for identity (a revision tint, the icon). Do not write hex values into a surface.
- `docs/brand/kit.html` shows the palette, type scale, shape, motion, components on both desks, and marketing templates (social card, feature tiles, slides). Open it in a browser.

## Type

| Role    | Stack                                                                         | Setting                                                                           |
| ------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Display | the system sans (`ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto`) | Weight 800, tracking about -0.04em, line height 1 to 1.1. Marketing and site.     |
| Heading | the same sans                                                                 | 800 for display, 650 to 750 for subheads. Use -0.025em for compact headings.      |
| Body    | the same sans                                                                 | 15 to 17px, line height 1.5 to 1.6, lines under 80 characters.                    |
| Script  | `Courier Prime, Courier New, Courier, monospace`                              | Script elements only: scene headings (uppercase, bold), character cues, dialogue. |
| Code    | `ui-monospace, SF Mono, Menlo, Consolas`                                      | Commands, paths and file contents.                                                |

Nothing loads a web font: the landing page's content security policy and the package's no-network rule both forbid it.

## Layout and hierarchy

Use the 4px scale in the kit. The suffix on `--space-1` through `--space-8` counts units. Use 4 to 8px between related elements, 12px between actions, 16 to 24px inside panels and at least 32px between major sections.

- **Website**. Keep the 1120px frame. Pair a 40 to 68px headline and setup link with one marked scene. Below 900px, put the action before the scene. Commands can wrap visually while preserving the copied line.
- **Studio**. Use the 72rem frame for collections and 48rem for focused editing. Start with a 30 to 36px title, supporting context and one primary action. Set interface copy at 14px with 1.5 line height. Align row names and place metadata second. Wrap actions before shortening labels.
- **Reports**. Use a 960px reading column with a 28px title and 15px body. Keep the outcome next to the checklist and follow it with counts and duration. Pair observations with screenshots. Preserve their aspect ratio and describe the relevant step in alt text. Print on white and keep findings together.
- **Package**. Pair the icon with the text Aictors. Keep badges secondary and commands in fenced blocks. Use lowercase `aictors` for npm and the executable. In terminal output retain the result word, check key, evidence and report location. Preserve stdout for the result and stderr for progress. MCP transport must stay free of decorative output.

## Reading a result

Use a single sheet for the outcome in Studio, the kit and the standalone report. A blue edge identifies the current run. Keep the totals in tabular figures and use one angled stamp for the verdict. The meter follows the words and counts. Its segments cover passed, failed and unjudged results. Skipped and informational checks stay outside the scored total.

In a report, put the findings before the journey so a reviewer can see what failed without reading the whole session. Keep the check, observation, citation and screenshot together. Use the checklist name as the title and keep the run identifier in the metadata.

## Components and states

| Pattern                | Use                                          | Behaviour                                                                                                                                                                                   |
| ---------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Actions                | 32px compact, 40px standard, 46px marketing  | Solid for the main action, outlined for alternatives, ghost for quiet actions. On hover lighten the primary or tint the surface. Give pending work a verb and prevent duplicate submission. |
| Navigation             | Current location in the accent tint          | Keep the current link labelled with `aria-current`. Preserve visible focus inside clipped rows. Tabs expose selection and support keyboard movement.                                        |
| Fields                 | Persistent label, value, optional hint       | Use `--input` for boundaries and `--border` for separators. Use 16px text on phones. Keep errors adjacent and linked to the input. Leave the 2px focus ring visible even when invalid.      |
| Results                | One prominent stamp for the run              | Tilt the lead stamp and script annotations. Keep repeated report labels level. Use compact badges in dense Studio lists. Include the result in words beside the evidence.                   |
| Progress               | Running, waiting, stopped                    | Pair live indicators with a label. Use a quiet treatment for waiting and stopped. A meter supplements the counts.                                                                           |
| Empty and error states | Explain the missing item or failed operation | Offer the next safe action. Keep entered values after validation errors. Describe what to fix in text.                                                                                      |

Green means passed, red means failed, amber means not judged or inconclusive. Skipped checks use muted text. Observations use the primary ink. These colours describe results independently of actor identity. Use the existing 16px line icons with text labels, hide decorative icons from assistive technology and name icon-only controls.

## Shape and motion

- Radii: 4px for script pages, 5px for verdict stamps, 6 to 10px for controls and cards.
- Script pages may sit slightly rotated in a stack; nothing else is rotated except stamps (about -3 degrees) and the icon's pages.
- Shadows are navy-tinted and only on paper that sits on the desk.
- Motion answers an action (a press, a drawer opening). Respect reduced motion. No entrance animations.

Use 140ms for presses, 180ms for colour changes, 250ms for panel changes and up to 360ms for a new result. Under reduced motion, remove travel and looping effects. The status label must carry the meaning on its own.

## Review before release

Check the kit and site at 320px and desktop width in both schemes. Tab through actions and invalid fields. Check 4.5:1 body text and 3:1 meaningful control edges against their actual backgrounds. Try a long URL, a skipped check and a failed check. Inspect print preview and read the CLI excerpt without colour. Run `pnpm brand:sync` after a shared CSS edit and `pnpm test` to check copies, marks and contrast.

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
| Tokens                        | `docs/brand/tokens.css`               |
| Design kit                    | `docs/brand/kit.html`                 |
