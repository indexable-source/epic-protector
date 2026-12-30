<div align="center">

# Epic Protector

### The privacy check that should not become the next leak.

[Run it](#run-it-in-one-minute) · [How it works](#how-it-works) · [The score](#the-risk-score) · [The vision](#where-it-goes-next) · [What works today](#what-works-today)

</div>

> *"Biscuit's first beach day!"*<br/>
> *"Anyone else from Marlow High, class of 2014?"*<br/>
> *"My first car was a 2009 Pico hatchback. Still miss it."*

Three happy posts, on three different apps. Together they answer **three common security questions**.

No one hacked anything. The danger was never in one post. It was in the **sum**, and no platform shows you the sum.

![Posts on the left, clues in the middle and risks on the right, joined by arrows, with a score of 62 at the top](docs/images/board.png)

**Epic Protector shows you the sum.** It joins your posts from many platforms, draws what a stranger could work out, and shows how far each fix brings the risk down.

> [!IMPORTANT]
> **This is a hackathon prototype.** It shows the idea and what it can do. It is not a finished product and is not ready for real private data. All people in the demo are made up.

## The catch we want to solve

AI is very good at finding these links. But to use it, you must hand your whole life to a company. **You would leak everything to find out what you leaked.**

So we are working toward a different deal:

| | The usual way | What we are aiming for |
| --- | --- | --- |
| **Your data** | Uploaded and stored | Sealed, used once, forgotten |
| **Who can read it** | The company, and whoever breaks in | Only you |
| **Why you believe it** | A privacy policy | A proof your own device can check |
| **When you find out** | After the damage | Before you press post |

The prototype takes the first steps. Three ideas guide the rest:

1. **See the sum.** Check all your accounts together, because a stranger will.
2. **Leave no copy.** The AI should come to your data in a closed room, and keep nothing.
3. **Fix it first.** The best time to catch a leak is before you post it.

```mermaid
flowchart LR
  A["TODAY<br/>See what your old<br/>posts add up to"] --> B["NEXT<br/>Check and clean each<br/>post before it goes out"]
  B --> C["THEN<br/>Privacy proven by<br/>hardware, not promised"]
  C --> D["GOAL<br/>Anyone can ask an AI<br/>anything, safely"]
```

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
- The app allows 5 runs a minute, 50 a day and 20,000 characters a run, with 3 seconds between runs. Repeated tries cause a 10-minute pause. A restart clears the counts, and none of this stops someone who copies the key.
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

Today the tool looks back at what you already shared. We want it to stand beside you when you share the next thing.

**None of this section is built yet.** It is what the prototype points to.

### One safe place for all your accounts

*A second pair of eyes before every post.*

Connect your accounts once. Write a post once. The isolated node checks it before anyone sees it, hides what gives you away, and posts it only where and when you allow.

```mermaid
flowchart LR
  W["You write a post<br/>or add a photo"] --> C
  subgraph P["Isolated node, planned"]
    C["Check it against<br/>all your past posts"] --> H["Hide what is not needed,<br/>swap what is needed<br/>for a safe label"]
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

### Keep the message, lose the leak

*A black box protects you, but it can also ruin the post.*

Sometimes the risky detail is the point of the post. Then the tool would not cut it out. It would swap it for a label that fits the context, so the post still makes sense.

| You want to share | Just hidden | Swapped for a safe label |
| --- | --- | --- |
| "6am gym, then coffee at Blue Fern" | "███ gym, then coffee at ███" | "Morning gym, then coffee at **my usual café**" |
| "Two weeks in Port Calder, 3 to 17 August!" | "Two weeks in ███, ███!" | "**Loved our break by the sea**", held until you are home |
| Photo of your new front door, number 22 | A black box on the door | The same door, with the number replaced by **"our new home"** |
| Photo of a boarding pass | A blurred card | The same card, with the name and code replaced by **"Traveller"** and **"Seaside trip"**, held until you are home |
| Team photo with a visitor badge | A blurred badge | The same badge, reading **"Visitor"** |

You would see the original and the safe version side by side, and choose. Swapped parts of a photo would be marked as edited, so nobody is misled.

The labels can improve over time. When you change one, the tool could remember your choice on your own device and suggest a better one next time.

### Anonymous safe drop

*For the person who cannot risk being known.*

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
| Results from a real language model | Worked on all six made-up people with Mistral Small. It can still mislabel or misread a clue. Quality not measured |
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

---

**You should not have to disappear to be safe.** You should be able to see what you give away, and choose.

Built for hackathon problem P21, "What a stranger can learn about you".
