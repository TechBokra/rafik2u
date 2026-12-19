# Rafiq — production Firebase architecture and cost estimate

**Proposal only. Nothing has been created; billing is not enabled.** Creating the project, enabling Blaze and setting budgets need the owner's approval.

## 1. Architecture (same as dev, separate project)
| Piece | Production choice | Notes |
|---|---|---|
| Project | `rafiq-prod-techbokra` (new; owner creates) | Never shares credentials, service accounts or WIF with dev |
| Auth | Email/password | Same as dev; add email enumeration protection and password policy |
| Database | Cloud Firestore, Standard edition, **one default database** in a region near users (e.g. `europe-west1`/`me-central2` — choose for latency and data-protection advice) | Region cannot be changed later |
| Rules | The same `firestore.rules` (deny by default, tombstone deletion) | Deployed only by the owner's approved pipeline |
| Hosting | Web app and the public site | Site may stay on separate static hosting |
| Audio | Not served by Firebase. Streams from the approved host; if King Fahd files need self-hosting, measure egress first | Biggest potential cost driver |
| Functions, Storage, Analytics, Crashlytics, FCM | **Not used** | Keep it that way unless a need is approved |
| Deployment | Manual promotion by the owner from a tagged release; WIF bound to `main`/tags only, separate pool | Dev WIF stays on `feature/foundation-completion` |
| Backups | Firestore scheduled backups need billing; decide after launch | Data is also re-creatable by users only partially — consider weekly export |
| Admin scripts | `delete-account`, `purge-deleted` currently refuse non-dev projects; enabling them for prod is an explicit code change with owner sign-off | |

## 2. Free quota (Spark / Blaze free tier, per project, per day)
Firestore Standard: 50,000 document reads, 20,000 writes, 20,000 deletes per day; 1 GiB stored; 10 GiB/month outbound. Rule evaluations that `get()`/`exists()` other documents are billed as reads (Rafiq's deletion check reads `users/{uid}` on each write).

## 3. Usage model (from the code)
A snapshot load reads: plan (1) + memorized pages (≤ 604) + surahs touched (≤ 114) + last 90 days + last 20 sessions.

| Learner stage | Reads per load | Loads/day | Session commit reads + writes | Reads/day | Writes/day |
|---|---|---|---|---|---|
| New (first months) | ~60 | 3 | ~15 + ~10 | ~200 | ~12 |
| Typical | ~150 | 3 | ~20 + ~12 | ~470 | ~15 |
| Advanced (most of the Quran) | ~800 | 3 | ~25 + ~15 | ~2,400 | ~18 |

Planning figure: **~500 reads and ~15 writes per daily active user (DAU)**.

## 4. Cost estimate (Standard edition, list prices for us-central1: $0.03 per 100k reads, $0.09 per 100k writes; other regions cost somewhat more)

| DAU | Reads/day | Billable reads/day | Writes/day | Est. Firestore cost / month |
|---|---|---|---|---|
| 100 | 50k | ~0 | 1.5k | **$0** (within free quota) |
| 1,000 | 500k | 450k | 15k | **≈ $4** |
| 10,000 | 5M | 4.95M | 150k | **≈ $45–50** |
| 50,000 | 25M | ~25M | 750k | **≈ $240** |

Storage: ~5–50 KB per account → 10,000 accounts ≈ 0.5 GB (free tier). Auth email/password: no charge at these volumes. Hosting of the web app: small static files.

**Key finding:** on the free Spark plan the read quota is exhausted at roughly **100 DAU**; after that, reads fail until the daily reset. A public launch therefore needs either Blaze (with budget alerts and a hard cap plan) or the optimization below first.

## 5. Cost reductions before launch (engineering, no cost)
1. Load from the local snapshot cache first and fetch only documents changed since the last sync (`updatedAt > lastSync`) — cuts typical reads by ~80–90 %.
2. Do not reload the whole snapshot after each session commit; apply the commit result locally.
3. Keep `days` at 90 and `sessions` at 20 (already bounded).

With (1)–(2): ~60 reads/DAU → Spark free tier covers ~800 DAU; 10,000 DAU ≈ $5/month.

## 6. Owner decisions
- ☐ Create the production project (name, region).
- ☐ Enable Blaze with a budget alert (proposal: alert at $10, $25, $50/month) — or stay on Spark with the optimizations and accept the cap.
- ☐ Who holds Owner/Editor roles (minimum two Tech Bokra people, 2-step verification).
- ☐ Approve the production deployment pipeline (separate WIF pool, tag-only).

Sources: https://firebase.google.com/docs/firestore/pricing , https://cloud.google.com/firestore/pricing
