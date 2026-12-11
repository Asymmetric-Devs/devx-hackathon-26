import { bundledBlueprint } from "./blueprint.generated.js";

/** Plutus language version the on-chain validators are compiled to. */
export const LANGUAGE_VERSION = "V3" as const;

/**
 * Shape of the CIP-57 blueprint produced by `aiken build`.
 */
export type Blueprint = {
  validators: { title: string; compiledCode: string; [key: string]: unknown }[];
  [key: string]: unknown;
};

/** Compiled validators for CardanoStream from `blueprint/plutus.json`. */
export type CardanoStreamValidators = {
  streamVaultMint: string;
  streamVaultSpend: string;
  payrollGuardPublish: string;
  payrollGuardWithdraw: string;
};

export function findValidator(blueprint: Blueprint, suffix: string): string {
  const validator = blueprint.validators.find(
    (v) => v.title === suffix || v.title.endsWith(`.${suffix}`),
  );
  if (!validator) {
    const known = blueprint.validators.map((v) => v.title).join(", ");
    throw new Error(
      `Validator "${suffix}" not found in blueprint. Available: ${known}`,
    );
  }
  return validator.compiledCode;
}

export function getCardanoStreamValidators(
  blueprint: Blueprint,
): CardanoStreamValidators {
  return {
    streamVaultMint: findValidator(blueprint, "stream_vault.mint"),
    streamVaultSpend: findValidator(blueprint, "stream_vault.spend"),
    payrollGuardPublish: findValidator(blueprint, "payroll_guard.publish"),
    payrollGuardWithdraw: findValidator(blueprint, "payroll_guard.withdraw"),
  };
}

export { bundledBlueprint };

export function hasBundledBlueprint(): boolean {
  return bundledBlueprint !== null;
}

export function getBundledValidators(): CardanoStreamValidators {
  if (bundledBlueprint === null) {
    throw new Error(
      "No blueprint was bundled into this build. Build the on-chain component " +
        "(its `just build` writes ../blueprint/plutus.json), then run the " +
        "off-chain `just build`.",
    );
  }
  return getCardanoStreamValidators(bundledBlueprint);
}
