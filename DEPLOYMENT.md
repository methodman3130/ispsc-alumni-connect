# Deployment guide

This project deploys as one Vercel application: the Vite site is served from `dist`, and the FastAPI service is available at `/api`. The browser calls the same origin, so no database credential is ever exposed to users.

## 1. Publish the repository to GitHub

Create a **private** GitHub repository named `ispsc-alumni-connect` under `methodman3130`. Do not ask GitHub to create a README or `.gitignore`.

From the project directory, run:

```powershell
git add -A
git commit -m "Prepare ISPSC Alumni Connect for deployment"
git branch -M main
git remote add origin https://github.com/methodman3130/ispsc-alumni-connect.git
git push -u origin main
```

GitHub Actions will run the checked-in verification workflow for every pull request and push to `main`.

## 2. Provision Neon

In the Neon organization, create a project named `ispsc-alumni-connect` in the nearest available region. Use the default production branch, then create a child branch named `preview`.

For each branch, copy the **pooled** connection string from **Connect**. Change the scheme from `postgresql://` to `postgresql+psycopg://`, preserving `?sslmode=require`.

Use the production URL only for Vercel Production. Use the preview-branch URL only for Vercel Preview deployments.

## 3. Configure Vercel

In the `vitruvius-john-barayugas-projects` Vercel team, import `methodman3130/ispsc-alumni-connect`. Keep the detected Vite settings:

- Build command: `npm run build`
- Output directory: `dist`

Create these variables. Mark database URLs and secrets as **Secret** values.

| Variable | Production | Preview |
| --- | --- | --- |
| `DATABASE_URL` | Neon production pooled URL | Neon `preview` branch pooled URL |
| `JWT_SECRET` | unique 32+ character random value | a different random value |
| `FRONTEND_ORIGIN` | production Vercel URL | optional |
| `ENVIRONMENT` | `production` | `preview` |
| `VITE_API_URL` | `/api` | `/api` |
| `SMTP_USER` | sending Gmail address | same |
| `SMTP_PASSWORD` | Gmail App Password, **Secret** | same or blank |
| `MAIL_FROM` | e.g. `ISPSC Alumni Connect <no-reply@yourdomain>` | same |
| `WEB_BASE_URL` | production Vercel URL, no trailing slash | preview URL |

### Password reset email

`WEB_BASE_URL` is what reset links are built from. It is read from configuration and
never from the request's `Host` header — an attacker who can set that header could
otherwise point the link at their own site and harvest the token when the member
clicked it. Set it, or links will point at `localhost`.

Links are sent in the form `https://your-site/?token=…`, which the app reads on any
path. Note that `/reset-password` is **not** served: this project's `vercel.json` routes
unknown paths to the Vite service, which serves static files with no SPA fallback, so
that path returns Vercel's own 404. Nothing emailed depends on it. If you later want the
tidier URL, it needs a real `reset-password.html` build entry rather than a rewrite.

Mail goes out over plain SMTP, so there is no third-party service to sign up for. With
Gmail: turn on 2-step verification, create an App Password (myaccount.google.com/apppasswords),
then set `SMTP_USER` to the Gmail address and `SMTP_PASSWORD` to the 16-character app password
(mark it **Secret**). Gmail can email any recipient, within its daily sending limit.

With no `SMTP_USER`/`SMTP_PASSWORD` set, local development writes the reset link to the server
log instead of sending it. That fallback is refused in production, because silently
not sending a password reset is worse than failing loudly: the endpoint answers 503
and tells the member to contact the alumni office.

Generate each `JWT_SECRET` locally and paste it directly into Vercel; never commit or share it:

```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```

Deploy a preview first. Confirm the following endpoint responds with `{"status":"ok"}`:

```text
https://YOUR-PREVIEW-URL/api/health
```

Test registration, sign-in, and the directory before merging to `main`. A push to `main` creates the production deployment.

## 4. Optional sample data

Only for a non-public test database, create `api/.env` from `api/.env.example`, insert that branch's database URL, then run:

```powershell
.\.venv\Scripts\python.exe api\seed.py
```

The seed accounts use known temporary passwords. Do not seed a public production database unless you immediately replace or remove those accounts.

## Launch checklist

- GitHub repository is private and Actions passes.
- Vercel Preview and Production have separate Neon URLs.
- `JWT_SECRET` values are unique and never committed.
- `/api/health`, registration, sign-in, and directory search work in Preview.
- Sample users are removed or their passwords are changed before public launch.
- Add email verification, password reset, privacy notice, and managed schema migrations before opening public registration.
