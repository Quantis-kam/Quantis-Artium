export interface StoredGuestPreferences {
  name?: string;
  phone?: string;
  email?: string;
  deliveryAddress?: string;
  deliveryLandmarks?: string;
  tableByEstablishment?: Record<string, string>;
}

const GUEST_PREFS_STORAGE_KEY = 'quantis_guest_prefs_v1';

export function readStoredGuestPreferences(): StoredGuestPreferences {
  if (typeof window === 'undefined') {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(GUEST_PREFS_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) {
      return {};
    }
    return parsed as StoredGuestPreferences;
  } catch {
    return {};
  }
}

export function saveStoredGuestPreferences(
  patch: Partial<StoredGuestPreferences> & {
    establishmentId?: string;
    tableLabelForEstablishment?: string | null;
  }
): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const prev = readStoredGuestPreferences();
    const nextTables = { ...(prev.tableByEstablishment ?? {}) };
    if (
      patch.establishmentId &&
      patch.tableLabelForEstablishment &&
      patch.tableLabelForEstablishment.trim().length > 0
    ) {
      nextTables[patch.establishmentId] =
        patch.tableLabelForEstablishment.trim().slice(0, 40);
    }

    const next: StoredGuestPreferences = {
      name: patch.name?.trim() || prev.name,
      phone: patch.phone?.trim() || prev.phone,
      email: patch.email?.trim() || prev.email,
      deliveryAddress: patch.deliveryAddress?.trim() || prev.deliveryAddress,
      deliveryLandmarks:
        patch.deliveryLandmarks !== undefined
          ? patch.deliveryLandmarks.trim()
          : prev.deliveryLandmarks,
      tableByEstablishment: nextTables,
    };

    window.localStorage.setItem(GUEST_PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignorer si le stockage local du navigateur est indisponible
  }
}

