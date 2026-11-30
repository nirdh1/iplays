# iPlays — Private coaching platform

## Product scope
Coach businesses manage trainees, staff, training groups, sessions, attendance, plans, assessments, billing and parent communications. Families retain existing player identities and manage bookings, navigation, payments, league schedules and opt-in rides.

## Architecture
Keep existing players and player_guardians. Add independent coaching businesses, staff memberships, and consented player relationships; never model a private coaching group as a league team. Keep club functionality intact. Existing career, family, ride, calendar, exercise and plan components are reuse candidates, subject to API and authorization review.

## First vertical slice
- Isolated coach/parent preview, Hebrew RTL, responsive.
- Business owner onboarding and authenticated business membership.
- Parent-approved player association; revoke access without deleting player history.
- Coach dashboard and parent dashboard, backed by scoped queries.
- No production migrations or deployment until reviewed and tested in isolated staging.

## Follow-up
Sessions and capacity, bookings and cancellation, attendance, venue navigation, player match calendar and coach observations, objective measurements and qualitative strengths/development areas, exercise plans, messaging, parent-only billing and opt-in rides.

## Security
RLS on every new table; no client-side role trust. Parent consent for minors, explicit scopes for professional data, no public child profiles or ride addresses, ride coordination only among authorized parents. Payment provider hosted checkout and verified webhooks; never store card data. Preserve existing league data and routes. Test cross-business isolation, revocation, multiple guardians and multiple coaches.

## Acceptance
No regression in existing app; no fabricated live metrics; preview explicitly labeled; production release requires staging tests and approval.
