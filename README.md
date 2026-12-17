<!-- readme-schema: R1-web-app v1 -->
# OnTime

**Ready on time, or the express fee comes back.** Express-job tickets for tailors and laundries, on Fiber Network.

## Demo

- **Try it in your browser:** https://ontime-tickets.vercel.app/both (simulated payments, nothing to install)
- [Demo video](https://youtu.be/VEgHF3w0-d4), 2 min 34 s (real payments on testnet)

The public site simulates its payments, and every page says so. The video shows the same journey with real Fiber payments on CKB testnet, read back from both nodes.

![OnTime with the shop on the left and the customer on the right: two of five stubs returned, three still locked](media/05-stub-2.png)

*The job is late: two stubs are back with the customer, and three are still locked. Real payments on testnet.*

![The same ticket, finished: two stubs returned to the customer, three paid to the shop](media/07-paid.png)

*The job is collected: the shop is paid the three stubs that are left.*

## What it does

Laundries charge extra for a job that is needed fast. Once the customer has paid that extra, nothing stands behind the promise: if the job is late, the customer has to argue for the money back.

With OnTime, the customer locks the express fee instead of paying it. The fee is split into five stubs. From the ready-by time, one stub goes back to the customer for every late hour, half day or day. When the customer collects the job, the shop is paid the stubs that are left. Nobody files a claim and nobody has to agree. The shop builds an on-time record from how its tickets ended, not from reviews.

The normal price of the job never passes through OnTime.

## Quickstart

You need Node.js 22.22 or newer in the 22 line. This runs the whole journey with simulated payments, with no Fiber node and no settings:

```bash
git clone https://github.com/Dotman-Bei/ontime-tickets.git ontime
cd ontime
npm ci
npm run dev
```

Open http://localhost:5173/both and start the demo ticket. Lock the fee, wait for two stubs to come back (about a minute), then tap "Collected". The last three stubs are paid to the shop.

For real payments on testnet, follow [Run locally](#run-locally).

## Built at Show Me the Use Case: Fiber Network Product Hackathon

- **Event:** [Show Me the Use Case](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371), December 2026. The event has no separate tracks.
- **Team:** one builder, [Dotman-Bei](https://github.com/Dotman-Bei), working with AI coding agents.
- **Built during the event:** everything in this repository. Work started on 16 December 2026.

## How it works

1. The shop writes a ticket: the job, the ready-by time, the express fee and the late interval.
2. The customer opens the ticket's link and locks the fee. That makes **five Fiber hold payments**, one per stub. A hold payment is locked first, then either released to the receiver or returned to the payer.
3. While a stub is locked, neither side can spend it. OnTime holds the secret that releases it.
4. For each late interval, OnTime cancels one hold payment, and that stub returns to the customer.
5. When the customer taps "Collected", OnTime releases the rest to the shop.

So one ticket is five locks and five endings. None of them touches the chain.

### What Fiber does, and what CKB does

| | Job |
|---|---|
| **Fiber** | Everything the customer sees: locking, returning and paying the stubs. A five-part fee that ends stub by stub would be slow and costly as on-chain transactions |
| **CKB** | Opens and funds the payment channel. That is its only role here: CKB itself does little in this product, and there is no CKB script |

### The parts

```
 public site (static files)                 local run
 +---------------------------+   +-----------------------------+
 | pages                     |   | pages                       |
 |   ticket engine           |   |        | /api               |
 |     simulated Fiber       |   | backend                     |
 |     browser storage       |   |   ticket engine             |
 +---------------------------+   |     real Fiber --JSON-RPC-----> customer node, shop node
                                 |     SQLite file             |
                                 +-----------------------------+
```

The ticket engine is the same code in both places. It decides, saves the decision, and only then calls a node. Before each call it reads the stub's state from both nodes, so a crash at any point can't pay a stub twice or return one that was paid. A test stops the engine before and after every single call to check this.

### What is real and what is simulated

| | Local run and video | Public site |
|---|---|---|
| Payments | Real Fiber payments on CKB testnet | Simulated. No Fiber node behind them |
| Ticket rules and clock | The same code | The same code |
| Tickets are kept | In a database file on your computer | In your own browser. Nobody else can open your links |

Two things are the same in both: naira amounts use an example rate (₦500 = 1 test CKB), and the demo ticket's clock uses 25-second intervals so that you don't wait hours. The screen says so.

### Who you have to trust

- Neither side can spend a locked stub, and the shop can't claim one without our secret.
- A shop that refuses to give back a late stub gains nothing: the money still returns when the lock ends.
- Our service and a shop acting together could cheat a customer.
- Before a lock and after a return, the customer's money sits on our node, so the purse is custodial.
- In the demo we run both nodes. The separation is designed but not yet real.

## Tech stack

| Part | Uses |
|---|---|
| Payments | Fiber Network Node (`fnn`) v0.10.1 on CKB testnet, over its JSON-RPC, with our own small client |
| Language | TypeScript on Node.js 22, which runs it directly |
| Backend | Hono, and Node's built-in SQLite |
| Pages | React, Vite, React Router, TanStack Query |
| Tests | Vitest, Node's test runner, Playwright |

Our own client is there because the official JavaScript client needs the release secret when an invoice is created, and a hold payment must not give it away.

## Run locally

### Checks

```bash
npm ci
npm test               # rules, clock, crash recovery, both Fiber versions, HTTP, data layer
npm run test:scripts   # the testnet scripts, run against fake nodes (about a minute)
```

`npm run test:site` runs the browser checks. They need Chromium once: `npx playwright install chromium`.

### Real payments on testnet

You need two Fiber nodes on one computer: one holds customers' purses, the other plays the shop. These steps are for Windows PowerShell. On Linux or macOS, set the nodes up with the [Fiber docs](https://www.fiber.world/docs) on the same ports, then continue from step 5.

**1. Install the customer node.** Accept the offer to download `ckb-cli`, create a new account, and answer "n" when asked to start the node.

```powershell
$env:INSTALL_REF = "v0.10.1"
$env:FNN_VERSION = "0.10.1"
$env:NETWORK = "testnet"
$env:INSTALL_DIR = "C:\fiber\node1"
irm https://raw.githubusercontent.com/nervosnetwork/fiber/v0.10.1/tools/install/install.ps1 | iex
```

**2. Copy it to make the shop node,** with its own account. Put the new account's `lock_arg` in the fourth line.

```powershell
mkdir C:\fiber\node2\ckb
cd C:\fiber\node1
copy fnn.exe, config.yml, start-node.ps1, .fiber-network C:\fiber\node2
.\ckb-cli.exe account new
.\ckb-cli.exe account export --lock-arg <lock_arg> --extended-privkey-path C:\fiber\node2\ckb\exported-key
(Get-Content C:\fiber\node2\ckb\exported-key -TotalCount 1) -replace '^0x' | Set-Content C:\fiber\node2\ckb\key -Encoding ASCII
Remove-Item C:\fiber\node2\ckb\exported-key
```

**3. Give the shop node its own ports.** In `C:\fiber\node2\config.yml`, set the peer address under `fiber:` and the RPC address under `rpc:`:

```yaml
fiber:
  listening_addr: "/ip4/127.0.0.1/tcp/8238"
rpc:
  listening_addr: "127.0.0.1:8237"
```

**4. Start both nodes,** each in its own window, and choose a password when asked. OnTime never sees the password, and never starts or stops a node.

```powershell
C:\fiber\node1\start-node.ps1
C:\fiber\node2\start-node.ps1
```

**5. Fund both accounts** with at least 562 test CKB each, from https://faucet.nervos.org/. `ckb-cli account list` shows the addresses. Then check both nodes. This moves nothing:

```bash
npm run check:nodes
```

**6. Run OnTime:**

```bash
cp .env.example .env
npm run live
```

Open http://127.0.0.1:8787/both. The first sign-up opens a 500 CKB channel, which is an on-chain step and takes a few minutes. It happens once.

**7. See it from the nodes' side.** In a second terminal, this reads both nodes directly, without going through the app. It shows each stub's invoice and payment, and what each node can spend and has locked:

```bash
npm run evidence -- --watch
```

Two more commands move test CKB: `npm run proof:fiber` locks five payments, cancels two and releases three, with no app involved. `npm run rehearse` runs a whole ticket over HTTP.

### Settings

All but the last are in `.env.example`. None is a secret.

| Name | Example | Meaning |
|---|---|---|
| `FIBER_DRIVER` | `live` | `live` for real payments, `simulated` for none. The backend won't start without it |
| `CUSTOMER_NODE_URL` | `http://127.0.0.1:8227` | The customer node's RPC address |
| `SHOP_NODE_URL` | `http://127.0.0.1:8237` | The shop node's RPC address |
| `SHOP_NODE_PEER` | `/ip4/127.0.0.1/tcp/8238` | Where the customer node connects to the shop node |
| `ONTIME_HOST`, `ONTIME_PORT` | `127.0.0.1`, `8787` | Where the backend listens |
| `ONTIME_DB` | `./data/ontime.sqlite` | The database file. It holds release secrets, so keep it private |
| `VITE_ONTIME_BACKEND` | `/api` | Optional, read when the pages are built. Empty means simulated, in the browser |

## Roadmap

### Known limitations

1. **Changing browser loses the customer's buttons.** Only the browser that locked the fee can tap "Collected" or "It isn't ready". A customer who locks it in WhatsApp's built-in browser and opens the link in another can't challenge a false "Ready", so the shop would be paid after the waiting period.
2. **A customer can falsely tap "It isn't ready"** and get back stubs the shop had earned. The shop still holds the clothes but loses that part of the fee.
3. **The public site is simulated.** No Fiber node is behind it, and each visitor's tickets exist only in their browser.
4. **We run both nodes in the demo.** In real use a shop would run its own node or have one hosted. Several shops on one local run share one shop node and one channel.
5. **Purses are custodial,** and our service and a shop acting together could cheat a customer.
6. **If our service stays down past the end of a lock,** the stub goes back to the customer even if the shop had earned it.
7. **The local run serves one computer.** A customer's phone can't open its links without extra setup.
8. **About 25 tickets can be open at once per channel,** because a node allows 125 payments in flight.
9. **No ticket can need a lock longer than 13 days.**
10. **Naira amounts are an example rate,** and everything is test CKB.
11. **CKB itself does little here.** Its role is opening and funding the payment channels. Locking, returning and paying the stubs all happen on Fiber, off the chain.

### Next

- Shops run their own node, or have one hosted, so that releasing and receiving are truly separate.
- The customer's buttons follow the person, not the browser.
- Stablecoins, so that the fee doesn't move with the price of CKB.
- Other trades that work to a date: repairers, printers, event vendors.

## License

[MIT](LICENSE)
