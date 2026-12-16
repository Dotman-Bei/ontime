/** Amounts are whole naira everywhere except when talking to a node. Example rate: ₦500 = 1 test CKB. */
export const SHANNONS_PER_NAIRA = 200_000n;
export const FEE_STEP_NAIRA = 500;
export const MAX_FEE_NAIRA = 20_000;
export const PURSE_START_NAIRA = 20_000;

const SHANNONS_PER_CKB = 100_000_000n;

export const nairaToShannons = (naira: number): bigint => BigInt(naira) * SHANNONS_PER_NAIRA;

export const formatNaira = (naira: number): string => `₦${naira.toLocaleString('en-NG')}`;

/** "12.5 CKB" from "1250000000". */
export function formatCkb(shannons: string): string {
  const value = BigInt(shannons);
  const whole = value / SHANNONS_PER_CKB;
  const rest = (value % SHANNONS_PER_CKB).toString().padStart(8, '0').replace(/0+$/, '');
  return `${whole.toLocaleString('en-NG')}${rest ? `.${rest}` : ''} CKB`;
}
