# Rayo SMS plugin for Medusa

The official [Medusa](https://medusajs.com) plugin for sending SMS notifications through the Rayo SMS Gateway API. It
adds a provider to Medusa's Notification Module, tells your customers and your team about their orders, follows each SMS
until it is delivered, and lets you see and send SMS in the Medusa admin. It is built on
[`@rayo-sms/sdk`](https://www.npmjs.com/package/@rayo-sms/sdk).

## Requirements

- Medusa 2.23.2 or later
- Node.js 22.23.4 or later
- A Rayo SMS account with an API key and a registered sender id

## Setup

Install the plugin in the folder of your Medusa application, the one with `medusa-config.ts`. Use the package manager of
your project:

```bash
npm install @rayo-sms/medusa-plugin
```

Then add the provider to the Notification Module in `medusa-config.ts`:

```ts
module.exports = defineConfig({
  // ...
  modules: [
    {
      resolve: "@medusajs/medusa/notification",
      options: {
        providers: [
          // Medusa's default provider, for the notifications in the admin.
          {
            resolve: "@medusajs/medusa/notification-local",
            id: "local",
            options: { channels: ["feed"] },
          },
          {
            resolve: "@rayo-sms/medusa-plugin/providers/rayo-sms",
            id: "rayo-sms",
            options: {
              channels: ["sms"],
              apiKey: process.env.RAYO_SMS_API_KEY,
              baseUrl: process.env.RAYO_SMS_BASE_URL,
              sender: "MyShop",
              simulate: process.env.NODE_ENV !== "production",
            },
          },
        ],
      },
    },
  ],
});
```

Your own `providers` list replaces Medusa's default one, so keep the `feed` provider and any others you use.

| Option          | Required | Description                                                                                                                        |
| --------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `channels`      | Yes      | The notification channels this provider handles. Medusa allows one provider per channel.                                           |
| `apiKey`        | Yes      | Your API key, from **Advanced → Settings** in the web application. Keep it in an environment variable.                             |
| `baseUrl`       | Yes      | The API address of your Rayo SMS business, such as `https://api.rayosms.com`. See [Support](#support) for the others.              |
| `sender`        | Yes      | The sender id to send from: one that is registered in your account. See [The default sender](#the-default-sender).                 |
| `simulate`      | No       | `true` to go through every step except delivery: nothing is sent and no credits are used. Default: `false`.                        |
| `trackDelivery` | No       | `true` to have the delivery status of every SMS reported to your store. Default: `false`. See [Delivery status](#delivery-status). |
| `callbackId`    | No       | The id of the callback that points to your store, used with `trackDelivery`. Default: your account's default callback.             |
| `templates`     | No       | SMS texts by template name. See [Templates](#templates).                                                                           |

The store does not start when a required option is missing or malformed.

While `simulate` is on, the plugin logs a warning that no SMS will be delivered. Look for it when the first SMS is sent,
not when the store starts: Medusa creates the provider only then.

## Sending an SMS

Create a notification on the `sms` channel, for example in a subscriber. The SMS is the notification's `content.text`:

```ts
import { Modules } from "@medusajs/framework/utils";

const notifications = container.resolve(Modules.NOTIFICATION);

await notifications.createNotifications({
  to: "+306900000001",
  channel: "sms",
  template: "order-shipped",
  content: { text: "Your order has shipped." },
  resource_type: "order",
  resource_id: order.id,
});
```

- **`to`** is one mobile number. Spaces, dashes, dots, slashes, parentheses and a leading `+` are fine. Anything else,
  including a list of numbers, is refused, so a shopper cannot make your store text several numbers from one phone field.
  Write a number with its country code after `+` or `00`: Rayo SMS then refuses it when it does not support the country.
  Any other number without the country code of a supported country is read as one of your account's country.
- **`from`** is optional and replaces the `sender` option for this SMS.
- **`template`** names the text to send when there is no `content.text`. See [Templates](#templates).
- **`resource_type`** and **`resource_id`** are optional. With an order's id, the SMS also shows on the order's page in the
  [admin](#your-sms-in-the-admin).

Medusa stores the API's request id as the notification's `external_id`. The notification's own `id` is sent to the API
as the client request id, so you can find the SMS from either side.

### Sending later

Give the time in `provider_data.send_at`, with its offset from UTC:

```ts
await notifications.createNotifications({
  to: "+306900000001",
  channel: "sms",
  template: "pickup-reminder",
  content: { text: "Your order waits for you at our shop." },
  provider_data: { send_at: "2027-01-15T09:30:00+02:00" },
});
```

- **The time** must be more than 5 minutes from now. The SMS goes out then, or up to 5 minutes later.
- **`external_id`** is `schedule:` and the id of the schedule, because the SMS gets its request id only when it goes out.
- **To cancel it,** use the SMS page in the [admin](#your-sms-in-the-admin).

### Templates

Instead of writing each text in your code, you can keep them in the `templates` option, under names you choose:

```ts
options: {
  // ...
  templates: {
    "order-placed": "{{name}}, we have received your order {{order.display_id}}. Total: {{total}}",
  },
}
```

A notification with that `template` and no `content.text` gets the text, filled in from its `data`:

```ts
await notifications.createNotifications({
  to: "+306900000001",
  channel: "sms",
  template: "order-placed",
  data: { name: "Maria", order: { display_id: 42 }, total: "€49.90" },
});
```

- **Placeholders** are `{{name}}`, or `{{order.display_id}}` for a value inside another. A malformed one stops the store
  from starting.
- **Every placeholder needs a text or a number.** If one is missing, the send fails and no SMS goes out.
- **Amounts are written as plain numbers**, such as `49.9`. Format prices and dates in your code, as in the example.
- **Medusa stores `data` and shows it to admin users**, so never put one-time codes or other secrets in it.
- **Be careful with text that shoppers type**, such as their name. It goes out under your sender id, to a number they
  typed as well, and a long value makes the SMS cost more. Limit its length, and leave out anything with a link.

### When a send fails

`createNotifications` throws, and Medusa stores the notification with the status `failure`. The plugin never sends an SMS
again by itself.

After a timeout, a dropped connection or a server error, the SMS may have been sent even though no answer arrived, and
the error says so. Look the SMS up by its client request id before you send it again. This matters most if you use
Medusa's `idempotency_key`: creating a notification again with the key of a failed one sends it again.

### The same text to the same number

Rayo SMS does not send the same text to the same number twice within 6 hours. Medusa still shows `success`, but no
second SMS goes out and no delivery status arrives for it. Use a different text when you test.

This does not hold for an SMS that is sent [later](#sending-later).

## Your SMS in the admin

Add the plugin to `plugins` in `medusa-config.ts`, next to the provider that you have already set up in `modules`:

```ts
module.exports = defineConfig({
  // ...
  plugins: [{ resolve: "@rayo-sms/medusa-plugin", options: {} }],
});
```

Then create the plugin's tables with `npx medusa db:migrate`, and restart the store. The admin gets:

- **An SMS page,** with every SMS that your store sent, its text and its delivery status. You can filter it by status and
  date, and search it by mobile number. SMS that your account sends from other systems are not in it.
- **The SMS of an order,** on the order's page, when the notification has the order's id (see
  [Sending an SMS](#sending-an-sms)).
- **Your balance,** on the SMS page, and a warning there and under the order list when your credits are low. You can move the
  boxes with Medusa's own layout editor.
- **The default sender and the settings of the order messages,** under **Settings → Rayo SMS**. See
  [The default sender](#the-default-sender) and [The settings page](#the-settings-page).
- **Sending,** if you turn it on. See [Sending from the admin](#sending-from-the-admin).

These screens use the API key of the provider. The texts of your SMS come from Rayo SMS each time a page opens, and a text
that Rayo SMS has masked shows as "Masked".

| Option                  | Description                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `lowCreditThreshold`    | The admin warns when your account has fewer credits than this. Default: `100`. Use `0` for no warning.                 |
| `callbackSigningSecret` | The signing secret of the callback that points to your store. See [Delivery status](#delivery-status).                 |
| `sendFromAdmin`         | `true` to let admin users write and send SMS. Default: `false`. See [Sending from the admin](#sending-from-the-admin). |
| `orderMessages`         | The SMS to send when something happens to an order. See [Order messages](#order-messages).                             |

In a store that uses Medusa's roles, the screens need the permission to read notifications. To change the settings, a user
also needs the permission to update the store, and to send or cancel an SMS, the one to create notifications. In a store
without roles, every admin user can do all of it.

### Sending from the admin

With `sendFromAdmin: true`, admin users can write an SMS to one mobile number:

- **Send SMS** is on the SMS page, on the page of an order and on the page of a customer. On the last two, the form
  already has the customer's mobile number. While you write, it shows the length and the cost.
- **Later** sends the SMS at a time that you choose, more than 5 minutes from now. Until then, it is in the list as
  "Scheduled", and **Cancel** stops it.
- **The sender** is one of the active and confirmed sender ids of your account. The form starts with
  [the default one](#the-default-sender).
- **Resend** opens the form with the number, the sender and the text of an earlier SMS, and tells you when that one may have arrived.
  An SMS that Rayo SMS did not accept has no text in the list, so write it again.
- **The page of a customer** also has the SMS that your store sent to their mobile number.

> **Every admin user can then send SMS, which use your credits,** unless your store uses Medusa's roles. That is why it is
> off by default. Even when it is off, admin users can send a test SMS from [the settings page](#the-settings-page), and
> cancel an SMS that your own code scheduled.

- **The same text to the same number** is refused within 6 hours, because Rayo SMS would not send it. Change the text, or
  send it later.
- **An SMS that you cancel in the Rayo SMS web application** stays "Scheduled" in your store until its time passes. Then
  it shows as "Not sent".
- **The store keeps the text of a scheduled SMS** until it goes out, and also if it never does. From then on, the text
  comes from Rayo SMS, like all the others.

### The default sender

The SMS go out from `sender` in the provider's options, until you choose another default sender in the admin, under
**Settings → Rayo SMS**. You can choose any active and confirmed sender id of your account. To add one, use the Rayo SMS web
application.

- **It is for the SMS that the plugin sends:** the order messages, the test SMS, and the SMS from the admin when nobody
  chooses another sender.
- **SMS that your own code sends** still go out from `sender` in the options, or from the notification's `from`.
- **Reset** goes back to `sender` in the options.
- **If the default sender stops being active and confirmed,** the SMS from it are not sent, and the settings page and the
  SMS page show a warning. The plugin never changes to another sender by itself.

## Order messages

The plugin can send an SMS when something happens to an order. All of these messages are off until you turn them on. You
can do that in the admin, on [the settings page](#the-settings-page), or in the plugin's options (see
[Your SMS in the admin](#your-sms-in-the-admin) for where they go):

```ts
plugins: [
  {
    resolve: "@rayo-sms/medusa-plugin",
    options: {
      orderMessages: {
        language: "en",
        teamNumbers: ["+306900000001"],
        placed: { to: "both" },
        shipped: true,
      },
    },
  },
],
```

| Message     | Sent when                                                                                    |
| ----------- | -------------------------------------------------------------------------------------------- |
| `placed`    | An order is placed, or a draft order becomes an order.                                       |
| `shipped`   | A fulfillment is marked as shipped. An order that ships in parts gets an SMS for each.       |
| `delivered` | A fulfillment is marked as delivered.                                                        |
| `canceled`  | An order is cancelled. If that also returns the money, no `refunded` message is sent for it. |
| `refunded`  | A payment is refunded, fully or in part.                                                     |

`true` sends the plugin's own text to the customer. An object changes that:

| Option     | Description                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------- |
| `to`       | `"customer"`, `"team"` or `"both"`. Default: `"customer"`.                                          |
| `text`     | Your own text for the customer: one for every order, or one for each language. See [Texts](#texts). |
| `teamText` | Your own text for the team, in the same way.                                                        |

Two options are for all the messages:

| Option        | Description                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------------- |
| `language`    | The language of the team's SMS, and of orders whose own language has no text. Default: `"en"`.                  |
| `teamNumbers` | The mobile numbers of your team, with `+` and the country code. Each gets an SMS of its own, with its own cost. |

- **If your own code already sends an SMS for one of these events,** remove it before you turn the message on.
  Otherwise your customers get two.
- **The customer's number** is the phone of the shipping address, or of the billing address when that one has no valid
  mobile number. A number without a country code is read as one of the address's country. With no valid mobile number,
  nothing is sent and the store's log has a warning.
- **Nothing goes to the customer** when the order, the shipment or the delivery was set not to notify them. The team
  still gets its SMS.
- **An SMS is never sent twice,** so one that failed is not tried again. The store's log has the error.

### Texts

The plugin has its own texts in English (`en`) and Greek (`el`), and picks the one in the order's language. To change
one of them, or to add a language:

```ts
shipped: {
  text: {
    en: "MyShop: order {{order.display_id}} is on its way.[[ Track it: {{tracking.url}}]]",
    de: "MyShop: Bestellung {{order.display_id}} ist unterwegs.",
  },
},
```

One text without a language, `text: "..."`, goes to every customer.

| Placeholder               | Value                                                                   | In                     |
| ------------------------- | ----------------------------------------------------------------------- | ---------------------- |
| `{{order.display_id}}`    | The number of the order                                                 | Every text             |
| `{{order.total}}`         | The total of the order with its currency, such as `€49.90`              | Every text             |
| `{{customer.first_name}}` | The first name in the address                                           | Every text             |
| `{{tracking.number}}`     | The tracking number                                                     | `shipped`, `delivered` |
| `{{tracking.url}}`        | The tracking page, when its address starts with `http://` or `https://` | `shipped`, `delivered` |
| `{{refund.amount}}`       | The amount of the refund with its currency                              | `refunded`             |

- **`[[ ... ]]` marks a part that may be left out.** It is, when one of its placeholders has no value. Without the
  brackets, the SMS is not sent and the store's log has a warning. Use them for the tracking number, the tracking page
  and the first name, because not every order has them.
- **The first name is cleaned,** because shoppers type it themselves: only letters, apostrophes and hyphens stay, up to
  30 characters, so it cannot have a link in it.
- **Greek and length:** an SMS of up to 70 characters keeps its Greek as you wrote it. In a longer one, Greek arrives in
  capitals without accents.

A wrong option, such as an unknown placeholder, stops the store from starting.

### The settings page

In the admin, **Settings → Rayo SMS** has the same settings under **Order messages**, for people who don't work with the code. While you write a
text, you see it with example values, its length and its cost. **Send test** sends it to a mobile number of your choice,
before you save it. In a store with `simulate` on, the test is simulated too.

**What you save on the page replaces `orderMessages` in `medusa-config.ts`:**

- **It replaces one part at a time:** the message that you saved, with its switch, recipients and texts, or the language
  and the team's numbers. The rest still comes from `medusa-config.ts`.
- **A later change in `medusa-config.ts` has no effect on a part that was saved.** The page marks these parts with
  "Replaces medusa-config.ts", and the store's log names them when the store starts.
- **Reset** deletes what was saved, and the part comes from `medusa-config.ts` again. A message that isn't there is off.

A change on the page applies from the next order event, without a restart. If a later change in `medusa-config.ts` makes a
saved message impossible to send, for example because the team has no numbers any more, that message is not sent, and the
page and the store's log say why.

### What they cost

Within a minute after the store starts, its log has the length and the cost of each message that is on:

```text
Rayo SMS: 'shipped' to the customer in 'en' has about 56 characters, 1 SMS part(s), and costs about 1 credit(s) in your account's country.
```

It is an estimate, with example values of an ordinary length. Nothing is sent for it.

## Delivery status

In Medusa, a notification with the status `success` was accepted by Rayo SMS, which does not mean that it was delivered.
To know whether it was, add the plugin to `plugins` (see [Your SMS in the admin](#your-sms-in-the-admin)). Every 15
minutes it asks Rayo SMS about the SMS of the last three days that have no final status yet.

To know it at once, also let Rayo SMS call your store each time the status of an SMS changes:

1. In the web application, go to **Advanced → Settings → Callbacks** and click **Add a callback**. Set **Enabled** to
   **Yes** and the URL to `https://<your-medusa-server>/hooks/rayo-sms/delivery-status`, and click **Save**. The address
   must be reachable from the internet.
2. Open the callback that you added, and copy its id and its signing secret.
3. In `medusa-config.ts`, give the plugin the signing secret:

   ```ts
   module.exports = defineConfig({
     // ...
     plugins: [
       {
         resolve: "@rayo-sms/medusa-plugin",
         options: { callbackSigningSecret: process.env.RAYO_SMS_CALLBACK_SIGNING_SECRET },
       },
     ],
   });
   ```

4. In the provider's options, set `trackDelivery: true` and `callbackId` to the id that you copied.
5. Restart the store.
6. Open the callback again and click **Test**. It succeeds when your store accepts the signed test callback,
   even if the callback is disabled, so check that **Enabled** is **Yes**.

> **Always set `callbackId`.** Without it, Rayo SMS reports to your account's default callback. If that belongs to
> another system, the reports go there and your store gets none.

An id that is not one of your callbacks makes every send fail. To stop the reports, disable the callback: the SMS are
still sent. Don't delete it while `callbackId` has its id, because then no SMS is sent until you change or remove
`callbackId`.

The plugin refuses a callback that does not have a valid signature or that was sent more than five minutes ago, so keep
your server's clock right. If a proxy in front of your store changes the path of the address, the signature does not
match. The store's log has a warning about refused callbacks, at most one a minute.

### Changing the signing secret

A callback has one signing secret at a time, so change it by moving to a second callback. This way no report is lost:

1. Add another callback with the same URL, and copy its id and its signing secret.
2. Give the plugin both secrets, `callbackSigningSecret: [oldSecret, newSecret]`, set `callbackId` to the new id, and
   restart the store.
3. When the SMS that you sent before the change have their final status, delete the old callback and remove its secret.

### Reacting to a status

The plugin emits `rayo_sms.status_updated` when the status of an SMS changes, whether a callback or its own question to
Rayo SMS brought it. Use the status in the event: the stored one can be a moment behind. For example, in
`src/subscribers/sms-status.ts`:

```ts
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

export default async function smsStatusUpdated({
  event: { data },
  container,
}: SubscriberArgs<{ notification_id: string; status: string; error_description: string | null }>) {
  if (data.status === "not_delivered" || data.status === "failure") {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`The SMS of ${data.notification_id} was not delivered.`);
  }
}

export const config: SubscriberConfig = { event: "rayo_sms.status_updated" };
```

| Status             | Meaning                                              |
| ------------------ | ---------------------------------------------------- |
| `sent`             | Sent out, waiting for the delivery report.           |
| `delivered`        | Delivered to the phone.                              |
| `not_delivered`    | Sent out, but not delivered.                         |
| `unknown_delivery` | Sent out, but whether it was delivered is not known. |
| `failure`          | Every attempt to send it failed.                     |
| `processing_error` | It could not be processed, and was not sent.         |

### Looking a status up

The plugin keeps the latest status of each SMS, without its text or mobile number:

```ts
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

const query = container.resolve(ContainerRegistrationKeys.QUERY);

const { data } = await query.graph({
  entity: "rayo_sms_delivery",
  fields: ["status", "error_description", "status_updated_at"],
  filters: { notification_id: notification.id },
});
```

There is nothing to find until Rayo SMS reports the first status.

## Support

- **Using or installing the plugin:** write to <support@rayosms.com> or use our
  [contact form](https://app.rayosms.com/contact_us?locale=en).
- **A bug or an idea:** open an [issue](https://github.com/Rayo-SMS/rayo-sms-medusa-plugin/issues). Leave out API keys,
  mobile numbers and message texts, because issues are public.
- **Your account,** such as credits, sender ids or API keys: contact the Rayo SMS business you have the account with. It
  is the one whose address you use as `baseUrl`:

| Business                                   | `baseUrl`                   | Email                   | Contact form                                       |
| ------------------------------------------ | --------------------------- | ----------------------- | -------------------------------------------------- |
| [rayo.gr](https://www.rayo.gr)             | `https://sms-api.rayo.gr`   | <support@rayo.gr>       | [Contact us](https://sms.rayo.gr/contact_us)       |
| [rayosms.com](https://www.rayosms.com)     | `https://api.rayosms.com`   | <support@rayosms.com>   | [Contact us](https://app.rayosms.com/contact_us)   |
| [rayosms.nl](https://www.rayosms.nl)       | `https://api.rayosms.nl`    | <support@rayosms.nl>    | [Contact us](https://app.rayosms.nl/contact_us)    |
| [rayosms.co.uk](https://www.rayosms.co.uk) | `https://api.rayosms.co.uk` | <support@rayosms.co.uk> | [Contact us](https://app.rayosms.co.uk/contact_us) |

## Versions

Until version 1.0, a new minor version, such as 0.2.0, may change the plugin's options or behaviour. Read
[CHANGELOG.md](CHANGELOG.md) before you upgrade.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up the project, run the checks and release.

## Licence

[MIT](LICENSE)
