# SkinVeda VPS deployment

## Requirements

- Node.js 22 LTS and npm
- PM2 installed globally (`npm install -g pm2`)
- MongoDB Atlas access from the VPS
- HTTPS configured at the VPS reverse proxy

The application and API run together on port `3026`. The reverse proxy should
forward the original `Host` and `X-Forwarded-Proto` headers to
`http://127.0.0.1:3026`. Do not expose the Node port publicly when Nginx or
another HTTPS proxy is available: staff session cookies are Secure-only.

## Install and start

From the project root:

```sh
cp .env.example .env
nano .env
npm install
npm run build
pm2 start ecosystem.config.cjs
pm2 save
```

Set `MONGODB_URI` and `JWT_SECRET`. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` when
initializing a database without an administrator. Set both receptionist
credentials if the receptionist account needs to be initialized. Leave
`OPENAI_API_KEY` blank if supplier invoice extraction is not needed.

The ecosystem file reads the root `.env`, forwards the credential values to the
API process, and fixes the service port to `3026`. Keep `.env` private and out
of source control. After changing `.env`, restart with:

```sh
pm2 startOrRestart ecosystem.config.cjs --update-env
```

## Operations

```sh
pm2 status
pm2 logs skinveda-clinic
curl -fsS http://127.0.0.1:3026/api/healthz
```

Run `npm run build` again after code updates, then restart the PM2 process.
