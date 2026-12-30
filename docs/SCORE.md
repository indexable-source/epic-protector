# The risk score

The score runs from 0 to 100. The model finds clues. Fixed code in `web/score.js` does the sum, so the same clues always give the same score.

## The formula

For each clue:

```
sensitivity = type weight (2 to 10) x exactness (1, 0.7 or 0.4) x confidence (0 to 1)
repeated    = sensitivity x 0.25 x log2(number of posts)
platforms   = (sensitivity + repeated) x 0.2 x (extra platforms, up to 4)
```

For each risk that joins clues:

```
joined = 3 x (clues in the risk - 1, up to 3) x (1 + 0.25 x extra platforms, up to 4)
```

Then `score = 100 x (1 - e^(-sum / 35))`. Each new clue adds to the score, and it never passes 100.

One serious leak is enough to matter, so some types set a minimum: 65 for a password or ID number, 45 for a home address, 40 for health. Exactness and confidence lower the minimum.

## Levels

| Score | Level |
| --- | --- |
| 65 or more | High |
| 30 to 64 | Moderate |
| Under 30 | Low |

## Limits

- The weights are our own judgement. Nobody has tested them against real harm.
- The model can miss clues, so a low score does not prove you are safe.
- Two runs can find different clues, and then the score changes.
- **Fix** shows what the score would be. It does not edit your accounts.
