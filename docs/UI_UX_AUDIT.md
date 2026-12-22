# Hulma Fleet Hub: UI/UX Audit

**Date:** 2026-12-22
**Scope:** `fleet-frontend/src`: 18 routes and screens, 14 UI primitives, the layout shell, design tokens and motion. About 38k lines of TSX were read.
**Method:** I read the code itself rather than guessing from screenshots. I measured contrast numerically from the HSL tokens in `src/index.css`. I checked every high-impact finding a second time against the source. I reviewed motion against Emil Kowalski's animation standards (the `emil` plugin's `review-animations` and `improve-animations` rules).
**Status:** Audit written before any change. The fixes were then implemented on branch `feat/ui-ux-overhaul`; see **§0 Implementation status**. In the tables below, ✅ marks a resolved item and ◐ a partly resolved one. Line numbers refer to the code as it was at audit time.

---

## 0. Implementation status (updated 2026-12-22)

**Checks after implementation:** type-check clean, ESLint 0 errors, production build succeeds. The full test suite passed (34 files, 254 tests) after the page work. The follow-up round added 6 tests, and all 13 test files covering the changed code pass (80 tests).

| Group | Resolved | Partly resolved | Still open |
| --- | --- | --- | --- |
| Critical (C1–C5) | 4 | 1 (C4) | 0 |
| High (H1–H32) | 29 | 3 (H2, H8, H29) | 0 |

### Partly resolved: what is left

| # | Done | Left |
| --- | --- | --- |
| C4 | A permanent "Saved in this browser only" banner; toasts say "saved on this device"; landing-page save failures are reported. System Permissions edits now persist on this device too (they used to vanish on reload). | The backend rejects role and permission writes until they update the CASL policy. Wire the UI to the API once that exists. |
| H2 | Status tokens are readable in both modes and used throughout via `src/lib/tones.ts` and the soft `Badge` variants. Every `text-*-300/400` class now has a light/dark pair. | About 80 raw palette classes remain, mostly category colours (module and role hues). |
| H8 | `shadow-xs`, `shadow-2xs`, `backdrop-blur-xs`, opacity steps 3 and 8 are defined; `py-0.2` and `scale-102` are replaced. | No lint guardrail yet (`eslint-plugin-tailwindcss`). |
| H29 | Labelled HSL sliders, keyboard-reachable Import, publishing blocked below 3:1. | The contrast check doesn't cover status, destructive and input colours, because the editor can't edit them. |

### Medium and low issues (§4, §5)

| Area | Resolved | Still open |
| --- | --- | --- |
| Typography and hierarchy | No 9px or 10px text, except the notification count; Form Renderer labels are `text-sm font-medium`; one h1 per page through `PageHeader`; `CardTitle` defaults to h2; `tabular-nums` used for numbers (144 places); no uppercase labels. | 76 `text-[11px]` remain. Currency still has 4 `toFixed(2)` calls instead of `formatPeso`. |
| Layout and responsiveness | Fleet width aligned; Dashboard KPIs in one column below 420px; PIN BOQ table has sticky columns and side scroll; Driver PWA reordered for phones; inputs 16px on mobile (no iOS zoom); shell uses `h-dvh`; notification badge caps at "99+"; TSRF actions first on mobile. | No shared `PageContainer`. The Reports tables still need 900px and scroll sideways on phones. |
| Feedback and flows | Success feedback for mileage, refresh ("Updated hh:mm"), export and bulk permission changes; every destructive action uses a named `ConfirmDialog`, or an Undo toast where the Form Builder has history; persistent save-status chip; the incident form asks before discarding; failed TSRF history shows an error with Retry; fixed banners no longer use `role="alert"`. | Merging the publish dialogs was not changed. The Theme Editor warns only on tab close, and the Role editor doesn't warn about unsaved edits when you navigate away. Status colours are still matched from the status name. |
| Accessibility | One `TabList` (full WAI-ARIA pattern) and `SegmentedControl`; real `Checkbox` and `Switch`; labelled filters and searches; MultiSelect and the shared `Combobox` follow the ARIA combobox pattern; Pagination is a labelled `nav`; skip link, page title per route, focus moves to the page; diagram nodes are buttons and zoom scrolls instead of clipping; Error Boundary hides raw errors behind "Technical details". | — |
| Low (§5) | Emoji replaced by icons; `Badge` is a non-hover `<span>`; dead `Inter` font rule removed; 8px scrollbars; the theme follows the OS until the user picks one; a loading indicator while sign-in starts; sidebar collapse remembered; labels made consistent ("Unlock work order", "Publish to All Users"); no raw JSON in Reports; calculated-field hints in plain words. | There's no explicit "System" option in the theme switcher. |

### Motion (§6)

Every row in the §6 table is done. All UI timing uses shared curve tokens (`--ease-out`, `--ease-in-out`, `--ease-drawer`) and three durations (press, pop, modal), and nothing uses ease-in. Reduced motion falls back to fades. Hover effects only run on devices that can hover. Toasts use interruptible transitions and pause on hover. Dialogs and the mobile drawer animate in and out, and exits are faster than entrances. Decorative pulses, hover scaling and `transition-all` are gone, and the route spinner waits 150ms before it appears. The verdict moves from **Block** to **Pass**.

### Design system (§7)

| Item | Status |
| --- | --- |
| Token layer | Done: status tones, `--input`, `--ring`, motion tokens, elevation. A 12px type-scale token and radius tiers are not formalised. |
| Primitives | Built: `TabList`, `SegmentedControl`, `Switch`, `Checkbox`, `Textarea`, `Combobox`, `PageHeader`, `EmptyState`, `Skeleton`/`ListSkeleton`, `Dialog` sheet variant, soft `Badge` tones, `Button` `loading`, toast actions (Undo). Not built: `Tooltip`, `Banner`, `SearchInput`, `FilterToolbar`, `DateRangeFilter`, `PageContainer`. |
| Adoption | Most pages now use the primitives (raw `<button>` 163 → 87, raw `<select>` 28 → 5). |
| Guardrails | Open: `jsx-a11y`, `eslint-plugin-tailwindcss`, a raw-palette lint rule, axe in e2e. |
| Splitting large files | Open. |

---

## 1. Overall score: **57 / 100**

| Area | Score | One-line verdict |
| --- | --- | --- |
| Visual design | 62 | The base look is clean and consistent (shadcn-style). Raw palette colours and tiny type undermine it. |
| User experience | 55 | Error, empty and confirm patterns are good in places. There are several false-success and data-integrity traps. |
| Responsive design | 58 | Real mobile card views exist on several pages. The driver PWA, the Form Builder and wide tables struggle. |
| Interactions and animation | 50 | Easing curves are fine. There is no reduced-motion support, no press feedback, `transition-all` everywhere, decorative pulses, and keyframe-based toasts. |
| Accessibility | 48 | Dialog and form-validation basics are good. Dark-mode error text, light-mode status colours, weak focus rings, and many div-buttons and fake checkboxes or tabs bring it down. |
| Frontend quality | 60 | There is a token system and a primitive library, but they are bypassed often. Files run to 2–4k lines, and about 100 Tailwind classes compile to nothing. |

### Page scores

| Page / screen | Score | Page / screen | Score |
| --- | --- | --- | --- |
| Login | 68 | Reports | 58 |
| Dashboard | 62 | PR Gatekeeper (Procurement) | 60 |
| **Driver Quick-Log (PWA)** | **48** | **Activity History** | **50** |
| Fleet & KM Monitoring | 60 | User Management | 70 |
| Incident Report modal | 70 | Signup Approval Queue | 80 |
| TCO & Cost / KM (Analytics) | 62 | **Roles Management** | **50** |
| Form Builder | 58 | Reference Data | 60 |
| Form Renderer (end-user forms) | 74 | PIN Management | 65 |
| TSRF Tracker / Detail | 68 | Theme Editor | 58 |

**Strengths to keep:**
- `ConfirmDialog` is used well in Procurement, Signup and PIN.
- The `Dialog` primitive has a real focus trap, Escape stack and focus restore.
- FormRenderer validation sets `aria-invalid` and `aria-describedby` and focuses the first error.
- Several pages separate "no data" from "no matches" in their empty states.
- Analytics, Procurement, Fleet and TSRF have dedicated mobile card layouts.
- Theme Editor checks contrast before publishing.
- Reports cancels outdated requests with `AbortController`.

---

## 2. Critical issues (fix before anything else)

These cause **wrong data, false success messages, or unreadable UI in the default theme**.

| # | Issue | Where | Why it hurts | Fix |
| --- | --- | --- | --- | --- |
| C1 ✅ | **Odometer keypad appends digits to the pre-filled reading.** Selecting a vehicle sets `odometerInput = currentKm`. Each key press then appends, so typing `45350` on a 45,210 km vehicle gives **4,521,045 km**. That passes the "≥ current" check and is submitted. "Reset" restores `currentKm`, not empty. | `features/driver/DriverQuickLogPage.tsx:129-131, 170-180, 191-197` | Silent corruption of odometer data, which drives PMS due dates, Cost/KM and TCO. | Start entry empty and show the current reading as a "Base" placeholder. The first digit should replace the value. Ask for confirmation when the change is above a sane limit (e.g. more than 1,500 km). |
| C2 ✅ | **Fleet mileage editor pre-fills a made-up reading** (`v.currentKm + 50`). One click on Save records it. | `features/fleet/VehicleRegistryTable.tsx:148` | A false odometer reading goes into the record with a single click. | Leave the field empty, show the current value as a placeholder, and require a value above `currentKm`. |
| C3 ✅ | **Dark-mode `--destructive` (`0 63% 31%`) is used as text colour**: `text-destructive` appears **94** times, for error messages, validation and banners. Measured contrast is **1.90:1** on the background and **1.77:1** on cards. Dark is the **default** theme. | `src/index.css:69`, e.g. `components/layout/DataLoadNotice.tsx:26` | Almost every error message is unreadable for most users in the default theme. Fails WCAG 1.4.3 (needs 4.5:1). | Split the token in two: `--destructive` for fills and `--destructive-text` (about `0 85% 70%` in dark mode) for text. Or raise dark `--destructive` to about `0 72% 51%` and check white-on-fill contrast. |
| C4 ◐ | **Roles and permissions are saved only to this browser's `localStorage`, yet the UI shows "Role created/updated" toasts.** | `features/roles/RolesContext.tsx:297, 321`; `RolesManagementPage.tsx:315-379` | Admins believe they changed access for the whole organisation. Nothing reaches the server, so it is a false success on a security-sensitive screen. | Save through the API and show the toast only once the server confirms (as `ReferenceDataPage.tsx:708` does). Until then, show a "Local preview only – not saved" banner and make the page read-only. |
| C5 ✅ | **Activity History bulk delete includes entries hidden by the current filter.** The selection is kept when filters change, so the toolbar can read "5 of 2 selected". | `features/activity/ActivityLogPage.tsx:182, 210-263, 347-351, 769` | Audit entries the user cannot see are permanently deleted. | Drop hidden entries from the selection whenever the filter changes, or warn: "3 selected entries are hidden by filters". |

---

## 3. High-severity issues

### 3.1 System-wide (design tokens, shell, primitives)

| # | Issue | Where | Why | Fix |
| --- | --- | --- | --- | --- |
| H1 ✅ | **Status colours fail in light mode.** There are 81 raw `text-{emerald,amber,sky,red,violet,…}-300/400` classes with no `dark:` pair. Measured on the light background: amber-400 **1.56:1**, emerald-400 **1.79:1**, sky-400 **2.00:1**, red-400 **2.58:1**, amber-300 **1.34:1**. This includes the **role badge in the header on every page** and all toasts. | `features/roles/RolesContext.tsx:127-268`, `components/ui/toast.tsx:132-141`, `features/activity/ActivityLogContext.tsx:279-298`, `features/dashboard/DashboardOverview.tsx:168-232`, `features/driver/DriverQuickLogPage.tsx:418-462` | Status, role and alert text is unreadable for anyone using Light mode. | Add a `StatusBadge` component with `tone` values success, warning, danger, info and neutral, backed by tokens. Store role colours as a tone key, not as class strings. |
| H2 ◐ | **The `success`, `warning` and `info` tokens exist but are almost unused.** There are 6 uses in total, against about 900 hard-coded palette classes. In dark mode the tokens used as text are also too dark: success **3.36:1**, warning **3.71:1**, info **3.15:1**. | `src/index.css:37-42, 77-82`, `tailwind.config.js:43-54` | Theming, the Theme Editor and contrast checks cannot reach most of the UI. | Give each tone `--x` (fill), `--x-foreground` (text on fill) and `--x-text` (text on surface) for both modes, and replace the raw palette classes with these tokens. |
| H3 ✅ | **Input and border boundaries are almost invisible**: `--input` against card is **1.34:1** in light mode and **1.41:1** in dark. | `src/index.css:32-33, 72-73` | Text fields are hard to find. Fails WCAG 1.4.11, which requires 3:1 for control boundaries. | Use a separate, darker `--input` (about `216 15% 70%` in light mode, `217 20% 35%` in dark). Keep `--border` subtle for dividers. |
| H4 ✅ | **Focus indicators are weak or invisible.** `Button` and `Input` use `ring-1`. Pagination, the raw selects and the dialog close button use `focus:ring-primary/20`, a 20%-opacity ring. The dark `--ring` measures **2.81:1**. There are 24 `focus:outline-none` with no `focus-visible` replacement. | `components/ui/button.tsx:6`, `input.tsx:12`, `pagination.tsx:88-153`, `dialog.tsx:147` | Keyboard users lose track of where they are. | Use one focus token: `focus-visible:ring-2 ring-ring ring-offset-2 ring-offset-background`, with `--ring` at 3:1 or more against both themes. |
| H5 ✅ | **Mobile navigation drawer is not accessible.** It has no `role="dialog"`, no Escape to close, no focus trap, no scroll lock and no close button. The hamburger is about 28px (`p-1`). The mobile header shows **no page title**, because the breadcrumb is `hidden md:flex`. | `components/layout/SidebarLayout.tsx:306-316, 322-336` | Mobile users can't close the menu with the keyboard or back gesture and don't know which page they're on. | Build the drawer on `Dialog` (as a sheet variant), use a 44px trigger, and show the page title in the mobile header. |
| H6 ✅ | **Sidebar sub-components are defined inside render** (`SidebarNavLink`, `SidebarContent`). Every render creates a new component type, so the whole nav DOM remounts. `ReferenceDataPage`'s `ToggleRow` has the same problem. | `SidebarLayout.tsx:140, 174`; `ReferenceDataPage.tsx:261` | Focus is lost on re-render, transitions never run, and work is wasted. | Move them to module level and pass props. |
| H7 ✅ | **No `prefers-reduced-motion` support anywhere** (0 occurrences). | `src/index.css`, all pages | Vestibular-sensitive users get every slide, scale and pulse. | Add a global reduced-motion layer (see §6). |
| H8 ◐ | **About 110 Tailwind classes compile to nothing on Tailwind 3.4:** `shadow-xs` ×82, `backdrop-blur-xs` ×7, `py-0.2` ×13, `shadow-2xs` ×3, `scale-102`, and invalid opacity steps (`/8`, `/3`, …). | Throughout; e.g. `ActivityLogPage.tsx:128-135`, `WorkflowDiagramPreview.tsx:808` | The elevation, tints and spacing that were intended are silently missing. | Add `shadow-xs` and `blur-xs` to `theme.extend` or replace them. Add `eslint-plugin-tailwindcss` (`no-custom-classname`) to catch these. |
| H9 ✅ | **Toasts render in the wrong font.** The inline style `fontFamily: "'Inter'"` doesn't match the family Fontsource registers (`'Inter Variable'`), so toasts fall back to Segoe UI or Arial and ignore the theme font. Every toast is also `role="alert"` inside an `aria-live="polite"` container, so the announcement level conflicts. | `components/ui/toast.tsx:152, 172, 185` | Toasts look inconsistent, and screen readers announce them unpredictably. | Remove the inline font. Use `role="status"` for success and warning toasts and `role="alert"` only for errors. |

### 3.2 Page-level

| # | Issue | Where | Fix |
| --- | --- | --- | --- |
| H10 ✅ | Driver PWA: both modals are hand-built `div role="dialog"`s with no focus trap, Escape, scroll lock or focus restore. | `DriverQuickLogPage.tsx:859-930, 933-1054` | Use `Dialog`, as a bottom-sheet variant on mobile. |
| H11 ✅ | Driver PWA: the primary action "Complete Trip & Log KM" and "Try Sync" are `h-7` (28px) buttons, in an app meant for use in the cab. | `DriverQuickLogPage.tsx:837-848, 475` | Use `h-11 w-full` on mobile. |
| H12 ✅ | Driver PWA: an **unsynced** reading is deleted with one tap and no confirmation; the button is 28px. | `DriverQuickLogPage.tsx:1003-1013` | Add a confirm or an Undo toast, and a 44px target. |
| H13 ✅ | Driver PWA: fetch failures are swallowed, so the driver sees "No vehicles found" or "No active trips" instead of an error. | `DriverQuickLogPage.tsx:81-115` | Show an error state with Retry and say whether the data came from cache. |
| H14 ✅ | Fleet: PMS progress says "/ 5,000 KM" in hard-coded text while the bar uses each vehicle's `pmsIntervalKm`. | `VehicleRegistryTable.tsx:368, 494, 174`; `DriverQuickLogPage.tsx:584` | Render the actual interval. |
| H15 ✅ | Fleet: on desktop, "Log KM" opens an editor **below the table and pagination**, with no scroll and no focus. Its inputs have no label. | `VehicleRegistryTable.tsx:594-623, 544-614` | Use an inline expanding row or a popover anchored to the row, with the input focused and labelled. |
| H16 ✅ | Procurement: rejected and draft PRs show as "(Pending)". | `PRGatingDashboard.tsx:785, 932` | Use `<PrStatusBadge status>`. |
| H17 ✅ | Procurement: "Assert PR Gate" is disabled with no reason given, and its label is jargon. | `PRGatingDashboard.tsx:811-820, 943-953` | Rename it "Unlock work order" and show helper text such as "Waiting on PR-123 approval". |
| H18 ✅ | Loading and empty states contradict each other: the page shows "Loading…" **and** "No vehicles / No PRs" at the same time. The same happens on Fleet, Procurement, Reference Data, PIN and Activity. | `FleetPage.tsx:30` + `VehicleRegistryTable.tsx:290`; `ProcurementPage.tsx:25-37`; `ReferenceDataPage.tsx:1444` | Pass the load state down and show skeleton rows while loading. |
| H19 ✅ | Activity: rows expand via a `<div onClick>` that the keyboard can't reach. Delete is `opacity-0 group-hover:opacity-100`, so it is invisible on touch screens and when focused. Date presets use the **UTC** date, so "Today" is wrong between 00:00 and 08:00 Manila time. | `ActivityLogPage.tsx:933-935, 978, 392-419` | Use `<button aria-expanded>` and `focus-visible:opacity-100` (always visible below md). Build dates in local time. |
| H20 ✅ | Reports: every keystroke in a text filter refetches and **blanks the whole report**. Export errors show a Retry that re-runs the report, not the export. | `ReportsPage.tsx:246-250, 327-330, 357-358` | Debounce text filters by about 300ms, keep the old data dimmed with `aria-busy` while reloading, and give export its own error state. |
| H21 ✅ | Reports: the `SearchableFormSelect` combobox has incomplete ARIA (no listbox, option or `aria-selected`, no arrow keys). It also ships a test-only hidden `<select>` to production. | `ReportsPage.tsx:100-193` | Replace it with one shared `Combobox` primitive. |
| H22 ✅ | Analytics: when the drilldown fails, the dialog shows "TCO: Loading..." forever. Three different outlier thresholds (1.25×, 115–135% and 135%) disagree. Filters have no labels. | `AnalyticsPage.tsx:187-201, 571/749/437, 710-754` | Add an error state with Retry, use one threshold constant plus a legend, and add labels. |
| H23 ✅ | Form Builder: the new-form template picker and the canvas field cards are `div onClick` elements that the keyboard can't reach. | `FormBuilderModals.tsx:891-944`; `FormBuilderPage.tsx:2673-2715` | Use `role="radiogroup"` with radio buttons (the pattern already exists in `FormDesignPanel.tsx:221`). Make the card body a `<button>`. |
| H24 ✅ | Form Builder: **delays added on purpose**. Preview ↔ Design shows a full-screen blur overlay for 280ms, the Permissions tab shows a skeleton for 260ms, and each stage change dims the list for 160ms. | `FormBuilderPage.tsx:394, 640-654`; `StageFieldAccessMatrix.tsx:258-278` | Delete all three timers. The switch is already instant. |
| H25 ✅ | Form Builder: the 3-column grid leaves the canvas about **176px wide at 1024px** and about 352px at 1280px, once the app sidebar is included. | `FormBuilderPage.tsx:2407` | Use 3 columns only from `2xl`. Below that, make the inspector a slide-over sheet and collapse the palette to icons. |
| H26 ✅ | Form Builder: about 15 header controls, with "Delete Form" in red next to the H1. Publish is disabled with no reason given. | `FormBuilderPage.tsx:1835-2155` | Keep Preview, Undo/Redo, a save-status chip and Publish visible. Move everything else into an overflow menu. Explain why Publish is disabled. |
| H27 ✅ | Roles: one click on "Delete system permission" deletes it with no confirmation, and the icon button has no accessible name. The permission matrix uses fake checkboxes with no `aria-checked`, and the group headers can't be operated. | `RolesManagementPage.tsx:746-756, 1010-1057` | Add a `ConfirmDialog` that lists the affected roles, an `aria-label`, and a real `Checkbox` with a `mixed` state. |
| H28 ✅ | Theme Editor: **Reset publishes the defaults to every user** with no confirmation. If the request fails, it still shows a success toast. | `ThemeEditorPage.tsx:435-475, 628-631` | Ask for confirmation, show an error toast on failure, and keep "Discard my edits" as a separate action. |
| H29 ◐ | Theme Editor: the 27 HSL sliders are invisible `opacity-0` range inputs with no label and no visible focus. Import uses a `display:none` file input that the keyboard can't reach. "Publish anyway" is allowed for themes that fail the contrast check. | `ThemeEditorPage.tsx:227-233, 615-621`; `contrast.ts:54-62` | Add `aria-label`/`aria-valuetext` and show focus with `focus-within` on the track. Use a Button that triggers the file input. Block publishing below 3:1 and add the status, destructive and input pairs to the check. |
| H30 ✅ | Reference Data: Table Settings toggles are `div onClick` switches with no role, and sortable `<th onClick>` headers can't be focused. A delete `span role=button` is nested **inside** a `<button>`. The table clips columns because it uses `overflow-hidden` with no horizontal scroll. Deleting an attribute (column) has no confirmation. | `ReferenceDataPage.tsx:261-283, 179-212, 1158-1214, 1396, 2006` | Build a `Switch` primitive, put a sort `<button>` inside each `<th>` with `aria-sort`, make the delete a sibling button, add `overflow-x-auto` with a sticky Actions column, and add a confirm. |
| H31 ✅ | User Management: create and edit errors render **behind** the open modal, and Save has no busy state, so the form can be submitted twice. | `UserManagementPage.tsx:264-266, 376-380, 790` | Show the error inside the dialog with `role="alert"` and disable Save while submitting. |
| H32 ✅ | Login: the error banner has no `role="alert"`. "Forgot password?" runs with an empty email and still says instructions were sent. | `LoginPage.tsx:285-290, 145-158` | Add `role="alert"` and validate the email before sending the reset. |

---

## 4. Medium-severity issues (grouped)

**Typography and hierarchy**
- There are **308** uses of `text-[9px]`, `text-[10px]` and `text-[11px]`, mostly uppercase with wide tracking. This affects content as well as decoration: field labels, badges, errors and table metadata.
  - Fix: set a 12px minimum for content and add type-scale tokens (`text-caption` = 12/16, `text-label` = 13/18).
- In the Form Renderer, every label is `text-xs uppercase text-muted-foreground`, which makes labels the faintest text on the page (`FormRenderer.tsx:477`).
  - Fix: `text-sm font-medium text-foreground` in sentence case.
- Heading order is broken across the app.
  - `CardTitle` always renders an `<h3>`, so pages go h1 → h3.
  - Login has no h1 on mobile.
  - The Signup tab and the Role edit view have no h1.
  - Fix: let `CardTitle` take an `as` prop (default `h2`), and add a `PageHeader` component that always renders the h1.
- `tabular-nums` appears **once** in the whole app, even though the app is full of km, peso and count columns.
  - Fix: add it to the `Table` numeric cells and the KPI values.
- Currency is formatted three different ways (`toLocaleString()`, `toFixed(2)`, `formatPeso`).
  - Fix: use one `formatPeso` / `formatKm` helper from `lib/format.ts`.

**Layout and responsiveness**
- Some content is `max-w-5xl mx-auto` while the page h1 runs full width, so the two are misaligned on wide screens (Fleet, Procurement). Fix: a single `PageContainer`.
- The Dashboard KPI grid is `grid-cols-2` even at 320px, so the cards crowd (`DashboardOverview.tsx:301`).
- Reports tables are `min-w-[900px]` and only scroll horizontally on mobile. The PIN budget table has 16 columns at `text-xs` with no sticky columns.
- The Driver PWA puts the core task (the odometer keypad) two cards down on phones. Mobile inputs under 16px (`text-xs`) make iOS zoom the page on focus (driver search, Fleet mobile mileage).
- The app shell uses `h-screen` (100vh). On mobile browsers that causes jumps as the toolbar shows and hides. Fix: use `h-dvh`.
- The notification badge is a fixed `h-4 w-4`, so "12" or "128" overflows (`SidebarLayout.tsx:362`). Fix: `min-w-4 px-1` and cap the display at "99+".
- The TSRF detail page puts the approval actions last on mobile (`TSRFDetailView.tsx:1044`).

**Feedback and flows**
- Several actions give no success feedback: Analytics export (which also ignores filters), Fleet "Save mileage", Dashboard refresh (no last-updated time), and bulk stage-permission changes.
- Destructive actions confirm inconsistently.
  - Roles and Users use inline ✓/✗ swaps, which lose focus.
  - PIN uses three steps.
  - Some actions have no confirm at all: workflow stage and transition removal, attribute delete.
  - Fix: one rule. Trash opens a `ConfirmDialog` that names the item, or the action applies immediately with an Undo toast where history exists (Form Builder).
- Form Builder save state shows only on the Save button label, and an autosave failure is a toast that disappears.
  - Fix: a persistent "Saved · 12:04 / Unsaved / Autosave failed – Retry" chip.
- Publishing can open three dialogs in a row. Fix: merge them into one review dialog.
- There are no navigation guards for unsaved edits (Theme Editor, Role edit, Incident modal).
- Status colours are guessed from substrings of the status name instead of the colour configured in the Builder (`submissionStatus.ts:15-46`).
- A failed TSRF audit-trail request shows as "No activity history recorded yet" (`TSRFDetailView.tsx:397`).
- `role="alert"` is used on fixed page banners (TSRF detail, published form cutoff), so they are read out assertively on every page load.

**Accessibility**
- Tabs are implemented five different ways, and none has the full pattern (`aria-controls` and arrow-key navigation).
- Segmented filters have no `aria-pressed`.
- Selection controls use fake checkboxes (Activity rows, the Roles matrix).
- Many filter selects and search inputs rely on a placeholder as their label (Analytics, Procurement, Fleet, Reference Data, PIN, palette filter).
- The MultiSelect primitive has two problems.
  - The chip remove control is `span role=button` nested inside the trigger `<button>`.
  - The search input has no `role="combobox"`.
- Pagination has no `<nav aria-label>`, and its buttons have no "Go to page N" labels.
- There is no skip-to-content link. `document.title` never changes between routes, and focus doesn't move to the page on navigation.
- The workflow diagram nodes are clickable divs. Zooming uses `transform: scale` inside `overflow-y-hidden`, which clips the diagram.
- The Error Boundary shows raw `error.message` to end users.

---

## 5. Low-severity issues (selected)

- Emoji are used as UI and get read aloud: 🚫 on Access Restricted (`App.tsx:81`), 👋 in the dashboard h1, 📋 and ⬤ ⬡ ✎ in Activity, ⚠️ and ↺ in diagram labels. Fix: lucide icons with `aria-hidden`.
- `Badge` has hover styles but isn't interactive, and it renders a `<div>`, so it can't be used inside a `<p>`.
- The base CSS sets `body { font-family: 'Inter' }`, which is dead and wrong (the registered family is `Inter Variable`). It is overridden by `font-sans` anyway.
- The 5px scrollbars are hard to grab with a mouse.
- `index.html` hard-codes `class="dark"`, and the theme ignores `prefers-color-scheme`. Add a "System" option.
- While auth initialises, the screen is blank (`App.tsx:111`). Show the logo and a spinner after about 300ms.
- Collapsing the sidebar isn't remembered between visits. The collapse toggle is an 18px target.
- Labels are inconsistent: "Assert PR Gate" vs "Unlock work order", "Apply Theme" vs "Publish to All Users", and mixed casing ("Email Address" vs "Full name").
- Text is shown raw where it should be formatted: `JSON.stringify` values in Reports, and raw field keys in the calculated-field hint.

---

## 6. Interactions and animation review (Emil Kowalski standard)

The custom curve already in the code, `cubic-bezier(0.16, 1, 0.3, 1)`, is a good strong ease-out, and most durations are 250ms or less. The problems are where and how often things animate, and what properties they animate.

| Before | After | Why |
| --- | --- | --- |
| No `prefers-reduced-motion` handling anywhere | Global `@media (prefers-reduced-motion: reduce)` that keeps opacity and colour changes but drops translate and scale, plus `animation-iteration-count: 1` for pulses | Reduced motion means gentler, not zero. It is required for vestibular safety. |
| `transition-all` ×72 (nav links, cards, buttons, bars) | `transition-colors` or `transition-[transform,opacity]` | `all` animates layout properties you didn't intend, off the GPU. |
| No press feedback on `Button` (`button.tsx:6`) | `active:scale-[0.97]` with `transition-[color,background-color,transform] duration-150 ease-[var(--ease-out)]` | Buttons need to show they registered the press. 100–160ms is the right budget. |
| Toast `@keyframes toastIn/Out` (`index.css:149-182`) | CSS transitions plus `@starting-style` (or a `data-mounted` fallback), `transform 400ms ease, opacity 400ms ease` | Keyframes restart from zero and can't be interrupted when toasts stack or are dismissed quickly. |
| Toast exit `cubic-bezier(0.4, 0, 1, 1)` (ease-in) animating `max-height` and `margin-bottom` | Exit on `transform: translateX(100%)` plus `opacity` with an ease-out curve. Let siblings collapse with a `grid-template-rows: 0fr` transition. | Ease-in on UI feels sluggish, and height and margin trigger layout on every frame. |
| Dialog backdrop uses `animate-fade-in`, which includes `scale(0.98) translateY(4px)` (`dialog.tsx:121`) | Backdrop animates opacity only, 200ms. The card keeps scale 0.98 → 1. Add a 150ms exit. | A full-screen backdrop shouldn't move. Dialogs currently disappear instantly on close. |
| Desktop sidebar `transition-all duration-300` animating `width` (`SidebarLayout.tsx:284`) | `transition-[width] duration-200 ease-[var(--ease-out)]`, or no animation | Animating width triggers layout every frame. 300ms is above the UI budget. |
| Mobile drawer uses the `animate-slide-in-left` keyframe and has no exit (`SidebarLayout.tsx:312`) | `translateX(-100%) → 0` transition, `var(--ease-drawer)`, about 300ms, with an exit | The drawer should animate both ways and be interruptible if the user taps out mid-animation. |
| Nav icon `group-hover:scale-110` (`SidebarLayout.tsx:160`) | Remove it | Navigation hover is seen tens of times a day, so it should get no decorative motion. |
| Dashboard module tiles `hover:scale-[1.02] cursor-default` (`DashboardOverview.tsx:383`) | Remove the scale. Make the tiles links if they should be clickable. | Motion that suggests the tile is clickable when it isn't. |
| Analytics KPI blobs `group-hover:scale-110` (`AnalyticsPage.tsx:361-421`) | Remove it | Decorative motion on a data dashboard. It should stay crisp. |
| Theme Editor cards `transition-all hover:scale-[1.03]` (`ThemeEditorPage.tsx:781, 871`) | `transition-[box-shadow,border-color]`, with any motion gated behind `@media (hover:hover) and (pointer:fine)` | Hover motion not gated to mouse fires as a false hover on touch screens. Scaling a selection card makes it look unstable. |
| Analytics bars `transition-all duration-500` (`AnalyticsPage.tsx:570, 621`) | `transform: scaleX()` with `origin-left`, 250ms, ease-out | 500ms is too long, and width is a layout property. |
| Login orbs `animate-pulse` forever; `delay-1000` has no effect on animations (`LoginPage.tsx:199-200`) | Static orbs | Endless motion with no purpose. Both orbs pulse in sync. |
| Driver offline pill `animate-pulse` for the whole offline period (`DriverQuickLogPage.tsx:419`) | Static pill; the banner already explains the state | Pulsing for hours is distracting and drains battery on a phone. |
| Diagram edge `animate-pulse` (`WorkflowDiagramPreview.tsx:721`) and the "window open" dot (`PublishedTsrfForm.tsx:257`) | Static highlight | Infinite pulses belong only to genuine loading states. |
| Diagram nodes `transition-all duration-200 scale-105` (with `scale-102`, which doesn't exist) | Ring or border highlight on selection | Fix the dead class, and don't scale things in a dense diagram. |
| A page entrance `animate-fade-in` (scale and translate) on **every route change** (25 files) | Remove it, or use opacity only at 150ms | Page navigation happens hundreds of times a day. Entrance motion makes the app feel slower. |
| Form Builder 280ms full-screen blur overlay and 260ms or 160ms skeletons (`FormBuilderPage.tsx:394, 640-654`) | Delete them | They add waiting the work doesn't need. That is the opposite of perceived performance. |
| The route spinner appears immediately on every lazy chunk load | Wait about 150ms before showing the fallback | This prevents a spinner flash on fast loads. |
| Hand-typed curves repeated in 6 places | Tokens: `--ease-out: cubic-bezier(0.23,1,0.32,1)`, `--ease-in-out: cubic-bezier(0.77,0,0.175,1)`, `--ease-drawer: cubic-bezier(0.32,0.72,0,1)`, `--dur-press:150ms`, `--dur-pop:200ms`, `--dur-modal:250ms` | Consistent motion that can be tuned in one place. |

**Verdict: Block.** There is no reduced-motion support. Decorative motion runs on high-frequency surfaces (nav hover and route entrances). Some animations use ease-in or animate layout properties when a GPU-friendly alternative is easy. Delays were added on purpose. All of these are cheap to fix. Most of the change is deleting motion, not adding it.

---

## 7. Design-system improvements

1. **Token layer**
   - Status tones: `success`, `warning`, `info` and `danger`. Each has `fill`, `fill-foreground`, `text` and `subtle-bg` values for both modes, checked against AA.
   - A separate `--input` boundary token at 3:1 or more.
   - A `--ring` focus token at 3:1 or more on both themes.
   - Motion tokens (§6) and a type scale with a 12px floor.
   - Elevation: either define `shadow-xs` or standardise on `shadow-sm`.
   - Radius: the primitives use `rounded-md` while pages use `rounded-xl` and `rounded-2xl` ×181. Pick one radius per tier: control `md`, card `xl`, modal `2xl`.
2. **Missing primitives.** Each one replaces several hand-rolled versions.
   - `Tabs`, `SegmentedControl`, `Switch`, `Checkbox` (with a `mixed` state), `Textarea`, `Combobox`/`SearchableSelect`, `Tooltip`.
   - `StatusBadge`, `Banner` (info, warn, error; role chosen by severity), `StatCard`/`MetricStrip`, `EmptyState`, `Skeleton`/`TableSkeleton`.
   - `PageHeader` (h1, description and actions) and `PageContainer`.
   - `SearchInput` (with clear button and label), `FilterToolbar`, `DateRangeFilter`.
   - `Sheet`/`Drawer`, the `Dialog` sheet variant used by the mobile nav and the Driver PWA.
3. **Adoption.**
   - Replace the 163 raw `<button>`s, 28 raw `<select>`s and 35 raw `<input>`s with the primitives.
   - Use the existing (unused) `usePagination`.
   - Use the `Table` primitive in Reference Data and PIN.
   - One `formatPeso`/`formatKm`/`formatDate` set of helpers.
4. **Guardrails** (prevent regressions).
   - `eslint-plugin-jsx-a11y`.
   - `eslint-plugin-tailwindcss` with `no-custom-classname` (catches `shadow-xs`, `py-0.2`, `/8`).
   - A lint rule banning raw palette classes in `features/**`.
   - `@axe-core/playwright` added to the existing e2e smoke test, for both themes.
5. **Component hygiene.** Split the very large files:
   - `FormBuilderPage` (about 4.3k lines, 46 `useState`s)
   - `PinManagementPanel` (2.3k)
   - `ReferenceDataPage` (2.2k)
   - `ActivityLogPage`, `DriverQuickLogPage`, `RolesManagementPage` and `AnalyticsPage` (about 1.1k each)

   Also remove the duplicated desktop and mobile action blocks in Procurement, the TSRF tracker and Fleet.

---

## 8. Prioritized implementation roadmap

| Phase | Goal | Items | Size |
| --- | --- | --- | --- |
| **0: Hotfix** | Stop data corruption and false success messages | C1, C2, C4 (banner now, API later), C5, H14, H16, H27 (confirm), H28, the UTC preset bug in H19, H31 | ~2–3 days |
| **1: Foundations** | Make the default theme readable and keyboard-safe | C3, H1–H4, H7 (reduced motion), H8 (dead classes + lint), H9, motion tokens, removing the decorative pulses and scales, `Button` press feedback, mobile header title | ~1 week |
| **2: Primitives** | Build once, fix everywhere | `Tabs`, `SegmentedControl`, `Switch`, `Checkbox`, `Textarea`, `Combobox`, `StatusBadge`, `Banner`, `Skeleton`/`EmptyState`, `PageHeader`, `SearchInput`, `Sheet`; then migrate raw controls (H5, H10, H21, H23, H27, H29, H30) | ~2 weeks |
| **3: Page UX** | Fix the high-traffic flows | Driver PWA reflow and 44px targets (H11–H13); Fleet inline KM editor (H15); loading vs empty (H18); Reports debounce and stale data (H20); Analytics fixes (H22); Form Builder delays, layout and toolbar (H24–H26), merged publish dialog, save chip, Undo toasts; TSRF mobile actions | ~2–3 weeks |
| **4: Polish and quality** | Consistency and maintainability | Type scale, `tabular-nums`, radius tiers, `document.title` and skip link, deep links (Reference Data, PIN), splitting the giant components, axe in CI for both themes | ongoing |

**Suggested first PR:** Phase 0 together with the token fixes C3, H3 and H4. It is small, carries low risk and helps every user right away.
