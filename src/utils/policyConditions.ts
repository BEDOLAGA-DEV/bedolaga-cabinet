// The backend accepts only these condition keys and answers 400 for others
// (validate_policy_conditions). A stored policy may still carry an old one.
export const SUPPORTED_POLICY_CONDITIONS = ['time_range', 'ip_whitelist', 'weekdays'] as const;

export function unsupportedConditionKeys(
  raw: Record<string, unknown> | null | undefined,
): string[] {
  if (!raw) return [];
  return Object.keys(raw).filter(
    (key) => !(SUPPORTED_POLICY_CONDITIONS as readonly string[]).includes(key),
  );
}
