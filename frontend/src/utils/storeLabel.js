/** Код мережі «Магазини поруч»: сюди сідер кладе незалежні й безіменні магазини, тож назва мережі нічого не каже. */
export const LOCAL_CHAIN_CODE = 'local';

/** Підпис магазину: назва мережі, а для «Магазинів поруч» власна назва магазину («Маленька пекарня»). */
export function storeLabel(store, chains) {
  const chain = chains.find((entry) => entry.id === store?.chainId);
  if (!chain) return 'Магазин';
  return chain.code === LOCAL_CHAIN_CODE && store?.name ? store.name : chain.name;
}
