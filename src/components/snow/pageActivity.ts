/**
 * Видна ли страница: вкладка не скрыта и Mini App не свёрнут.
 * Сообщает о каждой смене; начальное состояние читается сразу — свёрнутый
 * Mini App может открыться уже с isActive = false.
 */
export function watchPageActivity(onChange: (active: boolean) => void): {
  readonly active: boolean;
  stop: () => void;
} {
  const app = window.Telegram?.WebApp as
    | (NonNullable<Window['Telegram']>['WebApp'] & { isActive?: boolean })
    | undefined;
  let telegramActive = app?.isActive !== false;
  let active = telegramActive && !document.hidden;

  const update = () => {
    const next = telegramActive && !document.hidden;
    if (next === active) return;
    active = next;
    onChange(active);
  };
  const onActivated = () => {
    telegramActive = true;
    update();
  };
  const onDeactivated = () => {
    telegramActive = false;
    update();
  };

  document.addEventListener('visibilitychange', update);
  app?.onEvent?.('activated', onActivated);
  app?.onEvent?.('deactivated', onDeactivated);

  return {
    get active() {
      return active;
    },
    stop() {
      document.removeEventListener('visibilitychange', update);
      app?.offEvent?.('activated', onActivated);
      app?.offEvent?.('deactivated', onDeactivated);
    },
  };
}
