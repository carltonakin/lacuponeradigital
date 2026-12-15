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

## Website design and listing galleries

Sign in as a host admin and open **Admin → Website design**. Set the default storefront language and branding, then edit templates by page, section, and element. Navigation menus and categories are edited in the same workspace. Save a draft, open a desktop or mobile preview, and select **Publish website** to let visitors see the changes. A visitor’s saved language choice takes priority over the published default.

Sellers can manage the photo and video gallery under **Seller workspace → Products → Add product or Edit**. Uploaded images and video posters use JPEG, PNG, or WebP input. Video uses MP4 or WebM. The default limits are 18 assets per listing, 6 MB per image, and 24 MB per video. Set `LISTING_MEDIA_MAX_COUNT`, `LISTING_IMAGE_MAX_MB`, or `LISTING_VIDEO_MAX_MB` to change them. The respective maximums are 40 assets, 12 MB, and 64 MB.

Migration `010_website_and_listing_media.sql` is additive. Back up SQL Server and the site’s `.local` storage, run `npm.cmd run db:migrate`, and deploy the rebuilt app. Preserve `.local/gallery-media` across IIS releases. The site process needs read and write access to that directory.

To undo a content change, edit and publish the draft again. To reverse a category reassignment, use the pre-release backup to identify the original assignments. For an application rollback, redeploy the previous bundle and keep the additive schema and uploaded files. Restore legacy cover URLs from the backup where the previous bundle needs them. Back up the current database before any data restore.

Never publish `.env`, `.local`, `runtime` logs, test results, or payment/database credentials.
