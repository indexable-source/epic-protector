# Epic Protector

**See what a stranger can learn about you, and fix it before they do.**

Small posts add up. A pet's name, a first car and a gym time can open an account or show when you are out. Epic Protector joins your posts from many platforms, shows what they reveal together, and shows how each fix lowers the risk.

![Posts on the left, clues in the middle and risks on the right, joined by arrows, with a score of 62 at the top](docs/images/board.png)

> [!IMPORTANT]
> **This is a hackathon prototype.** It shows the idea and what it can do. It is not a finished product and is not ready for real private data. All people in the demo are made up.

[Run it](#run-it-in-one-minute) · [How it works](#how-it-works) · [The score](#the-risk-score) · [Where it goes next](#where-it-goes-next) · [Status](#what-works-today)

## Run it in one minute

You need [Node.js](https://nodejs.org) 22.13 or newer. There is nothing else to install.

```bash
git clone https://github.com/indexable-source/epic-protector.git
cd epic-protector
npm start
```

Open **http://127.0.0.1:8787**, then:

1. **Pick a made-up person** on the left.
2. **Check what is sent.** Contact details and secrets are already hidden.
3. **Tick the consent box and send.** The board draws itself.
4. **Press Fix** on a clue. Its arrows break and the score drops.

Want only a quick look? Open `index.html` in a browser. It is a scripted tour with no model and no server.

<details>
<summary><b>About the shared demo key</b></summary>

`demo.env` holds a Mistral key so the app works at once. The key is public on purpose and expires in early January 2027.

- Send made-up data only. The provider can read it.
- The app allows 5 runs a minute and 50 a day with this key. That does not stop someone who copies the key.
- When the key stops working, add your own model, or create an empty `.env` file. With an empty file, simple rules answer and the page says so.

</details>

## How it works

The design is inspired by Apple's [Private Cloud Compute](https://security.apple.com/blog/private-cloud-compute/) (PCC): seal the data, open it in one closed place, use it once, keep nothing.

```mermaid
flowchart LR
  A["Your browser<br/>hides details and seals the text"]
  B["Relay<br/>cannot open it"]
  subgraph N["Isolated node: memory only, no logs, one way out"]
    C["Opens the request"]
    D["Seals the answer,<br/>forgets the rest"]
  end
  E["One model<br/>that you chose"]
  A -->|sealed| B
  B -->|sealed| C
  C -->|checked text| E
  E -->|clues| D
  D -->|sealed answer| A
```

1. **Your browser** swaps details for tokens such as `[EMAIL_1]`, shows you the exact text, and encrypts it.
2. **The relay** passes on bytes it cannot read. It drops browser details and keeps no logs.
3. **The private node** opens the text in memory, can connect only to the model you set, and stores nothing.
4. **The model** returns clues as JSON. Your browser checks every quote against your posts and drops invented ones.

### How close is this to PCC?

| Goal | Apple PCC | Epic Protector today |
| --- | --- | --- |
| Use data for one request, then forget it | Yes | Yes, by design of the code |
| Limits enforced by hardware | Yes | No, by software only |
| The operator cannot look inside | Yes | No |
| A request cannot be aimed at one user | Yes | Partly. The relay is ours |
| The public can check the running code | Yes | Partly. The source is open, but nothing proves what is running |

This project is not PCC and is not connected to Apple. Read the full [privacy limits](docs/PRIVACY.md).

## The risk score

The model finds the clues. Fixed code does the sum, so anyone can check it.

| Part | What raises it |
| --- | --- |
| **How sensitive** | The type of clue, from 2 (a hobby) to 10 (a password) |
| **Repeated** | The same clue in more posts |
| **Many platforms** | The same clue in more places |
| **Joined up** | Clues that combine into a real risk |

A leaked password or ID number sets a minimum score. The weights are our own judgement. See [the formula](docs/SCORE.md).

## Bring your own data

![Four connected platforms shown as cards, with a panel to add files or paste posts](docs/images/sources.png)

| Way in | Platforms |
| --- | --- |
| Drop an export | X, Instagram, Facebook, Reddit, LinkedIn, Strava, TikTok |
| `npm run connect` | Your own GitHub, Mastodon or Bluesky account |
| Paste | Anything |
| [Open JSON format](docs/IMPORT.md) | Any other tool |

The app is for your own data only. It has no search by name and no scraping.

## Use any model

Copy `.env.example` to `.env`, set the values and restart. Any server with an OpenAI-style `/chat/completions` route should work.

| Where the model runs | Settings | Who can read the text |
| --- | --- | --- |
| Your machine | `LLM_URL` and `LLM_MODEL` | You, and the model server you run |
| An outside API | Also `LLM_API_KEY` and `ALLOW_REMOTE=yes` | **The provider, which may keep it** |

> [!CAUTION]
> Encryption protects the trip to the private node. It does not hide the text from an outside model provider. For real privacy, use a local model today, or hardware like Apple's in a future version.

## Where it goes next

**None of this section is built yet.** It is the vision that the prototype points to.

### One safe place for all your accounts

Connect your accounts once. Write a post once. The isolated node checks it before anyone sees it, hides what gives you away, and posts it only where and when you allow.

```mermaid
flowchart LR
  W["You write a post<br/>or add a photo"] --> C
  subgraph P["Isolated node, planned"]
    C["Check it against<br/>all your past posts"] --> H["Hide faces, plates,<br/>house numbers and<br/>photo location data"]
    H --> S["Show the score<br/>before and after"]
  end
  S --> Y{"You approve?"}
  Y -->|edit| W
  Y -->|yes| Q["Posting service<br/>your rules, times and limits"]
  Q --> X["X"]
  Q --> I["Instagram"]
  Q --> L["LinkedIn"]
  Q --> M["Others"]
```

The posting service stays separate from the node that reads your history. It gets only the final post that you approved.

### Anonymous safe drop

Newsrooms such as [the Guardian](https://www.theguardian.com/securedrop) use SecureDrop so that people can send files safely. We want the same feeling for asking an AI: drop a file with no account, get your answer, leave no trace.

```mermaid
flowchart LR
  U["Anonymous person<br/>no account"] -->|sealed drop| R["Separate relay<br/>hides the address"]
  R -->|sealed drop| T
  subgraph T["Sealed hardware, planned"]
    K["Open in memory"] --> G["Private model<br/>no internet"]
    G --> Z["Seal the result<br/>and wipe"]
  end
  Z -->|only you can open it| U
```

Before any data is sent, your device would check a hardware proof of the exact code that is running.

Read [the full vision](docs/VISION.md) and [the roadmap](docs/ROADMAP.md).

## What works today

| Part | State |
| --- | --- |
| Sealed path, hiding, consent and run limits | Works, with automated tests |
| Board, arrows, score and fixes | Works, tested with made-up replies |
| Results from a real language model | Connection checked. Quality not measured |
| Platform exports | X, Instagram, Reddit and Strava tested with small made-up files. Others not tested |
| GitHub, Mastodon and Bluesky connectors | Tested with fake servers only |
| Closed Docker network | Written, not yet run |
| Outside security review | Not done |

## Find your way around

| Path | What it is |
| --- | --- |
| [`index.html`](index.html) | The scripted tour |
| [`presentation/`](presentation) | The pitch deck |
| [`web/`](web) | The page: import, hide, seal, score and board |
| [`src/`](src) | The relay, the private node, the model call and the locks |
| [`connectors/`](connectors) | Readers for your own accounts |
| [`test/`](test) | Tests, including attempts to leak data. Run `npm test` |
| [`docs/`](docs) | [Idea](docs/IDEA.md), [vision](docs/VISION.md), [design](docs/DESIGN.md), [score](docs/SCORE.md), [import](docs/IMPORT.md), [privacy limits](docs/PRIVACY.md), [roadmap](docs/ROADMAP.md) |

Built for hackathon problem P21, "What a stranger can learn about you".
