import apiClient from './client';
import { safeSession } from '@/utils/safeStorage';
import i18n from '../i18n';
import type {
  Balance,
  Transaction,
  PaymentMethod,
  PaginatedResponse,
  PendingPayment,
  ManualCheckResponse,
  SavedCardsResponse,
} from '../types';

interface TopUpResponse {
  payment_id: string;
  payment_url: string;
  amount_kopeks: number;
  amount_rubles: number;
  status: string;
  expires_at: string | null;
  /** Свой экран оплаты (Cashera H2H): строка QR СБП или платёжная ссылка. */
  qr_payload?: string | null;
}

export const balanceApi = {
  // Get current balance
  getBalance: async (): Promise<Balance> => {
    const response = await apiClient.get<Balance>('/cabinet/balance');
    return response.data;
  },

  // Get transaction history
  getTransactions: async (params?: {
    page?: number;
    per_page?: number;
    type?: string;
  }): Promise<PaginatedResponse<Transaction>> => {
    const response = await apiClient.get<PaginatedResponse<Transaction>>(
      '/cabinet/balance/transactions',
      {
        params,
      },
    );
    return response.data;
  },

  // Get available payment methods
  getPaymentMethods: async (): Promise<PaymentMethod[]> => {
    const response = await apiClient.get<PaymentMethod[]>('/cabinet/balance/payment-methods');
    return response.data;
  },

  // Create top-up payment
  createTopUp: async (
    amountKopeks: number,
    paymentMethod: string,
    paymentOption?: string,
    customerEmail?: string,
    paymentPhone?: string,
  ): Promise<TopUpResponse> => {
    const payload: {
      amount_kopeks: number;
      payment_method: string;
      payment_option?: string;
      customer_email?: string;
      payment_phone?: string;
      language?: string;
    } = {
      amount_kopeks: amountKopeks,
      payment_method: paymentMethod,
    };
    if (customerEmail && paymentMethod === 'antilopay') payload.customer_email = customerEmail;
    if (paymentMethod === 'payhot' && paymentOption === 'sberpay' && paymentPhone)
      payload.payment_phone = paymentPhone.trim();
    if (paymentOption) {
      payload.payment_option = paymentOption;
    }
    payload.language = i18n.language || 'ru';
    const response = await apiClient.post('/cabinet/balance/topup', payload);
    return response.data;
  },

  // Keep the same attempt across network errors and reloads. A successful response
  // has a local payment ID, so the result page can follow the existing transaction.
  createSavedCardTopUp: async (amountKopeks: number, cardId: number) => {
    const key = `cabinet:yookassa:topup:${cardId}:${amountKopeks}`;
    const stored = safeSession.getItem(key)?.split('/');
    const age = Date.now() - Number(stored?.[0]);
    const checkoutId =
      stored?.[1] && age >= 0 && age < 23 * 60 * 60 * 1000 ? stored[1] : crypto.randomUUID();
    if (checkoutId !== stored?.[1]) safeSession.setItem(key, `${Date.now()}/${checkoutId}`);
    const response = await apiClient.post<TopUpResponse>('/cabinet/balance/topup/saved-card', {
      payment_method: 'yookassa',
      payment_option: 'saved_card',
      amount_kopeks: amountKopeks,
      saved_card_id: cardId,
      checkout_id: checkoutId,
    });
    safeSession.removeItem(key);
    return response.data;
  },

  // Activate promo code
  activatePromocode: async (
    code: string,
    subscriptionId?: number,
  ): Promise<{
    success: boolean;
    message?: string;
    balance_before?: number;
    balance_after?: number;
    bonus_description?: string | null;
    error?: string;
    eligible_subscriptions?: Array<{ id: number; tariff_name: string; days_left: number }>;
    code?: string;
  }> => {
    const response = await apiClient.post('/cabinet/promocode/activate', {
      code,
      ...(subscriptionId ? { subscription_id: subscriptionId } : {}),
    });
    return response.data;
  },

  // Create Telegram Stars invoice for Mini App balance top-up
  createStarsInvoice: async (
    amountKopeks: number,
  ): Promise<{
    invoice_url: string;
    stars_amount?: number;
    amount_kopeks?: number;
  }> => {
    const response = await apiClient.post('/cabinet/balance/stars-invoice', {
      amount_kopeks: amountKopeks,
    });
    return response.data;
  },

  // Get pending payments for manual verification
  getPendingPayments: async (params?: {
    page?: number;
    per_page?: number;
  }): Promise<PaginatedResponse<PendingPayment>> => {
    const response = await apiClient.get<PaginatedResponse<PendingPayment>>(
      '/cabinet/balance/pending-payments',
      {
        params,
      },
    );
    return response.data;
  },

  // Get specific pending payment details
  getPendingPayment: async (method: string, paymentId: number): Promise<PendingPayment> => {
    const response = await apiClient.get<PendingPayment>(
      `/cabinet/balance/pending-payments/${encodeURIComponent(method)}/${encodeURIComponent(paymentId)}`,
    );
    return response.data;
  },

  // Get latest pending payment by method (fallback when sessionStorage unavailable)
  getLatestPayment: async (method: string): Promise<PendingPayment> => {
    const response = await apiClient.get<PendingPayment>(
      `/cabinet/balance/pending-payments/${encodeURIComponent(method)}/latest`,
    );
    return response.data;
  },

  // Manually check payment status
  checkPaymentStatus: async (method: string, paymentId: number): Promise<ManualCheckResponse> => {
    const response = await apiClient.post<ManualCheckResponse>(
      `/cabinet/balance/pending-payments/${encodeURIComponent(method)}/${encodeURIComponent(paymentId)}/check`,
    );
    return response.data;
  },

  // Get saved payment methods (cards) for recurrent payments
  getSavedCards: async (): Promise<SavedCardsResponse> => {
    const response = await apiClient.get<SavedCardsResponse>('/cabinet/balance/saved-cards');
    return response.data;
  },

  // Unlink (delete) a saved payment method
  deleteSavedCard: async (id: number): Promise<void> => {
    await apiClient.delete(`/cabinet/balance/saved-cards/${id}`);
  },
};
