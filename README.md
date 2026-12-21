# Bond Beyond

A private web app that warns students when their workload is heading towards burnout. It reads tasks, calendar events and marks, gives a score out of 100 with the reasons, and projects that score three weeks ahead.

## What each person can do

- **Student:** track tasks, events and grades; see the score, its causes and the outlook; get next steps, AI advice and a study assistant; reply to their proctor.
- **Proctor:** see only their own students, ranked by risk; read the reasons; send messages and track replies.
- **Admin:** manage accounts, assign proctors, run the shared calendar (including import from a PDF), see trends and export a CSV.

## How the score works

| Signal | Raises the score when | Points |
| --- | --- | --- |
| Deadline collision | too much work is due within one week | 30 |
| Workload spike | this week is far heavier than the last three | up to 25 |
| Missed recovery | there are seven heavy days in a row | 25 |
| Effort and grades diverging | workload rises while marks fall for three months or more | 20 |
| Grades | a subject averages below 60%, or marks are falling | up to 40 |

Strong grades lower the score. The total is capped at 100. Below 30 is low, 30 to 59 is medium, 60 and above is high. From 40, single tasks over 8 hours are paused. From 60, so are new exams, projects and any task over 5 hours. The rules are in `backend/services/engine.js` and their limits in `backend/config/constants.js`.

This is a planning aid with fixed rules. It is not a medical tool and has not been clinically validated.

## Try it

Needs Node 22.13 or newer.

```
npm install
npm run demo
```

This opens the app at http://localhost:5000 with sample data in a temporary database. The sign-in details are printed in the terminal.

## Run it with your own data

1. Copy `.env.example` to `.env` and fill it in. You need your own MongoDB address, a random `JWT_SECRET` and an `INVITE_CODE`.
2. Run `npm start` and open http://localhost:5000.
3. The first account you create becomes the owner. Everyone who signs up later is a student; staff accounts are added from the Users page.

Locked out? Run `npm run reset-password -- you@example.com`.

## Sample data

`npm run sample-data` adds one proctor, three students at low, medium and high risk, and the VIT Winter Semester 2026-27 calendar to the database in `.env`. Every person and mark is invented. Sign-in details are written to `sample-logins.txt`, which Git ignores. Run it again to restore the samples, or `npm run sample-data -- --remove` to delete only them.

## Deploy to Render

1. Push this folder to a **private** GitHub repository.
2. In Render, choose New, then Blueprint, and pick the repository. `render.yaml` sets up the service.
3. Enter `MONGODB_URI`, `INVITE_CODE` and `GROQ_API_KEY` when asked.
4. Open the new address straight away and create the owner account.

On a free plan the server sleeps when idle. The nightly analysis then runs at the next start instead.

## Security

- Passwords are hashed. Sessions use an HTTP-only cookie and end everywhere when a password changes.
- Sign-up needs the invite code, and sign-in attempts are rate limited.
- The AI key stays on the server. AI requests include tasks, dates and marks, but never the student's name, email or roll number.
- Uploads are limited in size, checked and previewed before anything is saved.

## Tests

`npm test` runs the suite against a temporary database.

## Licence

Apache 2.0. See `LICENSE` and `NOTICE`.
