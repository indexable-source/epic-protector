# Privacy limits

Read this before you use real data.

## What this version does

- Keeps requests in memory only. It has no database and writes no request logs.
- Seals data between the browser and the node.
- Connects the node to one model address.
- Blocks outside providers until you allow them, then asks for consent.

## What it does not do

| Limit | What it means |
| --- | --- |
| An outside provider reads the text | It can log or keep it under its own terms. Check those terms first |
| There is no hardware proof | The code fingerprint is reported by the node itself. A changed node could lie |
| The operator is trusted | The person who runs the relay also serves the page, and could change it |
| The relay sees the sender's address | It does not log it or pass it on. True separation needs a relay run by someone else |
| A model server has its own rules | A local server may log text or forward it. The app catches model names that end in `cloud`, and nothing else |
| Hiding uses rules | It misses names, places and unusual formats. Read the preview, and add words to hide |
| Context can identify you | A job, a city and a hobby can point to one person even with no name |
| Memory is not wiped | JavaScript cannot promise that freed memory is cleared at once |

## How Apple's Private Cloud Compute compares

| Goal | Private Cloud Compute | This version |
| --- | --- | --- |
| Data used for one request only | Yes | Yes, by design of the code |
| Limits enforced by hardware | Yes | No, software only |
| Operator has no way in | Yes | No |
| Attacker cannot target one user | Yes, with a third-party relay | Partly. The relay is ours |
| Public can check the running code | Yes | Partly. The source is open, but the running copy is not proven |

Source: [Apple Security Research, Private Cloud Compute](https://security.apple.com/blog/private-cloud-compute/).
