import type { LabView } from '../core/types.ts';

export interface ShoppeItem {
  key:
    | 'super_zapper'
    | 'zapper'
    | 'bdd'
    | 'platinum'
    | 'cables'
    | 'dropper'
    | 'spray'
    | 'bw_bottle'
    | 'stickers';
  name: string;
  subtitle: string;
  price: number;
  variantId: number;
  pairedVariantId?: number; // Synced free item (e.g., Positively Charged Water paired with Negatively Charged Water)
  maxQty?: number;
  thumb: string;
}

export const OFFICIAL_SHOPPE_PAGE_URL = 'https://wizard.talk/p/4-shoppe';
export const OFFICIAL_SHOPIFY_CART_BASE = 'https://shop.thehealthiestwebsite.com/cart/';

/**
 * Exact live catalog & Shopify variant IDs from Ngolo's official Water Wizard Shoppe (wizard.talk/p/4-shoppe).
 * 100% direct checkout — zero affiliate fees or intermediaries.
 */
export const SHOPPE_CATALOG: ShoppeItem[] = [
  {
    key: 'super_zapper',
    name: '"Super-Zapper" (12–20 kV)',
    subtitle: '8× stronger DC-to-DC boost converter (overclockable at 5 V)',
    price: 59,
    variantId: 54809304498515,
    thumb: './sprites/super_zapper.webp',
  },
  {
    key: 'zapper',
    name: '"Zapper" (1,500 V)',
    subtitle: 'Portable 1,500 V HV water-charging source (167× 9V battery)',
    price: 19,
    variantId: 53540263428435,
    thumb: './sprites/zapper.webp',
  },
  {
    key: 'bdd',
    name: 'Boron-Doped Diamond (BDD)',
    subtitle: 'Si substrate 15.3×7.8×0.8 mm · synthesizes HCOO⁻ Formate',
    price: 77,
    variantId: 55573351137619,
    thumb: './sprites/electrode_bdd.webp',
  },
  {
    key: 'platinum',
    name: '99.95% Platinum Electrode',
    subtitle: '1 cm length · 0.5 mm Ø · zero metal leaching',
    price: 19,
    variantId: 53536709214547,
    thumb: './sprites/electrode_platinum.webp',
  },
  {
    key: 'cables',
    name: 'Alligator Cables (10-Pack)',
    subtitle: '50 cm color-coded clip leads for 1- or 2-vessel wiring',
    price: 7,
    variantId: 54617728942419,
    thumb: './sprites/zapper.webp',
  },
  {
    key: 'dropper',
    name: '30 mL Blue Dropper Bottle',
    subtitle: 'Pocket dropper (~0.05 mL/drop · ~60B e⁻ per drop)',
    price: 5,
    variantId: 54413601603923,
    thumb: './sprites/dropper_bottle.webp',
  },
  {
    key: 'spray',
    name: '30 mL Mist Spray Bottle',
    subtitle: 'Fine topical mist spray — easiest full-body application',
    price: 7,
    variantId: 55573337243987,
    thumb: './sprites/dropper_bottle.webp',
  },
  {
    key: 'bw_bottle',
    name: '350 mL Negatively Charged Water',
    subtitle: '−15,000 µC/L in Vinolok glass (+ free paired Cursed Water)',
    price: 39,
    variantId: 53536719831379,
    pairedVariantId: 53568063144275,
    maxQty: 4,
    thumb: './sprites/vinolok_bottle.webp',
  },
  {
    key: 'stickers',
    name: 'Wizard Stickers (3-Pack)',
    subtitle: '55×68 mm official bottle & gear stickers',
    price: 3,
    variantId: 54059762811219,
    thumb: './sprites/vinolok_bottle.webp',
  },
];

const SHOPPE_STORAGE_KEY = 'wws_shoppe_basket_v1';

export type ShoppeKey = ShoppeItem['key'];

export class ShoppeBasket {
  private qtys: Record<ShoppeKey, number>;

  constructor() {
    this.qtys = {
      super_zapper: 0,
      zapper: 0,
      bdd: 0,
      platinum: 0,
      cables: 0,
      dropper: 0,
      spray: 0,
      bw_bottle: 0,
      stickers: 0,
    };
    this._load();
  }

  private _load() {
    try {
      const raw = localStorage.getItem(SHOPPE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<Record<ShoppeKey, number>>;
      for (const item of SHOPPE_CATALOG) {
        const n = Number(parsed[item.key] || 0);
        if (Number.isFinite(n) && n > 0) {
          this.qtys[item.key] = item.maxQty ? Math.min(item.maxQty, Math.floor(n)) : Math.floor(n);
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  private _save() {
    try {
      localStorage.setItem(SHOPPE_STORAGE_KEY, JSON.stringify(this.qtys));
    } catch {
      // ignore storage errors
    }
  }

  public getQty(key: ShoppeKey): number {
    return this.qtys[key] || 0;
  }

  public add(key: ShoppeKey, delta = 1): number {
    const item = SHOPPE_CATALOG.find((x) => x.key === key);
    if (!item) return 0;
    const next = Math.max(0, (this.qtys[key] || 0) + delta);
    this.qtys[key] = item.maxQty ? Math.min(item.maxQty, next) : next;
    this._save();
    return this.qtys[key];
  }

  public clear() {
    for (const item of SHOPPE_CATALOG) this.qtys[item.key] = 0;
    this._save();
  }

  public totalItems(): number {
    return Object.values(this.qtys).reduce((acc, n) => acc + n, 0);
  }

  public totalUsd(): number {
    return SHOPPE_CATALOG.reduce((sum, item) => sum + (this.qtys[item.key] || 0) * item.price, 0);
  }

  /** Populates basket with the real-world Shoppe gear matching the current workbench or lesson! */
  public loadFromBench(view: LabView): ShoppeKey[] {
    const added: ShoppeKey[] = [];
    const want = (k: ShoppeKey) => {
      if (this.getQty(k) === 0) {
        this.add(k, 1);
        added.push(k);
      }
    };
    const pwr = view.power.type || view.protocolInfo.recommendedPower;
    if (pwr === 'super_zapper') want('super_zapper');
    else if (pwr === 'zapper') want('zapper');

    const eA = view.vesselA.electrode || view.protocolInfo.recommendedElectrode;
    if (eA === 'bdd') want('bdd');
    else if (eA === 'platinum') want('platinum');

    if (view.vesselB.electrode === 'platinum') want('platinum');
    want('cables');
    want('dropper');
    want('spray');
    return added;
  }

  /** Builds the exact Shopify direct checkout cart URL used by wizard.talk/p/4-shoppe! */
  public buildCheckoutUrl(): string | null {
    const parts: string[] = [];
    for (const item of SHOPPE_CATALOG) {
      const q = this.qtys[item.key] || 0;
      if (q > 0) {
        parts.push(`${item.variantId}:${q}`);
        if (item.pairedVariantId) {
          parts.push(`${item.pairedVariantId}:${q}`);
        }
      }
    }
    if (parts.length === 0) return null;
    return `${OFFICIAL_SHOPIFY_CART_BASE}${parts.join(',')}?channel=buy_button`;
  }
}

export function getShoppeItem(key: ShoppeKey): ShoppeItem {
  return SHOPPE_CATALOG.find((x) => x.key === key)!;
}

export function renderShoppeModal(basket: ShoppeBasket) {
  const listEl = document.getElementById('shoppe-items-list');
  const totalEl = document.getElementById('shoppe-total');
  const checkoutBtn = document.getElementById('btn-shoppe-checkout') as HTMLAnchorElement | null;
  if (!listEl || !totalEl || !checkoutBtn) return;

  listEl.innerHTML = SHOPPE_CATALOG.map((item) => {
    const qty = basket.getQty(item.key);
    return `
      <div class="shoppe-row ${qty > 0 ? 'in-cart' : ''}">
        <img class="shoppe-thumb" src="${item.thumb}" alt="${item.name}">
        <div class="shoppe-info">
          <div class="shoppe-name">${item.name} <span class="shoppe-price">$${item.price} USD</span></div>
          <div class="shoppe-sub">${item.subtitle}</div>
        </div>
        <div class="shoppe-qty">
          <button class="mini-btn" data-shoppe-dec="${item.key}" ${qty === 0 ? 'disabled' : ''}>−</button>
          <span class="shoppe-count">${qty}</span>
          <button class="mini-btn gold-btn" data-shoppe-inc="${item.key}">+</button>
        </div>
      </div>
    `;
  }).join('');

  const count = basket.totalItems();
  const usd = basket.totalUsd();
  totalEl.textContent = count > 0 ? `${count} item${count === 1 ? '' : 's'} · $${usd} USD` : 'Basket is empty';

  const url = basket.buildCheckoutUrl();
  if (url) {
    checkoutBtn.href = url;
    checkoutBtn.classList.remove('disabled');
    checkoutBtn.textContent = `🛒 Checkout on Official Shoppe ($${usd}) →`;
  } else {
    checkoutBtn.href = OFFICIAL_SHOPPE_PAGE_URL;
    checkoutBtn.classList.add('disabled');
    checkoutBtn.textContent = 'Add items above to checkout';
  }
}

export function syncShoppeBadge(basket: ShoppeBasket) {
  const btn = document.getElementById('btn-shoppe');
  if (!btn) return;
  const n = basket.totalItems();
  btn.innerHTML =
    n > 0 ? `🛒<span class="btn-lbl"> Basket</span> (${n})` : '🛒<span class="btn-lbl"> Basket</span>';
  btn.classList.toggle('has-items', n > 0);
}
