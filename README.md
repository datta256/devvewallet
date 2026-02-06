# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react/README.md) uses [Babel](https://babeljs.io/) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## Ethereum RPC configuration

If ETH transfers fail with 401/403 due to a restricted RPC, set a working RPC endpoint via environment variables. Create a `.env.local` file in the project root containing one of:

```
VITE_ETHEREUM_RPC_URL=https://cloudflare-eth.com
# or
VITE_RPC_URL=https://ethereum.publicnode.com
```

In development, the app also proxies `/ethrpc` to a public endpoint via Vite. You can change the proxy target in `vite.config.js` under the `/ethrpc` section.
