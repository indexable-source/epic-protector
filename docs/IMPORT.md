# Import data

All sources join into one check, so a clue on one platform can link to a clue on another.

## Exports

Drop the ZIP or its files on the page. It knows the common file names of X, Instagram, Facebook, Reddit, LinkedIn, Strava and TikTok. It reads other text, CSV, JSON and HTML files as notes.

It skips files that are mostly about other people: contacts, connections, followers and messages.

## Connectors

Set the values in your shell, then run the command. It saves `imports/<platform>.json`, which Git ignores. Drop that file on the page, then delete it.

| Command | Values |
| --- | --- |
| `npm run connect -- github` | `GITHUB_TOKEN` |
| `npm run connect -- mastodon` | `MASTODON_URL`, `MASTODON_TOKEN` |
| `npm run connect -- bluesky` | `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD` |

A connector reads only the account that you sign in to. It cannot look up another person.

## Open format

Any tool can write this JSON:

```json
{ "sources": [
  { "platform": "MyApp", "account": "@me", "posts": [
    { "text": "Morning run", "date": "2026-01-05T06:05:00Z" }
  ] }
] }
```

`account` and `date` are optional. The page sends the platform, the weekday, the time and the text. It does not send the account name or the full date.
