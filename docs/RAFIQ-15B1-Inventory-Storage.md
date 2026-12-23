# RAFIQ-15B.1 — versioned inventory and guest persistence (internal)

Stacked on RAFIQ-15A / PR #33. No screen, cloud data, deployment or APK changes.

- Wire format: `{version:1,bits: string}`; exactly 6,236 ASCII 0/1 digits, one per verified Hafs global ayah ID. Canonical ranges remain the API. The bitmap is bounded (~6.2 KB), exact even for fragmented coverage, and makes full server-side shape validation feasible.
- Guest declaration uses existing serialized read-modify-write queue; union is idempotent, no plan required, no change to sessions/review/mastery. Re-read verifies durability; older clients refuse upgraded guest v2 rather than overwrite it. Legacy guest v1 stays readable and its import hash is unchanged.
- No UI activation: the cloud transfer is deliberately blocked for guest snapshots containing new inventory until both adapters implement it. The existing data remains on device, does not leak to another account, and cannot be automatically archived by a legacy import. A stale confirmation also refuses the transfer.

## Release gate
Next: owner-only Firestore document + rules/emulator tests, account deletion/purge coverage, transactional union in both SDKs, guest transfer preview and confirmation (including inventory), concurrent-tab safety, and user-facing Android/web selection and review scheduling. Do not expose the new declaration action or release until all are complete.
