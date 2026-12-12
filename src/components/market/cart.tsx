"use client";
import * as React from "react";
import Link from "next/link";
import { ReceiptText, ShoppingCart } from "lucide-react";
import { addToCart, cartKey, parseCart, removeFromCart, serializeCart, type AddResult, type CartEntry } from "@/lib/market-cart";
import { useShell } from "@/components/layout/shell-context";
import { Button } from "@/components/ui/button";

/**
 * Materiallar savatchasi: ro'yxat shu brauzerda (localStorage) turadi, har foydalanuvchiga alohida. Bu faqat qulaylik uchun:
 * narx, mavjudlik va jami summa serverda tekshiriladi (POST /api/materials/cart), buyurtmada ham shunday bo'ladi.
 */
const EVENT = "u360-market-cart";
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb); window.addEventListener(EVENT, cb); // boshqa tab (storage) va shu tab (EVENT) o'zgarishlari
  return () => { window.removeEventListener("storage", cb); window.removeEventListener(EVENT, cb); };
};
const readRaw = (key: string | null) => { if (!key) return ""; try { return localStorage.getItem(key) ?? ""; } catch { return ""; } };

export type CartAdd = AddResult | "login" | "unsaved";

export function useCart() {
  const { me, ready } = useShell();
  const key = me ? cartKey(me.id) : null;
  const raw = React.useSyncExternalStore(subscribe, () => readRaw(key), () => "");
  const items = React.useMemo(() => parseCart(raw), [raw]);
  const save = React.useCallback((next: CartEntry[]) => {
    if (!key) return false;
    try { localStorage.setItem(key, serializeCart(next)); } catch { return false; } // maxfiy rejim yoki joy yo'q: saqlanmadi
    window.dispatchEvent(new Event(EVENT));
    return true;
  }, [key]);
  const add = React.useCallback((e: CartEntry): CartAdd => {
    if (!key) return "login";
    const r = addToCart(parseCart(readRaw(key)), e);
    if (r.result !== "added") return r.result;
    return save(r.items) ? "added" : "unsaved";
  }, [key, save]);
  const remove = React.useCallback((id: string) => { save(removeFromCart(parseCart(readRaw(key)), id)); }, [key, save]);
  const removeMany = React.useCallback((ids: string[]) => { save(parseCart(readRaw(key)).filter((i) => !ids.includes(i.id))); }, [key, save]);
  const clear = React.useCallback(() => { save([]); }, [save]);
  return { items, count: items.length, ready, loggedIn: me !== null, has: (id: string) => items.some((i) => i.id === id), add, remove, removeMany, clear };
}

/** Buyurtmalarim sahifasiga o'tish tugmasi. */
export function OrdersLink() {
  return (
    <Button asChild variant="outline">
      <Link href="/market/buyurtmalar"><ReceiptText className="h-4 w-4" aria-hidden />Buyurtmalarim</Link>
    </Button>
  );
}

/** Savatchaga o'tish tugmasi (soni bilan). */
export function CartLink() {
  const { count } = useCart();
  return (
    <Button asChild variant="outline">
      <Link href="/market/savatcha" aria-label={count ? `Savatcha: ${count} ta material` : "Savatcha"}>
        <ShoppingCart className="h-4 w-4" aria-hidden />Savatcha
        {count > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs font-bold text-white">{count}</span>}
      </Link>
    </Button>
  );
}
