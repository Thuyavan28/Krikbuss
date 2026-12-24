# Backend deployment

Follow the [backend-first deployment guide](../DEPLOYMENT_GUIDE.md). The persistent service starts with `npm --prefix backend start` from the repository root. It listens on the host's port and serves the real-time match, native WebSocket hub and HTTP routes.

The optional [Vercel function](api/index.mjs) only handles HTTP. Use `backend` as the project root and keep shared files available. Run `npm run test:deployment -- --backend-only` in this folder after a build. Add `--artifact` after a local Vercel production build to check the packaged function.
