import Medusa from "@medusajs/js-sdk";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

/** Calls the store as the signed-in admin user, with the same settings as Medusa's own pages. */
export const sdk = new Medusa({
  baseUrl: __BACKEND_URL__ ?? "/",
  auth: {
    type: __AUTH_TYPE__ ?? "session",
    jwtTokenStorageKey: __JWT_TOKEN_STORAGE_KEY__ || undefined,
  },
});

export interface Sms {
  id: string;
  to: string;
  /** Its sender, `null` when it is not known. */
  from: string | null;
  order_id: string | null;
  order_display_id: number | null;
  status: string;
  error_description: string | null;
  status_updated_at: string | null;
  created_at: string;
  /** When a scheduled SMS goes out. */
  send_at: string | null;
  text: string | null;
  text_masked: boolean;
}

export interface SmsPage {
  messages: Sms[];
  count: number;
  texts_available: boolean;
}

export interface SmsQuery {
  limit: number;
  offset?: number;
  q?: string;
  status?: string;
  order_id?: string;
  date_from?: string;
  date_to?: string;
}

export function useSms(query: SmsQuery, enabled = true) {
  return useQuery({
    queryKey: ["rayo-sms", "messages", query],
    queryFn: () => sdk.client.fetch<SmsPage>("/admin/rayo-sms/messages", { query: { ...query } }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useBalance() {
  return useQuery({
    queryKey: ["rayo-sms", "balance"],
    queryFn: () =>
      sdk.client.fetch<{ credits: number | null; is_low: boolean }>("/admin/rayo-sms/balance"),
    staleTime: 60_000,
  });
}
