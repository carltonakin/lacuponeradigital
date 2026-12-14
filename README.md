# Lacuponera Digital

Lacuponera Digital is a multi-vendor marketplace built with Node.js 24, TypeScript, Express, React, Vite, and Microsoft SQL Server. It includes a storefront, seller workspaces, host administration, multi-vendor checkout, shipping, returns, payments, and settlement workflows.

## Local setup

This copy is configured for the local `SQLEXPRESS` instance with Windows authentication:

- server: `localhost\SQLEXPRESS`
- database: `LacuponeraDigitalDev`
- frontend: `http://localhost:5173`
- API: `http://127.0.0.1:3000`

Prerequisites are Node.js 24 LTS, Microsoft SQL Server/SQL Express, and Microsoft ODBC Driver 17 or 18 for SQL Server.

```powershell
npm.cmd ci --include=optional
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

The checked-in `.env.example` is the safe template. The active local `.env` is ignored by Git. Demo sign-in and the local payment simulator are enabled only in development and only on loopback.

Run the background worker in a second terminal:

```powershell
npm.cmd run worker
```

## Validation

```powershell
npm.cmd run test
npm.cmd run lint
npm.cmd run build
```

`npm.cmd run test:integration` creates and retains an isolated `LacuponeraDigitalTest_<timestamp>` SQL Server database for inspection.

## SmarterASP.NET production

Production is configured for SmarterASP.NET's Windows IIS runtime and provider-managed Microsoft SQL Server:

- `server.cjs` is the startup file.
- `web.config` launches the packaged Node runtime through IIS `httpPlatformHandler`.
- `railpack.json` builds the Windows deployment bundle.
- `.env.production.example` lists the application-pool environment variables.
- production uses a SQL login, encrypted transport, and `SQL_CREATE_DATABASE=false`.

Before deployment, replace every placeholder in `.env.production.example`, set those values privately in SmarterASP.NET, run the database migrations against the assigned database, and keep `DEMO_AUTH_ENABLED` and `MOCK_PAYMENTS_ENABLED` disabled.

See [docs/SMARTERASP_IIS.md](docs/SMARTERASP_IIS.md) for the deployment checklist and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for operations, backups, DNS, and TLS.

Never publish `.env`, `.local`, `runtime` logs, test results, or payment/database credentials.
