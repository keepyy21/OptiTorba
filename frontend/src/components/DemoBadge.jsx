import { DEMO, USE_MOCKS } from '../api';

/** Нагадує, що каталог, магазини й ціни зараз демонстраційні, а не з бекенду. */
export default function DemoBadge() {
  if (!USE_MOCKS) return null;
  return (
    <div
      className="demo-badge"
      role="status"
      title={DEMO
        ? 'Демо-версія: каталог, ціни, магазини та акаунти вигадані й зберігаються лише в цьому браузері.'
        : 'Каталог, магазини та ціни — фікстури. Вхід і замовлення працюють зі справжнім UserService.'}
    >
      {DEMO ? 'демо-версія' : 'демо-дані'}
    </div>
  );
}
