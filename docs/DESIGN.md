# DESIGN.md

Frontend design and UI/UX specification for the **Connecto** video consultation app.

This document describes the interface shown in the reference design: a calm, glassy, purple-and-peach workspace where a clinician and one or more participants meet on video, chat, and use small session tools. Build the UI to match the reference's layout, component positions, icons and overall structure.

---

## 1. Product context

| | |
|---|---|
| Product | Video consultation platform (telehealth style), branded "Connecto" |
| Primary job | Let people join a consultation, see and hear each other, chat, and use session tools without friction |
| Audience | Patients and clients (often non-technical, possibly anxious) and the professionals who host sessions |
| Desktop-first | The reference is a desktop layout. Tablet and mobile adaptations are defined in section 11 |

The design should feel reassuring, quiet and professional. Nothing should compete with the faces on screen.

## 2. Design principles

1. **Faces first.** The video grid is the largest, brightest region. Chrome around it stays soft and translucent.
2. **Calm over clever.** One hue family (purple) with a soft peach counterpoint. No extra accent colors except red for the recording indicator and the end-call button.
3. **Glass, not noise.** Glassmorphism is used on surfaces that sit over the gradient background (shell, cards, control bar). It is never used for text-heavy reading areas without enough contrast.
4. **Rounded, consistent geometry.** Large radii on containers, medium on tiles, full pills on controls.
5. **Predictable controls.** The call controls always sit in the same place, use the same icons, and change state visibly (muted, camera off, sharing).
6. **Plain language.** Labels name what a thing does: "Share screen", "Transcriptions", "Goal tracker".

## 3. Design tokens

### 3.1 Color

Values are sampled from the reference and should be treated as the source of truth. Adjust only after checking contrast.

| Token | Hex | Use |
|---|---|---|
| `--bg-lavender` | `#B98BE3` | Page gradient start (top left) |
| `--bg-orchid` | `#CFA4EC` | Page gradient mid |
| `--bg-blush` | `#F3C9D8` | Page gradient mid-late |
| `--bg-peach` | `#FBD9C7` | Page gradient end (bottom right) |
| `--purple-900` | `#2F1458` | Darkest text on light surfaces, sidebar base shade |
| `--purple-800` | `#4B2380` | Sidebar fill, headings |
| `--purple-700` | `#5E2D9E` | Sidebar highlight edge, section titles |
| `--purple-600` | `#7B35C9` | Primary actions (send, stop button, outgoing bubble, badge) |
| `--purple-500` | `#9A55DD` | Active nav item, camera-off tile base |
| `--purple-400` | `#B57BEA` | Active nav gradient end, tile highlight |
| `--purple-200` | `#E3CDF7` | Tool tile surface, subtle fills |
| `--purple-100` | `#F2E6FC` | Card header wash, input surface |
| `--ink` | `#3A1B63` | Body text on light glass |
| `--ink-muted` | `#7A5FA0` | Timestamps, secondary text |
| `--white-glass` | `rgba(255,255,255,0.35)` | Glass card fill |
| `--white-glass-strong` | `rgba(255,255,255,0.55)` | Control bar, inputs, chat panel |
| `--glass-border` | `rgba(255,255,255,0.55)` | 1px inner border on glass |
| `--danger` | `#E5091F` | End-call button |
| `--rec` | `#E5091F` | Recording dot |
| `--bubble-in` | `rgba(0,0,0,0.06)` | Incoming message bubble (neutral tinted) |

### 3.2 Gradients

```css
:root {
  /* Page background: diagonal lavender to peach */
  --grad-page: linear-gradient(135deg, #B98BE3 0%, #CFA4EC 30%, #F3C9D8 70%, #FBD9C7 100%);

  /* Sidebar: deep purple, slightly lighter at the top */
  --grad-sidebar: linear-gradient(180deg, #6A3AA8 0%, #4B2380 55%, #3F1D70 100%);

  /* Active nav item and camera-off tiles */
  --grad-purple-soft: linear-gradient(135deg, #B57BEA 0%, #9A55DD 100%);
  --grad-tile-off: linear-gradient(160deg, #C9A0F0 0%, #A862E4 100%);

  /* Outgoing chat bubble, send button */
  --grad-primary: linear-gradient(135deg, #8B43D6 0%, #7330C4 100%);

  /* Consultation card header wash */
  --grad-card-header: linear-gradient(180deg, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0.30) 100%);
}
```

### 3.3 Typography

Use one family. The reference uses a rounded geometric sans with generous letterforms.

- **Primary typeface:** `Plus Jakarta Sans` (fallback: `Inter`, `system-ui`, `sans-serif`)
- **Logo:** "Connecto" wordmark set in the same family at weight 600, capital C, white on the sidebar. It replaces the placeholder logo shown in the reference image

| Role | Size / line height | Weight | Color |
|---|---|---|---|
| Logo | 30 / 36 px | 600 | White |
| Page title ("Chat" in top bar) | 22 / 28 px | 600 | `--purple-700` |
| Card title ("Steve's Video Consultation") | 22 / 28 px | 700 | `--purple-800` |
| Card subtitle (date and time) | 15 / 20 px | 500 | `--ink-muted` |
| Nav label | 17 / 24 px | 500 | White |
| Panel title ("Chat") | 22 / 28 px | 700 | `--purple-800` |
| Recording timer | 22 / 28 px, tabular numbers | 600 | `--purple-900` |
| Name tag on video | 14 / 18 px | 600 | White |
| Tool tile label | 16 / 22 px | 500 | `--purple-800` |
| Chat message | 16 / 24 px | 400 | `--ink` |
| Chat sender label / timestamp | 13 / 18 px | 500 | `--ink-muted` |
| Input placeholder | 16 / 24 px | 400 | `--ink-muted` |

Use sentence case everywhere. Keep line lengths short; chat bubbles wrap at roughly 42 characters.

### 3.4 Radius

| Token | Value | Use |
|---|---|---|
| `--radius-shell` | 36px | App frame |
| `--radius-card` | 28px | Consultation card, chat panel |
| `--radius-tile` | 16px | Video tiles, tool tiles, message bubbles |
| `--radius-input` | 20px | Chat composer |
| `--radius-pill` | 999px | Control bar, recording pill, buttons, badge, active nav item (use 16px) |

### 3.5 Shadows

Shadows are soft and tinted purple, never gray or black.

```css
--shadow-shell: 0 30px 80px rgba(80, 30, 130, 0.25);
--shadow-card:  0 12px 32px rgba(90, 40, 150, 0.16);
--shadow-tile:  0 6px 16px rgba(90, 40, 150, 0.14);
--shadow-pill:  0 8px 20px rgba(90, 40, 150, 0.18);
--shadow-btn:   0 6px 14px rgba(115, 48, 196, 0.35);
```

### 3.6 Glassmorphism recipe

```css
.glass {
  background: var(--white-glass);
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  border: 1px solid var(--glass-border);
  box-shadow: var(--shadow-card);
}

.glass-strong {
  background: var(--white-glass-strong);
  backdrop-filter: blur(22px) saturate(150%);
  -webkit-backdrop-filter: blur(22px) saturate(150%);
  border: 1px solid var(--glass-border);
}

@supports not (backdrop-filter: blur(1px)) {
  .glass        { background: rgba(255, 255, 255, 0.70); }
  .glass-strong { background: rgba(255, 255, 255, 0.85); }
}
```

Where glass is used: app shell border, top bar, consultation card, control bar, tool tiles, chat panel, composer. Where it is not: the sidebar (solid purple gradient) and video tiles.

### 3.7 Spacing

Base unit 4px. Common steps: 4, 8, 12, 16, 20, 24, 32, 40.

- Shell outer margin: 28px from viewport edge
- Gap between major regions (sidebar, center column, chat panel): 20px
- Card inner padding: 20 to 24px
- Video grid gap: 8px
- Tool tile gap: 16px

## 4. Layout

Reference canvas: about 1610 x 980 px. All proportions below are derived from it. In code, use CSS grid with fixed sidebar and chat widths and a flexible center column.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ┌────────────┐  Chat (2)                                    🔔   (avatar) ▾  │
│ │ Connecto   │ ───────────────────────────────────────────────────────────── │
│ │            │ ┌─────────────────────────────────────┐ ┌───────────────────┐ │
│ │  Home      │ │ Steve's Video Consultation   ◉ 16:00│ │ Chat              │ │
│ │  Schedule  │ │ 12 April 6:30 PM                    │ │                   │ │
│ │ [Chat]     │ │ ┌───────┐ ┌───────┐ ┌───────┐       │ │  You              │ │
│ │  Settings  │ │ │ off 🎤│ │ video │ │ video │       │ │  ┌─────────────┐  │ │
│ │  Profile   │ │ └───────┘ └───────┘ └───────┘       │ │  │ message     │  │ │
│ │            │ │ ┌───────┐ ┌───────┐ ┌───────┐       │ │  └─────────────┘  │ │
│ │            │ │ │ video │ │ off 🎤│ │ video │       │ │        Steve      │ │
│ │            │ │ └───────┘ └───────┘ └───────┘       │ │      ┌─────────┐  │ │
│ │            │ │  ( 🎤 📹 🖥 ■ 👥 💬 ⋮ )   (end call)  │ │      │ reply   │  │ │
│ │  Support   │ └─────────────────────────────────────┘ │      └─────────┘  │ │
│ │  FAQ       │ ┌──────┐┌──────┐┌──────┐┌──────┐┌──────┐│ ┌───────────────┐ │ │
│ │            │ │Note  ││Share ││Trans-││Goal  ││Tools ││ │ Type a message│ │ │
│ │            │ │pad   ││screen││cript.││track.││      ││ │ + 🖼 ☺      ➤ │ │ │
│ └────────────┘ └──────┘└──────┘└──────┘└──────┘└──────┘  └───────────────┘ │ │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 4.1 Grid structure

```
App shell (rounded, glass border, page gradient inside)
├── Sidebar            width 236px, full height, solid purple gradient
└── Main area          flex: 1
    ├── Top bar        height 80px
    └── Content row    display: grid; grid-template-columns: 1fr 410px; gap: 20px
        ├── Center column
        │   ├── Consultation card   (header + video grid + control bar)
        │   └── Quick tools row     (5 equal tiles)
        └── Chat panel              (title + messages + composer), full content height
```

### 4.2 Approximate dimensions at reference scale

| Element | Size |
|---|---|
| Shell | ~1537 x 915 px, radius 36px |
| Sidebar | 236 px wide, radius 28px on the left shell edge |
| Top bar | 80 px high |
| Consultation card | ~828 x 645 px |
| Video tile | ~255 x 218 px (3 columns x 2 rows) |
| Control bar pill | ~478 x 65 px |
| Control button | 48 px circle |
| End-call button | ~86 x 52 px pill |
| Quick tool tile | ~152 x 90 px |
| Chat panel | ~410 x 755 px |
| Composer | full panel width minus 20px padding, ~125 px high with toolbar row |

## 5. Components

### 5.1 Sidebar

- Solid purple gradient (`--grad-sidebar`), rounded corners matching the shell, soft inner highlight on the right edge.
- **Logo** at the top, centered, the "Connecto" wordmark in white.
- A faint 1px divider (`rgba(255,255,255,0.12)`) separates the logo from navigation, and the primary group from the footer group.
- **Primary nav** (top group), in order: Home, Schedule, Chat, Settings, Profile.
- **Footer nav** (bottom group, pinned): Support, FAQ.
- Nav item: 56px high, 16px horizontal padding, icon 24px on the left, label to its right with a 16px gap.
- **Active item** (Chat in the reference): filled with `--grad-purple-soft`, radius 16px, full width of the sidebar minus 18px margin each side, white text and icon. Inactive items have no fill.
- Hover: `rgba(255,255,255,0.10)` fill. Focus-visible: 2px white outline with 2px offset.

| Item | Icon (Lucide name) |
|---|---|
| Home | `house` |
| Schedule | `calendar-days` |
| Chat | `message-square-text` |
| Settings | `settings` |
| Profile | `user` |
| Support | `headphones` |
| FAQ | `circle-help` |

Icons are white, 2px stroke on inactive items. The reference uses filled glyphs for some icons; a filled variant of the same icon is acceptable for the active item.

### 5.2 Top navigation bar

- Left: page title ("Chat") in `--purple-700` with a **count badge** to its right: a 36px purple circle (`--purple-600`) with the number in white (`2`).
- Right: notification bell icon (24px, `--purple-800`), then the user's avatar in a 56px circle with a white 3px ring and soft shadow, then a small down-pointing caret that opens the account menu.
- The bar has no solid background. A 1px `rgba(255,255,255,0.4)` bottom border separates it from the content.
- The count badge reflects unread chat messages. The bell shows a small red dot when there are unseen notifications.

### 5.3 Consultation card

A large glass card holding the live session.

**Header**
- Left: title (`{Name}'s Video Consultation`) and, beneath it, the scheduled date and time.
- Right: a **recording pill**, a white glass pill containing a red circular record indicator (24px with a white ring) and the elapsed timer in `mm:ss` (`16:00`).
- The header sits on `--grad-card-header` with a subtle bottom border.

**Recording pill states**
| State | Appearance |
|---|---|
| Recording | Red dot, pulsing slowly, timer counting up |
| Paused | Dot becomes an outline, timer frozen |
| Not recording | Pill hidden |

The recording indicator must be visible to every participant whenever a recording is active.

### 5.4 Video grid

- 3 columns by 2 rows for up to 6 participants, 8px gap, tiles fill the card width.
- Each tile has radius 16px, a thin `rgba(255,255,255,0.5)` border and `--shadow-tile`.
- Video is `object-fit: cover`, mirrored for the local user's own camera.
- **Name tag:** bottom-left, 10px from the edges. Dark translucent rounded rectangle (`rgba(40, 20, 70, 0.55)`), radius 8px, white 14px semibold text, padding 4px 10px. Shows the username.
- **Muted indicator:** when a participant has their microphone off, show a small mic-off icon inside the name tag.
- **Active speaker:** a 2px `--purple-400` outline with a soft glow around the tile.

**Camera-off tile**

- Background: `--grad-tile-off` (purple gradient) with a subtle inner highlight at the top left.
- Centered **microphone icon** in a 64px circle with a 2px white outline and `rgba(255,255,255,0.15)` fill; icon is white, 28px.
- Name tag in the same bottom-left position as on video tiles.
- When the participant is speaking, the circle gets a soft pulsing ring. When muted, the icon changes to a mic-off glyph.

**More than six participants**

- Show 6 tiles per page with paging dots below the grid, or switch to an auto-fit grid (see section 11). Pin and spotlight layouts replace the grid with one large tile and a thin side strip.

### 5.5 Call control bar

A floating glass pill centered under the video grid, with the end-call button to its right.

Order, left to right:

| # | Control | Icon (Lucide) | Behavior |
|---|---|---|---|
| 1 | Microphone | `mic` / `mic-off` | Toggle mute |
| 2 | Camera | `video` / `video-off` | Toggle camera |
| 3 | Screen share | `monitor-up` | Start or stop sharing |
| 4 | Record | `square` inside filled purple circle | Start or stop recording (primary-colored; the only filled button) |
| 5 | Participants | `users` | Opens participant list |
| 6 | Chat | `message-circle` | Focuses or toggles the chat panel |
| 7 | More | `ellipsis-vertical` | Menu: settings, layout, raise hand, reactions |
| end | End call | `phone` rotated (hang up) | Leaves the call, with confirmation for hosts |

- Buttons are 48px circles with `--purple-100` fill and `--purple-800` icons. The record button uses `--purple-600` fill with a white square icon.
- The end-call button is a red (`--danger`) pill, 86 x 52 px, white hang-up icon, `box-shadow: 0 8px 18px rgba(229, 9, 31, 0.35)`.
- States: muted mic and camera-off show the slashed icon and use a slightly darker fill; screen share active uses `--purple-600` fill with a white icon.
- Every button has a tooltip and an `aria-label`.

### 5.6 Quick tools row

Five equal glass tiles below the consultation card, each with an icon above a label, centered.

| Tile | Icon (Lucide) | Action |
|---|---|---|
| Note pad | `notebook-pen` | Opens private notes for the session |
| Share screen | `monitor` | Starts a screen share (same action as the control bar) |
| Transcriptions | `file-text` | Opens live captions and the transcript |
| Goal tracker | `target` | Opens the session goals checklist |
| Tools | `wrench` | Opens a menu of other tools (for example breathing timer) |

- Tile surface `--purple-200` at about 60% opacity with a glass border, radius 16px, 16px gap between tiles.
- Icon 24px in `--purple-700`, label 16px in `--purple-800`.
- Hover: lift 2px and brighten the fill. Active (panel open): `--grad-purple-soft` fill with white icon and label.
- Tile panels open as a slide-over or side sheet over the chat panel so the video layout never shifts.

### 5.7 Chat panel

A tall glass card on the right.

**Header:** "Chat" title, left aligned, 22px bold, 20px padding.

**Message list** (scrolls vertically; newest at the bottom)

- **Incoming** messages (from the other side, labeled with the sender):
  - Small "You" or sender name label above the bubble (13px, `--ink-muted`).
  - Bubble: neutral translucent fill (`--bubble-in`), radius 16px, 16px padding, `--ink` text. Max width about 85% of the panel.
  - Avatar (32px circle) sits at the bottom-left, outside the bubble, with the timestamp beneath the bubble.
- **Outgoing** messages (the current user in the reference is shown as "Steve" on the right):
  - Bubble: `--grad-primary`, white text, radius 16px (smaller radius on the bottom-right corner is optional), right aligned.
  - Avatar (32px) on the right side, timestamp and read receipt (double check mark) beneath the bubble, right aligned.
- Messages support multi-line text, numbered and bulleted lists, bold names and links.
- Group consecutive messages from the same sender, show the avatar once for the group.
- System notices (for example "Recording started") appear centered in small muted text.

> Note on labels: in the reference, the label above the left bubble reads "You" and the right bubble is labeled "Steve" because the screenshot is composed from the patient's perspective of the thread. In the product, label messages consistently from the viewer's perspective: own messages right aligned in purple, everyone else's left aligned in neutral.

**Composer**

- Glass-strong card pinned to the bottom of the panel, radius 20px, 12px padding.
- Top: single-line text field, placeholder "Type a message...", grows to a maximum of 5 lines.
- Divider line, then a toolbar row:
  - Left: **add** button (circle outline with a plus) for attachments
  - Right: **image** button, **emoji** button, and the **send** button (40px purple circle with a white paper-plane icon, `--shadow-btn`)
- Send is disabled (reduced opacity) when the field is empty. Enter sends, Shift+Enter adds a new line.

| Control | Icon (Lucide) |
|---|---|
| Add | `circle-plus` |
| Image | `image` |
| Emoji | `smile` |
| Send | `send` |
| Read receipt | `check-check` |

### 5.8 Avatars

- Circular, white 2px ring and light shadow.
- Sizes: 56px (top bar), 32px (chat).
- Fallback when there is no photo: initials on a purple gradient.

## 6. Iconography

- Use a single outline icon set: **Lucide** (or Tabler as an equivalent). 24px default, 2px stroke, rounded caps and joins.
- Colors: white on purple surfaces, `--purple-800` on light glass.
- Do not mix filled and outline styles within one group. The only filled elements are the record button's square and the active nav item.
- Hit targets are at least 44 x 44 px even when the visible icon is smaller.

## 7. States and interactions

| Element | Hover | Pressed | Focus-visible | Disabled |
|---|---|---|---|---|
| Nav item | Fill `rgba(255,255,255,0.10)` | Fill `0.16` | 2px white outline | n/a |
| Control button | Fill brightens, tooltip | Scale 0.96 | 2px `--purple-600` outline + 2px offset | 50% opacity |
| End call | Darker red | Scale 0.97 | White outline ring | n/a |
| Tool tile | Lift 2px, brighter fill | Scale 0.98 | 2px `--purple-600` outline | 50% opacity |
| Send | Slightly brighter, stronger shadow | Scale 0.95 | White ring | 40% opacity |

**Participant states**

| State | Visual |
|---|---|
| Camera on | Live video |
| Camera off | Purple gradient tile with centered mic icon |
| Muted | Mic-off glyph in name tag, mic icon in tile shows slash |
| Speaking | Purple glow outline, pulsing ring on the mic circle |
| Reconnecting | Tile dims, small spinner and "Reconnecting..." label |
| Screen sharing | Shared screen replaces the grid as a large tile; participants move to a side strip |
| Hand raised | Small hand badge in the top-right of the tile |

**Connection quality:** show a small signal indicator in the tile's top-right corner only when quality is poor, so the default view stays clean.

## 8. Motion

Motion is subtle and only responds to actions or state changes.

- Control and tile hover transitions: 150 ms ease-out.
- Panels (notes, transcript, tools) slide in from the right: 240 ms `cubic-bezier(0.2, 0.8, 0.2, 1)`.
- New chat message: fade in with 8px upward slide, 180 ms.
- Recording dot: slow 1.6 s opacity pulse.
- Speaking ring: 1.2 s soft scale pulse (1.0 to 1.08).
- Respect `prefers-reduced-motion: reduce`: disable pulses and slides, keep instant state changes.

## 9. Content and microcopy

- Consultation title: `{Name}'s Video Consultation`
- Date format: `12 April 6:30 PM` (day, month, 12-hour time)
- Timer: `mm:ss`, switching to `h:mm:ss` after one hour
- Composer placeholder: "Type a message..."
- Empty chat: "No messages yet. Say hello to start the conversation."
- Camera off tooltip: "Turn on camera". Camera on tooltip: "Turn off camera"
- Leave confirmation: "Leave this consultation?" with the buttons "Leave" and "Stay"
- Reconnecting: "Reconnecting..."
- Errors explain what happened and what to do, for example: "Camera not found. Check that it is connected and allowed in your browser settings."

## 10. Accessibility

- Contrast: body text on glass must reach WCAG AA (4.5:1). White text on purple surfaces uses `--purple-600` or darker. Verify name tags over bright video, which is why they use a dark translucent background.
- All controls are reachable by keyboard in visual order: sidebar, top bar, video controls, tools, chat.
- `aria-label` on every icon-only button. Toggle buttons use `aria-pressed`.
- Live regions: new chat messages announce politely (`aria-live="polite"`), recording state changes announce once.
- Captions: the Transcriptions tile also offers live captions, and captions can be shown over the video grid.
- Never convey state by color alone. Muted, recording and speaking all have an icon or shape change.
- Keyboard shortcuts (suggested): `M` mute, `V` camera, `S` share screen, `C` chat, `Esc` closes panels.
- Support browser zoom to 200% without loss of function.

## 11. Responsive behavior

| Breakpoint | Layout |
|---|---|
| 1440px and up | Reference layout. Sidebar 236px, chat 410px |
| 1100 to 1439px | Sidebar collapses to icons only (72px). Chat 360px |
| 768 to 1099px | Sidebar becomes a bottom tab bar. Chat opens as a slide-over panel from the control bar |
| Below 768px | Single column. Video fills the top, 2 x 2 grid at most, control bar docked at the bottom with the end-call button at the right, chat and tools as full-screen sheets |

- The control bar never wraps. Secondary controls (participants, chat, more) collapse into the "More" menu first.
- Tool tiles become a horizontally scrollable row on narrow screens.
- On mobile, the active speaker is shown large, with the rest of the participants in a small strip.

## 12. Implementation notes

### 12.1 Recommended stack

- React + Next.js + TypeScript
- Tailwind CSS with the tokens above mapped into `theme.extend`
- shadcn/ui primitives (Dialog, Tooltip, DropdownMenu, Sheet) restyled to this system
- Lucide React for icons
- LiveKit components and hooks for media (`@livekit/components-react`), with custom-styled tiles and control bar

### 12.2 Tailwind token mapping (excerpt)

```ts
// tailwind.config.ts
export default {
  theme: {
    extend: {
      colors: {
        purple: {
          100: '#F2E6FC', 200: '#E3CDF7', 400: '#B57BEA', 500: '#9A55DD',
          600: '#7B35C9', 700: '#5E2D9E', 800: '#4B2380', 900: '#2F1458',
        },
        ink: { DEFAULT: '#3A1B63', muted: '#7A5FA0' },
        danger: '#E5091F',
      },
      borderRadius: { shell: '36px', card: '28px', tile: '16px', input: '20px' },
      boxShadow: {
        card: '0 12px 32px rgba(90,40,150,0.16)',
        tile: '0 6px 16px rgba(90,40,150,0.14)',
        pill: '0 8px 20px rgba(90,40,150,0.18)',
        btn:  '0 6px 14px rgba(115,48,196,0.35)',
      },
      fontFamily: { sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'] },
    },
  },
}
```

### 12.3 Suggested component structure

```
src/
├── app/
│   └── (app)/
│       ├── layout.tsx            # Shell: Sidebar + TopBar + <children/>
│       └── consultations/[id]/page.tsx
├── components/
│   ├── shell/
│   │   ├── AppShell.tsx
│   │   ├── Sidebar.tsx
│   │   ├── NavItem.tsx
│   │   └── TopBar.tsx
│   ├── consultation/
│   │   ├── ConsultationCard.tsx
│   │   ├── RecordingPill.tsx
│   │   ├── VideoGrid.tsx
│   │   ├── ParticipantTile.tsx   # video tile + camera-off variant + name tag
│   │   ├── ControlBar.tsx
│   │   └── QuickTools.tsx
│   ├── chat/
│   │   ├── ChatPanel.tsx
│   │   ├── MessageList.tsx
│   │   ├── MessageBubble.tsx
│   │   └── Composer.tsx
│   └── ui/                       # shadcn primitives
└── styles/
    └── tokens.css                # CSS variables from section 3
```

### 12.4 Wiring to the backend

| UI element | Data source |
|---|---|
| Video grid and tiles | LiveKit room participants and tracks |
| Control bar | LiveKit local participant controls, plus recording start/stop API |
| Recording pill | Recording status from webhooks and room metadata |
| Chat panel | WebSocket gateway for live messages, REST for history |
| Count badge on "Chat" | Unread count from the chat service |
| Consultation title and time | Meetings API |
| Transcriptions tile | Transcription service stream |

### 12.5 Performance

- `backdrop-filter` is expensive. Limit it to the shell, cards and control bar, and avoid stacking blurred layers. Do not apply it to video tiles.
- Render video with hardware-accelerated `<video>` elements, and subscribe to lower simulcast layers for small tiles.
- Virtualize the chat list for long conversations.
- Lazy-load tool panels (notes, transcript, goal tracker).

## 13. Do and don't

| Do | Don't |
|---|---|
| Keep the purple and peach gradient soft and diagonal | Add extra accent colors or high-contrast neon |
| Use large rounded containers and pill controls | Mix sharp corners with rounded ones |
| Use purple-tinted soft shadows | Use hard black drop shadows |
| Keep camera-off tiles purple with a centered mic icon | Show blank gray boxes or initials in place of the mic icon |
| Keep controls in the same order and place at all times | Move or hide primary controls during a call |
| Use glass on layers over the gradient | Put long text on low-opacity glass |
| Use sentence case and plain labels | Use all caps, jargon or decorative labels |

## 14. Acceptance checklist

- [ ] Layout matches the reference: sidebar, top bar, central consultation card with 3 x 2 video grid and control bar, quick tools row, right chat panel
- [ ] Page background is the lavender to peach diagonal gradient, with a deep purple sidebar
- [ ] Glass effect on shell, cards, control bar, tool tiles, chat panel and composer, with a solid-color fallback
- [ ] Camera-off tiles use the purple gradient with a centered mic icon and bottom-left name tag
- [ ] Recording pill shows a pulsing red dot and `mm:ss` timer
- [ ] Control bar has the seven controls plus the red end-call button in the reference order
- [ ] Chat shows incoming neutral bubbles and outgoing purple bubbles with timestamps and read receipts
- [ ] Composer has the add, image, emoji and send controls
- [ ] All controls have hover, pressed, focus-visible and disabled states
- [ ] Meets WCAG AA contrast, supports keyboard navigation and reduced motion
- [ ] Responsive layouts verified at 1440, 1100, 768 and 390 px widths
