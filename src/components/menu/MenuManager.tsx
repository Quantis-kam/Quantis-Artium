'use client';

import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FolderPlus,
  Pencil,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import type { CurrencyCode } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import {
  formatMinorForInput,
  formatMoney,
  parseDisplayAmountToMinor,
} from '@/lib/money';
import { getPublicMenuPath } from '@/lib/qr';
import { DishPhotoEditor } from './DishPhotoEditor';

export interface SerializedMenuCategory {
  id: string;
  establishmentId: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedMenuItem {
  id: string;
  establishmentId: string;
  categoryId: string;
  name: string;
  description: string | null;
  priceMinor: number;
  currency: CurrencyCode;
  imageKey: string | null;
  imageUrl: string | null;
  prepTimeMinutes: number | null;
  isAvailable: boolean;
  isFeatured: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

interface MenuManagerProps {
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  canWrite: boolean;
  initialCategories: SerializedMenuCategory[];
  initialItems: SerializedMenuItem[];
  labels: Dictionary['menuWorkspace'];
}

function sortCategories(list: SerializedMenuCategory[]) {
  return [...list].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)
  );
}

function sortItems(list: SerializedMenuItem[]) {
  return [...list].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)
  );
}

export function MenuManager({
  establishmentId,
  establishmentSlug,
  establishmentName,
  canWrite,
  initialCategories,
  initialItems,
  labels,
}: MenuManagerProps) {
  const [categories, setCategories] = useState<SerializedMenuCategory[]>(() =>
    sortCategories(initialCategories)
  );
  const [items, setItems] = useState<SerializedMenuItem[]>(() =>
    sortItems(initialItems)
  );
  const [selectedCategoryFilter, setSelectedCategoryFilter] =
    useState<string>('all');
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Formulaire nouvelle catégorie
  const [catName, setCatName] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catSortOrder, setCatSortOrder] = useState('0');
  const [catActive, setCatActive] = useState(true);
  const [creatingCat, setCreatingCat] = useState(false);

  // Édition catégorie
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDescription, setEditCatDescription] = useState('');
  const [editCatSortOrder, setEditCatSortOrder] = useState('0');
  const [editCatActive, setEditCatActive] = useState(true);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<string | null>(
    null
  );

  // Formulaire nouvel article
  const defaultCurrency: CurrencyCode = initialItems[0]?.currency ?? 'XOF';
  const [itemCategoryId, setItemCategoryId] = useState(
    initialCategories[0]?.id ?? ''
  );
  const [itemName, setItemName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemPriceInput, setItemPriceInput] = useState('');
  const [itemCurrency, setItemCurrency] =
    useState<CurrencyCode>(defaultCurrency);
  const [itemPrepTime, setItemPrepTime] = useState('');
  const [itemSortOrder, setItemSortOrder] = useState('0');
  const [itemAvailable, setItemAvailable] = useState(true);
  const [itemFeatured, setItemFeatured] = useState(false);
  const [creatingItem, setCreatingItem] = useState(false);

  // Édition article
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemCategoryId, setEditItemCategoryId] = useState('');
  const [editItemName, setEditItemName] = useState('');
  const [editItemDescription, setEditItemDescription] = useState('');
  const [editItemPriceInput, setEditItemPriceInput] = useState('');
  const [editItemCurrency, setEditItemCurrency] = useState<CurrencyCode>('XOF');
  const [editItemPrepTime, setEditItemPrepTime] = useState('');
  const [editItemSortOrder, setEditItemSortOrder] = useState('0');
  const [editItemAvailable, setEditItemAvailable] = useState(true);
  const [editItemFeatured, setEditItemFeatured] = useState(false);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tableQrInput, setTableQrInput] = useState('');

  const trimmedTableQr = tableQrInput.trim();
  const publicMenuPath = getPublicMenuPath(
    establishmentSlug,
    trimmedTableQr || null
  );
  const qrApiBase = `/api/public/establishments/${encodeURIComponent(
    establishmentSlug
  )}/menu/qr`;
  const tableQuerySuffix = trimmedTableQr
    ? `&table=${encodeURIComponent(trimmedTableQr)}`
    : '';

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, c.name);
    }
    return map;
  }, [categories]);

  const itemCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.categoryId, (map.get(item.categoryId) ?? 0) + 1);
    }
    return map;
  }, [items]);

  const filteredItems = useMemo(() => {
    if (selectedCategoryFilter === 'all') {
      return items;
    }
    return items.filter((item) => item.categoryId === selectedCategoryFilter);
  }, [items, selectedCategoryFilter]);

  const availableCount = useMemo(
    () => items.filter((item) => item.isAvailable).length,
    [items]
  );
  const featuredCount = useMemo(
    () => items.filter((item) => item.isFeatured).length,
    [items]
  );

  async function handleCopyLink() {
    const fullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${publicMenuPath}`
        : publicMenuPath;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  async function handleCreateCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setCreatingCat(true);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/menu/categories`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: catName,
            description: catDescription.trim() || null,
            sortOrder: Number.parseInt(catSortOrder || '0', 10) || 0,
            isActive: catActive,
          }),
        }
      );
      const data = (await response.json()) as {
        category?: SerializedMenuCategory;
        error?: { message?: string };
      };
      if (!response.ok || !data.category) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const created = data.category;
      setCategories((prev) => sortCategories([...prev, created]));
      if (!itemCategoryId) {
        setItemCategoryId(created.id);
      }
      setCatName('');
      setCatDescription('');
      setCatSortOrder(String(categories.length + 1));
      setCatActive(true);
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setCreatingCat(false);
    }
  }

  function startEditCategory(cat: SerializedMenuCategory) {
    setEditingCatId(cat.id);
    setEditCatName(cat.name);
    setEditCatDescription(cat.description ?? '');
    setEditCatSortOrder(String(cat.sortOrder));
    setEditCatActive(cat.isActive);
    setConfirmDeleteCatId(null);
  }

  async function handleSaveCategory(categoryId: string) {
    setFeedback(null);
    setBusyId(categoryId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/menu/categories/${categoryId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: editCatName,
            description: editCatDescription.trim() || null,
            sortOrder: Number.parseInt(editCatSortOrder || '0', 10) || 0,
            isActive: editCatActive,
          }),
        }
      );
      const data = (await response.json()) as {
        category?: SerializedMenuCategory;
        error?: { message?: string };
      };
      if (!response.ok || !data.category) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const updated = data.category;
      setCategories((prev) =>
        sortCategories(prev.map((c) => (c.id === categoryId ? updated : c)))
      );
      setEditingCatId(null);
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteCategory(categoryId: string) {
    setFeedback(null);
    setBusyId(categoryId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/menu/categories/${categoryId}`,
        { method: 'DELETE' }
      );
      const data = (await response.json()) as {
        deletedId?: string;
        error?: { message?: string };
      };
      if (!response.ok || !data.deletedId) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const nextCategories = categories.filter((c) => c.id !== categoryId);
      setCategories(nextCategories);
      setItems((prev) => prev.filter((item) => item.categoryId !== categoryId));
      if (itemCategoryId === categoryId) {
        setItemCategoryId(nextCategories[0]?.id ?? '');
      }
      if (selectedCategoryFilter === categoryId) {
        setSelectedCategoryFilter('all');
      }
      setConfirmDeleteCatId(null);
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const parsedMinor = parseDisplayAmountToMinor(itemPriceInput, itemCurrency);
    if (parsedMinor === null) {
      setFeedback({ kind: 'error', text: labels.invalidPriceError });
      return;
    }

    const effectiveCategoryId = itemCategoryId || categories[0]?.id || '';
    setCreatingItem(true);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/menu/items`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            categoryId: effectiveCategoryId,
            name: itemName,
            description: itemDescription.trim() || null,
            priceMinor: parsedMinor,
            currency: itemCurrency,
            prepTimeMinutes: itemPrepTime.trim()
              ? Number.parseInt(itemPrepTime, 10)
              : null,
            sortOrder: Number.parseInt(itemSortOrder || '0', 10) || 0,
            isAvailable: itemAvailable,
            isFeatured: itemFeatured,
          }),
        }
      );

      const data = (await response.json()) as {
        item?: SerializedMenuItem;
        error?: { message?: string };
      };
      if (!response.ok || !data.item) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const created = data.item;
      setItems((prev) => sortItems([...prev, created]));
      setItemName('');
      setItemDescription('');
      setItemPriceInput('');
      setItemPrepTime('');
      setItemFeatured(false);
      setItemAvailable(true);
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setCreatingItem(false);
    }
  }

  function startEditItem(item: SerializedMenuItem) {
    setEditingItemId(item.id);
    setEditItemCategoryId(item.categoryId);
    setEditItemName(item.name);
    setEditItemDescription(item.description ?? '');
    setEditItemPriceInput(formatMinorForInput(item.priceMinor, item.currency));
    setEditItemCurrency(item.currency);
    setEditItemPrepTime(
      item.prepTimeMinutes !== null ? String(item.prepTimeMinutes) : ''
    );
    setEditItemSortOrder(String(item.sortOrder));
    setEditItemAvailable(item.isAvailable);
    setEditItemFeatured(item.isFeatured);
    setConfirmDeleteItemId(null);
  }

  async function handleSaveItem(itemId: string) {
    setFeedback(null);
    const parsedMinor = parseDisplayAmountToMinor(
      editItemPriceInput,
      editItemCurrency
    );
    if (parsedMinor === null) {
      setFeedback({ kind: 'error', text: labels.invalidPriceError });
      return;
    }

    setBusyId(itemId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/menu/items/${itemId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            categoryId: editItemCategoryId,
            name: editItemName,
            description: editItemDescription.trim() || null,
            priceMinor: parsedMinor,
            currency: editItemCurrency,
            prepTimeMinutes: editItemPrepTime.trim()
              ? Number.parseInt(editItemPrepTime, 10)
              : null,
            sortOrder: Number.parseInt(editItemSortOrder || '0', 10) || 0,
            isAvailable: editItemAvailable,
            isFeatured: editItemFeatured,
          }),
        }
      );

      const data = (await response.json()) as {
        item?: SerializedMenuItem;
        error?: { message?: string };
      };
      if (!response.ok || !data.item) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const updated = data.item;
      setItems((prev) =>
        sortItems(prev.map((i) => (i.id === itemId ? updated : i)))
      );
      setEditingItemId(null);
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  async function handleQuickToggleItem(
    item: SerializedMenuItem,
    patch: { isAvailable?: boolean; isFeatured?: boolean }
  ) {
    setFeedback(null);
    setBusyId(item.id);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/menu/items/${item.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }
      );
      const data = (await response.json()) as {
        item?: SerializedMenuItem;
        error?: { message?: string };
      };
      if (!response.ok || !data.item) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const updated = data.item;
      setItems((prev) =>
        sortItems(prev.map((i) => (i.id === item.id ? updated : i)))
      );
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteItem(itemId: string) {
    setFeedback(null);
    setBusyId(itemId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/menu/items/${itemId}`,
        { method: 'DELETE' }
      );
      const data = (await response.json()) as {
        deletedId?: string;
        error?: { message?: string };
      };
      if (!response.ok || !data.deletedId) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      setItems((prev) => prev.filter((item) => item.id !== itemId));
      setConfirmDeleteItemId(null);
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* En-tête + retour */}
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-2">
            <Link
              href="/espace"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {labels.backToWorkspace}
            </Link>
            <div className="flex items-center gap-3 pt-1">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] text-[#dfc084] ring-1 ring-[#dfc084]/35">
                <UtensilsCrossed className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
                  {labels.pageTitle}
                </h1>
                <p className="text-xs font-semibold text-[#dfc084]">
                  {establishmentName}
                </p>
              </div>
            </div>
            <p className="max-w-2xl text-sm text-[#c4cddb]">
              {labels.pageSubtitle}
            </p>
          </div>

          {/* Bloc QR code & lien public */}
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-white/12 bg-white/[0.06] p-4">
            <div className="rounded-xl bg-white p-2 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${qrApiBase}?format=svg${tableQuerySuffix}`}
                alt={labels.qrCardTitle}
                className="h-24 w-24"
              />
            </div>
            <div className="max-w-xs space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ead098]">
                <QrCode className="h-3.5 w-3.5 text-[#dfc084]" />
                {labels.qrCardTitle}
              </div>
              <p className="text-xs leading-relaxed text-[#c4cddb]">
                {labels.qrCardHint}
              </p>
              <div className="pt-1">
                <label className="block text-[11px] font-medium text-[#c4cddb]">
                  {labels.tableQrLabel}
                  <input
                    type="text"
                    maxLength={40}
                    value={tableQrInput}
                    onChange={(e) => setTableQrInput(e.target.value)}
                    placeholder={labels.tableQrPlaceholder}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1 text-xs text-white placeholder-[#8893a6] focus:border-[#dfc084] focus:outline-none"
                  />
                </label>
                <p className="mt-1 text-[10px] leading-snug text-[#9ca7b8]">
                  {labels.tableQrHint}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href={publicMenuPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="qa-gold-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold"
                >
                  <ExternalLink className="h-3 w-3" />
                  {labels.openPublicMenuButton}
                </Link>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-white transition hover:border-[#dfc084]/45"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-300" />
                      {labels.linkCopied}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      {labels.copyMenuLink}
                    </>
                  )}
                </button>
                <a
                  href={`${qrApiBase}?format=png&download=1${tableQuerySuffix}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-white transition hover:border-[#dfc084]/45"
                >
                  <Download className="h-3 w-3" />
                  {labels.downloadQrPng}
                </a>
                <a
                  href={`${qrApiBase}?format=svg&download=1${tableQuerySuffix}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-white transition hover:border-[#dfc084]/45"
                >
                  <Download className="h-3 w-3" />
                  {labels.downloadQrSvg}
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Statistiques synthétiques */}
        <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsCategories}</p>
            <p className="font-display mt-1 text-2xl font-bold text-white">
              {categories.length}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsItems}</p>
            <p className="font-display mt-1 text-2xl font-bold text-white">
              {items.length}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsAvailable}</p>
            <p className="font-display mt-1 text-2xl font-bold text-emerald-300">
              {availableCount}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsFeatured}</p>
            <p className="font-display mt-1 text-2xl font-bold text-[#dfc084]">
              {featuredCount}
            </p>
          </div>
        </div>

        {!canWrite ? (
          <p className="relative z-10 mt-4 rounded-xl border border-white/12 bg-white/[0.06] px-4 py-2.5 text-xs text-[#c4cddb]">
            {labels.readOnlyNotice}
          </p>
        ) : null}

        {feedback ? (
          <div
            role="status"
            className={`mt-4 rounded-xl px-4 py-2.5 text-xs font-medium ${
              feedback.kind === 'success'
                ? 'border border-[#b9e2d3] bg-[#e6f4ef] text-[#176b54]'
                : 'border border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        ) : null}
      </section>

      {/* Catégories */}
      <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[#14181f]">
          {labels.categoriesHeading}
        </h2>

        {categories.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-5 text-sm text-[#5a6270]">
            {labels.emptyCategories}
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {categories.map((cat) => {
              const isEditing = editingCatId === cat.id;
              const isConfirmingDelete = confirmDeleteCatId === cat.id;
              const itemCount = itemCountByCategory.get(cat.id) ?? 0;

              return (
                <div
                  key={cat.id}
                  className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-[#5a6270]">
                          {labels.categoryNameLabel}
                        </label>
                        <input
                          type="text"
                          value={editCatName}
                          onChange={(e) => setEditCatName(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#5a6270]">
                          {labels.categoryDescriptionLabel}
                        </label>
                        <input
                          type="text"
                          value={editCatDescription}
                          onChange={(e) =>
                            setEditCatDescription(e.target.value)
                          }
                          className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="text-xs font-medium text-[#5a6270]">
                          {labels.sortOrderLabel}
                          <input
                            type="number"
                            min={0}
                            value={editCatSortOrder}
                            onChange={(e) =>
                              setEditCatSortOrder(e.target.value)
                            }
                            className="ml-2 w-20 rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-sm text-[#14181f]"
                          />
                        </label>
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14181f]">
                          <input
                            type="checkbox"
                            checked={editCatActive}
                            onChange={(e) => setEditCatActive(e.target.checked)}
                            className="rounded border-[#e7dfd1]"
                          />
                          {labels.categoryActiveLabel}
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === cat.id}
                          onClick={() => void handleSaveCategory(cat.id)}
                          className="rounded-xl bg-[#14181f] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-50"
                        >
                          {labels.saveButton}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCatId(null)}
                          className="rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#5a6270] hover:text-[#14181f]"
                        >
                          {labels.cancelButton}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-[#14181f]">
                            {cat.name}
                          </h3>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              cat.isActive
                                ? 'bg-[#e6f4ef] text-[#176b54]'
                                : 'bg-[#ece6db] text-[#5a6270]'
                            }`}
                          >
                            {cat.isActive
                              ? labels.activeBadge
                              : labels.hiddenBadge}
                          </span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-[#5a6270]">
                            {itemCount} · {labels.statsItems.toLowerCase()}
                          </span>
                        </div>
                        {cat.description ? (
                          <p className="text-xs text-[#5a6270]">
                            {cat.description}
                          </p>
                        ) : null}
                      </div>

                      {canWrite ? (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditCategory(cat)}
                            aria-label={labels.editButton}
                            className="rounded-lg border border-[#e7dfd1] bg-white p-1.5 text-[#5a6270] hover:border-[#b88a44] hover:text-[#14181f]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteCatId(
                                isConfirmingDelete ? null : cat.id
                              )
                            }
                            aria-label={labels.deleteButton}
                            className="rounded-lg border border-[#e7dfd1] bg-white p-1.5 text-[#5a6270] hover:border-red-300 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {isConfirmingDelete ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                      <span>{labels.confirmDeleteCategory}</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === cat.id}
                          onClick={() => void handleDeleteCategory(cat.id)}
                          className="rounded-lg bg-red-700 px-2.5 py-1 font-medium text-white hover:bg-red-800"
                        >
                          {labels.deleteButton}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCatId(null)}
                          className="rounded-lg bg-white px-2.5 py-1 font-medium text-[#5a6270]"
                        >
                          {labels.cancelButton}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        {canWrite ? (
          <form
            onSubmit={(e) => void handleCreateCategory(e)}
            className="mt-6 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-5"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[#14181f]">
              <FolderPlus className="h-4 w-4 text-[#8b6429]" />
              {labels.newCategoryHeading}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#5a6270]">
                  {labels.categoryNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder={labels.categoryNamePlaceholder}
                  className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5a6270]">
                  {labels.categoryDescriptionLabel}
                </label>
                <input
                  type="text"
                  value={catDescription}
                  onChange={(e) => setCatDescription(e.target.value)}
                  placeholder={labels.categoryDescriptionPlaceholder}
                  className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <label className="text-xs font-medium text-[#5a6270]">
                  {labels.sortOrderLabel}
                  <input
                    type="number"
                    min={0}
                    value={catSortOrder}
                    onChange={(e) => setCatSortOrder(e.target.value)}
                    className="ml-2 w-20 rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-sm text-[#14181f]"
                  />
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14181f]">
                  <input
                    type="checkbox"
                    checked={catActive}
                    onChange={(e) => setCatActive(e.target.checked)}
                    className="rounded border-[#e7dfd1]"
                  />
                  {labels.categoryActiveLabel}
                </label>
              </div>
              <button
                type="submit"
                disabled={creatingCat}
                className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                {creatingCat
                  ? labels.creatingCategory
                  : labels.createCategoryButton}
              </button>
            </div>
          </form>
        ) : null}
      </section>

      {/* Articles et tarifs */}
      <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-[#14181f]">
            {labels.itemsHeading}
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('all')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                selectedCategoryFilter === 'all'
                  ? 'bg-[#14181f] text-white'
                  : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270] hover:text-[#14181f]'
              }`}
            >
              {labels.allCategoriesFilter}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryFilter(cat.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  selectedCategoryFilter === cat.id
                    ? 'bg-[#14181f] text-white'
                    : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270] hover:text-[#14181f]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* Formulaire création article */}
        {canWrite ? (
          categories.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4 text-xs text-[#5a6270]">
              {labels.noCategoryWarning}
            </p>
          ) : (
            <form
              onSubmit={(e) => void handleCreateItem(e)}
              className="mt-5 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#14181f]">
                <Plus className="h-4 w-4 text-[#8b6429]" />
                {labels.newItemHeading}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.itemCategoryLabel}
                  </label>
                  <select
                    value={itemCategoryId || categories[0]?.id || ''}
                    onChange={(e) => setItemCategoryId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.itemNameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder={labels.itemNamePlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.itemPriceLabel}
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      required
                      inputMode="decimal"
                      value={itemPriceInput}
                      onChange={(e) => setItemPriceInput(e.target.value)}
                      placeholder={labels.itemPricePlaceholder}
                      className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                    />
                    <select
                      aria-label={labels.itemCurrencyLabel}
                      value={itemCurrency}
                      onChange={(e) =>
                        setItemCurrency(e.target.value as CurrencyCode)
                      }
                      className="rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs font-medium text-[#14181f]"
                    >
                      <option value="XOF">{labels.currencyOptions.XOF}</option>
                      <option value="XAF">{labels.currencyOptions.XAF}</option>
                      <option value="EUR">{labels.currencyOptions.EUR}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.itemPrepTimeLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={480}
                    value={itemPrepTime}
                    onChange={(e) => setItemPrepTime(e.target.value)}
                    placeholder={labels.itemPrepTimePlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-4">
                <label className="block text-xs font-medium text-[#5a6270]">
                  {labels.itemDescriptionLabel}
                </label>
                <input
                  type="text"
                  value={itemDescription}
                  onChange={(e) => setItemDescription(e.target.value)}
                  placeholder={labels.itemDescriptionPlaceholder}
                  className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                />
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="text-xs font-medium text-[#5a6270]">
                    {labels.sortOrderLabel}
                    <input
                      type="number"
                      min={0}
                      value={itemSortOrder}
                      onChange={(e) => setItemSortOrder(e.target.value)}
                      className="ml-2 w-20 rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-sm text-[#14181f]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14181f]">
                    <input
                      type="checkbox"
                      checked={itemAvailable}
                      onChange={(e) => setItemAvailable(e.target.checked)}
                    />
                    {labels.itemAvailableLabel}
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14181f]">
                    <input
                      type="checkbox"
                      checked={itemFeatured}
                      onChange={(e) => setItemFeatured(e.target.checked)}
                    />
                    {labels.itemFeaturedLabel}
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={creatingItem}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                  {creatingItem ? labels.creatingItem : labels.createItemButton}
                </button>
              </div>
            </form>
          )
        ) : null}

        {/* Liste des articles */}
        {filteredItems.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-sm text-[#5a6270]">
            {labels.emptyItems}
          </p>
        ) : (
          <div className="mt-6 space-y-3">
            {filteredItems.map((item) => {
              const isEditing = editingItemId === item.id;
              const isConfirmingDelete = confirmDeleteItemId === item.id;
              const categoryName =
                categoryNameById.get(item.categoryId) ?? '—';

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4"
                >
                  {isEditing ? (
                    <div className="space-y-4">
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <label className="block text-xs font-medium text-[#5a6270]">
                            {labels.itemCategoryLabel}
                          </label>
                          <select
                            value={editItemCategoryId}
                            onChange={(e) =>
                              setEditItemCategoryId(e.target.value)
                            }
                            className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                          >
                            {categories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#5a6270]">
                            {labels.itemNameLabel}
                          </label>
                          <input
                            type="text"
                            value={editItemName}
                            onChange={(e) => setEditItemName(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#5a6270]">
                            {labels.itemPriceLabel}
                          </label>
                          <div className="mt-1 flex gap-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={editItemPriceInput}
                              onChange={(e) =>
                                setEditItemPriceInput(e.target.value)
                              }
                              className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                            />
                            <select
                              value={editItemCurrency}
                              onChange={(e) =>
                                setEditItemCurrency(
                                  e.target.value as CurrencyCode
                                )
                              }
                              className="rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs font-medium text-[#14181f]"
                            >
                              <option value="XOF">
                                {labels.currencyOptions.XOF}
                              </option>
                              <option value="XAF">
                                {labels.currencyOptions.XAF}
                              </option>
                              <option value="EUR">
                                {labels.currencyOptions.EUR}
                              </option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#5a6270]">
                            {labels.itemPrepTimeLabel}
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={480}
                            value={editItemPrepTime}
                            onChange={(e) =>
                              setEditItemPrepTime(e.target.value)
                            }
                            className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#5a6270]">
                          {labels.itemDescriptionLabel}
                        </label>
                        <input
                          type="text"
                          value={editItemDescription}
                          onChange={(e) =>
                            setEditItemDescription(e.target.value)
                          }
                          className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-4">
                          <label className="text-xs font-medium text-[#5a6270]">
                            {labels.sortOrderLabel}
                            <input
                              type="number"
                              min={0}
                              value={editItemSortOrder}
                              onChange={(e) =>
                                setEditItemSortOrder(e.target.value)
                              }
                              className="ml-2 w-20 rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-sm text-[#14181f]"
                            />
                          </label>
                          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14181f]">
                            <input
                              type="checkbox"
                              checked={editItemAvailable}
                              onChange={(e) =>
                                setEditItemAvailable(e.target.checked)
                              }
                            />
                            {labels.itemAvailableLabel}
                          </label>
                          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14181f]">
                            <input
                              type="checkbox"
                              checked={editItemFeatured}
                              onChange={(e) =>
                                setEditItemFeatured(e.target.checked)
                              }
                            />
                            {labels.itemFeaturedLabel}
                          </label>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleSaveItem(item.id)}
                            className="rounded-xl bg-[#14181f] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-50"
                          >
                            {labels.saveButton}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingItemId(null)}
                            className="rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#5a6270]"
                          >
                            {labels.cancelButton}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <DishPhotoEditor
                        establishmentId={establishmentId}
                        item={item}
                        canWrite={canWrite}
                        labels={labels}
                        onUpdated={(updated) => {
                          setItems((prev) =>
                            prev.map((it) => (it.id === updated.id ? updated : it))
                          );
                          setFeedback({ kind: 'success', text: labels.photoSaved });
                        }}
                        onError={(text) => setFeedback({ kind: 'error', text })}
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-[#14181f]">
                            {item.name}
                          </h3>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#8b6429]">
                            {categoryName}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                              item.isAvailable
                                ? 'bg-[#e6f4ef] text-[#176b54]'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {item.isAvailable
                              ? labels.availableBadge
                              : labels.unavailableBadge}
                          </span>
                          {item.isFeatured ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#f5ebd8] px-2.5 py-0.5 text-[11px] font-medium text-[#8b6429]">
                              <Sparkles className="h-3 w-3" />
                              {labels.featuredBadge}
                            </span>
                          ) : null}
                          {item.prepTimeMinutes !== null ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#5a6270]">
                              <Clock className="h-3 w-3" />
                              {item.prepTimeMinutes} {labels.prepMinutesSuffix}
                            </span>
                          ) : null}
                        </div>
                        {item.description ? (
                          <p className="max-w-2xl text-xs leading-relaxed text-[#5a6270]">
                            {item.description}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-xl bg-white px-3 py-1.5 text-sm font-semibold text-[#14181f]">
                          {formatMoney(item.priceMinor, item.currency)}
                        </span>

                        {canWrite ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() =>
                                void handleQuickToggleItem(item, {
                                  isAvailable: !item.isAvailable,
                                })
                              }
                              className="rounded-lg border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#14181f] hover:border-[#b88a44]"
                            >
                              {labels.toggleAvailable}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() =>
                                void handleQuickToggleItem(item, {
                                  isFeatured: !item.isFeatured,
                                })
                              }
                              className="rounded-lg border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#14181f] hover:border-[#b88a44]"
                            >
                              {labels.toggleFeatured}
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditItem(item)}
                              aria-label={labels.editButton}
                              className="rounded-lg border border-[#e7dfd1] bg-white p-1.5 text-[#5a6270] hover:border-[#b88a44] hover:text-[#14181f]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteItemId(
                                  isConfirmingDelete ? null : item.id
                                )
                              }
                              aria-label={labels.deleteButton}
                              className="rounded-lg border border-[#e7dfd1] bg-white p-1.5 text-[#5a6270] hover:border-red-300 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  )}

                  {isConfirmingDelete ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                      <span>{labels.confirmDeleteItem}</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleDeleteItem(item.id)}
                          className="rounded-lg bg-red-700 px-2.5 py-1 font-medium text-white hover:bg-red-800"
                        >
                          {labels.deleteButton}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteItemId(null)}
                          className="rounded-lg bg-white px-2.5 py-1 font-medium text-[#5a6270]"
                        >
                          {labels.cancelButton}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

