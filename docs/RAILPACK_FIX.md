# Railpack and IIS troubleshooting

The deployment flow has two operating systems: Railpack builds on Linux, while SmarterASP.NET runs the extracted application on Windows IIS. Native packages therefore must be prepared for the Windows runtime during the build.

The checked-in `railpack.json`, `web.config`, and `scripts/prepare-windows-runtime.mjs` implement that handoff. Keep `package-lock.json` committed and use the supported commands from `SMARTERASP_IIS.md`.

When a deployment fails:

1. Confirm Node 24 and the lockfile are detected.
2. Confirm `npm ci --include=dev --include=optional` succeeds.
3. Confirm `npm run build` creates `server-build` and `dist`.
4. Confirm the Railpack build step creates `runtime/node.exe` and Windows production dependencies.
5. Confirm IIS starts `server.cjs` through `web.config`.
6. Check `runtime/startup.log*` without publishing credentials or connection strings.

Do not switch the hosted database to trusted Windows authentication. SmarterASP.NET uses the assigned SQL login from the application-pool environment.
