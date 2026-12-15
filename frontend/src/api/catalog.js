import { URLS, USE_MOCKS } from './config';
import { request } from './http';

const mock = () => import('./mock/handlers.js');

// Читання каталогу публічне на бекенді, тому токен не надсилаємо:
// протермінований токен інакше дав би 401 навіть на відкритий ендпоінт.
const PUBLIC = { auth: false };

/**
 * @param filters.query       пошук за назвою (q)
 * @param filters.categoryId  фільтр за категорією
 * @param filters.brandId     фільтр за маркою
 * @param filters.sort        'name,asc' | 'name,desc' (бекенд дозволяє: id, name, createdAt, updatedAt, active)
 */
export const getProducts = async (page = 0, size = 24, { query = '', categoryId = '', brandId = '', sort = '' } = {}) => {
  if (USE_MOCKS) return (await mock()).getProducts(page, size, { query, categoryId, brandId, sort });
  const params = new URLSearchParams({ active: 'true', page: String(page), size: String(size) });
  if (query.trim()) params.set('q', query.trim());
  if (categoryId) params.set('categoryId', categoryId);
  if (brandId) params.set('brandId', brandId);
  if (sort) params.set('sort', sort);
  return request(`${URLS.catalog}/products?${params}`, PUBLIC);
};

export const getProduct = async (id) => {
  if (USE_MOCKS) return (await mock()).getProduct(id);
  return request(`${URLS.catalog}/products/${encodeURIComponent(id)}`, PUBLIC);
};

export const getCategories = async (page = 0, size = 100) => {
  if (USE_MOCKS) return (await mock()).getCategories(page, size);
  return request(`${URLS.catalog}/categories?page=${page}&size=${size}`, PUBLIC);
};

export const getBrands = async (page = 0, size = 100) => {
  if (USE_MOCKS) return (await mock()).getBrands(page, size);
  return request(`${URLS.catalog}/brands?page=${page}&size=${size}`, PUBLIC);
};

const LOOKUP_LIMIT = 100;

/** Пакетне отримання товарів за ID. Великі списки ділить на запити по 100. Повертає { products, missingIds }. */
export const lookupProducts = async (ids) => {
  const unique = [...new Set(ids)];
  const chunks = [];
  for (let i = 0; i < unique.length; i += LOOKUP_LIMIT) chunks.push(unique.slice(i, i + LOOKUP_LIMIT));

  const parts = await Promise.all(chunks.map(async (chunk) => {
    if (USE_MOCKS) return (await mock()).lookupProducts(chunk);
    return request(`${URLS.catalog}/products/lookup`, { ...PUBLIC, method: 'POST', body: JSON.stringify({ ids: chunk }) });
  }));

  return {
    products: parts.flatMap((part) => part.products || []),
    missingIds: parts.flatMap((part) => part.missingIds || []),
  };
};
