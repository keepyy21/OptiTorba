import { formatMoney, pluralize } from './format';

/**
 * Простий текст списку покупок для нотаток чи месенджера (без розмітки):
 * магазини в порядку обходу, товари (з дефісом) з кількістю й ціною, суми та товари, яких немає в обраних магазинах.
 *
 * @param stops  [{ name, address, legLabel, items: [{ name, count, price }], total }]
 * @param travelCost  вартість дороги (пальне), null — не рахувалась
 */
export function buildShoppingText({
  city, stops, total, singleTotal, saved, missing = [], date = new Date(), travelCost = null,
}) {
  const lines = [];
  const day = date.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });
  lines.push(`Список покупок · ${[city, day].filter(Boolean).join(' · ')}`);
  lines.push('');

  stops.forEach((stop, index) => {
    const head = [`${index + 1}. ${stop.name}`, stop.legLabel].filter(Boolean).join(' · ');
    lines.push(head);
    if (stop.address) lines.push(`   ${stop.address}`);
    stop.items.forEach((item) => {
      const price = formatMoney(item.price);
      let amount = price;
      if (item.amountText) amount = `${item.amountText} × ${price}/кг = ${formatMoney(item.price * item.count)}`;
      else if (item.count > 1) amount = `${item.count} × ${price} = ${formatMoney(item.price * item.count)}`;
      lines.push(`   - ${item.name} — ${amount}`);
    });
    lines.push(`   Разом: ${formatMoney(stop.total)}`);
    lines.push('');
  });

  if (missing.length) {
    lines.push(`Немає в обраних магазинах: ${missing.join(', ')}`);
    lines.push('');
  }

  const shops = `${stops.length} ${pluralize(stops.length, 'магазин', 'магазини', 'магазинів')}`;
  lines.push(`Усього: ${formatMoney(total)} у ${shops}`);
  if (travelCost != null) lines.push(`Дорога (пальне): ${formatMoney(travelCost)}; разом з дорогою: ${formatMoney(total + travelCost)}`);
  if (saved > 0 && singleTotal != null) {
    lines.push(`Економія: ${formatMoney(saved)} (проти ${formatMoney(singleTotal)} в одному магазині${travelCost != null ? ', з дорогою' : ''})`);
  }
  if (travelCost == null) lines.push('Витрати на дорогу не враховані.');
  return lines.join('\n');
}
