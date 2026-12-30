# Design

## The four parts

| Part | Job | Sees |
| --- | --- | --- |
| Browser (`web/`) | Reads files, hides details, seals the request, opens the answer | Everything |
| Relay (`src/relay.mjs`) | Serves the page, passes sealed requests on, drops browser headers | Sealed bytes, their padded size, the time and the sender's address |
| Private node (`src/node.mjs`) | Opens the request, checks the rules, calls the model | The checked text, in memory, for one call |
| Model | Answers | The checked text |

The relay and the node are separate processes. The relay never gets the model key.

## One request

1. The page asks the node for its public key and its policy. The policy names the model and says if a provider can read the data.
2. The browser hides details and swaps in tokens such as `[EMAIL_1]`. The list of real values never leaves the page.
3. The browser makes a new key pair and seals the text: ECDH P-256, HKDF-SHA-256, AES-256-GCM. It pads the text to blocks of 4096 bytes.
4. The seal covers the policy ID. If the model setting changes after you agreed, the node refuses the request.
5. The node checks the time, refuses repeats, checks consent and calls the model.
6. The node seals the answer with a second key. The browser opens it and puts the real values back.

The node makes its key at start and cannot export it. A restart ends every old session.

## The locks

| Lock | What it stops | Where |
| --- | --- | --- |
| Address lock | The node opening a connection to anything except the model | `src/egress.mjs` |
| Node.js permission mode | The node writing files, reading files outside the code folders, or starting programs | `src/start.mjs` |
| No redirects | A model server sending the data on to another address | `src/model.mjs` |
| Page rules (CSP) | The page contacting any address except the relay, or an answer loading an image | `src/relay.mjs` |
| No tools | Text hidden in the data making the model act | `src/model.mjs` |
| Closed network | Any way out for the node or the model, set outside the process | `docker-compose.yml` |

The address lock runs inside the process, so it stops mistakes, not an attacker who controls the process. The closed Docker network is the stronger lock.

## Why these choices

- **No packages.** Node.js and the browser both include WebCrypto. Fewer parts means less code to trust.
- **One endpoint style.** Many local servers and providers accept the OpenAI-style route, so one adapter covers them.
- **Hide in the browser.** The node and the model never get what the browser removed.
