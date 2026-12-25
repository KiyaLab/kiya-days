# Contributing to Kiya Days

Use Node.js 24. Run `npm ci` in the repository root, then `npm test`. The tests use isolated databases and simulated mail. You can run the app with `npm start` and create a local profile with `npm run user -- add Alex`.

## Source map

| Files | Responsibility |
| --- | --- |
| `server.mjs` and `app.mjs` | Start the server, serve the interface, validate requests and manage sessions. |
| `identity.mjs` and `scripts/user.mjs` | Store profiles and manage access keys. |
| `store.mjs`, `extras.mjs` and `feeds.mjs` | Save dates, schedule delivery, share dates and generate calendar or widget feeds. |
| `public/schedule.mjs` | Calculate occurrences, time zone conversions and reminders in both the browser and the server. |
| `public/app.mjs`, `public/features.mjs` and `public/widget.mjs` | Render the English and Chinese interfaces. |
| `mail.mjs` and `email/` | Prepare verification messages and render plain text and HTML reminders. |

## Calendar data

The generated lunar table is checked in. To regenerate it after a calendar change, run `npm ci --prefix tools` and `node tools/lunar.mjs` from the root. Review the changes to `public/lunar.mjs` and `public/Lunar-LICENSE.txt` before committing.

## Before submitting

Add a regression test for a bug fix. For schedule changes, check both the next reminder shown in the browser and the actual send time. For shared dates, use separate profiles and check which fields each person can read and change.

Run `npm test`. Describe the behavior you changed and how you tested it. Use fictional examples in screenshots and reports. Keep databases, credentials, invitation links and private subscriptions out of commits and issues.
