# Deployment

Three Vercel projects, all built by one dependency-free script.

| What | Project | Address | Built from |
| --- | --- | --- | --- |
| Public website | `curlew` | https://curlew-gray.vercel.app | `site/`, `shared/` |
| App and hosted link | `curlew-ask` | https://curlew-ask.vercel.app | `app/public/`, `app/hosted/`, `app/src/`, `shared/` |
| Owner dashboard | `curlew-studio` | https://curlew-studio.vercel.app | `studio/`, `shared/` |

```sh
node scripts/check.mjs
node scripts/build.mjs
vercel deploy --prod                                   # website, from the repository root
vercel link --cwd dist/app --project curlew-ask        # once
vercel deploy --prod --cwd dist/app
vercel link --cwd dist/studio --project curlew-studio  # once
vercel deploy --prod --cwd dist/studio
```

`vercel link` writes a `.env.local` with tokens into the folder it links. `dist/` is ignored by Git; delete the file if you do not need it.

## The hosted link

One function in `curlew-ask` lets your own glasses and phone pair with the app ([architecture](architecture.md#delivery-paths)). It is off until both secrets exist. Connect a **new private Blob store** to `curlew-ask`, then:

```sh
node studio/set-password.mjs app                  # writes ~/.config/curlew/app-password.txt and app-env.json
vercel env add CURLEW_OWNER_HASH production       # paste from app-env.json
vercel env add CURLEW_SESSION_SECRET production
```

| Variable | Purpose |
| --- | --- |
| `CURLEW_OWNER_HASH` | scrypt hash of the owner password |
| `CURLEW_SESSION_SECRET` | 32 characters or more; signs cookies, device ids and pairing codes |
| `BLOB_READ_WRITE_TOKEN` | added by Vercel when the store is connected |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | optional, billed by the provider. Without them replies are simulated |
| `CURLEW_MINUTE_LIMIT`, `CURLEW_DAILY_LIMIT`, `CURLEW_MONTHLY_LIMIT` | questions per device per minute (6) and day (40), and in total per month (600) |

Preview deployments get the secrets only if you add them to the preview environment too.

**Storage allowance.** Each question is one or two writes. A listening phone reads at most about four times a minute. Vercel counts these against the account's monthly Blob allowance, which the dashboard shares, and exceeding it can suspend access. Keep the limits low. To turn the link off, remove `CURLEW_OWNER_HASH` and redeploy.

## Dashboard settings

| Variable | Purpose |
| --- | --- |
| `CURLEW_OWNER_HASH` | scrypt hash of the owner password |
| `CURLEW_SESSION_SECRET` | signs session cookies, 32 characters or more |
| `BLOB_READ_WRITE_TOKEN` | added by Vercel when the private Blob store is connected |
| `CURLEW_SITE_ORIGINS` | optional: sites allowed to read the public feed |

## Owner password

`node studio/set-password.mjs` (no argument, for the dashboard) makes a random password and writes two private files outside the repository, in `~/.config/curlew/`: `dashboard-password.txt` (the password) and `dashboard-env.json` (the two values above). Nothing is printed.

A lost password cannot be recovered, only replaced: run the script again, replace both variables in the `curlew-studio` project, and redeploy. The new session secret signs every browser out.

## Rolling back

In the Vercel dashboard, open the project's Deployments and promote an earlier one. Dashboard data lives in Blob storage and is not affected.

## Limits to watch

Vercel's Hobby plan is for non-commercial use. Its Blob allowance is limited, and every dashboard save uses it; check current quotas in Vercel before heavy use.
