export type ParsedPayrollRow = {
  lineNumber: number;
  label: string;
  beneficiaryAddress: string;
  amountAda: number;
  amountLovelace: bigint;
  durationDays: number;
  cliffDays: number;
  cancellable: boolean;
  error?: string;
};

export const SAMPLE_BATCH_CSV = `label,beneficiary_address,amount_ada,duration_days,cliff_days,cancellable
Senior Aiken Engineer,addr_test1qz8k5m9p2r4t6v8w0y2z4a6c8e0g2i4k6m8p0r2t4v6w8y0z2a4c6e8g0i,3200,30,0,true
Product Designer,addr_test1qp4t7w2e9r1y3u5i7o9p1a3s5d7f9g1h3j5k7l9z1x3c5v7b9n1m3q5w7e,2400,30,7,true
Protocol Advisor Grant,addr_test1qr9m3k8n2b4v6c8x0z2l4k6j8h0g2f4d6s8a0p2o4i6u8y0t2r4e6w8q0a,1500,60,15,false`;

export function parsePayrollCsv(csvText: string): ParsedPayrollRow[] {
  const rawLines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (rawLines.length === 0) return [];

  const firstLower = rawLines[0]!.toLowerCase();
  const hasHeader =
    firstLower.includes("beneficiary") || firstLower.includes("amount");
  const dataLines = hasHeader ? rawLines.slice(1) : rawLines;

  return dataLines.map((line, index) => {
    const lineNumber = hasHeader ? index + 2 : index + 1;
    const cols = line.split(",").map((c) => c.trim());
    if (cols.length < 4) {
      return {
        lineNumber,
        label: cols[0] || `Row ${lineNumber}`,
        beneficiaryAddress: cols[1] || "",
        amountAda: 0,
        amountLovelace: 0n,
        durationDays: 0,
        cliffDays: 0,
        cancellable: true,
        error: "Expected: label,beneficiary_address,amount_ada,duration_days[,cliff_days,cancellable]",
      };
    }

    const label = cols[0] || `Payroll #${lineNumber}`;
    const beneficiaryAddress = cols[1] || "";
    const amountAda = Number(cols[2]);
    const durationDays = Number(cols[3]);
    const cliffDays = cols[4] !== undefined && cols[4] !== "" ? Number(cols[4]) : 0;
    const cancelRaw = (cols[5] ?? "true").toLowerCase();
    const cancellable = cancelRaw !== "false" && cancelRaw !== "0" && cancelRaw !== "no";

    let error: string | undefined;
    if (!beneficiaryAddress.startsWith("addr")) {
      error = "Beneficiary must be a valid Bech32 Cardano address (addr_test1... or addr1...)";
    } else if (!Number.isFinite(amountAda) || amountAda < 2) {
      error = "Amount must be at least 2 ADA";
    } else if (!Number.isFinite(durationDays) || durationDays <= 0) {
      error = "Duration must be greater than 0 days";
    } else if (!Number.isFinite(cliffDays) || cliffDays < 0 || cliffDays > durationDays) {
      error = "Cliff must be between 0 and duration_days";
    }

    const amountLovelace =
      Number.isFinite(amountAda) && amountAda > 0
        ? BigInt(Math.round(amountAda * 1_000_000))
        : 0n;

    return {
      lineNumber,
      label,
      beneficiaryAddress,
      amountAda: Number.isFinite(amountAda) ? amountAda : 0,
      amountLovelace,
      durationDays: Number.isFinite(durationDays) ? durationDays : 0,
      cliffDays: Number.isFinite(cliffDays) ? cliffDays : 0,
      cancellable,
      error,
    };
  });
}
