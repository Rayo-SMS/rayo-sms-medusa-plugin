# Changelog

All notable changes to the Rayo SMS plugin for Medusa are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Each release sets `version` in `package.json` and is tagged
in git (e.g. `v1.0.0`).

## [Unreleased]

## [0.7.0] - 2026-12-27

Choose the sender of your SMS in the Medusa admin.

### Added

- A **Sender** list in the form for sending an SMS, with the active and confirmed sender ids of your account. **Resend**
  starts with the sender of the earlier SMS.
- A default sender on the settings page, for the order messages, the test SMS and the SMS that you send from the admin.
  Until somebody saves one, they go out from `sender` in `medusa-config.ts`, as before. SMS that your store's own code
  sends still do, also after that.
- A warning on the settings page and on the SMS page when the default sender is not active and confirmed any more.

## [0.6.0] - 2026-12-27

Send an SMS from the Medusa admin, now or later.

### Added

- The `sendFromAdmin` option, which lets admin users write and send SMS. **It is off until you turn it on,** because every
  admin user can then send, unless your store uses Medusa's roles.
- **Send SMS** on the SMS page and on the pages of orders and customers, with the length and the cost of the text. It
  sends the SMS now, or at a time that you choose.
- **Resend** next to each SMS. It warns you when the first one may have arrived.
- **Cancel** next to each SMS that waits for its time, and the statuses "Scheduled" and "Canceled" in the list.
- `send_at` in a notification's `provider_data`, to send an SMS later from your own code.

### Changed

- **Run `npx medusa db:migrate` when you update,** because the plugin has a new table. Until you do, the lists of SMS in
  the admin do not load, and no delivery status is stored.

## [0.5.0] - 2026-12-27

Edit the order messages in the Medusa admin, without touching the code.

### Added

- A settings page in the admin, under **Settings → Rayo SMS**, where you turn each order message on or off, choose who
  gets it, write its texts in any language, and set the store's language and the team's numbers. It shows each text with
  example values, its length and its cost.
- A button on that page that sends a test SMS to a mobile number of your choice.

### Changed

- **Run `npx medusa db:migrate` when you update,** because the plugin has a new table. Until you do, no order message is
  sent.
- What you save on the settings page replaces the same part of `orderMessages` in `medusa-config.ts`. Until somebody saves
  there, your messages stay as they are.

## [0.4.0] - 2026-12-27

Ready-made order messages: tell your customers, your team or both when an order is placed, shipped, delivered, cancelled
or refunded.

### Added

- The `orderMessages` option, which sends an SMS when something happens to an order. **Every message is off until you turn
  it on**, so updating the plugin sends nothing new. The texts are in English and Greek, picked by the order's language,
  and you can change them or add languages.
- The store's log has the length and the estimated cost of each order message that is on, within a minute after the store
  starts.

### Changed

- The plugin now needs version 0.4 of `@rayo-sms/sdk`, and `libphonenumber-js`, which reads the phone of an address with
  its country. Your package manager installs both.

## [0.3.1] - 2026-12-27

Mobile numbers of countries that Rayo SMS does not support are refused, and refused numbers stay out of the log.

### Fixed

- **An SMS to a country that Rayo SMS does not support could go to somebody else.** The plugin removed the leading `+`
  of a number, so Rayo SMS took a number such as `+33600000001` for one of your account's country. It now keeps the `+`,
  and Rayo SMS refuses the number.
- The store's log no longer gets the mobile number of a notification that Rayo SMS refuses because of its number. Rayo
  SMS now refuses an SMS to a number that is not valid, and its answer names the number.
- The hint of "Not sent", in the admin, no longer mentions numbers that are not valid. Such an SMS shows as "Send
  failed".

## [0.3.0] - 2026-12-27

Your SMS in the Medusa admin: see what your store sent, whether it arrived, and how many credits are left.

### Added

- Your SMS in the Medusa admin, for stores that have the plugin in `plugins`: a page with every SMS that the store sent,
  its text and its delivery status, with filters and a search by mobile number; the SMS of an order on the order's page,
  when the notification has the order's `resource_type` and `resource_id`; and your balance, with a warning when it is
  below the new `lowCreditThreshold` option (100 credits by default).
- A job that asks Rayo SMS every 15 minutes about the SMS without a final status. A callback that got lost no longer
  leaves an SMS without its status, and stores without a callback get the statuses too. It emits the same
  `rayo_sms.status_updated` event, which can now also have the status `processing_error`.
- The README lists the API address and the support contacts of [rayosms.co.uk](https://www.rayosms.co.uk), our business
  in the United Kingdom.

### Changed

- The packages of the Medusa admin that the screens use, such as `@medusajs/ui`, `react` and `@tanstack/react-query`, are
  new peer dependencies. A Medusa application already has them.

## [0.2.0] - 2026-12-14

Delivery tracking: know whether each SMS reached the phone.

### Added

- Delivery tracking: the plugin can take Rayo SMS's delivery status callbacks at `/hooks/rayo-sms/delivery-status`,
  check their signature, store the latest status of each SMS, and emit `rayo_sms.status_updated` when it changes. To use
  it, add a callback for your store to your Rayo SMS account, add the plugin to `plugins` with its
  `callbackSigningSecret`, set the provider's new `trackDelivery` and `callbackId` options, and run
  `npx medusa db:migrate`. Stores that change nothing work as before.

## [0.1.0] - 2026-12-12

The first release: send SMS from a Medusa store.

### Added

- A provider for Medusa's Notification Module that sends SMS through the Rayo SMS Gateway API, set up with your API key,
  the API base URL and a sender id. The store does not start when one of them is missing.
- The text of an SMS comes from the notification's `content.text`, or from the `templates` option, with placeholders such
  as `{{order.display_id}}` that are filled from the notification's `data`. A placeholder without a value fails the send.
- `simulate` goes through every step except delivery, so nothing is sent and no credits are used.
- A notification goes to exactly one mobile number, so that a shopper cannot make the store text several numbers from one
  phone field.
- Medusa stores the API's request id as the notification's `external_id`, and the API gets the notification's `id` as the
  client request id.
- The plugin never repeats a failed send by itself. When an SMS may have been sent although no answer arrived, the error
  says so.

[Unreleased]: https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/compare/v0.7.0...HEAD
[0.7.0]: https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/releases/tag/v0.1.0
