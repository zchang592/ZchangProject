# Composer Opportunities — sourcing and synchronization contract

Project: Zhichang Lin's composition opportunity tracker.
Public frontend: `index.html` (GitHub Pages).
Cloud data: Supabase project `skneweesbyybsuggsvyw`, tables `public.composer_opportunities` and `public.composer_decisions`.

## Run policy
- Run the user-authorized weekly research update, and manual on-demand research when requested in the active ChatGPT conversation. Do not conduct autonomous scraping outside this approved scope.
- Widen discovery beyond The Composer's Site, using trustworthy composer-opportunity listings and organizer pages.
- Aim for at least 20 **qualified** opportunities in each requested research batch. If fewer than 20 qualify, report the actual number and why; never invent, duplicate, or pad with ineligible opportunities.
- Deadlines must be after today's Beijing date and within the next 365 days.
- Prioritize contemporary classical **solo and chamber** works, international eligibility, **Free preferred; application fees generally up to US$50–60, with mandatory participation costs checked separately.** Mark unknown fees explicitly; do not represent them as zero. Fully funded residencies may be included where relevant.
- Organizer official rules should be checked before insertion. Organizer URL preferred to aggregators as source_url.
- Convert verified exact deadlines to Asia/Shanghai; if there is no clock time/timezone in official rules, set `deadline_precision=date_only` (or `estimate` for an explicitly labeled earlier safe-submit date), never fabricate an hour.
- The user has requested the live website contain **every newly discussed/listed qualifying opportunity** and retain every old opportunity. Upsert new / corrected rows during the same conversation turn whenever connector access is working, then report write success or failure.
- Determine `source_key` from stable organizer, event/award title, and *edition/year*, to ensure reruns are idempotent. Do not remove old opportunity rows.
- Never mutate `public.composer_decisions` during research. `applied` = archive; `hold` = keep visible in follow-up; `rejected` = exclude that same edition from future recommendations, but preserve the row in website history. A new edition is new.
- Website's Supabase account authentication is shared with the user's existing QE Listening project. Never hard-code secret/private keys.

## Discovery sources (cross-check each item with its organizer)
1. The Composer's Site — https://composerssite.com/
2. ULYSSES Platform open opportunities — https://ulysses-platform.eu/upcoming-and-open-opportunities
3. American Composers Forum opportunities — https://composersforum.org/opportunities
4. Sound and Music opportunities — https://soundandmusic.org/opportunities/
5. ISCM (International Society for Contemporary Music) — https://iscm.org/
6. Independent Society of Musicians composer opportunities — https://www.ism.org/composers/
7. Canadian Music Centre opportunities — https://cmccanada.org/composer-opportunities-awards-commissions/
8. New Music USA programs — https://newmusicusa.org/program/new-music-creator-fund/
9. Composers Society of Singapore calls — https://cssingapore.org/
10. Relevant organizers, ensembles and festival open-call pages discovered from these aggregators or public Instagram and Facebook posts. Social posts are leads; cross-check current official rules, eligibility, performance, anonymity and all costs.

Some sources often list **country/region-restricted**, membership-required, or **paid** opportunities; these are discovery sources only, not guarantees of user eligibility.

## UX requirements
- Spreadsheet-like display with name/source, Beijing deadline, instrumentation/duration, numeric total fees (only 0 when confirmed free), status actions: ✓ applied, — hold, × rejected.
- Sort nearest deadline first, preserve expired items in history, signed-in private status storage with RLS.
- Dark/light theme, glass surfaces, subtle motion with reduced-motion support.
- On-demand cloud refresh and automatic refresh when returning to an idle tab.

## Personal portfolio and application preparation
- `public.composer_personal_workspace` is private per Supabase user through RLS. It holds the user's curated Drive portfolio, source file metadata and an opportunity-ID-keyed `matches` object. Never commit private Drive IDs, file lists, CV text or matching records to this public repository.
- When a research turn adds or updates opportunities, review each new record against the current private portfolio and update `matches` in the same conversation turn where feasible. Distinguish actual submission candidates, past works suitable only as references for new commissions, proposed adaptations, and no confirmed match. Never infer unknown publication, performance, award status, dates, instrumentation or duration. If a rule or source is unverified say so, and keep source evidence with the result.
- The existing ✓ status means an application was actually submitted; creating a preparation draft or folder must never set that status.
- `composer_preparation_drafts` holds owner-only preparation notes and Drive links; preserve drafts when updating opportunity research.
- Google Drive authorization is separately granted by the user to the browser app. Access tokens are kept only in memory. New files are copies in app-created folders, with no automated permission changes. Anonymous candidates and identifying materials must be separated; text-based or visual redaction always requires manual review, and unknown requirements must not be presented as compliant.
- Display candidate work titles in each opportunity row after login, with conditional eligibility preserved and no recommendation of excluded editions in research updates.
- The detailed Chinese composer biography linked in private workspace settings is the preferred source for biography updates. The English biography is a curated snapshot and must be reviewed again after the source changes; an updated CV should be checked separately.
- Generate separate, editable native Google Docs for biography and programme note when text exists, with English names. Do not fill submission documents with checklists or instructions. Never overwrite an existing document or draft silently.


## 2026-10-20 completed batch
- Added exactly 20 distinct records (database IDs 9–28); 7 original rows and every personal decision were preserved byte-for-byte at verification.
- 17 solo/chamber opportunities (including voice and handbell ensemble) plus 3 clearly labeled choral supplements.
- 19 records have checked rules; the student cello recital call remains `needs_recheck` because the public announcement does not identify the organizer and its Google form could not be read. Its free label is corroborated by Scorefolio.
- The 25th Joan Guinjoan Prize is excluded from this batch: the official rules and form do not explicitly establish a free application. Do not silently change this to a confirmed zero-fee recommendation.
- Detailed source notes, local deadline evidence, exclusions and the inserted rows are in `data/research-2026-10-20.json`.
- A source date without an official timezone/clock is an explicitly labeled safe-submit date (`estimate`), never an invented exact deadline. Check seasonal clock changes with IANA zones. Ghost's Nov 1 Pacific deadline falls after the DST transition; the March 15 Chicago deadline falls in daylight time.
- Rhea social media says Nov 25, but its website and full bilingual regulations say Nov 15. Keep the earlier official date until clarified.
- Website front-end refreshes every 60 seconds while visible and idle; this only reads already-saved data and does not enable scheduled sourcing.


- Classify competitions and other opportunities separately. Capture whether cash prizes exist; explicitly mark unknown. Existing frontend uses category when supplied or a conservative title fallback. Preserve all historical decisions and drafts.
- Saving a preparation draft moves pending items to hold; applied or rejected states are preserved. Multi-work preparation drafts are stored in the draft JSON works mapping.

## Research update notices and favorites
- After each completed research run, insert one row into `public.composer_research_updates`: `completed_at` is the actual completion timestamp (with timezone), `items` is a JSON array containing only newly inserted opportunities, each as `{"id": <database id>, "title": "<exact title>", "category": "opportunity"|"competition"}`, and `note` briefly describes scope or a zero-addition result. Include both categories if added. Verify the row and inserted opportunities. Do not record a failed or unfinished run as a successful update; do not present modified existing records as new. An empty completed search can use `items: []` and an explanatory note. Do not invent historical notices.
- `composer_favorites` is private per user and independent of `composer_decisions`; never modify favorites in research updates. Keep existing statuses and drafts untouched.
