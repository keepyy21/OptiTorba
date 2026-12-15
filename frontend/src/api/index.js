import * as user from './user';
import * as catalog from './catalog';
import * as pricing from './pricing';
import * as logistics from './logistics';
import * as optimization from './optimization';
import * as templates from './templates';
import { geocodeAddress } from './geocode';
import {
  getPricedByIds, getPricedGroups, getPricedProducts, getProductBrands,
} from './priced';

export { ApiError, asList, getToken, setToken, clearToken, setUnauthorizedHandler } from './http';
export { DEMO, USE_MOCKS } from './config';
export { availableOffers } from './priced';

export const api = {
  ...user,
  ...catalog,
  ...pricing,
  ...logistics,
  ...optimization,
  ...templates,
  geocodeAddress,
  getPricedProducts,
  getPricedGroups,
  getProductBrands,
  getPricedByIds,
};
