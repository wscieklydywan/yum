/**
 * Dine-in orders are stored as 'Na miejscu'. Before 2027-02 they were saved as 'Stacjonarnie';
 * rows not yet relabelled and requests from cached old clients are read as the new value.
 */
export const LEGACY_DINE_IN = 'Stacjonarnie'

export function normalizeOrderType<T>(type: T): T | 'Na miejscu' {
  return type === LEGACY_DINE_IN ? 'Na miejscu' : type
}
