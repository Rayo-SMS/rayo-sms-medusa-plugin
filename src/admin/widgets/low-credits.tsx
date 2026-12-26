import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { LowCreditsAlert } from "../components/low-credits-alert";

/** The orders are what a merchant opens every day, so a low balance shows there too. */
const LowCreditsWidget = () => {
  return <LowCreditsAlert />;
};

export default LowCreditsWidget;

// The id keeps the place that a merchant gives the box on the page.
export const config = defineWidgetConfig({ id: "rayo-sms:low-credits", zone: "order.list.before" });
