# The Aictors brand

Aictors is a trademark of Turnout Labs Ltd. This page is the source for how Aictors looks and sounds: the landing page (`site/`), Aictors Studio and the viewer (`src/ui.html`), run reports (`src/report.ts`), the marks (`src/brand.ts`) and the plugin icon all follow it. Change it here first, then in those files, in the same pull request.

Open the [visual kit](brand/kit.html) locally alongside its SVG and PNG files. It includes artwork, working form controls, light and dark examples, package layouts and marketing templates. Use [tokens.css](brand/tokens.css) for implementation.

## The parent brand

Aictors belongs to Turnout Labs and uses its system: graphite, white and aluminium, one ink for the logo, square corners, light type set large, and folded steel as the one texture. The [Turnout Labs brand page](https://turnoutlabs.ai/brand) is the reference where this page is silent. What is Aictors' own is the mark, the name and how a verdict looks.

## The idea

People act on what a run tells them, so it should look like something they can rely on: exact, calm and plainly set out.

- **The fix first, on its evidence.** A failed check opens with the suggested fix, then the actor's words and what they point to. Everything else is quiet.
- **One ink.** Hierarchy comes from size and space, not from colour or bold type.
- **Red means something to fix.** It is the only colour, and it always sits beside a word.
- **Steel, once a page.** It gives a surface depth without decorating the content.

## Marks

The mark is a symmetrical A whose negative space is a person: the counter is the head, and the gap between the legs is the shoulders. That space is also a dot over a stem, the i of "Ai". The legs are straight and the corners are sharp. The head is the only circle.

| File                                                                | Use                                                                                                    |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `docs/brand/aictors-lockup-graphite.svg`, `-white.svg`              | The mark and the name, for first use on any surface. The name is outlined from Funnel Display Regular. |
| `docs/brand/aictors-mark-graphite.svg`, `-white.svg`                | The mark alone, where the name is already present.                                                     |
| `studioNameSvg()` in `src/brand.ts`                                 | "Aictors Studio" as one line of lettering, for Studio's header.                                        |
| `docs/brand/aictors-icon.svg`, `site/favicon.svg`                   | App icon and favicon: the white mark on a graphite square.                                             |
| `docs/brand/aictors-icon-512.png`, `plugin/.claude-plugin/icon.png` | The icon as a 512px PNG, for the plugin and anywhere SVG is not accepted.                              |

Rules:

- Graphite on light grounds or white on graphite, nothing else. Never tint, outline, tilt or texture the mark, or fill it with a picture.
- Inside Studio use the name alone: the mark beside it says the A twice.
- Do not redraw it or change its proportions. It is symmetrical about its centre line.
- Leave half the mark's height clear on every side.
- The minimum size is 16px for the icon and 20px high for the lockup.
- On the website and in Studio's bar the name stands alone, with no mark beside it: both show the name from the lockup, and the mark appears only as the icon. Reports keep the lockup.
- In running text the name is **Aictors**, capitalised. The lowercase `aictors` is the package and command name.

## Colour

Metals and greys, with no accent.

| Token     | Hex       | Role                                                      |
| --------- | --------- | --------------------------------------------------------- |
| Graphite  | `#151615` | Text, the logo and buttons. The ground in dark.           |
| Steel     | `#4B504F` | Quieter text on white and aluminium.                      |
| Mist      | `#ADB2B1` | Quieter text on graphite.                                 |
| Aluminium | `#D5D8D7` | Lead panels, and the ground of the steel.                 |
| White     | `#F4F5F4` | The page. The logo and text on graphite.                  |
| Fail      | `#B42318` | Checks to fix, failed runs and errors; `#F2786F` in dark. |

Rules:

- Red is for checks to fix, failed runs and errors only, always beside a word.
- A pass is graphite in an outlined stamp. A check to fix is a solid red stamp reading "Fix", so the two differ in shape as well as colour. Not judged and skipped are quieter grey text.
- Tell actors and runs apart by name, not by colour.

## Steel

`steelSvg()` in `src/brand.ts` draws a sheet folded along curves that leave a single tip at the bottom left. It follows light and dark.

- Use it once a page: behind the headline on the site, along the bar in Studio, at the head of a report. The stage on the site hangs the same sheet as a curtain.
- On the site `site/site.js` draws the folds with WebGL over `steel.svg`, which stays as the still for anyone without it.
- Crop it, never stretch, rotate or mirror it. Keep the tip at the left.
- Words sit on the left, where the folds are shallow. Fade the folds behind them if they are not.
- It carries no meaning, so it is hidden from assistive technology and dropped when the reader asks for more contrast.
- `docs/brand/aictors-steel.svg` and `site/steel.svg` are its output. `pnpm test` fails while they differ.

## Pictures

The website and the social cards are illustrated with things we model ourselves, never stock photographs or invented people.

- **Never a person.** An actor is an AI persona, so nothing we draw gives one a body, a face or clothes, and we do not give one a name, an age or a gender. The mark keeps its drawn space; the pictures do not repeat it. In copy it is "AI persona: first-time buyer", then what it said.
- **An object for each persona.** It stands for what that persona turns on: a suitcase (new here), two shopping bags (comparing), a key (has an account), a stopwatch (short of time), a question mark (unsure), a Tab key (no mouse). Each stands on a low drum of folded steel. Show it beside that persona's runs.
- **A cursor for the actor at work.** It points at the thing on the page that the finding is about.
- **Metals only.** The objects and the stage are graphite, aluminium and white. The products they test are not ours, so those keep their own colours and type: that is where colour on the page comes from.
- **Made-up products are plainly examples.** Kiln & Co and The Lantern Playhouse do not exist. Runs on real sites show only the screenshots those runs saved.
- `scripts/brand-renders.py` models, lights and renders them all with Blender, into `site/img/`. Add a persona there when one is added to Studio.
- `docs/brand/social.html` holds the social cards at their real size: the link preview (`site/og.png`), the GitHub preview, a profile banner and a square post (`docs/brand/social/`). `pnpm brand:social` saves them.

## Tokens and the kit

`docs/brand/tokens.css` is the one source for every value on this page, in three layers covering the brand metals above (`--graphite`, `--aluminium`, `--fail`...), semantic tokens that interfaces use (`--background`, `--foreground`, `--primary`, `--muted-foreground`, `--destructive`, `--success-ink`, `--warning-ink`, `--ring`...), and type, spacing, shape and motion. The same block owns the shared stamp, run summary, result meter, steel and primary action.

- Each semantic token holds its light and dark value with `light-dark()`, so setting `color-scheme: dark` on any element switches everything inside it. In dark mode the primary button is white with graphite text.
- The landing page, Studio and the viewer, run reports and the kit cannot load a stylesheet, so each carries a copy between `brand-tokens` markers. Edit `tokens.css`, run `pnpm brand:sync`; `pnpm test` fails while a copy differs.
- Use semantic tokens in interfaces and brand tokens for identity (the icon, a marketing panel). Do not write hex values into a surface.
- `docs/brand/kit.html` shows the palette, type scale, shape, motion, components on both desks, and marketing templates (feature tiles, slides). Open it in a browser.

## Type

| Role    | Face                                     | Setting                                                                    |
| ------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| Display | Funnel Display                           | Weight 400, -0.03em, line height 1.05 to 1.1. Headlines and names.         |
| Title   | Funnel Display                           | Weight 400, 22 to 26px, -0.02em.                                           |
| Body    | Funnel Sans                              | Weight 400, 15 to 17px, line height 1.5 to 1.6, lines under 80 characters. |
| Label   | Funnel Sans                              | Weight 500, sentence case, never capitals.                                 |
| Code    | `ui-monospace, SF Mono, Menlo, Consolas` | Commands, paths and file contents.                                         |

Size carries the hierarchy, not weight. The landing page serves both faces from `site/fonts/`, under the SIL Open Font License. Studio and reports load nothing over the network, so they use the faces where they are installed and the system sans where they are not.

## Layout and hierarchy

Use the 4px scale in the kit. The suffix on `--space-1` through `--space-8` counts units. Use 4 to 8px between related elements, 12px between actions, 16 to 24px inside panels and at least 32px between major sections.

- **Website**. Keep the 1200px frame. Tell one story from top to bottom: the promise, the film, the personas, real results, the fix, how to start, questions beside the reasons to trust it, and the personas again with the command. One short heading and at most one sentence open each part; a picture carries the rest. Give each part its own kind of picture and its own ground (steel, page, dark stage, aluminium), so no two in a row look alike, and never tell the same example twice: the mug shop belongs to the headline and the film, the theatre to the fix. Leave generous space between parts. The bar stays at the top and underlines the section being read; links scroll smoothly unless the reader asks for less motion. Commands carry a copy button, and the npm mark sits beside the install command in the page's ink. The marks of other products (npm, Claude, the Model Context Protocol) are drawn as their owners publish them, in the page's ink, and only as labels for where Aictors runs. Each part of the page has one action. Where the page presents Backsaw (the cloud plan and the panel on fixing) it keeps this brand and adds Backsaw's logo in the page's ink, nothing more of Backsaw's look. Under the 40 to 64px headline set one sentence, two short actions on a line and one line of small print, and pair them with one finding: the product on a phone with the actor's cursor on what stopped it, its words and what to fix. Below 900px, put the actions before the finding. Commands can wrap visually while preserving the copied line.
- **Studio**. The same language as the website, at a tool's density. Use the 72rem frame with 24px gutters for collections and 48rem for focused editing. Start each view with a 32 to 40px title, one sentence of context and one primary action, and use no eyebrow or other label above the title. Set interface copy at 14px with 1.5 line height, and nothing below 12px. Where a list sits beside what it selects (checklists, actors), use list and detail: names first and metadata second in the list, a compact stamp on the right, and a run sheet for the detail. Tabs and the bar's links are underlined, never filled. Anything a person must paste is a command chip or a code block with a copy button. Real totals (a score, a run's time and counts) are set large in the display face; there are no decorative statistics. The setup and the first empty screen tell the website's three steps in its words. Claude's and the Model Context Protocol's marks label where a run can happen, in the page's ink, as on the website. Wrap actions before shortening labels.
- **Reports**. Use a 960px reading column with a 36px title and 15px body. Keep the outcome next to the checklist and follow it with counts and duration. Pair observations with screenshots. Preserve their aspect ratio and describe the relevant step in alt text. Print on white and keep findings together.
- **Package**. Pair the icon with the text Aictors. Keep badges secondary and commands in fenced blocks. Use lowercase `aictors` for npm and the executable. In terminal output retain the result word, check key, suggested fix, evidence and report location. Preserve stdout for the result and stderr for progress. MCP transport must stay free of decorative output.

## Reading a result

Use a single sheet for the outcome in Studio, the kit and the standalone report. Keep the totals in tabular figures and use one large stamp for the verdict. The meter follows the words and counts. Its segments cover passed, to fix and unjudged results. Skipped and informational checks stay outside the scored total.

In a report, put the findings before the journey so a reviewer can see what to fix without reading the whole session. Keep the check, suggested fix, observation, citation and screenshot together, in that order. Use the checklist name as the title and keep the run identifier in the metadata.

## Components and states

| Pattern                | Use                                                                                                                | Behaviour                                                                                                                                                                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Actions                | 32px in rows, 40px for a page's or a form's actions, 46px for the one action of a first screen or a marketing page | Solid for the main action, outlined for alternatives, ghost for quiet actions. On hover lighten the primary or tint the surface. Give pending work a verb and prevent duplicate submission.                                                                                                                  |
| Navigation             | Current location underlined                                                                                        | Keep the current link labelled with `aria-current`. Preserve visible focus inside clipped rows. Tabs expose selection and support keyboard movement.                                                                                                                                                         |
| Fields                 | Persistent label, value, optional hint                                                                             | Use `--input` for boundaries and `--border` for separators. Use 16px text on phones. Keep errors adjacent and linked to the input. Leave the 2px focus ring visible even when invalid.                                                                                                                       |
| Results                | One prominent stamp for the run                                                                                    | Keep every stamp level. The lead stamp is larger. Use the compact stamp in Studio lists and check rows, and badges only for counts and facts. Include the result in words beside the evidence. A check to fix leads with its fix, labelled "Suggested fix": it is the actor's suggestion, not a measurement. |
| Progress               | Running, waiting, stopped                                                                                          | Pair live indicators with a label. Use a quiet treatment for waiting and stopped. A meter supplements the counts.                                                                                                                                                                                            |
| Empty and error states | Explain the missing item or failed operation                                                                       | Offer the next safe action. Keep entered values after validation errors. Describe what to fix in text.                                                                                                                                                                                                       |

Graphite means passed, red means to fix on a check and failed on a run, and grey means not judged, inconclusive or skipped. The word in the stamp always says which: a check reads Passed, Fix, Observed, Not judged or Skipped, and a run reads Passed, Failed or Inconclusive. A before and after comparison keeps Passed and Failed for a check, since a check that has since been fixed is no longer one to fix. Use the existing 16px line icons with text labels, hide decorative icons from assistive technology and name icon-only controls.

## Shape and motion

- Corners are square. Only dots, step markers and spinners are round, and the devices on the website (a phone, a laptop, a terminal window), because real ones are.
- Nothing is rotated.
- Panels are separated by hairline borders, not shadows. Only a pictured device or window casts one.
- In Studio and the viewer, motion is short and follows something that just happened: a press, a tab or panel changing, a folded section opening, a view the reader went to, or a result that has just arrived (its row rises, its stamp lands, its meter draws once). Nothing loops except the two live indicators beside the word "Live" or "Running", and a redraw for a live update never replays an entrance. Reports do not move.
- On the website, motion also tells the story: a section rises into view once as the reader reaches it, the cursor comes to rest on the phone, the row it stopped at is outlined and the finding rises, the personas rise on stage, and the steps under the film fill as it plays. The steel is live: its light follows the pointer, and on stage a spotlight finds the chosen persona. It moves only in answer to the reader and then comes to rest. Nothing loops.
- Respect reduced motion everywhere: nothing rises, draws or loops, the live indicators stand still, and everything is simply there. The same holds when the page's script does not run.

Use 140ms for presses, 180ms for colour changes, 250ms for panel changes and up to 360ms for a new result. Under reduced motion, remove travel and looping effects. The status label must carry the meaning on its own.

## Review before release

Check the kit and site at 320px and desktop width in both schemes. Tab through actions and invalid fields. Check 4.5:1 body text and 3:1 meaningful control edges against their actual backgrounds. Try a long URL, a skipped check and a failed check. Inspect print preview and read the CLI excerpt without colour. Run `pnpm brand:sync` after a shared CSS edit and `pnpm test` to check copies, marks and contrast.

## Voice

Plain and specific, in the second person, British English in docs and prose. Write the way you would explain it to a designer across the table: short sentences, contractions where they sound natural, a concrete example over an abstract claim, and "we" when the company speaks. On the landing page, lead with what you get and what it lets you do, then say how. Elsewhere, say what the product does. Never claim what a run cannot show.

- Write for designers and design teams. Lead with what they see and learn, and keep how it works (MCP, ports, file formats) for the reference pages.
- Name things the way the files do: actors, checklists, checks, runs, verdicts, evidence.
- The thing under test is "your product", on "your computer". An actor is "an AI persona", and it "plays" a role: your coding agent or your model plays the actor.
- Commands are written as they are typed: `/aictors:run <checklist>` in Claude Code, `npx aictors studio` in a terminal.
- Sentence case everywhere: headings, buttons, labels.
- A check to fix gives the suggested fix, labelled as one, then the evidence: "Suggested fix: Show the delivery cost in the basket. Evidence: Delivery £4.95 first appears on the payment step."
- Count failed checks as "to fix" ("2 to fix"); one that was not judged is counted as "not judged". A run's outcome keeps the words the files use: passed, failed, inconclusive.
- Buttons say what happens: "Run checklist", "Open report".
- Errors say what went wrong and how to fix it, without apology.
- No em dashes. Use commas, colons, parentheses or full stops.

## Where it lives

| Surface                       | File                                         |
| ----------------------------- | -------------------------------------------- |
| Landing page, aictors.app     | `site/index.html`, `site/favicon.svg`        |
| Touch icon                    | `site/apple-touch-icon.png`                  |
| Social cards                  | `docs/brand/social.html` draws them all      |
| Website pictures              | `site/img/`, from `scripts/brand-renders.py` |
| Aictors Studio and the viewer | `src/ui.html` (tokens at the top)            |
| Run reports                   | `src/report.ts` (`CSS`)                      |
| Marks in code                 | `src/brand.ts`                               |
| Plugin icon                   | `plugin/.claude-plugin/icon.png`             |
| Diagram                       | `docs/images/how-it-fits.svg`                |
| Tokens                        | `docs/brand/tokens.css`                      |
| Design kit                    | `docs/brand/kit.html`                        |
