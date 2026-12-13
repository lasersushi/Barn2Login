# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Members** (high school students on FRC Team 751, Barn 2 Robotics). They scan a QR code at the kiosk on the way in and out of every meeting. The scan is a few seconds at the door; they never otherwise visit the app, except once to save their code via `/my-qr` in Discord.
- **Mentors** (Mr. J and other mentors). They use the mentor pages to see who is in the shop, sign people in or out by hand, fix hours with an audited reason, manage periods, export hours, and print badges. They use both laptops and phones, often in the shop.

## Product Purpose

Attendance and hours tracking that replaces a hand-edited spreadsheet. Hours feed a graduation requirement, so being wrong or losing them is a real cost. Success: sign-in or sign-out takes under ten seconds with no mentor involved, and any total can be explained and recomputed from source records.

## Positioning

Hours are never stored as a number. They are derived from append-only sessions plus audited adjustments, so every correction has a who, a when, and a why, and nothing is destroyed. The defense against someone scanning for an absent friend is social, not technical: the kiosk says the member's name out loud in the middle of the shop.

## Operating Context

- **Kiosk:** an iPad in Safari, pinned with Guided Access, plugged in, in a bright area by the shop door. Members walk up and scan in passing, phone screen or printed badge held to the front camera. The result is read from a few feet away and spoken aloud. One-time setup screen per iPad.
- **Mentor pages:** Roster (`/admin`), Hours (`/admin/hours`), Badges (`/admin/badges`), behind Discord sign-in. Used on laptops and phones.
- **Member-facing:** the home page, and the redeem page members open from Discord on their phone to save their QR to Photos.
- Discord is the identity source: the roster follows the member role, and `/my-qr` and `/hours` live in Discord.
- A nightly digest goes to mentors in Discord.

## Capabilities and Constraints

- Next.js App Router on Vercel, Tailwind v4, React 19. Supabase reached only from server routes.
- Kiosk: QR decoding with `qr-scanner`, speech via `speechSynthesis`, a Start tap is required for camera and speech (Safari). The video element must never be `display:none`.
- Times render in America/Los_Angeles; timezone math stays on the server.
- Mentor actions are plain server-action forms; they work without client JavaScript.
- Badges print at about ID-card width (3 in), black on white.
- Any visual change must not alter routes, server actions, data, or the hard invariants in `.claude/CLAUDE.md`.

## Brand Commitments

- Name: "Barn 2" / "Barn 2 Robotics", FRC Team 751.
- Team logo: `public/brand/barn2-logo.png` (1500×588, transparent PNG, from the team website). Black italic "BARN" and "ROBOTICS" wordmark, a blue "2" (`#0059A4`), and a line drawing of a barn. The black lettering needs a light ground to stay legible.
- Rejected direction (Dec 2026): a "shop-floor industrial" look with safety-orange accents, hazard stripes, a blueprint grid, and condensed uppercase type everywhere. Lucas called it generic vibe-coded design. Do not return to it.

## Evidence on Hand

- The logo above. No team photos, member photos, or other brand assets in the repo.
- Member photo URLs may come from Discord avatars (`photoUrl`), often null; the kiosk falls back to initials.
- No real member names in the repo; use clearly synthetic names in previews.

## Product Principles

1. Ten seconds at the door: the kiosk is read at a glance from a few feet away, and every result must be unmistakable.
2. Every hour is explainable: the mentor pages show sources and corrections plainly, never a bare number.
3. Boring beats clever: a flagged row a mentor reviews beats an automated defense that fails silently.
4. It belongs to the team: it should feel like Barn 2's tool, not a generic SaaS dashboard.

## Accessibility & Inclusion

- The kiosk result is shown and spoken; color is never the only signal (in vs out vs error each has text).
- Mentor pages must work on phone widths and with keyboard only.
