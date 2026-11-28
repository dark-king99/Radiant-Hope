# Payment provider evaluation

Research date: 19 November 2026. This is a public-source assessment, not an
onboarding approval, quote, legal opinion, or proof that a particular merchant
account is eligible. Features advertised generally do not establish that they
are enabled for a Liberia-registered retail business or its bank account.
Do not transmit bank details or identity documents until a provider's identity
and secure onboarding process have been independently confirmed.

## Result and evidence standard

**No provider has been verified to meet the complete requirement.** BanffPay
and Orange Money are promising candidates for local acceptance, but need
merchant-specific confirmation. Rapyd's public activation list does not list
Liberia. A distinct entity called "ExpressPay Liberia" could not be reliably
identified; Ghana's expressPay is not proof of such an entity.

The table evaluates Radiant Hope's requirements, not merely whether a provider
advertises a generic feature somewhere:

- **Confirmed**: an official source explicitly documents the capability in
  the relevant jurisdiction, subject to normal application approval.
- **Not supported**: an official source explicitly excludes the capability.
  Absence from a list alone is not conclusive.
- **Conditional**: some relevant official evidence exists, but account
  eligibility, configuration, contract terms, or the exact payment/settlement
  corridor must be confirmed.
- **Unverified**: the necessary supporting evidence could not be established.

| Requirement | ExpressPay Liberia / Ghana expressPay | Rapyd | BanffPay Liberia | Orange Money Liberia |
|---|---|---|---|---|
| Liberian business onboarding | Unverified: identity and eligibility | Unverified: Liberia absent from published activation list | Conditional: Liberia business API advertised, individual approval required | Conditional: merchant program exists, individual approval and web-pay access required |
| International Visa | Unverified for Liberian merchant; Ghana expressPay advertises Visa | Unverified for Liberian merchant | Unverified | Unverified |
| International Mastercard | Unverified for Liberian merchant; Ghana expressPay advertises Mastercard | Unverified for Liberian merchant | Unverified | Unverified |
| International customers | Unverified for Liberian merchant | Unverified for Liberian merchant | Conditional: regional cross-border network advertised; buyer corridors unknown | Unverified for buyers outside Liberia |
| Local Liberian payments | Unverified | Conditional: Rapyd advertises Liberian e-wallets; named methods and merchant eligibility unknown | Conditional: local acceptance advertised; exact rails/account approval unknown | Confirmed: local Orange Money merchant program; web integration conditional |
| Liberian mobile money | Unverified | Conditional: e-wallets advertised, specific operators unknown | Conditional: mobile-first rails advertised; specific Liberian operators unknown | Confirmed: Orange Money merchants; web-pay access conditional |
| Liberian bank payouts or settlement | Unverified | Conditional: Liberia payout coverage is advertised, but bank details, merchant eligibility and settlement distinction require confirmation | Conditional: consolidated settlements and payouts advertised; bank destinations unknown | Conditional: merchant agreement describes bank-account settlement; specific banks and current terms unknown |
| USD settlement to a Liberian bank | Unverified | Unverified | Unverified: consumer USD account claims are not merchant bank-settlement proof | Unverified |
| LRD settlement to a Liberian bank | Unverified | Unverified | Unverified | Unverified |
| Payment API | Unverified for an ExpressPay Liberia entity; Ghana expressPay's merchant API is documented | Confirmed generally; Liberian merchant access unverified | Conditional: Liberia pay-in/pay-out API announced; integration specifications and eligibility unverified | Conditional: Orange web-payment API and Liberia availability described; merchant access must be confirmed |
| Refund support | Unverified for Liberian merchant | Confirmed generally; Liberian merchant and payment-method availability unverified | Unverified | Unverified for web merchant transaction refunds |
| Webhooks | Unverified for Liberian merchant | Confirmed generally; Liberian merchant access unverified | Unverified | Unverified for Liberia |

### ExpressPay

[Ghana expressPay](https://expresspaygh.com/company) describes itself as a
Ghana e-commerce processor supporting Visa, Mastercard and mobile money.
Its [developer portal](https://developers.expresspaygh.com/docs) publishes an
API. Neither establishes that the requested "ExpressPay Liberia" exists as
the same organization, onboards a Liberia-incorporated company, accepts
Liberian mobile money, or settles into a Liberian bank. Do not equate Ghana
coverage with Liberia coverage. Fees, settlement intervals, named banks,
currencies, international customer coverage, refunds, chargebacks and KYB
requirements for this merchant remain unverified. Ask the business for a
provider legal name and official Liberian contact if it has one.

### Rapyd

Rapyd's [Liberia country page](https://www.rapyd.net/network/country/liberia/)
mentions e-wallet collection and disbursements, but refers users to its portal
for specific methods. The general
[account activation list](https://paligo-assets.rapyd.net/en/account-activation.html)
states that account holders must be domiciled in a listed country and does
not list Liberia. This is a significant onboarding obstacle, not conclusive
proof that no custom arrangement exists: ask Rapyd for a written answer.
Bank payout to a Liberian beneficiary is not equivalent to merchant settlement
to Radiant Hope's Liberian bank account, and the currency, FX and fees are
unverified. Generic [refund](https://docs.rapyd.net/en/refunds-369210.html),
[webhook](https://docs.rapyd.net/en/webhook-format.html), and
[payout](https://docs.rapyd.net/en/create-a-payout.html) documentation does not
establish eligibility for this merchant. Rapyd describes KYB and approval in
its activation documentation. Its [pricing page](https://www.rapyd.net/products/pricing/)
does not provide an applicable Liberia merchant quote; fees, payout fees,
settlement schedule and dispute terms require a written offer.

### BanffPay Liberia

BanffPay [announces a Liberia PSP license and unified API](https://www.banffpay.com/blogs/banffpay-launches-unified-payment-services-liberia)
for local collections, cross-border payouts and consolidated settlement. This
is a provider claim, not independent verification of its current license,
specific acquiring partners or Radiant Hope's eligibility. Request current
regulatory confirmation, API documentation, webhook verification requirements,
and explicit coverage of international Visa/Mastercard, Liberian wallet
operators, accepted customer countries, individual banks and settlement
currencies. Obtain written fees, settlement schedule, FX terms, refund and
dispute rules, and the complete KYB checklist.

### Orange Money Liberia

Orange Liberia's [merchant page](https://www.orange.com.lr/en/become-an-orange-money-merchant.html)
offers local merchant registration; Orange Developer's
[web-pay FAQ](https://developer.orange.com/apis/om-webpay/faq) identifies
Liberia as a service country, and its
[overview](https://developer.orange.com/apis/om-webpay) describes a merchant
application and OTP customer flow. The developer FAQ was available in search
index results but returned HTTP 403 to direct retrieval, so confirm the current
Liberian web-pay conditions directly. Orange's published
[merchant agreement](https://www.orange.com.lr/personal/resources/other/Merchant_Agreement_new.pdf)
describes transferring a merchant wallet balance to the merchant's bank
account under agreed terms. Its existence does not establish eligible banks,
USD/LRD support, current fees, or Radiant Hope's contract. This is a local
wallet option, not evidence of international card acquiring. Verify refunds,
chargeback/dispute handling, callback authentication, settlement intervals,
and KYB with Orange.

## Provider questionnaire and launch gates

Obtain written merchant-specific answers before choosing an adapter:

1. Is a Liberia-registered retailer of physical goods eligible, and what legal
   entity, beneficial-owner, identity, tax and bank documents are required?
2. Which customer countries, card issuers, Visa/Mastercard products, fraud
   checks and 3-D Secure flows are supported? Which Liberian mobile-money and
   bank-transfer rails are supported?
3. Is the merchant's named Liberian commercial bank eligible for **merchant
   settlement**, not merely as a payout beneficiary? Which banks, USD and LRD
   accounts, fees, reserves and settlement schedules apply?
4. State payment, transaction and settlement currencies separately, the FX
   source, exchange rate, markup, quote expiry and any forced conversion.
5. Provide current processing, payout, FX, refund and chargeback fees, minimums,
   limits, reserves, refund and dispute procedures, and payout reconciliation
   information.
6. Supply sandbox and production API specifications, authentication, callback
   signature verification, retries, event identifiers, idempotency, payment
   verification, refunds and payout reporting. Confirm a production account can
   use them.

Separately, Radiant Hope must configure shipping coverage/rates, tax treatment,
base and accepted currencies, notification delivery, and legal/compliance
review. A rate source must be identified before quoting any FX conversion.
Avoid storing raw card data; favor an approved provider-hosted payment flow.

## Current implementation and non-production status

BanffPay is the selected candidate, not an approved or operational provider.
The local configuration can select `PAYMENT_PROVIDER=banffpay`; this only changes
the reported readiness requirements and cannot enable payments. An unrecognized
provider is rejected instead of silently selecting a fallback.

Checkout remains disabled. The existing provider interface is a placeholder;
there is no approved provider adapter, authenticated webhook, reliable event
ledger, production checkout, currency conversion, payout synchronization, or
refund integration. Owner-entered payment and refund references no longer mark
transactions as verified. Previously created records, if any, may have been
marked verified by the old manual flow: reconcile them independently with
provider/bank records before relying on order status, inventory or reports.

After provider approval, implementation must atomically reserve inventory,
use server-side totals and idempotent order/payment creation, verify signed
provider events and/or authoritative server-to-server status, match account,
amount and currency, handle duplicate and out-of-order events, and reconcile
late payment or expired reservation cases. Refund and payout states must follow
provider-confirmed events, not a browser return. Audit, notification delivery,
reconciliation, test-mode isolation, secret rotation, and failure recovery
must be tested before production release.

## BanffPay integration handoff

The provider's public announcement describes the unified API but does not
specify a merchant integration protocol. Before implementing an adapter,
obtain the official merchant API specification or provider-issued developer
portal access, including sandbox and production endpoints, authentication,
checkout creation and status APIs, and webhook signature and retry rules.
Request merchant-specific written confirmation of eligibility, supported
methods and currencies, and settlement to the business's Liberian bank.
Do not paste production keys or bank credentials into chat or source code;
configure secrets through an approved secret-management mechanism.

The [provider announcement](https://www.banffpay.com/blogs/banffpay-launches-unified-payment-services-liberia)
lists `care@banffy.ca` as a contact. Independently confirm the contact and
secure onboarding channel before sending sensitive business information.
