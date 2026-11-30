'use client';

import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Compass,
  MapPin,
  Minus,
  PencilLine,
  Plus,
  QrCode,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserCheck,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type {
  CurrencyCode,
  DeliveryStatus,
  EstablishmentType,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  ServiceMode,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import {
  readStoredGuestPreferences,
  saveStoredGuestPreferences,
} from '@/lib/guest-prefs';
import { formatMoney } from '@/lib/money';
import { getPublicBookingPath, getPublicTourPath } from '@/lib/qr';
import type { GuestSessionIdentity } from '../reservations/PublicBookingView';
import type {
  SerializedMenuCategory,
  SerializedMenuItem,
} from './MenuManager';

interface PublicEstablishmentInfo {
  id: string;
  slug: string;
  name: string;
  type: EstablishmentType;
  city: string;
  country: string;
  description: string | null;
  tagline: string | null;
}

interface CartEntry {
  itemId: string;
  quantity: number;
}

export interface SerializedPublicOrderItem {
  id: string;
  orderId: string;
  menuItemId: string | null;
  itemName: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
  notes: string | null;
}

export interface SerializedPublicPaymentRef {
  id: string;
  provider: PaymentProvider;
  status: PaymentStatus;
  amountMinor: number;
  currency: CurrencyCode;
  providerReference: string | null;
  checkoutUrl: string | null;
}

export interface SerializedPublicDeliveryZone {
  id: string;
  establishmentId: string;
  name: string;
  description: string | null;
  feeMinor: number;
  minOrderMinor: number;
  currency: CurrencyCode;
  estimatedMinutes: number;
}

export interface SerializedPublicDeliveryRef {
  id: string;
  zoneId: string;
  zoneName: string;
  status: DeliveryStatus;
  deliveryAddress: string;
  deliveryLandmarks: string | null;
  feeMinor: number;
  estimatedMinutes: number;
  deliveryOtpCode: string;
  driverName: string | null;
  deliveredAt: string | null;
}

export interface SerializedPublicOrderReceipt {
  id: string;
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  orderNumber: string;
  serviceMode: ServiceMode;
  tableLabel: string | null;
  notes: string | null;
  status: OrderStatus;
  deliveryFeeMinor?: number;
  totalMinor: number;
  currency: CurrencyCode;
  confirmedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  createdAt: string;
  items: SerializedPublicOrderItem[];
  trackingToken: string;
  payment?: SerializedPublicPaymentRef | null;
  delivery?: SerializedPublicDeliveryRef | null;
}

interface StoredTrackingRef {
  id: string;
  trackingToken: string;
}

interface PublicMenuViewProps {
  establishment: PublicEstablishmentInfo;
  typeLabel: string;
  publishedTourQrSlug: string | null;
  initialTableLabel?: string | null;
  linkedReservationCode?: string | null;
  guestProfile?: GuestSessionIdentity | null;
  identityLabels?: Dictionary['guestIdentity'];
  categories: SerializedMenuCategory[];
  items: SerializedMenuItem[];
  deliveryZones?: SerializedPublicDeliveryZone[];
  labels: Dictionary['publicMenu'];
}

function getOrderStatusBadgeClasses(status: OrderStatus): string {
  switch (status) {
    case 'confirmed':
      return 'bg-[#e6f4ef] text-[#176b54]';
    case 'preparing':
      return 'bg-[#f5ebd8] text-[#8b6429]';
    case 'ready':
      return 'bg-[#176b54] text-white';
    case 'served':
      return 'bg-[#ece6db] text-[#5a6270]';
    case 'cancelled':
      return 'bg-red-100 text-red-700';
    case 'pending_payment':
      return 'bg-[#f5ebd8] text-[#8b6429]';
  }
}

export function PublicMenuView({
  establishment,
  typeLabel,
  publishedTourQrSlug,
  initialTableLabel = null,
  linkedReservationCode = null,
  guestProfile = null,
  identityLabels,
  categories,
  items,
  deliveryZones = [],
  labels,
}: PublicMenuViewProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [showQrShare, setShowQrShare] = useState(false);

  // Formulaire de commande (pré-rempli depuis la session client + réservation active)
  const [serviceMode, setServiceMode] = useState<ServiceMode>(
    initialTableLabel ? 'dine_in' : 'dine_in'
  );
  const [tableLabel, setTableLabel] = useState(initialTableLabel ?? '');
  const [editingTable, setEditingTable] = useState<boolean>(
    !Boolean(initialTableLabel && initialTableLabel.trim().length > 0)
  );
  const [deliveryZoneId, setDeliveryZoneId] = useState<string>(
    () => deliveryZones[0]?.id ?? ''
  );
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLandmarks, setDeliveryLandmarks] = useState('');
  const [customerName, setCustomerName] = useState(
    guestProfile?.fullName ?? ''
  );
  const [customerPhone, setCustomerPhone] = useState(
    guestProfile?.phone ?? ''
  );
  const [editingIdentity, setEditingIdentity] = useState<boolean>(
    !Boolean(
      guestProfile?.isAuthenticated &&
        guestProfile.fullName.trim().length >= 2 &&
        guestProfile.phone &&
        guestProfile.phone.trim().length >= 6
    )
  );
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentProvider, setPaymentProvider] =
    useState<PaymentProvider>('wave');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Suivi commande active
  const [trackedOrder, setTrackedOrder] =
    useState<SerializedPublicOrderReceipt | null>(null);
  const [refreshingTrack, setRefreshingTrack] = useState(false);

  const hydratedRef = useRef(false);
  const cartStorageKey = `quantis_cart_${establishment.id}`;
  const trackingStorageKey = `quantis_tracked_order_${establishment.id}`;

  const fetchTrackedOrder = useCallback(
    async (orderId: string, token: string): Promise<void> => {
      setRefreshingTrack(true);
      try {
        const res = await fetch(
          `/api/public/establishments/${encodeURIComponent(
            establishment.slug
          )}/orders/${encodeURIComponent(orderId)}?token=${encodeURIComponent(
            token
          )}`,
          { cache: 'no-store' }
        );
        if (!res.ok) {
          if (res.status === 404) {
            window.localStorage.removeItem(trackingStorageKey);
            setTrackedOrder(null);
          }
          return;
        }
        const data = (await res.json()) as {
          order?: SerializedPublicOrderReceipt;
        };
        if (data.order) {
          setTrackedOrder(data.order);
        }
      } catch {
        // Réessayer au prochain cycle
      } finally {
        setRefreshingTrack(false);
      }
    },
    [establishment.slug, trackingStorageKey]
  );

  // Hydratation panier + suivi commande depuis localStorage
  useEffect(() => {
    try {
      const rawCart = window.localStorage.getItem(cartStorageKey);
      if (rawCart) {
        const parsed = JSON.parse(rawCart) as unknown;
        if (Array.isArray(parsed)) {
          const validIds = new Set(
            items.filter((i) => i.isAvailable).map((i) => i.id)
          );
          const restored = parsed.filter(
            (entry): entry is CartEntry =>
              typeof entry === 'object' &&
              entry !== null &&
              'itemId' in entry &&
              'quantity' in entry &&
              typeof entry.itemId === 'string' &&
              typeof entry.quantity === 'number' &&
              entry.quantity > 0 &&
              validIds.has(entry.itemId)
          );
          setCart(restored);
        }
      }

      const rawTracking = window.localStorage.getItem(trackingStorageKey);
      if (rawTracking) {
        const ref = JSON.parse(rawTracking) as Partial<StoredTrackingRef>;
        if (
          typeof ref.id === 'string' &&
          typeof ref.trackingToken === 'string'
        ) {
          void fetchTrackedOrder(ref.id, ref.trackingToken);
        }
      }

      const prefs = readStoredGuestPreferences();
      if (!guestProfile?.fullName && prefs.name) {
        setCustomerName((prev) => prev || prefs.name || '');
      }
      if (!guestProfile?.phone && prefs.phone) {
        setCustomerPhone((prev) => {
          const next = prev || prefs.phone || '';
          if (guestProfile?.isAuthenticated && next.trim().length >= 6) {
            setEditingIdentity(false);
          }
          return next;
        });
      }
      if (!initialTableLabel) {
        const savedTable = prefs.tableByEstablishment?.[establishment.id];
        if (savedTable) {
          setTableLabel((prev) => prev || savedTable);
          setEditingTable(false);
        }
      }
      if (prefs.deliveryAddress) {
        setDeliveryAddress((prev) => prev || prefs.deliveryAddress || '');
      }
      if (prefs.deliveryLandmarks) {
        setDeliveryLandmarks((prev) => prev || prefs.deliveryLandmarks || '');
      }
    } catch {
      // Ignorer erreur stockage navigateur
    } finally {
      hydratedRef.current = true;
    }
  }, [
    cartStorageKey,
    establishment.id,
    fetchTrackedOrder,
    guestProfile,
    initialTableLabel,
    items,
    trackingStorageKey,
  ]);

  useEffect(() => {
    if (!hydratedRef.current) {
      return;
    }
    try {
      window.localStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch {
      // Ignorer erreur stockage navigateur
    }
  }, [cart, cartStorageKey]);

  // Rafraîchissement automatique du suivi tant que la commande est active
  useEffect(() => {
    if (
      !trackedOrder ||
      trackedOrder.status === 'served' ||
      trackedOrder.status === 'cancelled'
    ) {
      return;
    }

    const timer = setInterval(() => {
      void fetchTrackedOrder(trackedOrder.id, trackedOrder.trackingToken);
    }, 5000);

    return () => clearInterval(timer);
  }, [fetchTrackedOrder, trackedOrder]);

  const itemById = useMemo(() => {
    const map = new Map<string, SerializedMenuItem>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const quantityByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of cart) {
      map.set(entry.itemId, entry.quantity);
    }
    return map;
  }, [cart]);

  const featuredItems = useMemo(
    () => items.filter((item) => item.isFeatured && item.isAvailable),
    [items]
  );

  const visibleCategories = useMemo(() => {
    if (selectedCategoryId === 'all') {
      return categories;
    }
    return categories.filter((c) => c.id === selectedCategoryId);
  }, [categories, selectedCategoryId]);

  const cartLines = useMemo(() => {
    return cart
      .map((entry) => {
        const item = itemById.get(entry.itemId);
        if (!item) {
          return null;
        }
        return {
          item,
          quantity: entry.quantity,
          lineTotalMinor: item.priceMinor * entry.quantity,
        };
      })
      .filter((line): line is NonNullable<typeof line> => line !== null);
  }, [cart, itemById]);

  const totalItemsCount = useMemo(
    () => cartLines.reduce((acc, line) => acc + line.quantity, 0),
    [cartLines]
  );

  const subtotalsByCurrency = useMemo(() => {
    const totals = new Map<CurrencyCode, number>();
    for (const line of cartLines) {
      totals.set(
        line.item.currency,
        (totals.get(line.item.currency) ?? 0) + line.lineTotalMinor
      );
    }
    return Array.from(totals.entries());
  }, [cartLines]);

  const hasMixedCurrency = subtotalsByCurrency.length > 1;

  const selectedDeliveryZone = useMemo(
    () => deliveryZones.find((z) => z.id === deliveryZoneId) ?? null,
    [deliveryZones, deliveryZoneId]
  );

  const singleSubtotalEntry =
    subtotalsByCurrency.length === 1 ? subtotalsByCurrency[0] : null;
  const minOrderMetForZone =
    serviceMode !== 'delivery' ||
    !selectedDeliveryZone ||
    !singleSubtotalEntry ||
    (singleSubtotalEntry[0] === selectedDeliveryZone.currency &&
      singleSubtotalEntry[1] >= selectedDeliveryZone.minOrderMinor);

  function addItem(itemId: string) {
    setCheckoutError(null);
    setCart((prev) => {
      const existing = prev.find((e) => e.itemId === itemId);
      if (existing) {
        return prev.map((e) =>
          e.itemId === itemId
            ? { ...e, quantity: Math.min(50, e.quantity + 1) }
            : e
        );
      }
      return [...prev, { itemId, quantity: 1 }];
    });
  }

  function decrementItem(itemId: string) {
    setCheckoutError(null);
    setCart((prev) =>
      prev
        .map((e) =>
          e.itemId === itemId ? { ...e, quantity: e.quantity - 1 } : e
        )
        .filter((e) => e.quantity > 0)
    );
  }

  function removeItem(itemId: string) {
    setCheckoutError(null);
    setCart((prev) => prev.filter((e) => e.itemId !== itemId));
  }

  async function handleSubmitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCheckoutError(null);
    if (cartLines.length === 0 || hasMixedCurrency) {
      return;
    }

    setSubmittingOrder(true);
    try {
      const response = await fetch(
        `/api/public/establishments/${encodeURIComponent(
          establishment.slug
        )}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode,
            tableLabel: serviceMode === 'dine_in' ? tableLabel : null,
            deliveryZoneId:
              serviceMode === 'delivery' ? selectedDeliveryZone?.id ?? null : null,
            deliveryAddress:
              serviceMode === 'delivery' ? deliveryAddress : null,
            deliveryLandmarks:
              serviceMode === 'delivery'
                ? deliveryLandmarks.trim() || null
                : null,
            customerName,
            customerPhone,
            notes: orderNotes.trim() || null,
            paymentProvider,
            items: cartLines.map((line) => ({
              menuItemId: line.item.id,
              quantity: line.quantity,
            })),
          }),
        }
      );

      const data = (await response.json()) as {
        order?: SerializedPublicOrderReceipt;
        error?: { message?: string };
      };

      if (!response.ok || !data.order) {
        setCheckoutError(data.error?.message ?? labels.checkoutErrorGeneric);
        return;
      }

      const created = data.order;
      setTrackedOrder(created);
      setCart([]);
      setOrderNotes('');
      setEditingIdentity(false);
      if (serviceMode === 'dine_in' && tableLabel.trim().length > 0) {
        setEditingTable(false);
      }
      saveStoredGuestPreferences({
        name: customerName,
        phone: customerPhone,
        deliveryAddress:
          serviceMode === 'delivery' ? deliveryAddress : undefined,
        deliveryLandmarks:
          serviceMode === 'delivery' ? deliveryLandmarks : undefined,
        establishmentId: establishment.id,
        tableLabelForEstablishment:
          serviceMode === 'dine_in' ? tableLabel : null,
      });
      try {
        window.localStorage.setItem(
          trackingStorageKey,
          JSON.stringify({
            id: created.id,
            trackingToken: created.trackingToken,
          })
        );
      } catch {
        // Ignorer
      }
      if (created.payment?.checkoutUrl) {
        window.location.assign(created.payment.checkoutUrl);
      }
    } catch {
      setCheckoutError(labels.checkoutErrorGeneric);
    } finally {
      setSubmittingOrder(false);
    }
  }

  function handleDismissTrackedOrder() {
    setTrackedOrder(null);
    try {
      window.localStorage.removeItem(trackingStorageKey);
    } catch {
      // Ignorer
    }
  }

  const qrApiUrl = `/api/public/establishments/${encodeURIComponent(
    establishment.slug
  )}/menu/qr?format=svg${
    initialTableLabel
      ? `&table=${encodeURIComponent(initialTableLabel)}`
      : ''
  }`;

  return (
    <div className="min-h-screen bg-[#f7f3ec] pb-24 text-[#12161f] lg:pb-12">
      {/* Barre supérieure Obsidienne & Champagne */}
      <header className="sticky top-0 z-40 border-b border-[#dfc084]/20 bg-[#0b0e14]/92 text-white backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href={`/etablissements/${encodeURIComponent(establishment.slug)}`}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/8 text-[#dfc084] ring-1 ring-[#dfc084]/35 transition hover:ring-[#dfc084]"
              aria-label={labels.backHome}
            >
              <UtensilsCrossed className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/etablissements/${encodeURIComponent(establishment.slug)}`}
                  className="font-display text-xl font-bold text-white transition hover:text-[#dfc084]"
                >
                  {establishment.name}
                </Link>
                <span className="rounded-full border border-[#dfc084]/30 bg-[#dfc084]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#ead098]">
                  {typeLabel}
                </span>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-[#adb6c5]">
                <MapPin className="h-3 w-3 text-[#dfc084]" />
                {establishment.city} · {establishment.country}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={getPublicBookingPath(establishment.slug)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white transition hover:border-[#dfc084]/50 hover:bg-white/10"
            >
              <CalendarCheck2 className="h-3.5 w-3.5 text-[#dfc084]" />
              {labels.openBooking}
            </Link>
            {publishedTourQrSlug ? (
              <Link
                href={getPublicTourPath(publishedTourQrSlug)}
                className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <Compass className="h-3.5 w-3.5" />
                {labels.openTour360}
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => setShowQrShare((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white transition hover:border-[#dfc084]/50"
            >
              <QrCode className="h-3.5 w-3.5 text-[#dfc084]" />
              {labels.badge}
            </button>
            {identityLabels ? (
              guestProfile?.isAuthenticated ? (
                <Link
                  href="/espace"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfc084]/40 bg-[#dfc084]/12 px-3.5 py-2 text-xs font-semibold text-[#ead098] transition hover:bg-[#dfc084]/20"
                >
                  <UserCheck className="h-3.5 w-3.5 text-[#dfc084]" />
                  <span className="max-w-[160px] truncate">
                    {guestProfile.fullName} · {identityLabels.mySpaceShortcut}
                  </span>
                </Link>
              ) : (
                <Link
                  href="/connexion"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white transition hover:border-[#dfc084]/50"
                >
                  {identityLabels.loginShortcut}
                </Link>
              )
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-6">
        {/* Bandeau présentation gastronomique + QR optionnel */}
        <section className="qa-obsidian-stage rounded-[2rem] border border-[#dfc084]/25 p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/15 px-3 py-1 text-xs font-semibold text-[#ead098]">
                  <UtensilsCrossed className="h-3.5 w-3.5" />
                  {labels.badge}
                </span>
                {initialTableLabel ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
                    {linkedReservationCode && identityLabels
                      ? `${identityLabels.reservationTableLinkedBadge} (${linkedReservationCode}) :`
                      : labels.tableBannerPrefix}{' '}
                    {initialTableLabel}
                  </span>
                ) : null}
              </div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                {establishment.name}
              </h1>
              {establishment.tagline ? (
                <p className="text-sm font-medium text-[#dfc084]">
                  {establishment.tagline}
                </p>
              ) : null}
              {establishment.description ? (
                <p className="text-sm leading-relaxed text-[#c6cfdc]">
                  {establishment.description}
                </p>
              ) : null}
            </div>

            {showQrShare ? (
              <div className="qa-glass-dark flex items-center gap-3 rounded-2xl p-3.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrApiUrl}
                  alt={labels.badge}
                  className="h-24 w-24 rounded-xl bg-white p-1.5"
                />
                <p className="max-w-[160px] text-xs leading-relaxed text-[#cfd6e2]">
                  {labels.qrHint}
                </p>
              </div>
            ) : null}
          </div>

          {/* Filtres par catégorie */}
          {categories.length > 0 ? (
            <div className="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-5">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  selectedCategoryId === 'all'
                    ? 'bg-[#dfc084] text-[#0b0e14] shadow-sm'
                    : 'border border-white/15 bg-white/5 text-[#d5dce6] hover:bg-white/12 hover:text-white'
                }`}
              >
                {labels.allCategories}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    selectedCategoryId === cat.id
                      ? 'bg-[#dfc084] text-[#0b0e14] shadow-sm'
                      : 'border border-white/15 bg-white/5 text-[#d5dce6] hover:bg-white/12 hover:text-white'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          ) : null}
        </section>

        <div className="mt-8 grid gap-8 lg:grid-cols-3">
          {/* Colonne Carte */}
          <div className="space-y-8 lg:col-span-2">
            {selectedCategoryId === 'all' && featuredItems.length > 0 ? (
              <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#8b6429]" />
                  <h2 className="text-base font-semibold text-[#14181f]">
                    {labels.featuredTitle}
                  </h2>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {featuredItems.map((item) => {
                    const qty = quantityByItemId.get(item.id) ?? 0;
                    return (
                      <div
                        key={`featured-${item.id}`}
                        className="flex flex-col justify-between rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold text-[#14181f]">
                              {item.name}
                            </h3>
                            <span className="shrink-0 text-sm font-semibold text-[#8b6429]">
                              {formatMoney(item.priceMinor, item.currency)}
                            </span>
                          </div>
                          {item.description ? (
                            <p className="text-xs leading-relaxed text-[#5a6270]">
                              {item.description}
                            </p>
                          ) : null}
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 pt-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#f5ebd8] px-2 py-0.5 text-[11px] font-medium text-[#8b6429]">
                            <Sparkles className="h-3 w-3" />
                            {labels.featuredBadge}
                          </span>
                          {qty > 0 ? (
                            <div className="inline-flex items-center gap-2 rounded-xl border border-[#e7dfd1] bg-white px-2 py-1">
                              <button
                                type="button"
                                onClick={() => decrementItem(item.id)}
                                aria-label={labels.removeLine}
                                className="rounded p-0.5 text-[#5a6270] hover:text-[#14181f]"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[1.25rem] text-center text-xs font-semibold text-[#14181f]">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => addItem(item.id)}
                                aria-label={labels.addToCart}
                                className="rounded p-0.5 text-[#5a6270] hover:text-[#14181f]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => addItem(item.id)}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#14181f] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#232a36]"
                            >
                              <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                              {labels.addToCart}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {categories.length === 0 || items.length === 0 ? (
              <section className="rounded-3xl border border-[#e7dfd1] bg-white p-8 text-center shadow-sm">
                <p className="text-sm text-[#5a6270]">{labels.emptyMenu}</p>
              </section>
            ) : (
              visibleCategories.map((category) => {
                const categoryItems = items.filter(
                  (item) => item.categoryId === category.id
                );
                if (categoryItems.length === 0) {
                  return null;
                }
                return (
                  <section
                    key={category.id}
                    className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm"
                  >
                    <div className="border-b border-[#e7dfd1] pb-3">
                      <h2 className="text-lg font-semibold text-[#14181f]">
                        {category.name}
                      </h2>
                      {category.description ? (
                        <p className="mt-1 text-xs text-[#5a6270]">
                          {category.description}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-4 divide-y divide-[#efe8da]">
                      {categoryItems.map((item) => {
                        const qty = quantityByItemId.get(item.id) ?? 0;
                        return (
                          <div
                            key={item.id}
                            className={`flex flex-wrap items-start justify-between gap-4 py-4 first:pt-1 last:pb-1 ${
                              !item.isAvailable ? 'opacity-65' : ''
                            }`}
                          >
                            <div className="max-w-lg space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-semibold text-[#14181f]">
                                  {item.name}
                                </h3>
                                {item.isFeatured ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#f5ebd8] px-2 py-0.5 text-[11px] font-medium text-[#8b6429]">
                                    <Sparkles className="h-3 w-3" />
                                    {labels.featuredBadge}
                                  </span>
                                ) : null}
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                    item.isAvailable
                                      ? 'bg-[#e6f4ef] text-[#176b54]'
                                      : 'bg-red-100 text-red-700'
                                  }`}
                                >
                                  {item.isAvailable
                                    ? labels.availableBadge
                                    : labels.unavailableBadge}
                                </span>
                                {item.prepTimeMinutes !== null ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-[#5a6270]">
                                    <Clock className="h-3 w-3" />
                                    {labels.prepTimePrefix}{' '}
                                    {item.prepTimeMinutes}{' '}
                                    {labels.prepTimeSuffix}
                                  </span>
                                ) : null}
                              </div>
                              {item.description ? (
                                <p className="text-xs leading-relaxed text-[#5a6270]">
                                  {item.description}
                                </p>
                              ) : null}
                            </div>

                            <div className="flex items-center gap-3">
                              <span className="text-sm font-semibold text-[#14181f]">
                                {formatMoney(item.priceMinor, item.currency)}
                              </span>

                              {item.isAvailable ? (
                                qty > 0 ? (
                                  <div className="inline-flex items-center gap-2 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-2 py-1">
                                    <button
                                      type="button"
                                      onClick={() => decrementItem(item.id)}
                                      aria-label={labels.removeLine}
                                      className="rounded p-0.5 text-[#5a6270] hover:text-[#14181f]"
                                    >
                                      <Minus className="h-3.5 w-3.5" />
                                    </button>
                                    <span className="min-w-[1.25rem] text-center text-xs font-semibold text-[#14181f]">
                                      {qty}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => addItem(item.id)}
                                      aria-label={labels.addToCart}
                                      className="rounded p-0.5 text-[#5a6270] hover:text-[#14181f]"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => addItem(item.id)}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#232a36]"
                                  >
                                    <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                                    {labels.addToCart}
                                  </button>
                                )
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )}
          </div>

          {/* Colonne Panier & Suivi commande */}
          <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start">
            {/* Suivi commande active */}
            {trackedOrder ? (
              <section
                aria-live="polite"
                className="rounded-3xl border border-[#b9e2d3] bg-white p-6 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2 border-b border-[#e7dfd1] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#176b54]" />
                      <h2 className="text-sm font-semibold text-[#14181f]">
                        {labels.trackingTitle}
                      </h2>
                    </div>
                    <p className="mt-1 font-mono text-xs font-semibold text-[#8b6429]">
                      {trackedOrder.orderNumber}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${getOrderStatusBadgeClasses(
                      trackedOrder.status
                    )}`}
                  >
                    {labels.statusLabels[trackedOrder.status]}
                  </span>
                </div>

                <div className="mt-3 space-y-2 text-xs text-[#5a6270]">
                  <p>
                    {trackedOrder.serviceMode === 'dine_in'
                      ? `${labels.trackingModeDineIn}${
                          trackedOrder.tableLabel
                            ? ` · ${trackedOrder.tableLabel}`
                            : ''
                        }`
                      : trackedOrder.serviceMode === 'delivery'
                        ? `${labels.trackingModeDelivery}${
                            trackedOrder.delivery
                              ? ` · ${trackedOrder.delivery.zoneName}`
                              : ''
                          }`
                        : labels.trackingModeTakeaway}
                  </p>
                  <ul className="space-y-1.5 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-3">
                    {trackedOrder.items.map((line) => (
                      <li
                        key={line.id}
                        className="flex items-center justify-between gap-2 text-[#14181f]"
                      >
                        <span>
                          {line.quantity} × {line.itemName}
                        </span>
                        <span className="shrink-0 font-medium">
                          {formatMoney(
                            line.lineTotalMinor,
                            trackedOrder.currency
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {trackedOrder.delivery ? (
                    <div className="space-y-1.5 rounded-2xl border border-[#b5dfd1] bg-[#e6f4ef]/60 p-3 text-[#14181f]">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium">
                          {labels.trackingDeliveryFeeLabel}
                        </span>
                        <span className="font-semibold">
                          {formatMoney(
                            trackedOrder.delivery.feeMinor,
                            trackedOrder.currency
                          )}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5a6270]">
                        <span className="font-medium text-[#14181f]">
                          {labels.trackingDeliveryAddressPrefix}
                        </span>{' '}
                        {trackedOrder.delivery.deliveryAddress}
                      </p>
                      <p className="text-[11px] font-medium text-[#176b54]">
                        {labels.trackingDeliveryStatusPrefix}{' '}
                        {labels.deliveryStatusLabels[trackedOrder.delivery.status]}
                      </p>
                      <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 ring-1 ring-[#b5dfd1]">
                        <span className="text-[11px] text-[#5a6270]">
                          {labels.trackingDeliveryOtpLabel}
                        </span>
                        <span className="font-mono text-sm font-bold tracking-widest text-[#14181f]">
                          {trackedOrder.delivery.deliveryOtpCode}
                        </span>
                      </div>
                      <Link
                        href={`/suivi/${encodeURIComponent(establishment.slug)}/${encodeURIComponent(trackedOrder.id)}?token=${encodeURIComponent(trackedOrder.trackingToken)}`}
                        className="block w-full rounded-xl bg-[#14181f] px-3 py-2 text-center text-xs font-semibold text-white transition hover:bg-[#232a36]"
                      >
                        {labels.openLiveTrackingCta}
                      </Link>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between pt-1 font-semibold text-[#14181f]">
                    <span>{labels.trackingTotalLabel}</span>
                    <span>
                      {formatMoney(
                        trackedOrder.totalMinor,
                        trackedOrder.currency
                      )}
                    </span>
                  </div>
                  {trackedOrder.payment?.status === 'succeeded' ? (
                    <span className="inline-block rounded-full bg-[#e6f4ef] px-2.5 py-0.5 text-[11px] font-medium text-[#176b54]">
                      {labels.paymentCompletedBadge}
                    </span>
                  ) : null}
                </div>

                {trackedOrder.status === 'pending_payment' &&
                trackedOrder.payment?.checkoutUrl ? (
                  <div className="mt-3 space-y-2 rounded-2xl border border-[#f0d9b5] bg-[#faf7f2] p-3">
                    <p className="text-[11px] text-[#8b6429]">
                      {labels.paymentPendingHint}
                    </p>
                    <Link
                      href={trackedOrder.payment.checkoutUrl}
                      className="block w-full rounded-xl bg-[#176b54] px-3 py-2 text-center text-xs font-semibold text-white hover:bg-[#125542]"
                    >
                      {labels.paymentProceedButton}
                    </Link>
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={refreshingTrack}
                    onClick={() =>
                      void fetchTrackedOrder(
                        trackedOrder.id,
                        trackedOrder.trackingToken
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-1.5 text-xs font-medium text-[#14181f] hover:border-[#b88a44] disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        refreshingTrack ? 'animate-spin' : ''
                      }`}
                    />
                    {labels.trackingRefreshButton}
                  </button>
                  <button
                    type="button"
                    onClick={handleDismissTrackedOrder}
                    className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#5a6270] hover:text-[#14181f]"
                  >
                    {labels.trackingNewOrderButton}
                  </button>
                </div>
              </section>
            ) : null}

            {/* Panier + validation */}
            <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2 border-b border-[#e7dfd1] pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4 text-[#8b6429]" />
                  <h2 className="text-base font-semibold text-[#14181f]">
                    {labels.cartTitle}
                  </h2>
                </div>
                {totalItemsCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs font-medium text-[#5a6270] hover:text-red-700"
                  >
                    {labels.clearCart}
                  </button>
                ) : null}
              </div>

              {cartLines.length === 0 ? (
                <p className="mt-4 text-xs leading-relaxed text-[#5a6270]">
                  {labels.cartEmpty}
                </p>
              ) : (
                <div className="mt-4 space-y-4">
                  <ul className="space-y-3">
                    {cartLines.map(({ item, quantity, lineTotalMinor }) => (
                      <li
                        key={`cart-${item.id}`}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-3"
                      >
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-[#14181f]">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-[#5a6270]">
                            {formatMoney(lineTotalMinor, item.currency)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => decrementItem(item.id)}
                            aria-label={labels.removeLine}
                            className="rounded-lg border border-[#e7dfd1] bg-white p-1 text-[#5a6270] hover:text-[#14181f]"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="min-w-[1.25rem] text-center text-xs font-semibold text-[#14181f]">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => addItem(item.id)}
                            aria-label={labels.addToCart}
                            className="rounded-lg border border-[#e7dfd1] bg-white p-1 text-[#5a6270] hover:text-[#14181f]"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label={labels.removeLine}
                            className="rounded-lg p-1 text-[#5a6270] hover:text-red-700"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="border-t border-[#e7dfd1] pt-3">
                    <div className="flex items-center justify-between text-xs text-[#5a6270]">
                      <span>{labels.cartSubtotal}</span>
                      <span>
                        {totalItemsCount}{' '}
                        {totalItemsCount === 1
                          ? labels.cartItemsCountSingular
                          : labels.cartItemsCountPlural}
                      </span>
                    </div>
                    <div className="mt-1 space-y-1 text-right">
                      {subtotalsByCurrency.map(([currency, total]) => (
                        <p
                          key={currency}
                          className="text-lg font-semibold text-[#14181f]"
                        >
                          {formatMoney(total, currency)}
                        </p>
                      ))}
                    </div>
                  </div>

                  {hasMixedCurrency ? (
                    <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                      {labels.mixedCurrencyWarning}
                    </p>
                  ) : (
                    <form
                      onSubmit={(e) => void handleSubmitOrder(e)}
                      className="space-y-3 border-t border-[#e7dfd1] pt-4"
                    >
                      <p className="text-xs font-semibold text-[#14181f]">
                        {labels.checkoutTitle}
                      </p>

                      <div>
                        <span className="block text-[11px] font-medium text-[#5a6270]">
                          {labels.serviceModeLabel}
                        </span>
                        <div
                          className={`mt-1.5 grid gap-2 ${
                            deliveryZones.length > 0 ? 'grid-cols-3' : 'grid-cols-2'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setServiceMode('dine_in')}
                            className={`rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                              serviceMode === 'dine_in'
                                ? 'bg-[#14181f] text-white'
                                : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270]'
                            }`}
                          >
                            {labels.serviceModeDineIn}
                          </button>
                          <button
                            type="button"
                            onClick={() => setServiceMode('takeaway')}
                            className={`rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                              serviceMode === 'takeaway'
                                ? 'bg-[#14181f] text-white'
                                : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270]'
                            }`}
                          >
                            {labels.serviceModeTakeaway}
                          </button>
                          {deliveryZones.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => setServiceMode('delivery')}
                              className={`rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                                serviceMode === 'delivery'
                                  ? 'bg-[#14181f] text-white'
                                  : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270]'
                              }`}
                            >
                              {labels.serviceModeDelivery}
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {serviceMode === 'dine_in' ? (
                        !editingTable &&
                        identityLabels &&
                        tableLabel.trim().length > 0 ? (
                          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
                            <div>
                              <p className="text-[11px] font-semibold text-[#176b54]">
                                {linkedReservationCode
                                  ? `${identityLabels.reservationTableLinkedBadge} (${linkedReservationCode})`
                                  : labels.tableLabelField}
                              </p>
                              <p className="font-semibold text-[#14181f]">
                                {tableLabel}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditingTable(true)}
                              className="inline-flex items-center gap-1 font-semibold text-[#8b6429] hover:underline"
                            >
                              <PencilLine className="h-3 w-3" />
                              {identityLabels.editDetailsButton}
                            </button>
                          </div>
                        ) : (
                          <div>
                            <label className="block text-[11px] font-medium text-[#5a6270]">
                              {labels.tableLabelField}
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={40}
                              value={tableLabel}
                              onChange={(e) => setTableLabel(e.target.value)}
                              placeholder={labels.tableLabelPlaceholder}
                              className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                            />
                          </div>
                        )
                      ) : null}

                      {serviceMode === 'delivery' ? (
                        <div className="space-y-3 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-3">
                          <div>
                            <label className="block text-[11px] font-medium text-[#5a6270]">
                              {labels.deliveryZoneLabel}
                            </label>
                            <select
                              value={deliveryZoneId}
                              onChange={(e) => setDeliveryZoneId(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-xs font-medium text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                            >
                              {deliveryZones.map((zone) => (
                                <option key={zone.id} value={zone.id}>
                                  {zone.name} ·{' '}
                                  {formatMoney(zone.feeMinor, zone.currency)}
                                </option>
                              ))}
                            </select>
                            {selectedDeliveryZone ? (
                              <div className="mt-1.5 space-y-0.5 text-[11px] text-[#5a6270]">
                                <p>
                                  {labels.deliveryEtaPrefix}{' '}
                                  <span className="font-medium text-[#14181f]">
                                    {selectedDeliveryZone.estimatedMinutes}{' '}
                                    {labels.deliveryEtaSuffix}
                                  </span>{' '}
                                  · {labels.deliveryMinOrderPrefix}{' '}
                                  <span className="font-medium text-[#14181f]">
                                    {formatMoney(
                                      selectedDeliveryZone.minOrderMinor,
                                      selectedDeliveryZone.currency
                                    )}
                                  </span>
                                </p>
                                {!minOrderMetForZone ? (
                                  <p className="font-medium text-red-700">
                                    {labels.deliveryMinOrderNotMet}
                                  </p>
                                ) : null}
                              </div>
                            ) : null}
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#5a6270]">
                              {labels.deliveryAddressLabel}
                            </label>
                            <input
                              type="text"
                              required
                              minLength={5}
                              maxLength={240}
                              value={deliveryAddress}
                              onChange={(e) => setDeliveryAddress(e.target.value)}
                              placeholder={labels.deliveryAddressPlaceholder}
                              className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#5a6270]">
                              {labels.deliveryLandmarksLabel}
                            </label>
                            <input
                              type="text"
                              maxLength={240}
                              value={deliveryLandmarks}
                              onChange={(e) =>
                                setDeliveryLandmarks(e.target.value)
                              }
                              placeholder={labels.deliveryLandmarksPlaceholder}
                              className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                            />
                          </div>

                          {selectedDeliveryZone && singleSubtotalEntry ? (
                            <div className="flex items-center justify-between border-t border-[#e7dfd1] pt-2 text-xs font-semibold text-[#14181f]">
                              <span>{labels.estimatedTotalWithDelivery}</span>
                              <span>
                                {formatMoney(
                                  singleSubtotalEntry[1] +
                                    selectedDeliveryZone.feeMinor,
                                  selectedDeliveryZone.currency
                                )}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {identityLabels &&
                      !editingIdentity &&
                      customerName.trim().length >= 2 &&
                      customerPhone.trim().length >= 6 ? (
                        <div className="qa-obsidian-stage rounded-2xl p-3.5 text-white">
                          <div className="relative z-10 flex items-start justify-between gap-3">
                            <div className="space-y-0.5">
                              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {identityLabels.expressCardTitle}
                              </p>
                              <p className="text-xs font-bold text-white">
                                {customerName}
                              </p>
                              <p className="font-mono text-xs text-[#dfc084]">
                                {customerPhone}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditingIdentity(true)}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-[#ead098] transition hover:border-[#dfc084]"
                            >
                              <PencilLine className="h-3 w-3" />
                              {identityLabels.editDetailsButton}
                            </button>
                          </div>
                        </div>
                      ) : identityLabels &&
                        guestProfile?.isAuthenticated &&
                        !editingIdentity &&
                        customerName.trim().length >= 2 ? (
                        <div className="space-y-2.5">
                          <div className="qa-obsidian-stage rounded-2xl p-3 text-white">
                            <div className="relative z-10 flex items-center justify-between gap-2">
                              <div>
                                <p className="text-xs font-bold text-white">
                                  {customerName}
                                </p>
                                {guestProfile.email ? (
                                  <p className="text-[11px] text-[#c4cddb]">
                                    {guestProfile.email}
                                  </p>
                                ) : null}
                              </div>
                              <button
                                type="button"
                                onClick={() => setEditingIdentity(true)}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-[#ead098]"
                              >
                                <PencilLine className="h-3 w-3" />
                                {identityLabels.editDetailsButton}
                              </button>
                            </div>
                          </div>

                          <div className="rounded-2xl border border-[#dfc084]/50 bg-[#faf5ea] p-3">
                            <p className="text-[11px] leading-relaxed text-[#7c581f]">
                              {identityLabels.missingPhonePrompt}
                            </p>
                            <label className="mt-2 block text-[11px] font-semibold text-[#14181f]">
                              {labels.customerPhoneLabel}
                            </label>
                            <input
                              type="tel"
                              required
                              minLength={6}
                              maxLength={25}
                              value={customerPhone}
                              onChange={(e) => setCustomerPhone(e.target.value)}
                              placeholder={labels.customerPhonePlaceholder}
                              className="mt-1 w-full rounded-xl border border-[#dfc084] bg-white px-3 py-2 text-xs text-[#14181f] focus:border-[#8b6429] focus:outline-none"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {identityLabels &&
                          guestProfile?.isAuthenticated &&
                          customerName.trim().length >= 2 &&
                          customerPhone.trim().length >= 6 ? (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => setEditingIdentity(false)}
                                className="text-[11px] font-semibold text-[#8b6429] hover:underline"
                              >
                                {identityLabels.doneEditingButton}
                              </button>
                            </div>
                          ) : null}

                          <div>
                            <label className="block text-[11px] font-medium text-[#5a6270]">
                              {labels.customerNameLabel}
                            </label>
                            <input
                              type="text"
                              required
                              minLength={2}
                              maxLength={80}
                              value={customerName}
                              onChange={(e) => setCustomerName(e.target.value)}
                              placeholder={labels.customerNamePlaceholder}
                              className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#5a6270]">
                              {labels.customerPhoneLabel}
                            </label>
                            <input
                              type="tel"
                              required
                              minLength={6}
                              maxLength={25}
                              value={customerPhone}
                              onChange={(e) => setCustomerPhone(e.target.value)}
                              placeholder={labels.customerPhonePlaceholder}
                              className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                            />
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-medium text-[#5a6270]">
                          {labels.orderNotesLabel}
                        </label>
                        <input
                          type="text"
                          maxLength={300}
                          value={orderNotes}
                          onChange={(e) => setOrderNotes(e.target.value)}
                          placeholder={labels.orderNotesPlaceholder}
                          className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[#5a6270]">
                          {labels.paymentMethodLabel}
                        </label>
                        <select
                          value={paymentProvider}
                          onChange={(e) =>
                            setPaymentProvider(
                              e.target.value as PaymentProvider
                            )
                          }
                          className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs font-medium text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                        >
                          {(
                            [
                              'wave',
                              'orange_money',
                              'moov_money',
                              'card',
                              'cash_on_site',
                            ] as const
                          ).map((provider) => (
                            <option key={provider} value={provider}>
                              {labels.paymentProviders[provider]}
                            </option>
                          ))}
                        </select>
                      </div>

                      {checkoutError ? (
                        <p
                          role="alert"
                          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                        >
                          {checkoutError}
                        </p>
                      ) : null}

                      <button
                        type="submit"
                        disabled={submittingOrder || !minOrderMetForZone}
                        className="qa-gold-btn w-full rounded-xl px-4 py-3 text-xs font-semibold disabled:opacity-50"
                      >
                        {submittingOrder
                          ? labels.submittingOrder
                          : labels.submitOrderButton}
                      </button>

                      <p className="text-[11px] leading-relaxed text-[#5a6270]">
                        {labels.checkoutHint}
                      </p>
                    </form>
                  )}
                </div>
              )}
            </section>
          </aside>
        </div>
      </main>

      {/* Barre panier flottante mobile */}
      {cart.length > 0 && singleSubtotalEntry ? (
        <div className="fixed inset-x-4 bottom-4 z-40 lg:hidden">
          <div className="qa-glass-dark flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#dfc084] text-xs font-bold text-[#0b0e14]">
                {cart.reduce((sum, entry) => sum + entry.quantity, 0)}
              </span>
              <span className="qa-tabular text-sm font-bold text-white">
                {formatMoney(singleSubtotalEntry[1], singleSubtotalEntry[0])}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                window.scrollTo({
                  top: document.body.scrollHeight,
                  behavior: 'smooth',
                })
              }
              className="qa-gold-btn rounded-xl px-4 py-2 text-xs font-semibold"
            >
              {labels.submitOrderButton}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
