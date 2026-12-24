import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from './client';
import { adminRafflesApi, rafflesApi } from './raffles';

vi.mock('./client', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn().mockResolvedValue({ data: {} }),
    put: vi.fn().mockResolvedValue({ data: {} }),
    patch: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

const client = apiClient as unknown as Record<
  'get' | 'post' | 'put' | 'patch' | 'delete',
  ReturnType<typeof vi.fn>
>;

describe('rafflesApi — пути и тела пользовательских запросов', () => {
  beforeEach(() => vi.clearAllMocks());

  it('флаг навигации и список', async () => {
    await rafflesApi.getSummary();
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/summary');
    await rafflesApi.list();
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles');
  });

  it('карточка, билеты с пагинацией и номера', async () => {
    await rafflesApi.get(3);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/3');
    await rafflesApi.getTickets(3, 2, 50);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/3/tickets', {
      params: { page: 2, limit: 50 },
    });
    await rafflesApi.getNumbers(3);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/3/numbers');
  });

  it('анкета: чтение, частичное сохранение с согласием, удаление и правила', async () => {
    await rafflesApi.getProfile();
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/profile');
    await rafflesApi.saveProfile({
      values: { phone: '8 999 123-45-67', whatsapp: null },
      pd_consent: true,
    });
    expect(client.put).toHaveBeenLastCalledWith('/cabinet/raffles/profile', {
      values: { phone: '8 999 123-45-67', whatsapp: null },
      pd_consent: true,
    });
    await rafflesApi.deleteProfile();
    expect(client.delete).toHaveBeenLastCalledWith('/cabinet/raffles/profile');
    await rafflesApi.acceptRules(3);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/raffles/3/accept-rules');
  });

  it('публичный список номеров: отдельный путь без входа и язык заголовка', async () => {
    await rafflesApi.getPublicNumbers(3, 'en');
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/public/3/numbers', {
      params: { lang: 'en' },
    });
    await rafflesApi.getPublicNumbers(3);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/raffles/public/3/numbers', {
      params: undefined,
    });
  });
});

describe('adminRafflesApi — пути и тела админских запросов', () => {
  beforeEach(() => vi.clearAllMocks());

  it('список, история, создание и PATCH с version', async () => {
    await adminRafflesApi.list({ status: 'active', page: 2, limit: 10 });
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles', {
      params: { status: 'active', page: 2, limit: 10 },
    });
    await adminRafflesApi.history(1, 20);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles/history', {
      params: { page: 1, limit: 20 },
    });
    const create = {
      title_i18n: { ru: 'Новогодний' },
      accrual_starts_at: '2027-01-01T00:00',
      accrual_ends_at: '2027-01-10T00:00',
      draw_at: '2027-01-11T18:00',
    };
    await adminRafflesApi.create(create);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles', create);
    await adminRafflesApi.update(3, 7, { stream_url: 'https://x' });
    expect(client.patch).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3', {
      stream_url: 'https://x',
      version: 7,
    });
  });

  it('переходы и завершение с целью переноса', async () => {
    for (const action of ['publish', 'unpublish', 'activate', 'cancel'] as const) {
      await adminRafflesApi.transition(3, action);
      expect(client.post).toHaveBeenLastCalledWith(`/cabinet/admin/raffles/3/${action}`);
    }
    // Публикация: без выбора — без тела; с выбором догонки — catch_up_missed.
    await adminRafflesApi.publish(3);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/publish');
    await adminRafflesApi.publish(3, true);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/publish', {
      catch_up_missed: true,
    });
    await adminRafflesApi.publish(3, false);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/publish', {
      catch_up_missed: false,
    });
    await adminRafflesApi.complete(3, 4);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/complete', {
      carry_over_target_id: 4,
    });
  });

  it('наборы «заменить целиком»: пороги, призы, правила уведомлений', async () => {
    await adminRafflesApi.putThresholds(3, [{ min_amount_kopeks: 50000, tickets: 2 }]);
    expect(client.put).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/thresholds', {
      items: [{ min_amount_kopeks: 50000, tickets: 2 }],
    });
    await adminRafflesApi.putPrizes(3, [
      { id: 7, position: 0, title_i18n: { ru: 'iPhone' }, description_i18n: {}, quantity: 2 },
      { title_i18n: { ru: 'Наушники' }, quantity: 1 },
    ]);
    expect(client.put).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/prizes', {
      items: [
        { id: 7, title_i18n: { ru: 'iPhone' }, description_i18n: {}, quantity: 2 },
        { title_i18n: { ru: 'Наушники' }, description_i18n: null, quantity: 1 },
      ],
    });
    await adminRafflesApi.putNotifications(3, [
      {
        id: 1,
        event_key: 'reminder',
        offset_days: 3,
        send_time: '12:00',
        enabled: true,
        channel_telegram: true,
        channel_email: false,
        text_i18n: null,
      },
    ]);
    expect(client.put).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/notifications', {
      items: [
        {
          event_key: 'reminder',
          offset_days: 3,
          send_time: '12:00',
          enabled: true,
          channel_telegram: true,
          channel_email: false,
          text_i18n: null,
        },
      ],
    });
    await adminRafflesApi.testNotification(3, 'reminder', 3);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/notifications/test', {
      event_key: 'reminder',
      offset_days: 3,
    });
  });

  it('участники, начисления, аннулирование, статистика и выгрузка CSV/XLSX', async () => {
    await adminRafflesApi.participants(3, { q: 'ivan', has_profile: true, page: 1 });
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/participants', {
      params: { q: 'ivan', has_profile: true, page: 1 },
    });
    await adminRafflesApi.accruals(3, { status: 'late' });
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/accruals', {
      params: { status: 'late' },
    });
    await adminRafflesApi.annulAccrual(3, 11, 'payment_refund');
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/accruals/11/annul', {
      reason: 'payment_refund',
    });
    await adminRafflesApi.stats(3);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/stats');
    await adminRafflesApi.exportFile(3, 'winners', 'csv');
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/export', {
      params: { kind: 'winners', format: 'csv' },
      responseType: 'blob',
    });
    await adminRafflesApi.exportFile(3, 'accruals', 'xlsx');
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/export', {
      params: { kind: 'accruals', format: 'xlsx' },
      responseType: 'blob',
    });
  });

  it('заморозка, победители, вручение и журнал', async () => {
    await adminRafflesApi.freeze(3);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/freeze');
    await adminRafflesApi.unfreeze(3);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/unfreeze');
    await adminRafflesApi.winners(3);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/winners');
    await adminRafflesApi.setHandover(3, 15, 'handed_over', 'курьер');
    expect(client.patch).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/winners/15/handover', {
      handover_status: 'handed_over',
      note: 'курьер',
    });
    await adminRafflesApi.drawLog(3, 2, 50);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/draw-log', {
      params: { page: 2, limit: 50 },
    });
  });

  it('эфир: состояние, поиск, фиксация, снятие, контакты и ссылка на профиль', async () => {
    await adminRafflesApi.live(3);
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/live');
    await adminRafflesApi.lookup(3, ' 0042 ');
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/live/lookup', {
      input: ' 0042 ',
    });
    await adminRafflesApi.fixWinner(3, 501, 7);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/live/winners', {
      lookup_id: 501,
      prize_id: 7,
    });
    await adminRafflesApi.fixWinner(3, 501, 7, 2);
    expect(client.post).toHaveBeenLastCalledWith('/cabinet/admin/raffles/3/live/winners', {
      lookup_id: 501,
      prize_id: 7,
      slot_no: 2,
    });
    await adminRafflesApi.revokeWinner(3, 15, 'ошибка ведущего');
    expect(client.post).toHaveBeenLastCalledWith(
      '/cabinet/admin/raffles/3/live/winners/15/revoke',
      {
        reason: 'ошибка ведущего',
      },
    );
    await adminRafflesApi.contacts(3, 501);
    expect(client.post).toHaveBeenLastCalledWith(
      '/cabinet/admin/raffles/3/live/lookups/501/contacts',
    );
    await adminRafflesApi.profileLink(3, 501);
    expect(client.get).toHaveBeenLastCalledWith(
      '/cabinet/admin/raffles/3/live/lookups/501/profile-link',
    );
  });
});
