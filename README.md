# Toolbox

A private, installable app of everyday tools for a household: to-dos, travel (trips, documents,
live flight status, jet lag plans), shared shopping lists, meal planning with a recipe library and
cooking mode, and a lifting log. One app, one Google sign-in, one home-screen icon. Claude can use
it too, through a built-in connector.

It runs on your own Firebase project, so your data stays in your Google account. Only the people
you add can sign in.

## Install

[![Open in Cloud Shell](https://gstatic.com/cloudssh/images/open-btn.svg)](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https://github.com/tim-arabius/family-toolkit&cloudshell_tutorial=docs/install-tutorial.md&show=terminal)

Click the button, then follow the steps on the right. You don't need to install anything or know
how to code: Google Cloud Shell is a free terminal in your browser, and the installer asks a few
questions and does the rest (about 15 minutes, mostly waiting). You need a Google account and a
card for Google Cloud billing.

The installer:

1. creates a Google Cloud project and links billing;
2. turns on Firebase and the services Toolbox uses, and creates the database in the region you pick;
3. creates the web app and writes its settings (`web/.env.production.local`, `functions/.env.<project>`);
4. asks you to switch on Google sign-in in the Firebase console (the one manual step), and checks it;
5. builds and publishes everything to `https://<project-id>.web.app`.

Your email becomes the first **admin**. Admins add people in **Settings → People**, make others
admins, and set install-wide keys (flight lookup, AI). Your answers are kept in
`~/.toolbox-install.json`; run `./install` again to carry on after a stop, and `./install update`
to get a newer version.

Already comfortable with Firebase? You can run `./install` on any machine with Node 22+ and the
`gcloud` CLI signed in.

### Optional extras

- **Flight details and live status:** a free [AeroDataBox](https://rapidapi.com/aedbx-aedbx/api/aerodatabox)
  key (Basic plan), pasted in Travel → settings.
- **Recipe import and AI meal ideas:** a free Gemini key (aistudio.google.com → Get API key) or a
  Claude API key, in Meals → settings.

## Cost

Toolbox needs Firebase's pay-as-you-go **Blaze** plan, because Cloud Functions (reminders, push
notifications, flight updates, the Claude connector) only run there. A household's use stays well
inside the free allowance (2M function calls a month, 3 scheduled jobs, 1 GiB of Firestore), so
expect $0 to a few cents a month, mostly for storing function builds. Set a $1 budget alert in
Google Cloud Billing so you'd hear about any charge. The AeroDataBox free plan gives 400 units a
month; Gemini has a free tier.

## How it's built

| Layer | Choice |
|---|---|
| Frontend | React 19 + Vite + TypeScript, Tailwind CSS 4, React Router; each tool lazy-loaded |
| Installable app | PWA (Workbox): installs from Chrome or Safari, works offline, gets push notifications |
| Auth | Firebase Auth (Google sign-in), checked against the `access` collection |
| Database | Cloud Firestore with offline persistence |
| Push | Firebase Cloud Messaging (data-only messages, rendered by the service worker) |
| Backend | Cloud Functions v2 in TypeScript |
| Shared types | `shared/` (zod schemas → TS types), used by the app and the functions |
| Hosting | Firebase Hosting |

The look is frosted **glass** panels over a dark, softly lit wallpaper, with capsule controls, a
floating tab bar and one accent colour per tool category. Tokens and the `glass-*` utilities are
in `web/src/index.css`, shared components in `web/src/ui/`.

```
shared/      Types, zod schemas, Firestore paths (used by web + functions)
web/         React PWA
  src/tools/registry.ts   ← tools shown on the home screen
  src/tools/<id>/         ← one folder per tool
  src/ui/                 ← shared themed components
  src/sw.ts               ← service worker: offline cache + background push
functions/   Cloud Functions (reminders, push, flight status, AI, Claude connector)
tests/       Security-rule tests (run against the Firestore emulator)
scripts/     install.mjs (the installer), generate-icons.mjs
firestore.rules           ← who can access what
```

Personal data lives under `users/{uid}/…`; shared spaces (trips, wallet, shopping lists, meal
weeks, recipes, to-do lists) are top-level collections with their own member lists in the rules.

## Develop

Needs Node 22+ (and Java 21+ for the rules tests).

```bash
npm install
npm run emulators      # Auth/Firestore/Functions/Hosting emulators
npm run dev            # http://localhost:5173 (set VITE_USE_EMULATORS=true in web/.env.development.local)
```

For the emulators, put `OWNER_EMAIL=you@example.com` in `functions/.env.demo-toolbox` (or whatever
project you run them as) so that account becomes the first admin.

## Security model

- The only sign-in method is Google. The Firestore rules allow access only when the token's email
  is **verified** and has an entry in `access/{email}` (role `admin` or `member`), and only to
  `users/{that uid}/…` plus the shared spaces the person is a member of. Everything else is denied.
  Strangers can complete Google sign-in but can't read or write anything, and the app tells them
  to ask whoever set it up.
- Only admins can change `access`, and an admin can't remove themselves, so there's always one.
  If none is left anyway, the `OWNER_EMAIL` from the install is made admin again on the next sign-in.
- Install-wide settings (`config/integrations` keys, which no client can read; `config/meals`;
  `config/app`) are admin-only.
- The Claude connector's functions use the Admin SDK and check the same access in code.
- `npm run test:rules` proves the rules against the emulator.
- The `VITE_FIREBASE_*` values are public identifiers, not secrets; they ship in the JS bundle by
  design. Optional hardening: App Check with reCAPTCHA Enterprise, and restricting the browser API
  key to your domain in Google Cloud → Credentials.

## Tools

- **Lifting** (`web/src/tools/lifting`), three ways in:
  1. **Plan a workout**: pick a lift and a pattern (sets across, build to heavy, pyramid, reverse
     pyramid, top set + back-offs, wave 3-2-1, Wendler 5/3/1 of a 90% training max), adjust its
     numbers or any set, then lift it on an interval timer that restarts itself and moves to the
     next set. The screen shows the set you're on, the next set's weight, the bar drawn with
     plates, and what to add or take off. Review and save when done.
  2. **Log a lift** afterwards, with no timer: simple sets × reps, or a pattern with every set's
     weight editable.
  3. **Timer**: rounds × interval, repeating on its own.

  Opening Lifting never starts a timer. A running workout/timer shows a bar on every lifting
  screen, beeps/buzzes at each round, and (with notifications allowed) alerts in the background
  (best effort, up to ~10 minutes ahead). PRs (heaviest, best estimated 1RM, rep maxes) count every
  logged set. Estimated 1RMs count reps left in the tank: after a workout or log, one tap says how hard
  the last set was (Easy 4+ left / Solid 2–3 / Hard 1 / Max 0), and sets you don't rate (including all
  older logs) assume 2 left (changeable in settings; 0 = treat every set as a max). The PRs chart's line is
  the best estimate of the last 4 weeks, so a light day doesn't drag it down. There's also a % calculator with bar loading in lb or kg, about 48 barbell lifts with
  favorites, and a lifts screen for your own. Estimates use Epley by default.
- **Travel** (`web/src/tools/travel`):
  - **Trips** group flights, trains, hotels and other plans over days or weeks, shown as a day-by-day
    itinerary with layovers and warnings (missing ticket, document expiring before a leg, passport
    under 6 months).
  - **Add a flight** by number ("TK 141", "Turkish 141") with AeroDataBox lookup, or by hand.
  - **People:** *travellers* see everything and add their own tickets; *planners* plan a trip without
    going (plan one for Alex and it's on her phone). A private **follow link** (`/f/<token>`, no
    sign-in) shows only the itinerary: no names of hotels, booking refs, tickets or documents. A new
    link or "Turn off" kills old links.
  - **Documents** (visas, insurance…) attach to one or more items and one or more people; **tickets**
    belong to one person on one item. PDFs become page images at upload. Every file is stored in
    Firestore and kept on the phone, so it opens with no signal. Boarding passes open full screen.
  - **Wallet:** passports, residency, multi-entry visas and licences you reuse across trips, with
    expiry badges and push reminders at 9 am in your time zone (passports 6/3/1 months by default).
    Share it with your household in Travel settings.

  - **To-do list** per trip, shared by everyone on it: who it's for, status, optional deadline.
  - **To-dos you can buy:** any trip to-do can also go on a shopping list (an existing one, or a new
    one made from the trip, e.g. "Pharmacy run", shared with anyone on Toolbox, even people not on the
    trip). Ticking the item off marks the to-do done ("Bought on Pharmacy run by Alex"), and the other
    way round; the `linkSync` function makes the change on the side the person can't write to, and the
    app queues it while offline (`web/src/lib/link.ts`).
  - **Jet lag plan** for trips whose flights change the clock by 3 h or more (needs flights added by
    number, so their time zones are known). One plan per traveller for the whole trip, from their usual
    bed/wake times: it tracks the body clock from home through every stop, adjusts to stops of 3 days or
    more, and keeps your current time through shorter ones (Waterhouse et al. 2007; CDC), so small hops add
    up and advice never overlaps. Sleep, bright light, avoid light and last coffee, before/during/after each
    flight, using Eastman & Burgess's light phase-response model; it shifts whichever way is faster (earlier
    up to ~9.5 h east, else the long way round). Logic and tests: `shared/src/jetlag.ts`,
    `web/src/tools/travel/jetlag.test.ts`. Alerts go out as pushes from `users/{uid}/pushQueue` (sent by
    `dispatchReminders`, not listed in Reminders) and can be added to the phone's calendar as an `.ics`
    file so they ring offline on the plane.

  Flight lookup needs a free RapidAPI key for AeroDataBox: subscribe to the Basic plan at
  rapidapi.com/aedbx-aedbx/api/aerodatabox, copy the `X-RapidAPI-Key`, and paste it in
  Travel → settings (admins only). One key serves everyone; it's stored at `config/integrations`, which the app can
  write but never read (the `flightLookupStatus` function reports whether it's set).
- **Shopping** (`web/src/tools/shopping`): shared lists, mainly for the weekly shop.
  - **Weekly staples** (milk, bread…) come back on the list by themselves on a day and time you pick
    (default Thursday 18:00, done by whichever phone opens the list first after that), or with one tap.
  - **Quick add** learns from what you buy: type "mi" and Milk comes first with its usual amount; amounts
    can be typed with the name ("2 milk", "rice 5kg"). The app suggests making things you buy most weeks
    staples.
  - Items group by **aisle** (guessed from the name, remembered once you move one). Ticking off is
    instant with **Undo**; **Finish shopping** clears the cart into history.
  - **Sharing** per list with anyone on Toolbox, live on every phone and offline in the shop. Optional
    notifications, batched: "Alex added Milk, Eggs and 2 more", "Sam finished shopping" (`listNotify`).
  - Data: `lists/{listId}/{items,staples,history}`; logic and tests in `shared/src/shopping.ts`.
- **Meals** (`web/src/tools/meals`): weekly meal planning with a shared recipe library.
  - **Weeks:** each week is its own plan (breakfast optional, lunch, dinner; every slot optional, or
    marked Eating out / Leftovers with a note). The planner shares a week with anyone on Toolbox. Past
    weeks can be copied forward.
  - **Recipe library**, shared with everyone: add from a **link** (read exactly from the page's
    schema.org recipe data, free and without AI; the AI reads pages that have none), by **describing**
    a meal (the AI searches the web and returns real, published recipes, each checked to exist), or
    typed in. Every recipe keeps a link to its original. Servings scale the ingredients.
  - **Shop for the week:** ingredients from every planned recipe, scaled and combined (mass with mass,
    spoons with spoons), grouped by aisle. Tick what you have; the rest go to any shopping list with a
    "Meals · dates" badge. Shoppers see the items, not the recipes; items already on the list get the
    amount added instead of a duplicate.
  - **AI:** Gemini (free tier, Google Search grounding) by default, or Claude (pay as you go, web
    search) — chosen in Meals settings (`config/meals`). One key for everyone, saved to the write-only
    `config/integrations` (`geminiKey` / `claudeKey`); the callables `recipeFromUrl`, `findRecipes` and
    `mealsAiStatus` (functions/src/meals.ts) read it. Gemini key: aistudio.google.com → Get API key.
  - **Cooking mode:** Cook on a planned meal (or Start cooking on a recipe) opens a full-screen
    view that keeps the screen on: servings and an ingredient checklist, then one step per screen
    in large text with the ingredients that step uses. Times written in a step ("simmer for 12
    minutes", "1–2 minutes", "1½ hours") become timer buttons (`stepTimers` in shared/src/meals.ts,
    no AI); any number can run at once and ring until stopped. In the background, timers up to 10
    minutes alert from the service worker; longer ones also go to `pushQueue` (up to 5 min late).
  - Data: `weeks/{id}` (members only), `recipes/{id}` (everyone approved; only the adder deletes),
    `users/{uid}/tools/meals/prefs/main` (default list). Parsing, scaling and combining are in
    `shared/src/meals.ts` with tests.
- **Notes** (`web/src/tools/notes`): small example tool showing the basic pattern.

## To-dos (tab)

One place for every to-do (`web/src/todos`, logic in `shared/src/todos.ts`): **Today** (overdue and
due today), **Upcoming** (by day, then no date) and **Lists**. Lists are shared like shopping lists
(`todoLists/{id}/todos/{id}`); everyone starts with a private Personal list and a Home list shared
with the household. A to-do has a name, note, optional date and time, repeat (ticking a repeating
one brings it straight back with its next date), who it's for, and an optional reminder. Quick add
understands "call plumber fri 9am #home @alex". Trip to-dos for you (or everyone) appear too: they
are the trip's own to-dos, so ticking or editing one changes it on the trip. After each change the
app (or Claude's tools) calls `todoSync`, which queues reminders (pushQueue) and notifies people when
a to-do is given to them or one they gave is ticked off. (A callable, not a Firestore trigger: triggers
need Eventarc IAM roles the deploy account can't grant.) The **Alerts** tab lists every notification Toolbox will send (reminders and
pushQueue, e.g. to-do reminders, passport expiry, jet lag). Claude can use to-dos too
(list_todo_lists, list_todos, add/update/complete/delete_todo).

## Flight mode (Travel)

From 4 hours before a flight you're travelling on, a bar sits at the bottom of every screen; tap
or swipe it up for the journey: the trip's parts around that flight less than a day apart (lodging
check-out, trains, connecting flights, lodging check-in). One part is current and has its own
documents (boarding passes, passport/visa, lodging booking) and a Google Maps directions link;
**Done** (shared with everyone on the trip, stored on the item as `done.start`/`done.end`) moves
to the next part, and nothing moves on by itself. Logic in `shared/src/flightmode.ts`.

Live status comes from AeroDataBox (the Travel flight lookup key): `flightLive` subscribes to the
flight's alerts when flight mode opens it, and AeroDataBox posts changes to `flightAlert`
(`/hooks/flight/{secret}`, secret in `config/integrations`), which updates the item's `live`
(status, revised times, gate/terminal/desk/belt when the airport publishes them) and notifies the
people on it of gate changes, delays of 15+ min, boarding, landing and cancellation. Each alert
costs 1 API unit, a manual refresh 2 (free plan: 400 a month). Followers see progress and status
on the follow link.

## Claude connector (MCP)

Claude can use Toolbox as you: "add my Lisbon trip: TP 1351 on 14 March, Hotel Avenida 14–18",
"plan dinners for next week and put the shopping on Weekly shop".

- **Connect:** on claude.ai, Settings → Connectors → Add custom connector, URL
  `https://<your-toolbox>.web.app/mcp`, then Connect and sign in with Google (approved accounts only)
  and Allow. It then works in Claude on the web, desktop and phone. Settings → Connected assistants
  in Toolbox shows the connection, what Claude changed, and Disconnect.
- **What it can do** (44 tools, `functions/src/mcp/`): trips (create, add/change/remove flights,
  trains, hotels, other plans; to-dos; add people; flight lookup; documents and tickets, and the
  wallet with document numbers and expiry dates, though photos/PDFs are added in the app), meals (search/add/delete recipes,
  start and share weeks, plan meals, the week's shopping, send it to a list), shopping lists (add,
  tick off, remove items) and lifting (summary and records, log or delete a lift). It can delete
  single things, never whole trips, weeks or lists. Things it adds are marked "by Claude".
- **How it works:** one HTTPS function, `toolboxMcp`, behind Hosting rewrites (`/mcp`, `/oauth/**`,
  `/.well-known/oauth-*`). It's its own small OAuth 2.1 server: dynamic client registration (only
  Claude's callback and localhost are accepted), PKCE S256, 1-hour access tokens and rotating
  90-day refresh tokens, stored as SHA-256 hashes in server-only `oauthClients`, `oauthRequests`,
  `oauthCodes` and `oauthTokens` (no client rule matches them). Sign-in and consent are the app's
  `/connect` page (Firebase Auth) plus the `mcpConsent` callable. Each connection is
  `users/{uid}/mcpGrants/{id}`; deleting it cuts off its tokens at once. Changes are logged to
  `users/{uid}/mcpLog`.
- Hosting rewrites to functions time out after 60 seconds, so tools are kept quick; reading a
  recipe page with the AI is the slowest.


## People and sharing

Admins add people in **Settings → People** by their Google email, then send them the link. Each
person has their own private space (`users/{uid}/…`: lifts, notes, reminders) that nobody else can
read. Trips, the wallet, shopping lists, meal weeks and to-do lists are shared per item with the
people chosen in each; recipes are shared with everyone on the install. Removing someone stops
them signing in; their data is kept.

Sharing a device is safe too: signing out removes that person's offline data from the device,
stops the device getting their notifications, and clears their timers.

## Adding a tool

See [docs/ADDING_A_TOOL.md](docs/ADDING_A_TOOL.md).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server (PWA + service worker enabled in dev) |
| `npm run build` | Build web + functions |
| `npm run typecheck` / `npm run lint` | Types / ESLint across all packages |
| `npm test` | Unit tests (lifting math: 1RM formulas, PRs, plate loading) |
| `npm run test:rules` | Firestore security-rule tests in the emulator |
| `npm run emulators` | Local Auth/Firestore/Functions/Hosting emulators |
| `node scripts/generate-icons.mjs` | Regenerate PNG icons from `web/public/favicon.svg` |

## Licence

MIT. See [LICENSE](LICENSE).
