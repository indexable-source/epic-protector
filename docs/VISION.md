# The vision

Today you check a post after the damage is done, and you ask an AI by giving a company your data. We want both to change.

**Nothing on this page is built yet**, except where it says so.

## 1. One safe place for your accounts

Connect many accounts in one place. The prototype already joins data from several platforms in one check. The next step keeps the accounts connected, with your permission, so new posts are checked too.

- You sign in to each platform. Nobody can add an account they do not own.
- You can disconnect at any time, and its data is deleted.

## 2. Check before you post

Write once, then send to any platform. Each draft is checked against what you already made public, because a harmless post can be the last missing piece.

| Before posting | What happens |
| --- | --- |
| Text | Names, places, times and secrets are marked, with a safer wording |
| Photos | Faces, number plates, house numbers and screens are covered |
| Photo data | Location, time and device details are removed |
| Score | You see the score with and without the post |

You see every edit and can undo it.

### Swap, do not only hide

Some details carry the message. Hiding them breaks the post, so the tool offers a label that fits the context instead.

1. **Decide.** Is this detail needed for the post to make sense? If not, hide it.
2. **Swap.** If it is needed, replace it with something true but less exact. "Blue Fern" becomes "my usual café".
3. **Match the photo.** In an image, the label sits where the detail was, in the same shape and style: a sign, a badge, a screen or a ticket.
4. **Check again.** The new version gets its own score, because a label can still give something away.
5. **Learn.** Your changes teach the tool which labels you like. Those choices stay on your device.

Rules we would keep:

- A label may be less exact, but never false. The tool does not invent a place or a person.
- Edited parts of a photo are marked as edited.
- You approve each swap.

## 3. Controlled automatic posting

Some people post on a schedule. The tool can do that inside rules that you set.

- Nothing is posted without your approval, or a rule you wrote.
- Rules cover the platform, the time, the number of posts and the topics to block.
- A holiday post can wait until you are home.
- One button stops everything.

Posting needs a way out to the internet, and private analysis must not have one. So they are two services:

| Service | Sees | Can reach |
| --- | --- | --- |
| Private node | Your history and drafts | The model only |
| Posting service | The final post you approved, and your platform sign-ins | The platforms only |

## 4. Anonymous safe drop

A person with something sensitive should be able to use an AI without an account and without a trace. SecureDrop does this for sending files to newsrooms. We want it for asking questions.

1. Drop a file. No account, no email.
2. A relay run by someone else hides your address from us.
3. A model with no internet access reads the file in memory.
4. The result is sealed so that only your device can open it.
5. The file, the result and the keys are wiped.

This could help people who report wrongdoing, people leaving an unsafe home, patients, and journalists.

An anonymous service can also be misused. It needs size limits, run limits and clear rules, and these must work without identifying anyone.

## 5. Privacy that can be proven

The prototype asks you to trust the code. The goal is to need less trust, as in Apple's Private Cloud Compute.

- Run the node and the model on confidential computing hardware.
- Publish the fingerprint of every released version.
- Let your device check the hardware proof before it sends anything.
- Leave out remote login, so that not even we can look inside.
- Pay outside experts to try to break it.

Hardware lowers the risk. It does not remove it. Such hardware has had flaws before, and no system can hide what your own words give away.

## The order

1. Measure how well the check works on made-up data.
2. Photo checks, safe labels and drafts, with no posting.
3. Connected accounts, and posting with approval.
4. Confidential hardware with proof.
5. Anonymous safe drop, only after step 4 and an outside review.
