# ISPSC Alumni Connect

A responsive alumni community platform for finding classmates, seeing where graduates are working, and keeping alumni records current.

For member-facing instructions, see the [User Manual](USER_MANUAL.md).

## Branding

The ISPSC seal is served from `public/ispsc-logo.png` and used for the sign-in mark, the
sidebar, the mobile top bar, the session splash, the favicon and the Apple touch icon.
The brand marks are deliberately larger than the generic icon they replaced: the seal's
lettered outer ring turns to mush below about 56px.

## Stack
- **Frontend:** React 18, Vite, Tailwind CSS, Lucide icons
- **Backend:** FastAPI, SQLAlchemy, PostgreSQL / Neon
- **Deployment:** GitHub, Vercel, Neon

## Run locally

```bash
npm install
npm run dev
```

For the API, create `api/.env` from `api/.env.example`, then:

```bash
cd api
python -m venv .venv
source .venv/bin/activate # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Set `VITE_API_URL=http://localhost:8000/api` in `.env.local` for local development.

## Deploy

1. Create a PostgreSQL database in Neon and add its connection string as `DATABASE_URL` in Vercel.
2. Add a long random `JWT_SECRET` environment variable.
3. Import this repository in Vercel. The included `vercel.json` exposes FastAPI under `/api` and builds the React app.
4. For a separate frontend deployment, set `VITE_API_URL` to your published API URL.

The first backend request automatically creates the database tables. For production teams, use Alembic migrations before launch.

## Batch circles

Every alumnus who records the same `batch_year` on their profile is automatically in
the same class circle — no invitation or approval step. The **Batches** page lists
every graduating year in the community and opens any year's roster; your own year is
highlighted. Setting or changing the batch year on the Profile page moves you between
circles immediately.

Endpoints: `GET /api/batches` (years with member counts) and `GET /api/batches/{year}`
(that year's roster). Both honour the `directory_visible` setting — a member who has
chosen "Only me" is hidden from other people's views but still sees their own circle.

## Access control

Registration and sign-in use the FastAPI service. The alumni directory is populated from the database for authenticated users; it is not a static demo list. An administrator account can be created by updating a user's role in the database to `admin`.

## Password reset

| Endpoint | Who | What it does |
| --- | --- | --- |
| `POST /api/auth/password/forgot` | anyone | Emails a single-use link. Identical reply for registered and unregistered addresses. |
| `POST /api/auth/password/reset` | holder of the link | Spends the token, sets the new password. |
| `POST /api/auth/password` | signed-in member | Rotate your own, given the current one. |
| `POST /api/admin/users/{id}/password-reset` | administrator | Issue a one-time link to hand the member directly. Needs no mail service. |

In the browser: a **Forgot your password?** link on the sign-in card, a reset screen
that the emailed link lands on at `/?token=…` (the token is read from the query string on any path), and a **Change password**
form in Settings.

Three things worth knowing:

- **The token is never stored.** `password_resets` holds its SHA-256 only; a raw token
  in that table would be a bearer credential for the account it belongs to. SHA-256
  rather than bcrypt is right here and only here — the token is 32 random bytes, so
  there is no guessing margin for a slow hash to defend.
- **Credential changes cut live sessions, via a counter not a clock.**
  `alumni.credentials_version` is incremented on every change and carried in the JWT as
  a `cv` claim; a token with a stale value is refused. A token minted before this
  shipped carries no claim and is honoured until it expires, so deploying does not sign
  out everyone currently signed in. Changing your own password from Settings hands this
  device a replacement token, so only the *other* sessions end.
- **Links are single-use, expire in an hour, and a newer one supersedes any older
  unused one.** Requests are throttled to five per account per hour, and the reply never
  reveals whether an address is registered.

Until SMTP is configured, the **Administration** page can issue a reset link for any
member, which the alumni office hands over in person or by phone. The administrator never
sees or chooses the password - the member sets it from the link - and the link is built
from the administrator's own browser origin, not from a server-side header.

Configuration lives in `api/.env.example`: `SMTP_USER`/`SMTP_PASSWORD`, `MAIL_FROM`, `WEB_BASE_URL`,
`RESET_TOKEN_TTL_MINUTES`, `RESET_REQUESTS_PER_HOUR`.

## Career analytics

**Analytics** (administrators only) reports what members say they are doing, from an
employment question on the Profile page.

Two denominators are reported separately and never merged. The employment rate is a share
of *respondents* - members who answered the question. Members who have not answered are
reported as unknown and never counted as unemployed: a blank field means "did not say",
and folding blanks into the rate would publish a made-up number as a measurement. The
response rate is shown beside it so the base is always visible.

A member's employment status is deliberately absent from `public()`, so it never appears
on a directory card - "Looking for work" reaching a member's current employer would be a
real harm. It is visible to its owner and counted only in the aggregate.

The page also states plainly whether the data can yet support predictive modelling. Until
roughly 100 members have answered, these are counts, not predictions.

## Fictional demo community

Use the repeatable demo seeder to add 33 fictional alumni profiles (three per
batch from 2015–2025) and accepted connections between them. It skips records
that already exist, never modifies ordinary alumni accounts, and gives each
demo profile a generated password that is not printed.

```bash
python api/demo_seed.py
```

For a portable, non-sensitive download that can accompany localhost testing:

```bash
python api/demo_seed.py --export demo-alumni.json
```

For a separate local SQLite database, set `DATABASE_URL=sqlite:///./alumni_demo.db`
in `api/.env` (or your shell) before running the seeder. See [DEPLOYMENT.md](DEPLOYMENT.md) for the full GitHub, Neon, and Vercel deployment guide.
