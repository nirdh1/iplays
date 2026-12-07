# Approved launch policy

**Updated 2026-12-07 11:42 IL (user decision, in force): everyone (coaches, parents, players) uses iPlays free, with no limit, until the owner decides otherwise.** No lock, no trial countdown, no coupon needed, no card. Coach settings show 79 ₪ struck through and "free". Switch: `LAUNCH_FREE` in `src/studio/data.ts`; the trial below stays on the server, dormant, for when the owner turns it on.

---

Dormant trial rules (not in force while `LAUNCH_FREE` is true):

**Updated 2026-12-07 (user decision), replaces the earlier "free for everyone, no end date" rule for coaches.**

- **Coaches:** every new coach gets a free trial of one month. A coach who enters the coupon code (VIPCO, the same code as before) gets two months instead. The coupon can be entered at sign-up (business setup) or later in settings / on the lock screen; the trial always counts from the day the business was opened.
- **After the trial:** the coach app closes (lock screen with the 79 ₪ monthly price, a coupon field and "contact us"). The coach's data is kept, and parents/players keep their app. A 100% discount coupon still opens the app with no end date.
- **No charging:** no payment card, no automatic billing. Nothing is charged without the coach's explicit consent; payment is not built.
- **Coaches who existed before the trial SQL ran** start their trial on the day it ran (one month, or two with VIPCO).
- **Parents and players:** free, no card, never locked. Future parent plans (free / premium 29.90 ₪) are not built.
- Server: `studio_my_plan` returns `status` (trial | free | expired), `trial_ends_at`, `days_left`; `studio_plan.trial_days` (30) and `studio_coupons.trial_days` (VIPCO 60) hold the lengths. The lock is in the app (client); data access is not gated on the server.

This document supersedes conflicting launch assumptions in private-coaching-freemium.md.
