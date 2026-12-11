import type { VaultDeployment } from "@agentvault/off-chain";
import demo from "../../deployments/preprod-demo.json";

/** The Preprod demo vault, bundled at build time from deployments/preprod-demo.json. */
export const demoDeployment = demo as unknown as VaultDeployment;
export const DEMO_SUPPLIER = demoDeployment.policy.allowedRecipients[0];
