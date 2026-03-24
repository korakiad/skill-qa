# WCAG 2.2 AA — Criteria Reference for Agent Testing

50 success criteria at Level A + AA. Organized by what YOU need to do for each one.

## Layer 1: axe-core handles these — trust it

Run axe-core and move on. Don't re-check manually.

| Criterion | Name | What axe-core checks |
|-----------|------|---------------------|
| 1.1.1 | Non-text Content | Missing `alt` attributes (but NOT whether alt is meaningful — see Layer 2) |
| 1.3.1 | Info and Relationships | Missing form labels, heading hierarchy, table headers |
| 1.4.3 | Contrast (Minimum) | Text color contrast ratio < 4.5:1 |
| 1.4.11 | Non-text Contrast | UI component contrast ratio < 3:1 |
| 2.4.1 | Bypass Blocks | Missing skip links or landmark regions |
| 2.4.2 | Page Titled | Missing or empty `<title>` |
| 2.5.3 | Label in Name | Accessible name doesn't contain visible label text |
| 3.1.1 | Language of Page | Missing `lang` attribute on `<html>` |
| 3.1.2 | Language of Parts | Missing `lang` on elements with different language |
| 4.1.1 | Parsing | Duplicate IDs, malformed markup (deprecated in 2.2 but still checked) |
| 4.1.2 | Name, Role, Value | Missing accessible names, improper ARIA attributes |

## Layer 2: You judge — axe-core gives partial data

axe-core flags the element, but you decide if it's truly a violation.

| Criterion | Name | What you assess |
|-----------|------|----------------|
| 1.1.1 | Non-text Content (quality) | axe-core found alt text exists. Is it actually meaningful? `alt="image"` = violation. `alt="AAPL stock price chart for Q1 2026"` = pass. |
| 1.3.5 | Identify Input Purpose | Do form inputs have correct `autocomplete` attributes? axe flags missing ones; you verify correctness. |
| 1.4.4 | Resize Text | Zoom to 200%. Does text resize without loss of content? axe checks viewport meta, you verify the actual experience. |
| 1.4.10 | Reflow | At 320px width, is there horizontal scrolling? axe can detect some overflow. You verify no content is lost. |
| 1.4.12 | Text Spacing | Apply WCAG text spacing overrides. Any content clipped or overlapping? |
| 2.4.4 | Link Purpose (In Context) | axe finds empty links. You check: does link text make sense in context? "Click here" = probably violation. |
| 2.4.6 | Headings and Labels | axe checks hierarchy. You check: are headings descriptive? Do they accurately describe their sections? |
| 2.4.7 | Focus Visible | axe detects `outline: none`. You check: is the focus indicator actually visible against the background? Screenshot it. |
| 3.3.1 | Error Identification | If forms show errors, are they specific enough? "Error" = violation. "Email format invalid" = pass. |
| 3.3.2 | Labels or Instructions | axe checks label presence. You check: are they sufficient for the user to know what to enter? |
| 4.1.3 | Status Messages | When dynamic content updates, are `aria-live` regions used? axe checks presence; you verify completeness. |

## Layer 3: You alone — axe-core cannot check these

These require interaction, observation, and semantic judgment. This is where you provide the most value.

### Keyboard (highest priority)

| Criterion | Name | How to test |
|-----------|------|-------------|
| 2.1.1 | Keyboard | Tab through ALL interactive elements. Can you reach and operate each one with keyboard only? Try Enter, Space, Arrow keys, Escape. |
| 2.1.2 | No Keyboard Trap | While tabbing, can you always move away from every element? If Tab stops working somewhere, that's a trap. |
| 2.1.4 | Character Key Shortcuts | If the app has single-character shortcuts (e.g. "S" to save), can they be remapped or turned off? |
| 2.4.3 | Focus Order | Does the Tab sequence follow the visual layout? Left-to-right, top-to-bottom? Does focus jump erratically? |
| 2.4.11 | Focus Not Obscured | When an element is focused, is it at least partially visible? Not hidden behind sticky headers, overlays, or off-screen? |
| 2.5.7 | Dragging Movements | If the app has drag operations (e.g. drawing on chart), is there a single-pointer alternative? |

### Focus management in dialogs

When testing hidden UI (dialogs, panels):

| Check | Pass | Fail |
|-------|------|------|
| Focus moves into dialog on open | Focus is on first focusable element or dialog itself | Focus stays on trigger behind dialog |
| Focus is trapped inside dialog | Tab cycles within dialog | Tab moves behind dialog to page content |
| Focus returns on close | Focus goes back to the trigger button | Focus goes to top of page or random element |
| Dialog has accessible name | `aria-label` or `aria-labelledby` present | No name — screen reader says "dialog" with no context |

### Visual and semantic

| Criterion | Name | How to test |
|-----------|------|-------------|
| 1.3.2 | Meaningful Sequence | Does the DOM order match the visual order? Read the snapshot — does it flow logically? |
| 1.3.3 | Sensory Characteristics | Do instructions rely on shape, size, or position? "Click the round button" = violation. |
| 1.3.4 | Orientation | Does the app work in both portrait and landscape? (Less relevant for desktop apps.) |
| 1.4.1 | Use of Color | Is color the ONLY way information is conveyed? Red/green without icons or text = violation. |
| 1.4.5 | Images of Text | Is text rendered as images? (Except logos.) |
| 1.4.13 | Content on Hover or Focus | Hover/focus content: is it dismissible (Escape), hoverable (mouse can move to it), persistent (stays until dismissed)? |
| 2.2.1 | Timing Adjustable | Are there time limits? Can they be extended? |
| 2.2.2 | Pause, Stop, Hide | Auto-updating content (stock prices): can the user pause it? |
| 2.3.1 | Three Flashes | Does anything flash more than 3 times per second? |
| 2.4.5 | Multiple Ways | More than one way to reach content? (Less applicable to single-page apps.) |
| 2.5.1 | Pointer Gestures | Multi-point gestures (pinch-zoom on chart) have single-pointer alternatives? |
| 2.5.2 | Pointer Cancellation | Does mousedown trigger actions? Or does it wait for mouseup (correct)? |
| 2.5.4 | Motion Actuation | Device motion triggers (shake to undo) have UI alternatives? |
| 2.5.8 | Target Size (Minimum) | Interactive targets are at least 24x24 CSS pixels? Especially icon-only buttons. |
| 3.2.1 | On Focus | Does focusing an element cause an unexpected context change? (Page navigation, dialog opening?) |
| 3.2.2 | On Input | Does changing an input value cause an unexpected context change? |
| 3.2.3 | Consistent Navigation | Is navigation consistent across different views/states of the app? |
| 3.2.4 | Consistent Identification | Same functions have same labels everywhere? (e.g. "Save" not sometimes "Save" and sometimes "Store") |
| 3.3.3 | Error Suggestion | When errors occur, are fix suggestions provided? |
| 3.3.4 | Error Prevention (Legal, Financial) | For financial transactions: are submissions reversible, verifiable, or confirmed? |
| 3.3.8 | Accessible Authentication | Login doesn't require cognitive function tests (CAPTCHA without alternatives)? |

## Criteria typically NOT applicable to LSEG Workspace sub-apps

These are still valid WCAG criteria but rarely apply to chart/data apps:

| Criterion | Name | Why usually N/A |
|-----------|------|-----------------|
| 1.2.1–1.2.5 | Audio/Video media | Most LSEG apps don't have media content |
| 1.4.2 | Audio Control | No auto-playing audio |
| 2.5.4 | Motion Actuation | Desktop web apps, no device motion |

Mark these as "Not Applicable" in your report unless the specific app actually has media or motion features.

## Canvas-based content

Many LSEG apps render primary content on `<canvas>`. Canvas content is invisible to axe-core and DOM queries.

For canvas-heavy apps:
- Check that canvas has `role` and `aria-label` describing its content
- Check that data represented visually on canvas is also available in accessible form (data panel, table, aria-live updates)
- Screenshot canvas content and assess whether non-visual users have equivalent access to the information
