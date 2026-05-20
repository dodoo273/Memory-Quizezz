# TODO

## Objective
Mobile layout only: show single MemoryQuiz logo centered at top for all pages except Home (home keeps GameForSmart logo top-left and MemoryQuiz logo large center). Hide GameForSmart/logo other duplicates on mobile to prevent double logo.

## Plan (implementation steps)
1. Update `components/page-corner-logos.tsx`
   - Add mobile-only variant behavior: MemoryQuiz logo centered (top center) and hide GameForSmart on mobile.
   - Keep existing behavior on desktop/tablet (non-mobile) so current desktop visuals don’t break.
2. Update all usages of `PageCornerLogos` so that it can support the new mobile behavior.
   - Ensure homepage (`app/page.tsx`) stays unchanged.
3. Verify pages that currently render `PageCornerLogos`:
   - `app/select-quiz/SelectQuizContent.tsx`
   - `app/quiz/[roomCode]/page.tsx`
   - `app/waiting-room/[roomCode]/page.tsx`
   - `app/result/page.tsx`
   - `app/quiz-settings/page.tsx`
   - `app/join/page.tsx`
   - `app/login/page.tsx`
   - `app/host/leaderboad/page.tsx`
   - and other host/game pages that use it (if any).
4. Run typecheck/lint (or next build) to ensure no TS errors.
5. Sanity check by searching for any direct renders of `GameForSmartLogo` / corner logo components that might cause double logos on mobile.

