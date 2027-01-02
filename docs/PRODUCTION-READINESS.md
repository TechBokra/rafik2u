# Rafiq — production-readiness roadmap

**Status date:** 2026-12-10 · **Current:** 0.3.2 (internal testing, Android primary) · **Next:** 0.4.0 (development preview, separate branch)

A public release (Google Play plus the public site) needs **every gate below green**. Owner decisions are marked **[owner]**. Nothing here is done by changing production, billing, WIF or deployment permissions without approval.

## Gate 1 — Physical-device acceptance
| Item | Status |
|---|---|
| Omar's checklist on 0.3.x (recording, routing, Bluetooth, calls, permissions, review, account switching) | ⏳ waiting for results; emulator results are **not** certification |
| Fix list from the device results → 0.3.3 if needed | pending |
| 0.4.0 device checks: lock-screen playback ≥ 5 min, reminders after a reboot, offline for several days | pending — after 0.4.0 is accepted |

## Gate 2 — Audio rights
| Item | Status |
|---|---|
| Rights register per recitation (`AUDIO-RIGHTS-REGISTER.md`) | ✅ prepared |
| QF registration by Tech Bokra; owner accepts the Developer Terms **[owner]** | ⏳ |
| Letters L1–L6 approved and sent by Tech Bokra **[owner]** | ⏳ drafts ready |
| At least one source `approved`, with evidence | ❌ none yet. `release-gate` blocks production |
| Fallback decision if the Egyptian permissions fail: King Fahd Complex set, a living reciter, or a commissioned recording **[owner]** | ⏳ |
| Offline downloads: enabled only per source with `rights.offline` allowed | ❌ disabled (no verified source) |

## Gate 3 — Legal and public presence
| Item | Status |
|---|---|
| Website preview (`site/`): home, privacy, terms, support, sources | ✅ draft for review |
| Fill the blanks: legal name and address, contact emails, response times, deletion period, governing law, minimum age or guardian consent **[owner + legal review]** | ⏳ |
| DNS `rafiq.tech-bokra.com` and hosting **[owner]**. Static site; free options include a separate Firebase Hosting site in a production project, after approval | ⏳ not configured |
| In-app account deletion (Google Play requirement), plus a web deletion request path | ❌ to build (a rules change plus a client flow; planned for the next release) |
| Google Play data-safety form, matching the privacy policy | ⏳ |

## Gate 4 — Production infrastructure (needs approval)
| Item | Status |
|---|---|
| Separate production Firebase project (Spark), rules deploy path, its own WIF identity **[owner approval]** | ❌ not created, by design |
| Production build channel (`RAFIQ_RELEASE=production`, audio access `open` only with approved sources) | ✅ gate implemented |
| Play signing key and upload key managed by Tech Bokra **[owner]** | ⏳ |
| Backups and export policy for Firestore (free tier limits) | ⏳ design |

## Gate 5 — Quality
| Item | Status |
|---|---|
| Unit tests (core) | ✅ 133 on 0.3.2 / 146 on v0.4 |
| Rules emulator tests | ✅ |
| Live e2e on the dev project, plus the browser microphone e2e | ✅ (0.3.2 run: all app checks green; the harness flake is fixed) |
| Android emulator e2e | ✅ 0.3.2 |
| Accessibility pass (TalkBack, font scaling) | ⏳ |
| Tajweed content reviewed by qualified teachers before it is visible | ⏳ gated |

## Out of scope (by decision)
Teachers, circles or guardian management · AI recitation assessment · advertising or monetization.
