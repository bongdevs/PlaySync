# UI/UX improvement plan

Goal: scoring should feel like a professional scoring app — one screen, big targets, the next
step always obvious, and no rule knowledge needed to keep the score right.

## Phase 1 — Cricket scorer (highest priority)

Problems in the current scorer:

- Setup is a form of dropdowns and four separate buttons, spread over hash sections
  (`#match`, `#score`, `#timeline`, `#more`) that the scorer has to jump between.
- The score card shows only total, overs and CRR. There is no striker marker, no batter
  runs/balls, no bowler figures, no "this over", no "need X off Y".
- Extras are one-tap only (a wide is always 1, a bye is always 1). Runs off a wide,
  no-ball or bye cannot be recorded.
- Wickets have no fielder, no run-out of the non-striker, and the next batter is picked
  in a different section.
- End of over is a dropdown in the setup card instead of a prompt.
- The timeline lists raw event names (`RECORD_DELIVERY`).
- Overs are hard-coded to 20 in the scorer instead of the tournament rules.
- Engine: strike does not change on odd byes, leg byes or runs taken off a wide; there is
  no strike swap.

Target design:

1. **Guided setup**: toss → batting side → openers and bowler picked from player chips →
   one "Start innings" button that sends every setup command in order.
2. **Live board**: batting team, score/wickets, overs of max, CRR, target, need X off Y, RRR;
   striker ★ and non-striker with R (B), 4s/6s, SR; bowler O-M-R-W and economy;
   partnership; "this over" ball chips.
3. **Scoring pad**: 0 1 2 3 4 6 and "5+" as large buttons; Wide, No-ball, Bye, Leg-bye
   open a small runs picker; Wicket; Undo; swap strike.
4. **Wicket sheet**: how out → fielder (caught, stumped, run out) → who is out for a run-out
   and runs completed → next batter, all in one sheet.
5. **Over-end sheet**: over summary and the next bowler picked from a list showing each
   bowler's figures; the bowler who just bowled cannot be chosen.
6. **Innings break / match end** screens with a summary and the single next action.
7. Readable ball-by-ball timeline, a scorecard tab, and the sync and recovery tools in
   a tab of their own.
8. Keyboard shortcuts, short vibration on tap, touch targets of 56 px or more, and works
   from a 360 px phone up to a tablet.

## Phase 2 — Public pages

- A shared header with tournament branding and page-specific navigation (done for live,
  team and player pages).
- Live match page: a scoreboard hero, tabs (Live, Scorecard, Commentary) and auto refresh.
- Fixtures page: grouped by date, with live matches pinned to the top.
- Mobile check of all public pages at 360 px.

## Phase 3 — Organizer dashboard

- Getting-started checklist on a new tournament (teams → players → fixtures → scorer).
- Shorter forms with inline validation and defaults.
- One-click "Open scorer" from each fixture.
- Empty states that point to the next action.

## Phase 4 — Polish

- Consistent spacing and type scale, dark mode check, accessibility (focus, contrast,
  screen-reader labels), loading skeletons, and Playwright journeys updated for the new
  scorer.
