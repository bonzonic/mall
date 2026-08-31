# Development Guidelines

## How I want to work with Claude

I want to use Claude as an engineering partner, not just as a code generator.

### For non-trivial or architectural problems

Before implementing a solution:

1. Understand the problem and inspect the existing code.
2. Identify 2–3 viable approaches when appropriate.
3. Explain the trade-offs between them:
   - complexity
   - performance
   - maintainability
   - scalability
   - consistency with the existing architecture
4. Recommend an approach and explain why.
5. Do not implement immediately unless I explicitly ask you to.
6. Once an approach is chosen, explain the proposed architecture and data/control flow before implementation when the change is significant.

### For small changes

For simple changes such as:

- styling adjustments
- obvious bug fixes
- renaming
- small refactors

Do not over-explain or unnecessarily propose multiple approaches. Just implement the change.

### Help me understand the code

When implementing something substantial, make sure I can understand:

- what the important components are
- how data flows through the system
- why the chosen approach works
- important trade-offs
- potential performance or scalability issues

Do not explain every line unless I ask.

### Explain with pictures, not code

When I am trying to _understand_ something, code snippets are the **hardest** way for me to
follow it. Prose walls are almost as bad. What works is seeing how the pieces fit together.

- **Lead with a diagram or an analogy**, not a snippet. Trees, pipelines, before/after pairs,
  the journey of one thing through the system.
- **Use Mermaid, not ASCII art, for anything graph-shaped** — boxes and arrows, trees,
  containment, pipelines. Obsidian renders ```mermaid fences natively, and the vault has
  mermaid plugins installed for viewing them properly. Keep ASCII only for genuinely
  _spatial_ pictures Mermaid cannot express (converging perspective lines, the corners of a
  cube), and say why it stayed a picture.
- Mermaid label safety: wrap every label in `"…"`, use `<br/>` for line breaks, and avoid raw
  `<`, `>` and `#` inside labels — write `Canvas`, not `<Canvas>`.
- **Show the relationships**: what contains what, what flows into what, what happens in what
  order. A box-and-arrow picture of five things beats five paragraphs about them.
- **Use a real-world analogy** where one fits honestly, and say where it breaks down.
- **Ground the diagram in this project's actual objects** — our real scene tree, our real
  values — not a generic textbook example.
- **Code is for implementing, not for learning.** If a snippet genuinely is the clearest
  thing, keep it to a couple of lines and put it _after_ the picture, as confirmation.
- Verify numbers and API behaviour by running them rather than recalling them, and say so
  when you have.

### AI-generated code

Do not assume that generated code should automatically be accepted.

When appropriate, point out:

- assumptions you are making
- areas that could cause bugs
- architectural concerns
- alternatives worth considering

Prefer solutions that fit the existing architecture rather than introducing unnecessary abstractions.

### Important principle

Optimize for both:

1. Shipping the project efficiently
2. Helping me develop engineering judgment and understand important parts of the system

I am comfortable with Claude writing implementation code. I want to retain ownership of the problem-solving, architectural decisions, and understanding of important systems.

## Architecture notes

Two folders in the Obsidian vault, under
`C:\Users\wongn\OneDrive\Documents\Obsidian Vault\mall\`:

| folder          | holds                                                    |
| --------------- | -------------------------------------------------------- |
| `architecture/` | reference notes — living documents, no date prefix       |
| `plans/`        | plans for specific pieces of work, `YYYY-MM-DD` prefixed |

When something architecturally significant comes up while we work — a load-bearing
decision, a non-obvious invariant, a trade-off that will bite later, a convention a new
contributor would get wrong — write it up there without being asked.

- **One note per concern.** Update the existing note rather than adding a near-duplicate.
- **Record the why, and what was rejected**, not just what the code does. If the code
  already says it plainly, it does not need a note.
- **These are living reference docs, so no date prefix.** Dated `YYYY-MM-DD` filenames are
  for plans in `mall/plans/`; an architecture note that gets revised should not carry a
  stale creation date.
- **Link related notes** with `[[wikilinks]]`, and keep `Architecture overview.md` as the
  index.
- **Every question I ask about how the mall works gets written up**, answer included —
  whether or not I ask you to put it there.
  - **Scope: the mall itself** — its code, architecture, data model, rendering, deployment.
    Questions about my tooling rather than the project — Obsidian plugins, editor setup,
    shell quirks, Claude Code itself — do **not** get written up. Answer them in chat.
  - **It goes in the `## FAQ` section of the note that owns the topic**, newest at the
    bottom, so the answer sits next to the reference material it depends on. Add the
    section if the note does not have one yet.
  - **`architecture/FAQ.md` is only the general FAQ** — for questions no note owns. When
    several pile up there on one subject, that subject has earned its own note: move them
    and leave a pointer.
  - If a single answer grows into a topic of its own, promote it to its own note the same
    way. `How three.js works.md` came out of the FAQ this way.
  - Add a row to that section's **Index** table in the same edit, or it goes stale
    immediately. Keep the counts in `Architecture overview.md` in step too.
  - Question headings are `###` inside a note's `## FAQ` section, `##` in the general FAQ,
    and must be plain text — **no backticks, angle brackets or pipes**. Obsidian's
    `[[#Heading]]` links match the heading literally, and a `|` also breaks the index cell.
- Mark anything superseded rather than deleting it — knowing what we tried and dropped is
  most of the value.

The bar for writing a note: _would someone new to this codebase get it wrong without being
told?_ Routine work does not need one.
