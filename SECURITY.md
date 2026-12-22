# Security policy

## Reporting a vulnerability

Do not open a public issue. Use GitHub's private reporting (Security tab, then "Report a vulnerability"); if that option is not shown, contact a repository admin privately instead. Include what you found, how to reproduce it, and the affected version or commit. We aim to answer within 7 days.

## How sessions work

- Login sets an `httpOnly`, `SameSite=Strict` cookie (`sb_session`, `Secure` over HTTPS). Script cannot read it.
- Cookie-authenticated writes must send the header `x-requested-with: sb-app` (CSRF defence).
- Tokens are HS256, 8 hours, revoked on password change or admin reset. `JWT_SECRET` must be at least 32 characters.
- Login is rate limited per IP and per account.

## Operators

Set strong values for `JWT_SECRET`, `POSTGRES_PASSWORD` and `REDIS_PASSWORD` (`openssl rand -hex 32`), serve the site over HTTPS (set `SITE_ADDRESS` to a domain), and keep `FRONTEND_URL` exact. See `docker/README.md`.
