import { api } from '@/api/client';
import { toFormData, type PickedImage } from '@/api/photos';

export type StoreCategory = 'apparel' | 'sails' | 'rigging' | 'hardware' | 'electronics' | 'safety' | 'spares' | 'other';
export const STORE_CATEGORIES: StoreCategory[] = ['sails', 'rigging', 'hardware', 'apparel', 'electronics', 'safety', 'spares', 'other'];

export type SellerStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type ShippingKind = 'shipping' | 'pickup';
export type OrderStatus = 'pending' | 'paid' | 'shipped' | 'delivered' | 'canceled' | 'refunded';

type Page<T> = { count: number; next: string | null; results: T[] };

export type StoreOptions = {
  currency: string;
  categories: { key: StoreCategory; label: string; total: number }[];
  /** Clases con productos, las de más productos primero. */
  classes: { slug: string; name: string; total: number }[];
  /** Países de las tiendas con productos. */
  countries: { iso_code: string; name: string; total: number }[];
  has_demo: boolean;
  payments_enabled: boolean;
  /** Estado de mi tienda (null: no vendo). */
  seller_status: SellerStatus | null;
  release_days: number;
};

export type SellerSummary = { id: number; name: string; city: string; country: string; country_name: string; is_demo: boolean };

export type ProductSummary = {
  id: number;
  title: string;
  category: StoreCategory;
  price: string;
  currency: string;
  cover: string | null;
  seller: SellerSummary;
  /** Vacío: sirve para cualquier barco. */
  boat_classes: { slug: string; name: string }[];
  in_stock: boolean;
};

export type ShippingOption = {
  id: number;
  kind: ShippingKind;
  name: string;
  price: string;
  days: string;
  /** Códigos ISO; vacío: solo el país del vendedor. */
  countries: string[];
  is_active: boolean;
};

export type StorePhoto = { id: number; image: string };

export type ProductDetail = ProductSummary & {
  description: string;
  photos: StorePhoto[];
  stock: number | null;
  shipping_options: ShippingOption[];
  /** Se puede comprar ya (pagos activos, vendedor real, stock y entrega). */
  can_buy: boolean;
};

export type ProductFilters = {
  q?: string | null;
  category?: StoreCategory | null;
  boatClass?: string | null;
  seller?: number | null;
  /** País de la tienda (ISO). */
  country?: string | null;
};

export const getStoreOptions = () => api<StoreOptions>('/store/options/');

export function getProducts(filters: ProductFilters, page = 1) {
  const query = new URLSearchParams({ page: String(page) });
  if (filters.q) query.set('q', filters.q);
  if (filters.category) query.set('category', filters.category);
  if (filters.boatClass) query.set('class', filters.boatClass);
  if (filters.seller) query.set('seller', String(filters.seller));
  if (filters.country) query.set('country', filters.country);
  return api<Page<ProductSummary>>(`/store/products/?${query}`);
}

export const getProduct = (id: number | string) => api<ProductDetail>(`/store/products/${id}/`);

export const startStoreCheckout = (body: { product: number; quantity: number; shipping_option: number }) =>
  api<{ url: string; order: number }>('/store/checkout/', { method: 'POST', body });

// --- Pedidos ---

export type OrderItem = {
  product: number | null;
  title: string;
  unit_price: string;
  quantity: number;
  line_total: string;
  cover: string | null;
};

export type Order = {
  id: number;
  number: string;
  /** Si lo veo como comprador o como vendedor. */
  role: 'buyer' | 'seller';
  status: OrderStatus;
  seller_name: string;
  currency: string;
  subtotal: string;
  shipping_cost: string;
  total: string;
  /** Solo para el vendedor. */
  commission?: string;
  seller_payout?: string;
  shipping_kind: ShippingKind;
  shipping_name: string;
  ship_to_name: string;
  ship_to_address: string;
  ship_to_phone: string;
  carrier: string;
  tracking_number: string;
  seller_note: string;
  has_claim: boolean;
  claim: string;
  items: OrderItem[];
  created_at: string;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  released_at: string | null;
  canceled_at: string | null;
  release_days: number;
};

export const getOrders = (role: 'buyer' | 'seller', page = 1) => api<Page<Order>>(`/store/orders/?role=${role}&page=${page}`);
export const getOrder = (id: number | string) => api<Order>(`/store/orders/${id}/`);
export const orderAction = (
  id: number,
  action: 'received' | 'claim' | 'ship' | 'cancel',
  body?: { text?: string; carrier?: string; tracking_number?: string; note?: string },
) => api<Order>(`/store/orders/${id}/${action}/`, { method: 'POST', body: body ?? {} });

// --- Vender ---

export type MySeller = {
  id: number;
  name: string;
  description: string;
  country: string;
  country_name: string;
  city: string;
  email: string;
  phone: string;
  website: string;
  status: SellerStatus;
  /** Nota del equipo (por qué se rechazó o suspendió). */
  review_note: string;
  /** % que se queda MSAIL de cada venta (sin el envío). */
  commission: string;
  stripe_ready: boolean;
  /** Sus productos se ven en la Tienda. */
  can_sell: boolean;
  shipping_options: ShippingOption[];
  created_at: string;
};

export type SellerInput = Pick<MySeller, 'name' | 'description' | 'country' | 'city' | 'email' | 'phone' | 'website'>;

export type MyProduct = {
  id: number;
  title: string;
  description: string;
  category: StoreCategory;
  boat_classes: string[];
  price: string;
  currency: string;
  stock: number | null;
  is_active: boolean;
  is_hidden: boolean;
  hidden_reason: string;
  photos: StorePhoto[];
  created_at: string;
};

export type ProductInput = Pick<MyProduct, 'title' | 'description' | 'category' | 'boat_classes' | 'price' | 'stock' | 'is_active'>;

export const getMySeller = () => api<MySeller | null>('/store/seller/');
export const applySeller = (body: SellerInput) => api<MySeller>('/store/seller/', { method: 'POST', body });
export const updateSeller = (body: Partial<SellerInput>) => api<MySeller>('/store/seller/', { method: 'PATCH', body });
/** Página de Stripe para cargar los datos de cobro (o el panel de pagos si ya están). */
export const openSellerStripe = () => api<{ url: string }>('/store/seller/stripe/', { method: 'POST' });

export const getMyProducts = () => api<MyProduct[]>('/store/seller/products/');
export const getMyProduct = (id: number | string) => api<MyProduct>(`/store/seller/products/${id}/`);
export const createProduct = (body: ProductInput) => api<MyProduct>('/store/seller/products/', { method: 'POST', body });
export const updateProduct = (id: number, body: Partial<ProductInput>) =>
  api<MyProduct>(`/store/seller/products/${id}/`, { method: 'PATCH', body });
export const deleteProduct = (id: number) => api(`/store/seller/products/${id}/`, { method: 'DELETE' });
export async function uploadProductPhoto(id: number, asset: PickedImage) {
  return api<StorePhoto>(`/store/seller/products/${id}/photos/`, { method: 'POST', body: await toFormData(asset) });
}
export const setProductCover = (id: number, photo: number) =>
  api<StorePhoto>(`/store/seller/products/${id}/photos/${photo}/`, { method: 'PATCH', body: { cover: true } });
export const deleteProductPhoto = (id: number, photo: number) =>
  api(`/store/seller/products/${id}/photos/${photo}/`, { method: 'DELETE' });

export type ShippingInput = Pick<ShippingOption, 'kind' | 'name' | 'price' | 'days' | 'is_active'> & { countries?: string[] };
export const createShipping = (body: ShippingInput) => api<ShippingOption>('/store/seller/shipping/', { method: 'POST', body });
export const updateShipping = (id: number, body: Partial<ShippingInput>) =>
  api<ShippingOption>(`/store/seller/shipping/${id}/`, { method: 'PATCH', body });
export const deleteShipping = (id: number) => api(`/store/seller/shipping/${id}/`, { method: 'DELETE' });
