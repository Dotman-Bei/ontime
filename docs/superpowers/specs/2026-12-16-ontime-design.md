# OnTime: design spec

> **Ready on time, or the express fee comes back.** Express-job tickets for tailors and laundries.

- **Status:** approved by the builder, 2026-12-16
- **What and why:** [`docs/idea-forge/2026-12-16-ontime-brief.md`](../../idea-forge/2026-12-16-ontime-brief.md).
  This spec fixes *how it behaves*. Where the two differ, this spec wins, and section 14 lists every
  difference.
- **Fiber reference:** [`sponsors/fiber-network.md`](../../resources/2026-12-16-fiber-product-hackathon/sponsors/fiber-network.md)

## 1. Constraints

| Item | Value |
|---|---|
| Network | CKB testnet. Fiber through our own two `fnn` v0.10.1 nodes over JSON-RPC |
| Runtime | TypeScript (strict, ESM) and React on Node 22. No Rust, no CKB scripts |
| Hard deadline | 2026-12-18 23:59 UTC (Saturday 00:59 in Lagos) |
| Internal targets | Filmable journey Thursday 22:00, submission Friday 18:00 (Lagos) |
| Team | One builder plus AI |
| Money | No paid account anywhere. Test CKB only |
| Demo | No wallet pop-up |

**No payment has been made yet.** Both nodes are installed, funded and answering (checked read-only on
2026-12-16 at 14:01 Lagos). Every statement here about how payments behave comes from the node's docs or
its v0.10.1 source. The first build task tests them.

## 2. What the product does

A shop writes an express-job ticket with a ready-by time and an express fee. The customer opens the
ticket's link and locks the fee. The fee is split into five **stubs**, and each stub is its own Fiber
hold payment: locked first, then either paid to the shop or returned to the customer. From the ready-by
time, one stub goes back for each late interval. When the customer taps "Collected", the shop is paid
the stubs that are left.

The normal price never passes through the product.

## 3. What is real and what is simulated

| | Local run and video | Public site |
|---|---|---|
| Where the ticket engine runs | Our backend, on the builder's computer | The visitor's own browser |
| Payments | Real Fiber payments on testnet | Simulated. No Fiber node behind it |
| Ticket rules and clock | The same code | The same code |
| Data | A database file on that computer | A private copy in the visitor's browser |
| Clock when nobody is watching | Runs while the backend runs, catches up after a restart | Runs while the tab is open, catches up when it reopens |

Every page on the public site says it is simulated. The naira amounts are an example rate everywhere:
₦500 = 1 test CKB.

**Adding a server later** takes no rewrite: deploy the backend with two nodes, set its settings, and
build the site with the backend's address (section 9).

## 4. Parts

```
 public site (static files)                 local run
 ┌───────────────────────────┐   ┌─────────────────────────────┐
 │ pages                     │   │ pages                       │
 │   └ OnTimeApi (in browser)│   │   └ OnTimeApi (over HTTP)   │
 │       └ ticket engine     │   └──────────────┬──────────────┘
 │           ├ simulated     │                  │ /api
 │           │   Fiber       │   ┌──────────────┴──────────────┐
 │           └ browser       │   │ backend                     │
 │               storage     │   │   └ ticket engine           │
 └───────────────────────────┘   │       ├ real Fiber ──JSON-RPC──> customer node, shop node
                                 │       └ SQLite file         │
                                 └─────────────────────────────┘
```

| Part | Job | Must not |
|---|---|---|
| **Ticket engine** (`src/core`) | Every product rule: tickets, clock, decisions, recovery | Import anything from Node, the browser, or a Fiber client |
| **Real Fiber** (`src/fiber`) | Turns the engine's requests into JSON-RPC calls to the two nodes | Decide anything about tickets |
| **Simulated Fiber** (`src/sim`) | Answers the same requests from memory, with the same refusals as a real node | Pretend to be real: it always reports itself as simulated |
| **Backend** (`src/server`) | HTTP, access keys, database, the one-second clock loop | Expose a node, a release secret, or a general-purpose RPC route |
| **Screen data** (`src/client`) | Types, the two `OnTimeApi` versions, hooks, fixed notice texts | Contain markup or styling |
| **Pages** (`src/ui`) | Written at Step 1.5 | Call anything except the hooks |

The engine depends on four small interfaces, so each part can be tested alone:

- `FiberPort`: open the channel, create a hold, lock it, release it, give it back, look it up, read
  balances
- `TicketStore`: load and save tickets, shops and customers
- `Exclusive`: run one thing at a time per ticket
- `Clock`: the current time

We write our own small JSON-RPC client. The official `@ckb-ccc/fiber` client can't create a hold
invoice, because its invoice call requires the release secret up front.

## 5. Tickets

### 5.1 What a ticket holds

- **Job:** description (1 to 80 characters), and the customer's name if the shop wants it (up to 40)
- **Express fee:** ₦500 to ₦20,000, in steps of ₦500, so every stub is a whole number of naira
- **Schedule,** one of two kinds:

| | Real ticket | Demo ticket |
|---|---|---|
| Ready-by time | A date and time the shop picks | 30 seconds after the fee is locked |
| Interval | 1 hour, 12 hours or 24 hours | 25 seconds |
| Waiting period after "Ready" | 24 hours | 2 minutes |
| Label | None | Always labelled as a demo clock |

Amounts are stored as whole naira and converted only when talking to a node: ₦1 = 200,000 shannons. A
₦5,000 fee is five stubs of ₦1,000, or 2 test CKB each.

### 5.2 Ticket states

| State | Meaning | Leaves when |
|---|---|---|
| `open` | Waiting for the customer to lock the fee | Customer taps "Lock the fee", or it expires |
| `locking` | The five stubs are being locked | All five are locked, or one fails |
| `unlocking` | One stub failed, so the others are going back | All are back, then `open` again |
| `running` | Locked, and the clock counts | "Ready", "Collected", or all five stubs are due back |
| `ready` | The shop tapped "Ready" and the clock is stopped | "Collected", "It isn't ready", or the waiting period ends |
| `closing` | Every stub's ending is decided, and money is still moving | The node confirms all five |
| `closed` | Finished. The receipt is final | Never |
| `expired` | Never locked in time | Never |

An `open` real ticket expires at its ready-by time. An `open` demo ticket expires after 24 hours. A
failed lock can be tried again until then.

### 5.3 Who can do what

| Action | Who | In states |
|---|---|---|
| See the ticket | Anyone with the link | Any |
| Lock the fee | The first browser to do it | `open` |
| Ready | The shop | `running` |
| Collected | The browser that locked the fee | `running`, `ready` |
| It isn't ready | The browser that locked the fee | `ready` |

The shop has the ticket link too. Tying "Collected" to the browser that locked the fee stops the shop
from paying itself.

### 5.4 The clock

Stubs go back in order, stub 1 first. The number due back is worked out from the saved times, never
counted up, so a missed tick can't lose or repeat one:

```
clock end = the Ready time, if Ready stands
            otherwise the Collected time, if collected
            otherwise now
due back  = 0                                             if clock end is before ready-by
            min(5, 1 + whole intervals since ready-by)    otherwise
```

- "It isn't ready" erases the Ready time. The clock then counts to now, so stubs that would have gone
  back in the meantime go back at once. The shop can tap "Ready" again later.
- If the waiting period after "Ready" ends with no "Collected", the shop is paid the remaining stubs.
- If all five go back, the ticket closes as fully late.

Worked examples, with ready-by 16:00 and a one-hour interval:

| What happens | Returned | Paid |
|---|---|---|
| Ready 15:30, collected | 0 | 5 |
| Ready at exactly 16:00, collected | 1 | 4 |
| Ready 17:30, collected | 2 | 3 |
| Never Ready, collected 17:30 | 2 | 3 |
| Ready 15:50, "It isn't ready" 17:10, Ready 17:40, collected | 2 | 3 |
| Never Ready, never collected | 5, the last at 20:00 | 0 |
| Ready 15:30, never collected | 0 | 5, at 15:30 the next day |

### 5.5 The shop's record

The record is worked out from closed tickets only: how many, how many were on time (no stub went back for
lateness), how many were late, and how many stubs went back. A stub that came back only because its lock
ended doesn't make a ticket late. It starts empty, and there is no sample history.

### 5.6 Purse

A customer's purse belongs to their browser and starts with ₦20,000 of test money. The balance is
always calculated from tickets and never stored:

- **Locked** = stubs that are locked or still moving
- **Available** = ₦20,000 minus locked stubs minus stubs paid to shops

A returned stub therefore raises "Available" only once the node confirms it.

## 6. Moving money safely

1. **Decide, save, then act.** The engine saves "this stub goes back" or "this stub is paid" before it
   calls the node. A saved decision never changes.
2. **Look before acting.** Before each call it reads the stub's state from the node. If the work is
   already done, it only records it. This makes every step safe to repeat after a crash.
3. **Believe only the nodes.** A stub's state is read from both nodes:

| Stub | Invoice on the shop's node | Payment on the customer's node |
|---|---|---|
| Locked | `Received` | `Inflight` |
| Returned by us | `Cancelled` | `Failed` |
| Returned because the lock ended | Can stay `Received` | `Failed` |
| Paid | `Paid` | `Success` |

   `Failed` on the customer's node always means the money is back, whatever the invoice says. So the
   engine checks the payment before it pays the shop, and never releases a secret for a stub that has
   already gone back. A stub that was never sent has no payment at all; once its invoice is cancelled, it
   counts as returned.

4. **One at a time.** Work on a ticket is serialised, so "Collected" can't race the clock. Two tabs of
   one browser on the public site share one lock as well.
5. **All or nothing at the start.** The five stubs are locked one after another. If any fails, or all
   five aren't locked within 60 seconds, every stub of that attempt is cancelled. A new attempt uses new
   secrets and new invoices.
6. **If a lock ends first.** If our service was down so long that the node gave a stub back by itself,
   the stub is recorded as returned because its lock ended, even if it was due to be paid.

The node itself refuses to cancel a stub whose secret it has stored, and refuses to pay a cancelled
one. That is a second guard behind the saved decision.

## 7. Fiber details

| Topic | Decision |
|---|---|
| Nodes | Customer node at RPC `8227`, shop node at RPC `8237`, both on `127.0.0.1` |
| Channel | 500 CKB, opened by the customer node towards the shop node at shop sign-up. If a ready channel already exists, it is reused |
| Create a stub | `new_invoice` on the shop node with `payment_hash`, `hash_algorithm: "sha256"`, `currency: "Fibt"`, `final_expiry_delta`, `expiry` of 10 minutes, and no preimage |
| Lock | `send_payment` on the customer node with `invoice` and `tlc_expiry_limit`, then wait for `Received` |
| Return | `cancel_invoice` on the shop node, then wait for the payment to show `Failed` |
| Pay | `settle_invoice` on the shop node with the 32-byte secret, then wait for `Success` |
| Reading balances | A node's `local_balance` still includes locked money. Available is `local_balance` minus `offered_tlc_balance`, and locked is `offered_tlc_balance` |
| Room check | Before locking: the channel is ready, its available balance covers the fee, and no more than 120 payments are in flight after adding five (the node's limit is 125) |

**How long a lock lasts.** Let the *window* be the time from now to the ticket's last possible moment:
ready-by, plus four intervals, plus the waiting period.

- `final_expiry_delta` = window + 160 minutes, and never below the node's minimum of 160 minutes
- `tlc_expiry_limit` = `final_expiry_delta` + 6 hours

With that 6-hour allowance, the node's random extra is always exactly 4 hours. The shop's node gives a
stub back by itself about 161 minutes before the lock ends. So if our service died, unreturned stubs
would go back within about 4 hours of the ticket's last possible moment.

The window may not exceed 13 days. A ticket that needs longer is refused when the shop creates it, and
checked again when the customer locks it.

## 8. First task: prove the mechanism

A standalone script needs only Node 22 and the two running, funded nodes. It can be run today, before
anything else is built. It:

1. connects the nodes and opens the 500 CKB channel, or reuses a ready one
2. locks five stubs of 2 CKB
3. cancels two, releases three
4. prints every invoice state, every payment state, both nodes' balances before and after, the time each
   step took, and the real end time of each lock, and saves them to `docs/evidence/fiber-proof.json`

With `--check` it moves nothing: it asks both nodes whether the saved run is true. If a stub fails to lock,
it cancels every stub it had locked. The builder starts both nodes by hand, and no script starts or stops
one.

**It passes only if** two invoices are `Cancelled` with their payments `Failed`, three are `Paid` with
their payments `Success`, the customer node is down by exactly 6 CKB, the shop node is up by exactly
6 CKB, no fee was charged, and no lock lasts longer than section 7 says.

**If a cancelled stub doesn't come back, the build stops** and the builder decides what happens next.
If a return takes longer than 20 seconds, the demo interval goes up before filming.

## 9. Backend

### Settings

| Name | Example | Meaning |
|---|---|---|
| `FIBER_DRIVER` | `live` | `live` or `simulated`. There is no default: the backend won't start without it |
| `CUSTOMER_NODE_URL` | `http://127.0.0.1:8227` | Customer node's RPC |
| `SHOP_NODE_URL` | `http://127.0.0.1:8237` | Shop node's RPC |
| `SHOP_NODE_PEER` | `/ip4/127.0.0.1/tcp/8238` | Where the customer node connects to the shop node |
| `ONTIME_HOST`, `ONTIME_PORT` | `127.0.0.1`, `8787` | Where the backend listens |
| `ONTIME_DB` | `./data/ontime.sqlite` | Database file, not in git |
| `VITE_ONTIME_BACKEND` | `/api` | Read when the site is built. Empty means in-browser and simulated |

The node key password, `FIBER_SECRET_KEY_PASSWORD`, is typed by the builder when a node starts. OnTime
never reads it.

### Operations

`OnTimeApi` has the same operations in both versions. The HTTP version maps to these routes:

| Operation | Route | Needs |
|---|---|---|
| What is real here | `GET /api/mode` | Nothing |
| Sign up a shop | `POST /api/shops` | Nothing. Returns the shop key once |
| My shop, its tickets and record | `GET /api/shop` | Shop key |
| Create a ticket | `POST /api/tickets` | Shop key |
| See a ticket | `GET /api/tickets/:id` | The link |
| Ready | `POST /api/tickets/:id/ready` | Shop key |
| Get a purse | `POST /api/customers` | Nothing. Returns the customer key once |
| My purse | `GET /api/purse` | Customer key |
| Lock the fee | `POST /api/tickets/:id/lock` | Customer key |
| Collected | `POST /api/tickets/:id/collected` | Key of the customer who locked |
| It isn't ready | `POST /api/tickets/:id/not-ready` | Key of the customer who locked |
| Fiber details | `GET /api/tickets/:id/proof` | Shop key, or key of the customer who locked |

### Security

- Release secrets stay in the backend's database. No response contains one, and a test checks that.
- The browser never learns a node's address and can't reach a node through us.
- Ticket ids, shop keys and customer keys are random and at least 128 bits. The backend stores only
  hashes of the keys. The browser keeps its keys in its own storage.
- The backend listens on `127.0.0.1` unless told otherwise.
- `.env`, `data/`, node folders and `.vercel/` are never committed.

## 10. Frontend contract

How it looks is decided at Step 1.5 from seesaw.website. This section fixes only what each page does.

### 10.1 Pages

| Route | Page | Who |
|---|---|---|
| `/` | Home: what OnTime does, and the way into each side | Everyone |
| `/shop` | Sign-up if there is no shop yet. Otherwise its tickets and record | Shop |
| `/shop/new` | New ticket | Shop |
| `/shop/t/:ticketId` | The shop's view of one ticket | Shop |
| `/t/:ticketId` | The customer's ticket, opened from the link | Customer |
| `/t/:ticketId/receipt` | Receipt for both sides | Both |
| `/both` | Start a demo ticket and play both sides | Visitors, video |
| `/both/:ticketId` | Both sides of one ticket at once | Visitors, video |
| `/how-it-works` | Trust, what is real or simulated, limits | Everyone |
| Anything else | Page not found, with a link home | Everyone |

### 10.2 Data and actions

Every item comes from the named hook in `src/client`. Pages never fetch or compute money themselves.

| Page | Shows | Actions | Hook |
|---|---|---|---|
| Home | One-line promise, the worked laundry example, example rate | Go to shop, go to both sides, how it works | `useMode` |
| Shop: sign-up | Shop name, trade (laundry, tailor, other), channel progress | Sign up | `useShop` |
| Shop: list | Tickets with state, ready-by time and stubs returned or paid; the record; total earned | New ticket, open one | `useShop` |
| New ticket | Job, customer name, fee with the resulting stub size, real or demo schedule, interval, and a preview of what goes back when | Create | `useCreateTicket` |
| Shop's ticket | State, five stubs, time to the next return, customer link | Copy link, Ready | `useTicket` |
| Customer's ticket | Shop name and record, job, ready-by time, what comes back if late, five stubs, time to the next return, purse (available and locked) | Lock the fee, Collected, It isn't ready | `useTicket`, `usePurse` |
| Receipt | All five stubs with amount, ending, reason and time; totals returned and paid; on time or late | Back to the ticket | `useTicket` |
| Both sides | The shop's ticket and the customer's ticket, live, with both balances in view | Start a demo ticket. Every action of both sides | `useStartDemo`, `useTicket`, `usePurse`, `useShop` |
| How it works | Section 13, and the trust points in 10.6 | Try both sides | `useMode` |

Every page that counts down to the next return uses `useTimeLeft`, which follows the engine's clock and
not the device's.

**Fiber details.** The shop's ticket, the customer's ticket and both-sides have an optional panel,
closed by default, fed by `useProof`. It lists each stub's invoice state and payment state, and each
node's available and locked balance, before the lock and now. It is the only place a payment hash
appears.

### 10.3 Main flows

1. **Whole journey, two sides.** Shop signs up, waits for the channel, creates a ticket and copies the
   link. Customer opens it and locks the fee. Stubs go back while the job is late. Shop taps "Ready".
   Customer taps "Collected". Both see the receipt, and the shop's record changes.
2. **Whole journey, one visitor.** `/both` offers a filled-in laundry ticket with the demo clock. One
   tap creates it, signing up a shop first if needed. The visitor then plays both sides to the receipt
   in about two minutes.
3. **False "Ready".** Shop taps "Ready" early. Customer taps "It isn't ready". The overdue stubs go back
   at once and the clock carries on.

**The moment that matters:** when a stub goes back or is paid, both sides show the change and the new
balance within one second of the engine recording it. The film depends on this.

### 10.4 States every page handles

| Situation | What the person is told |
|---|---|
| Loading | That it is loading, without layout jumping into place |
| Shop has no tickets | What a ticket is for, and how to make the first one |
| Shop has no record yet | That the record starts with its first finished ticket |
| Channel opening | That this is an on-chain step that can take a few minutes, and that it happens once |
| Locking | Progress: how many of the five are locked |
| Lock failed | That nothing was taken and anything locked is coming back, with a way to try again |
| Stub coming back or being paid | That it is on its way, until the node confirms it |
| Payment network unreachable | That locked money stays locked and the clock catches up by itself |
| Fee locked in another browser | That only the browser that locked the fee can confirm collection. The ticket is view-only here |
| Ticket expired | That it was never locked, and to ask the shop for a new one |
| Action refused | The reason in plain words, from the error's message |
| Anything unexpected | A plain-words page with a way home. Never a blank page or a raw error |
| Browser storage blocked | That this copy disappears when the tab closes. The journey still works |

### 10.5 A ticket link that isn't here

On the public site, each ticket exists only in the browser that made it. Opening its link on another
device or in a private window must explain why. This applies to `/t/:ticketId`,
`/t/:ticketId/receipt`, `/shop/t/:ticketId` and `/both/:ticketId`.

> **This ticket isn't in this browser**
>
> Payments on this site are simulated, and every visitor gets a private copy kept in their own browser.
> This ticket was made in another browser, on another device, or in a private window, so it can't be
> opened here.
>
> [Try both sides yourself] → `/both`

On the local run the reason is different, so the words are too:

> **We can't find this ticket**
>
> Check the link with the shop that sent it.
>
> [Go to the home page] → `/`

Wherever the public site shows a ticket link to copy, it says beside it: "On this simulated site, the
link opens only in this browser."

### 10.6 Fixed notices

`src/client` exports these texts, and pages show them word for word.

| Notice | Where | Text |
|---|---|---|
| Simulated | The frame around every page, when payments are simulated | "Simulated payments. Nothing on this site moves money, real or test." |
| Testnet | The same place, when payments are real | "Real Fiber payments on the CKB test network. Test money only." |
| Demo clock | Every view of a demo ticket | "Demo clock: each late interval is 25 seconds." |
| Example rate | Every page that shows naira | "Example rate: ₦500 = 1 test CKB." |
| Private copy | How it works, public site | "Every visitor to this site has a private copy. Your tickets stay in this browser, and nobody else can see them." |

How it works also states, in plain words:

- Neither side can spend a locked stub. Our service holds the secret that releases it.
- A shop that refuses to return a late stub gains nothing: the money still goes back when the lock ends.
- Our service and a shop acting together could cheat a customer.
- Before a lock and after a return, the customer's money sits on our node.
- In the demo we run both nodes, so this separation is designed but not yet real.

### 10.7 Words

- Say "returned to you" and "paid to the shop". Never "failed" for a returned stub.
- Never use "escrow", "wallet", "invoice" or "hash" outside the Fiber details panel.
- Show the name OnTime with its tagline.

### 10.8 Access, screen sizes, test hooks

- **Sign-in:** none. No wallet, email or password. Keys are created silently and stay in the browser.
- **Screen sizes:** customer pages are phone-first and must work at 360 pixels wide. Shop pages must
  work on a phone and a laptop. Both-sides shows the two sides together from 1024 pixels, and one at a
  time with a switch below that.
- **Accessibility:** every action works from a keyboard, stub changes are announced to screen readers,
  and no state is shown by colour alone.
- **Test hooks:** `data-testid` values `mode-notice`, `demo-notice`, `stub-1` to `stub-5` (each with
  `data-status`), `purse-available`, `purse-locked`, `shop-earned`, `lock-fee`, `ready`, `collected`,
  `not-ready`, `missing-ticket`, `unexpected-error`.

## 11. Public site

- **Host:** Vercel's free plan, serving static files. Every unknown path serves the app, so a shared
  ticket link reaches the page in 10.5 and not the host's own error page.
- **Upload:** only the built files are uploaded, from a folder outside the repo, so no source or commit
  details can go with them. The build includes no source maps.
- **Two deploys:**
  1. **Thursday:** a bare page that shows the simulated notice, depending only on the app skeleton. The
     builder's Vercel sign-in is a step of this task. It proves that the address opens without a login
     and that a made-up ticket link loads the app.
  2. **After the pages exist:** the real site, to the same address.

## 12. Proof for the video, and testing

**Evidence command.** It reads both nodes directly, without going through the app. For one ticket it
prints the five invoice states, the five payment states, and what is available and locked on each node.
It is run before the lock, while locked, and after collection. It prints no secret.

| What is tested | How |
|---|---|
| Clock rules | Every row of the table in 5.4, plus the instant before and after each boundary |
| Money safety | A crash at every step between decision and confirmation, then a restart: each stub ends exactly once |
| Races | "Collected" in the same instant a stub falls due |
| All-or-nothing lock | A failure at each of the five stubs returns the others |
| Simulated Fiber | The same checks as real Fiber, including its refusals |
| Real Fiber client | Against recorded request shapes, and against the live nodes on request |
| Access | Every action with the wrong key, no key, and the other side's key |
| No leaks | No response contains a release secret or a node address |
| Public site | In a real browser: the whole journey on `/both`; the simulated notice on every route in 10.1; a missing ticket on all four routes in 10.5 |
| README | Its commands, run from a fresh copy of the repo |

**Done means:** a fresh copy of the repo, following only the README, completes the journey in 10.3 on
testnet with two stubs returned and three paid, and the evidence command agrees with the screen.

## 13. Known limitations

These go in the README and on the how-it-works page.

1. **Changing browser loses the customer's buttons.** Only the browser that locked the fee can tap
   "Collected" or "It isn't ready". A customer who locks it in one browser, such as WhatsApp's built-in
   one, and later opens the link in another has neither. They then can't challenge a false "Ready", so
   the shop would be paid after the waiting period.
2. **A customer can falsely tap "It isn't ready".** That returns stubs the shop had earned. The shop
   still holds the clothes but loses that part of the fee.
3. **The public site is simulated.** No Fiber node is behind it, and each visitor's tickets exist only
   in their browser.
4. **We run both nodes in the demo.** In real use a shop would run its own node or have one hosted.
   Several shops on one local run share the same shop node and channel.
5. **Purses are custodial,** and our service and a shop acting together could cheat a customer.
6. **If our service stays down past the end of a lock,** the stub goes back to the customer even if the
   shop had earned it.
7. **The local run serves one computer.** A customer's phone can't open its links without extra setup.
8. **About 25 open tickets per channel,** because the node allows 125 payments in flight.
9. **No ticket can need a lock longer than 13 days.**
10. **Naira amounts are an example rate,** and everything is test CKB.
11. **CKB itself does little here.** Its role is opening and funding the payment channels. Locking,
    returning and paying the stubs all happen on Fiber, off the chain. There is no CKB script.

## 14. Where this differs from the brief

| Brief | This spec | Why |
|---|---|---|
| Stretch goal: a judge plays both roles on the hosted site | Part of the core, with simulated payments | No server is available. It also covers the hosted-interface requirement |
| Rule 7: the clock runs on our server, not in a browser tab | True for the local run. On the public site it runs in the tab and catches up | There is no server behind the public site |
| "The customer taps 'Collected'" | Only the browser that locked the fee can | The shop has the link too |
| Ready-by time passes on the demo | On demo tickets it is 30 seconds after the lock | A slow reader would otherwise miss the start |
| Sample history must be labelled | There is none | Nothing to label, nothing to explain |

Everything in the brief's "Out of scope" list stays out. The README and the submission notes both say
limitation 11 plainly.

## 15. Build order

| # | Subsystem | Contains | Needs |
|---|---|---|---|
| 1 | `fiber-proof` | Node set-up and faucet (done by the builder), then the proof in section 8 | Nothing |
| 2 | `ticket-engine` | App skeleton, rules, clock, recovery, simulated Fiber | Nothing |
| 3 | `live-backend` | Real Fiber client, database, HTTP, evidence command | 1, 2 |
| 4 | `frontend-data` | Types, both `OnTimeApi` versions, hooks, notices | 2, then 3 for the HTTP version |
| 5 | `frontend-ui` | Pages. Planned at Step 1.5, not here | 4 |
| 6 | `delivery` | Thursday's bare-page deploy, browser checks, final deploy, README | Skeleton for the first, then 5 |

- **The proof runs first.** It needs nothing else built. Subsystem 2 doesn't depend on it, but nothing that
  touches a node may start until it passes.
- The bare-page deploy needs only the skeleton and runs on Thursday.
- The journey must be filmable by Thursday 22:00.
- **If time runs short, cut the in-app Fiber details panel first.** The evidence command still gives the
  video its proof.
- The builder has already done the node install, the keys and the faucet. These steps still wait for the
  builder: running the proof on testnet, the testnet rehearsal, the Vercel sign-in and both deploys,
  publishing the repo, and the submission.

## 16. Design decisions

| Question | Answer | Decided by |
|---|---|---|
| Where does the public site run? | Simulated, as static files, with no paid account | Builder, 2026-12-16 |
| One engine in two places, a hosted simulated backend, or a scripted click-through? | One engine in two places | Builder approved |
| Who can tap "Collected"? | The browser that locked the fee | Builder approved |
| When does a demo ticket's clock start? | Ready-by is 30 seconds after the lock | Builder approved |
| Sample shop history? | None | Builder approved |
| False "It isn't ready"? | Stays possible, listed as a limitation | Builder approved |
| Which free host? | Vercel | Builder, 2026-12-16 |
| What does a ticket link do where the ticket doesn't exist? | Explains why and offers `/both` | Builder, 2026-12-16 |
| When is the first deploy? | Thursday, as a bare page | Builder, 2026-12-16 |
| What does it look like? | Decided at Step 1.5 from seesaw.website | Kickoff |
