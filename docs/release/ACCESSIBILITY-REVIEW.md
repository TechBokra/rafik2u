# Rafiq — accessibility review (v0.4.0, code review)

**Method:** review of `apps/mobile/src` and `apps/web/src` on `feature/v0.4` (2026-12-11) against Android accessibility guidance (TalkBack, 48 dp targets, contrast, font scaling) and WCAG 2.2 AA for the web. **Not yet done:** a TalkBack walk-through on a physical device and a screen-reader pass on the web — both are release criteria.

## 1. What is already right
- Shared `Btn` has `accessibilityRole="button"` and a disabled state; most actions use it.
- Headers use `accessibilityRole="header"`; the progress bar exposes `progressbar` with a value.
- RTL layout and Arabic locale throughout; Quran text is real text (not images), so it scales and can be read by screen readers.
- Primary buttons have `minHeight: 44`.
- Microphone and notification permissions are asked only on use, with Arabic guidance when denied.

## 2. Findings

| # | Severity | Where | Issue | Fix |
|---|---|---|---|---|
| A1 | High | `screens/progress.tsx` page grid | Page cells are 44×36 dp (Android recommends ≥ 48×48) and the memorization stage is shown **by colour only**; no label | Add `accessibilityRole="button"` and `accessibilityLabel` («صفحة ١٢، المرحلة ٣، مراجعة مستحقة»); increase to 48 dp or add `hitSlop`; add a non-colour cue (border/number) for due pages — partly present (gold border) |
| A2 | High | `screens/progress.tsx` surah list, `screens/mushaf.tsx` surah picker | Raw `Pressable` without role or label | Use `Btn`-like wrapper or add role + label |
| A3 | Medium | Button titles with symbols (`● سجّل تلاوتي`, `■ إيقاف`, `▶ استمع`, `❚❚`) | TalkBack may read the symbols ("black circle") | Set `accessibilityLabel` without symbols on those buttons |
| A4 | Medium | Mushaf reading view | Long ayah blocks: check that TalkBack reads ayah by ayah with the ayah number, not one huge block | Group per ayah with label «الآية ٥»; verify on device |
| A5 | Medium | Font scaling | Fixed heights on some chips/cells may clip at 200 % font size | Test at largest font + display size; replace fixed heights with `minHeight` |
| A6 | Medium | Colour contrast | Gold (`goldDeep`) text on cream and muted grey text need measurement | Measure every text/background pair; ≥ 4.5:1 for body text |
| A7 | Low | Lock-screen media metadata | Title is Arabic; confirm TalkBack reads it on the lock screen | Device check |
| A8 | Low | Web app | Hash routes (`#delete-account`) must move focus to the page heading | Focus `h1` on route change |
| A9 | Low | Website | Dashed "blank" placeholders are visual only | Removed by the final build (it refuses blanks) |

## 3. Release criteria (accessibility)
- A1–A3 fixed; A4–A6 verified on a device with TalkBack, largest font and display size.
- Web: keyboard-only completion of sign-in, a session, and account deletion; axe scan with no serious issues.
