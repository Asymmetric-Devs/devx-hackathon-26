// Library entry point. Re-exports the framework-agnostic core so the package
// can be imported from a backend or a frontend:
//
//   import { deriveVault, buildAgentPay } from "devx-hackathon-26-off-chain";
//
// Node-only helpers (reading the environment, persisting the deployment,
// building a wallet from a mnemonic) live behind the
// "devx-hackathon-26-off-chain/node" subpath so they never reach a browser
// bundle.
export * from "./blueprint.js";
export * from "./vault.js";
export * from "./reasons.js";
export * from "./demo-plan.js";
