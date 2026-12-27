import type { OrderMessage } from "./order-messages";

type Texts = Record<OrderMessage, Record<string, string>>;

/**
 * The plugin's own texts for customers.
 *
 * Most fit in one part. An SMS of up to 70 characters keeps its Greek as it is written; in a longer
 * one Greek arrives in capitals without accents. None has the shopper's name, which they type.
 */
export const CUSTOMER_TEXTS: Texts = {
  placed: {
    en: "We have received your order {{order.display_id}}. Thank you!",
    el: "Λάβαμε την παραγγελία {{order.display_id}}. Ευχαριστούμε!",
  },
  shipped: {
    en: "Your order {{order.display_id}} has shipped.[[ Tracking number: {{tracking.number}}]]",
    el: "Η παραγγελία {{order.display_id}} στάλθηκε.[[ Αρ. αποστολής: {{tracking.number}}]]",
  },
  delivered: {
    en: "Your order {{order.display_id}} has been delivered. Thank you!",
    el: "Η παραγγελία {{order.display_id}} παραδόθηκε. Ευχαριστούμε!",
  },
  canceled: {
    en: "Your order {{order.display_id}} has been cancelled.",
    el: "Η παραγγελία {{order.display_id}} ακυρώθηκε.",
  },
  refunded: {
    en: "We have refunded {{refund.amount}} for your order {{order.display_id}}.",
    el: "Επιστρέψαμε {{refund.amount}} για την παραγγελία {{order.display_id}}.",
  },
};

/** The plugin's own texts for the store's team. */
export const TEAM_TEXTS: Texts = {
  placed: {
    en: "New order {{order.display_id}}: {{order.total}}",
    el: "Νέα παραγγελία {{order.display_id}}: {{order.total}}",
  },
  shipped: {
    en: "Order {{order.display_id}} has shipped.",
    el: "Η παραγγελία {{order.display_id}} στάλθηκε.",
  },
  delivered: {
    en: "Order {{order.display_id}} has been delivered.",
    el: "Η παραγγελία {{order.display_id}} παραδόθηκε.",
  },
  canceled: {
    en: "Order {{order.display_id}} has been cancelled.",
    el: "Η παραγγελία {{order.display_id}} ακυρώθηκε.",
  },
  refunded: {
    en: "Order {{order.display_id}}: {{refund.amount}} refunded.",
    el: "Παραγγελία {{order.display_id}}: επιστροφή {{refund.amount}}.",
  },
};
