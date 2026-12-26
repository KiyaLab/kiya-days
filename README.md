<p align="center"><img src="public/icon-192.png" alt="" width="72"></p>
<h1 align="center">Kiya Days</h1>
<p align="center">A self-hosted calendar for anniversaries, lunar birthdays and deadlines across time zones.</p>
<p align="center"><a href="https://days.kiyalab.com/">Try it online</a> &nbsp; / &nbsp; <a href="https://days.kiyalab.com/#film">Watch the 80-second film</a> &nbsp; / &nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp; / &nbsp; <a href="LICENSE">MIT license</a></p>

![A family reunion six days away, a winter hike and a workshop in Kiya Days](docs/overview.png)

Share a reunion date with family while keeping your reminders and photos private. For a submission deadline, enter the organizer's local time and set alerts a week, a day and an hour before it closes. Kiya Days shows the upcoming reminders before you save.

## Run it locally

Install Node.js 24 with npm. The app serves its own interface and stores data in SQLite. You can start with no mail provider or Kiya Lab account.

```sh
git clone https://github.com/KiyaLab/kiya-days.git
cd kiya-days
npm ci
npm run user -- add Alex
npm start
```

Save the access key printed by the fourth command in your password manager. Open [http://127.0.0.1:4829](http://127.0.0.1:4829), select **Sign in** and paste the key. Enter a name and date, save, then reload to see your first countdown. Use the exact address above because the server checks the host and origin.

The [hosted version](https://days.kiyalab.com/) uses Kiya Lab Account. This edition keeps profiles and dates on your own server. Each installation has its own keys and data.

## What you can do

| Task | How it works |
| --- | --- |
| Remember a birthday | Choose a Gregorian or Chinese lunar date, repeat it yearly and preview upcoming reminders. |
| Track a deadline | Pick a time zone and set up to 20 alerts. The schedule accounts for daylight saving changes. |
| Plan together | Invite another profile to edit one date. Each person chooses their own reminders and keeps a private journal with photos. |
| Browse dates | Switch between the list, month, year and timeline. Search names, group dates, pin favorites or count days since an event. |
| Keep a date in sight | Export a poster, subscribe in a calendar app or use the compact view on a new tab or phone. |
| Check email delivery | Preview the schedule, inspect delivery history and pause reminders from an email. |

## Profiles and sharing

Run these commands from the project directory. You can create another profile while the server runs.

| Command | Effect |
| --- | --- |
| `npm run user -- add Sam` | Create Sam's profile and show the private key once. |
| `npm run user -- list` | Show names and account status. |
| `npm run user -- rotate Sam` | Issue a replacement key, reactivate the profile and invalidate old sessions. |
| `npm run user -- disable Sam` | Block sign-in and pause delivery for Sam while preserving saved dates. |

A session lasts up to seven days and ends when the server restarts. If you lose a key, rotate it. The server stores a digest of the key, so it cannot display the original again.

To collaborate, open a saved date and choose **Share → Create invitation**. Send the link to someone with a profile on the same installation. They sign in and select **Join date**. The link works once within 24 hours. Creating a new invitation replaces the previous one. The owner can remove a member under **Share**.

Members can edit the title, date, recurrence, time zone and linked projects. Check any project links before sharing. Email addresses, reminder settings, groups, designs and memories stay private to each profile.

## Optional email reminders

Copy [`.env.example`](.env.example) to `.env`. Fill in the five `SMTP_` settings from your outgoing mail provider. SMTP stands for Simple Mail Transfer Protocol. Use the provider's app password and an authorized sender address. Port 465 starts an encrypted connection immediately. Port 587 requires an upgrade to encryption with STARTTLS.

Restart the server, select your profile name and open **Manage emails**. Enter your address and confirm the six-digit code within ten minutes. Turn on **Email reminders** for a date, choose the verified address and save. Keep the server running for delivery. The browser can be closed.

## Calendars and widgets

**Calendars & widgets** can create a read-only iCalendar subscription for all dates or a widget link for one date. Anyone holding a link can read the included titles and dates. Keep the links private and revoke unused links in the same panel.

The [compact view](http://127.0.0.1:4829/widget) works in a browser. To use it as a new tab in Chrome or Edge, open Extensions, enable developer mode and load [`tools/newtab`](tools/newtab) as an unpacked extension. If you change the origin, update both `newtab.js` and `newtab.html`. For iPhone, import [Days.js](public/Days.js) into Scriptable and use the single-date widget link as its parameter. The phone needs a reachable HTTPS address.

## Hosting and backups

Run one server process with persistent storage for `data/`. It listens on `127.0.0.1` and defaults to port 4829. For remote access, use a reverse proxy on the same machine with HTTPS, set `DAYS_ORIGIN` to the exact external origin such as `https://days.example.org` and omit the trailing slash. Preserve the external Host header, set X-Forwarded-For to the client address and forward requests to the loopback port. Proxy the application only. Keep the project directory, `.env`, databases and backups out of public file servers. Avoid recording private `/read/` links in proxy logs.

Stop the app before copying the entire `data/` directory. Back up and restore `users.sqlite` and `days.sqlite` together so dates keep their owners. Protect the backup like the live data. It includes personal dates, addresses, memories and delivery history.

## Development

Run `npm test` to check scheduling, email rendering, migrations, profiles, sharing and feed permissions. Tests use simulated mail delivery. See [Contributing](CONTRIBUTING.md) for the source layout and lunar calendar generation.

Kiya Days is available under the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for the font, calendar data and dependencies.
