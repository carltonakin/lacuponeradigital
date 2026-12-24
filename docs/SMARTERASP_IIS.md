# SmarterASP.NET deployment checklist

Lacuponera Digital targets SmarterASP.NET's Windows IIS hosting with provider-managed Microsoft SQL Server. The project is built with Railpack and starts through IIS `httpPlatformHandler`.

## Build settings

Use these project commands in SmarterASP.NET/GitHub Deploy:

- install: `npm ci --include=dev --include=optional`
- build: `npm run build`
- start: `npm start`
- startup file: `server.cjs`

`npm run build` compiles the server and React frontend. Railpack then runs `npm run build:windows-runtime`, which prepares the Windows Node runtime and production dependencies expected by `web.config`.

## Application-pool environment

Copy the names from `.env.production.example` into the SmarterASP.NET application-pool environment and replace every placeholder. Keep credentials in the hosting control panel, never in Git.

Required production values include:

- `PUBLIC_ORIGIN` and `CHECKOUT_ORIGIN` with the final HTTPS URL
- `SQL_SERVER`, `SQL_PORT`, `SQL_DATABASE`, `SQL_USER`, and `SQL_PASSWORD` from SmarterASP.NET
- `SQL_TRUSTED_CONNECTION=false`
- `SQL_CREATE_DATABASE=false`
- `SQL_ENCRYPT=true`
- `DEMO_AUTH_ENABLED=false`
- `MOCK_PAYMENTS_ENABLED=false`

Leave `PORT` under IIS control. `web.config` maps the assigned `HTTP_PLATFORM_PORT` and binds Node to `127.0.0.1`.

## In-app page embedding

Set `APP_EMBED_ORIGINS` to the exact HTTPS origin of the trusted page that contains the frame. Use a comma-separated list if the app has multiple trusted ancestors. For example, `APP_EMBED_ORIGINS=https://app.example.com` permits that origin to embed `/` and `/inventory` on the public marketplace host. A blank or invalid value keeps the standard same-origin policy. After setting the value, recycle the application pool and verify both pages in the app.

The referrer in the access log for a failed request can help identify the app's origin when the app supplies it. Check sign-in separately after the pages load. Browsers can withhold the session and CSRF cookies in cross-site frames.

## Database initialization

Run all migrations against the provider-assigned database before starting the production API:

```powershell
npm.cmd run db:migrate
```

The SmarterASP.NET SQL user normally cannot create databases, so production must keep `SQL_CREATE_DATABASE=false`. To create the first administrator on an empty database, set `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, and `BOOTSTRAP_ADMIN_PASSWORD` temporarily, run `npm run admin:bootstrap`, then remove the password from the environment.

Do not run the development seed against production.

## Activation and verification

1. Deploy the built project.
2. Confirm `runtime/node.exe`, `runtime/server/index.js`, `runtime/node_modules`, `server.cjs`, `dist`, and `web.config` are present.
3. Configure the application-pool environment.
4. Recycle the application pool.
5. Open `https://your-production-domain.example/api/health` and confirm HTTP 200 with `database: "Microsoft SQL Server"` and `mode: "production"`.
6. Check the storefront, sign-in, a read-only seller page, and the worker logs.

If IIS returns 502, inspect `runtime/startup.log*` privately. The most common causes are a missing environment value, an inaccessible SQL host, an untrusted SQL certificate, or a missing packaged Windows dependency.

After deployment, configure backups, SMTP, payment providers, DNS/TLS, tax policy, seller countries, and a separately supervised worker before enabling live transactions.

Useful provider references:

- [SmarterASP.NET Node.js quick start](https://www.smarterasp.net/support/kb/a1970/quick-start-node_js.aspx)
- [SmarterASP.NET custom Node executable](https://www.smarterasp.net/support/kb/a2471/how-to-use-a-custom-node_js-executable.aspx)
- [SmarterASP.NET application-pool environment variables](https://www.smarterasp.net/support/kb/a2437/how-to-set-environment-variable-for-your-account.aspx)
- [Microsoft IIS httpPlatformHandler](https://learn.microsoft.com/en-us/iis/extensions/httpplatformhandler/httpplatformhandler-configuration-reference)
