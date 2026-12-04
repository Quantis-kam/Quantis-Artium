"use client";

import {
  ArrowRight,
  Bike,
  ChefHat,
  Flame,
  Phone,
  ShoppingBag,
  UtensilsCrossed,
} from "lucide-react";
import type { OrderStatus } from "@/db/schema/enums";
import type { Dictionary } from "@/i18n";
import { formatMoney } from "@/lib/money";
import { DishVisual } from "../menu/DishVisual";
import type { SerializedOrderView } from "./KitchenBoard";

type Labels = Dictionary["kitchenWorkspace"];

export interface KitchenDishInfo {
  imageUrl: string | null;
  prepTimeMinutes: number | null;
}

const DEFAULT_TARGET_MINUTES = 20;

/** Objectif de préparation : le plat le plus long du ticket (+5 min de marge). */
export function ticketTargetMinutes(
  order: SerializedOrderView,
  dishInfo: Record<string, KitchenDishInfo>,
): number {
  const longest = Math.max(
    0,
    ...order.items.map((i) =>
      i.menuItemId ? (dishInfo[i.menuItemId]?.prepTimeMinutes ?? 0) : 0,
    ),
  );
  return longest > 0 ? longest + 5 : DEFAULT_TARGET_MINUTES;
}

function nextAction(
  order: SerializedOrderView,
  labels: Labels,
): { target: OrderStatus; label: string } | null {
  switch (order.status) {
    case "pending_payment":
      return { target: "confirmed", label: labels.actionConfirm };
    case "confirmed":
      return { target: "preparing", label: labels.actionStartPrep };
    case "preparing":
      return { target: "ready", label: labels.actionMarkReady };
    case "ready":
      return {
        target: "served",
        label:
          order.serviceMode === "takeaway"
            ? labels.actionMarkPickedUp
            : order.serviceMode === "delivery"
              ? labels.actionHandToDriver
              : labels.actionMarkServed,
      };
    default:
      return null;
  }
}

const ACTION_STYLES: Partial<Record<OrderStatus, string>> = {
  pending_payment: "bg-[#14181f] text-white hover:bg-[#232a36]",
  confirmed: "bg-[#c97b4b] text-white hover:bg-[#b5693b]",
  preparing: "bg-[#176b54] text-white hover:bg-[#125542]",
  ready: "bg-[#14181f] text-[#f0d9a2] hover:bg-[#232a36]",
};

/**
 * Ticket de cuisine : bandeau du mode de service, minuteur coloré selon
 * l'objectif de préparation, plats avec photo et action principale.
 */
export function KitchenTicket({
  order,
  nowMs,
  dishInfo,
  labels,
  canManage,
  busy,
  confirmingCancel,
  isNew,
  onTransition,
  onToggleCancel,
}: {
  order: SerializedOrderView;
  nowMs: number;
  dishInfo: Record<string, KitchenDishInfo>;
  labels: Labels;
  canManage: boolean;
  busy: boolean;
  confirmingCancel: boolean;
  isNew: boolean;
  onTransition: (status: OrderStatus) => void;
  onToggleCancel: () => void;
}) {
  const elapsedMin = Math.max(
    0,
    Math.floor((nowMs - Date.parse(order.createdAt)) / 60_000),
  );
  const target = ticketTargetMinutes(order, dishInfo);
  const active =
    order.status === "confirmed" ||
    order.status === "preparing" ||
    order.status === "pending_payment";
  const ratio = Math.min(1, elapsedMin / target);
  const late = active && elapsedMin > target;
  const timerTone = !active
    ? "text-[#5a6270]"
    : late
      ? "text-red-600"
      : ratio > 0.75
        ? "text-amber-600"
        : "text-[#176b54]";
  const barTone = late
    ? "bg-red-500"
    : ratio > 0.75
      ? "bg-amber-500"
      : "bg-[#2f9e7a]";
  const action = nextAction(order, labels);
  const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);

  const mode =
    order.serviceMode === "dine_in"
      ? {
          Icon: UtensilsCrossed,
          strip: "bg-[#14181f] text-[#f0d9a2]",
          title: order.tableLabel
            ? `${labels.tablePrefix} ${order.tableLabel}`
            : labels.filterDineIn,
        }
      : order.serviceMode === "takeaway"
        ? {
            Icon: ShoppingBag,
            strip: "bg-[#c97b4b] text-white",
            title: labels.filterTakeaway,
          }
        : {
            Icon: Bike,
            strip: "bg-[#176b54] text-white",
            title: labels.filterDelivery,
          };

  return (
    <article
      className={`qa-ticket relative ${isNew ? "qa-ticket-print" : "qa-ticket-enter"} ${
        order.status === "ready" ? "qa-ticket-ready" : ""
      } ${late ? "qa-ticket-late" : ""} ${order.status === "cancelled" ? "opacity-60" : ""}`}
    >
      <div className="qa-ticket-paper">
        {/* Bandeau mode de service */}
        <div
          className={`flex items-center justify-between gap-2 rounded-t-xl px-4 py-2.5 ${mode.strip}`}
        >
          <span className="inline-flex min-w-0 items-center gap-2 text-sm font-bold">
            <mode.Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{mode.title}</span>
          </span>
          <span className="font-mono text-[11px] font-semibold opacity-80">
            {order.orderNumber.slice(-4)}
          </span>
        </div>

        <div className="bg-white px-4 pt-3 pb-4">
          {/* Minuteur */}
          <div className="flex items-end justify-between gap-2">
            <div>
              <p
                className={`font-mono text-3xl leading-none font-bold tabular-nums ${timerTone}`}
              >
                {labels.minutesShort.replace("{n}", String(elapsedMin))}
              </p>
              {active ? (
                <p className="mt-1 text-[11px] text-[#5a6270]">
                  {labels.targetLabel.replace("{n}", String(target))}
                </p>
              ) : null}
            </div>
            {late ? (
              <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-bold text-red-700">
                <Flame className="h-3.5 w-3.5" />
                {labels.lateBadge}
              </span>
            ) : order.status === "ready" ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f4ef] px-2.5 py-1 text-[11px] font-bold text-[#176b54]">
                <ChefHat className="h-3.5 w-3.5" />
                {labels.readyCallout}
              </span>
            ) : (
              <span className="rounded-full bg-[#faf7f2] px-2.5 py-1 text-[11px] font-semibold text-[#5a6270] ring-1 ring-[#e7dfd1]">
                {labels.statusLabels[order.status]}
              </span>
            )}
          </div>
          {active ? (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#efe6d6]">
              <div
                className={`h-full rounded-full transition-all duration-1000 ${barTone}`}
                style={{ width: `${Math.max(4, ratio * 100)}%` }}
              />
            </div>
          ) : null}

          {/* Plats */}
          <ul className="qa-ticket-perf mt-3 space-y-2 pt-3">
            {order.items.map((item) => {
              const info = item.menuItemId
                ? dishInfo[item.menuItemId]
                : undefined;
              return (
                <li key={item.id} className="flex items-center gap-3">
                  <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-[#14181f]">
                    <DishVisual
                      name={item.itemName}
                      imageUrl={info?.imageUrl ?? null}
                      className="h-full w-full"
                      sizes="44px"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-tight font-semibold text-[#14181f]">
                      <span className="mr-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-[#14181f] px-1 font-mono text-xs text-[#f0d9a2]">
                        {item.quantity}
                      </span>
                      {item.itemName}
                    </p>
                    {item.notes ? (
                      <p className="mt-0.5 text-[11px] font-medium text-[#b3452f] italic">
                        {item.notes}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>

          {order.notes ? (
            <p className="mt-3 rounded-lg border-l-4 border-[#c97b4b] bg-[#fdf3e3] px-3 py-2 text-xs font-semibold text-[#8b4a24]">
              {labels.notePrefix} {order.notes}
            </p>
          ) : null}

          {/* Client */}
          <div className="qa-ticket-perf mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-3 text-[11px] text-[#5a6270]">
            <span className="font-semibold text-[#14181f]">
              {order.customerName}
            </span>
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3 w-3 text-[#8b6429]" />
              {order.customerPhone}
            </span>
            {order.delivery ? (
              <span className="w-full rounded-lg bg-[#e6f4ef] px-2.5 py-1.5 text-[#176b54]">
                <span className="font-semibold">{order.delivery.zoneName}</span>{" "}
                · {order.delivery.deliveryAddress}
              </span>
            ) : null}
            <span className="w-full text-right font-mono text-xs font-bold text-[#14181f]">
              {itemCount === 1
                ? labels.itemsCountOne
                : labels.itemsCount.replace("{n}", String(itemCount))}{" "}
              · {formatMoney(order.totalMinor, order.currency)}
            </span>
          </div>

          {canManage && action ? (
            <div className="mt-3 space-y-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onTransition(action.target)}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold shadow-sm transition active:scale-[0.98] disabled:opacity-50 ${
                    ACTION_STYLES[order.status] ?? "bg-[#14181f] text-white"
                  }`}
                >
                  {action.label}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onToggleCancel}
                  className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-xs font-medium text-[#5a6270] hover:border-red-300 hover:text-red-700"
                >
                  {labels.actionCancel}
                </button>
              </div>
              {confirmingCancel ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-2 text-[11px] text-red-700">
                  <span>{labels.confirmCancelPrompt}</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onTransition("cancelled")}
                      className="rounded-lg bg-red-700 px-2.5 py-1 font-medium text-white"
                    >
                      {labels.confirmYes}
                    </button>
                    <button
                      type="button"
                      onClick={onToggleCancel}
                      className="rounded-lg bg-white px-2.5 py-1 font-medium text-[#5a6270]"
                    >
                      {labels.confirmNo}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}
