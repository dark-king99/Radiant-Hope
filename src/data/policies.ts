export type PolicySection = { heading: string; paragraphs?: string[]; items?: string[] };

export type Policy = {
  slug: string;
  title: string;
  summary: string;
  sections: PolicySection[];
};

/**
 * Business details that are not decided yet. Anything inside square brackets is rendered as a
 * highlighted placeholder on the page so it cannot be missed. Replace these before launch.
 */
export const business = {
  name: "Radiant Hope Store",
  legalName: "[registered business name]",
  address: "[registered business address]",
  email: "[store contact email]",
  securityEmail: "[security contact email]",
  privacyEmail: "[privacy contact email]",
  country: "[country of registration]",
  governingLaw: "[governing law and courts]",
  currency: "[store currency]",
  merchantOfRecord: "[payment provider / merchant of record, if used]",
};

/** Flip to true once a qualified lawyer has reviewed these policies for the markets you sell in. */
export const POLICIES_REVIEWED = false;
export const POLICIES_UPDATED = "17 November 2026";

const b = business;

export const policies: Policy[] = [
  {
    slug: "terms",
    title: "Terms of use and shopping policy",
    summary: "The rules for using this website and buying from us: orders, prices, payment, and what happens when something goes wrong.",
    sections: [
      {
        heading: "Who we are",
        paragraphs: [
          `${b.name} is a single online store run by ${b.legalName} (“we”, “us”), registered in ${b.country}, at ${b.address}. You can reach us at ${b.email}.`,
          "By browsing the site, creating an account or placing an order you agree to these terms and to the other policies linked from the footer. If you do not agree, please do not use the site.",
        ],
      },
      {
        heading: "What we sell",
        paragraphs: [
          "We sell everyday goods in five categories: clothing, food and groceries, bodycare, household goods and footwear. Different categories carry different rules for returns, safety and delivery; those are set out in the Returns, Shipping, Warranty and Product safety policies.",
          "Photographs may be illustrative. Colours can vary by screen, and handmade or natural products can vary slightly from the picture.",
        ],
      },
      {
        heading: "Your account",
        items: [
          "You must give accurate information and keep your password private. You are responsible for activity under your account.",
          "You must be at least 18, or have a parent or guardian place the order for you.",
          "Staff accounts are issued only by the store owner and are for running the store. They must never be shared.",
          "We may suspend or close an account that breaks these terms or the Acceptable use policy.",
        ],
      },
      {
        heading: "Orders and contract",
        paragraphs: [
          "Placing an order is an offer to buy. A contract is formed only when we send an order confirmation. We may decline or cancel an order before dispatch, for example if an item is out of stock, a price was listed in error, we cannot verify the payment or delivery details, or we suspect fraud. If we cancel after you have paid, we refund you in full.",
        ],
      },
      {
        heading: "Prices, taxes and currency",
        items: [
          `Prices are shown in ${b.currency}. The total, including any shipping, discount and applicable tax, is shown before you pay.`,
          "Sales tax, VAT or GST is charged where the law of the delivery destination requires it. For orders shipped across borders, import duties and customs clearance fees may apply; see the Shipping policy for who pays them.",
          "Promotion codes are limited to the stated products, dates and number of uses, cannot be exchanged for cash, and may be withdrawn if misused.",
        ],
      },
      {
        heading: "Payment and merchant of record",
        paragraphs: [
          `Payments are handled by ${b.merchantOfRecord}. We do not see or store your full card number. Where a merchant of record is used, it processes the payment, may appear on your statement, and handles the tax and consumer-payment obligations it is responsible for. We remain responsible for the goods, delivery and returns.`,
          "Online checkout is not open yet. Until it is, orders cannot be paid for through this site.",
          "We may ask for additional verification, and may delay or refuse an order flagged by our fraud checks or by the payment provider.",
        ],
      },
      {
        heading: "Delivery, risk and ownership",
        paragraphs: [
          "Delivery is covered by the Shipping policy. Risk of loss passes to you when the goods are delivered to the address you gave. Ownership passes when we have received full payment.",
        ],
      },
      {
        heading: "Your rights",
        paragraphs: [
          "Nothing in these terms limits rights you have under consumer law that cannot be excluded, including any right to goods that are of satisfactory quality, fit for purpose and as described, and any statutory cancellation or return right for distance sales in your country.",
          "Our Returns and Warranty policies describe what we do in addition to those rights.",
        ],
      },
      {
        heading: "Intellectual property and reviews",
        paragraphs: [
          "The site, brand, text, layout and original images belong to us or our licensors. Photographs shown as stock stand-ins are credited on the photo credits page and are not photographs of our products.",
          "If you post a review you keep ownership but give us a free, worldwide licence to display it. Reviews must be honest, about a product you bought or used, and must follow the Acceptable use policy. We may remove reviews that do not.",
        ],
      },
      {
        heading: "Limits on our liability",
        paragraphs: [
          "We are liable for what the law says we must be, including death or personal injury caused by our negligence, fraud, and anything else that cannot lawfully be limited. Otherwise, to the extent the law allows, we are not liable for indirect or consequential loss, and our total liability for any order is limited to the price you paid for it.",
          "The site is provided “as available”. We try to keep it running but do not promise it will be uninterrupted or error-free.",
        ],
      },
      {
        heading: "Changes, disputes and governing law",
        paragraphs: [
          "We may update these terms; the date at the top shows the latest version, and orders are governed by the version in force when you ordered. If you have a complaint, write to us first at " + b.email + " and we will respond promptly and try to settle it fairly.",
          `These terms are governed by ${b.governingLaw}. If you are a consumer, you also keep the protection of the mandatory consumer law of the country where you live.`,
        ],
      },
    ],
  },
  {
    slug: "privacy",
    title: "Privacy policy",
    summary: "What personal information we collect, why we use it, who sees it, how long we keep it, and the choices you have.",
    sections: [
      {
        heading: "Who is responsible",
        paragraphs: [
          `${b.legalName} operates ${b.name} and is the controller of your personal data. Questions or requests: ${b.privacyEmail}.`,
        ],
      },
      {
        heading: "What we collect",
        items: [
          "Account details: name, email address, optional phone number, and a password that we store only as a salted scrypt hash, never in readable form.",
          "Order details: items, delivery and billing addresses, contact email and phone for the order, order history, refunds, and notes about the order.",
          "Cart and wishlist: saved so your bag follows you. Guests are given a random identifier stored in a cookie.",
          "Reviews and messages you send us.",
          "Technical data needed to keep you signed in and keep the service safe, such as a session record, request logs and rate-limit counters.",
          "Payment information is collected by the payment provider, not by us. We receive a reference, the amount, the status and, where provided, the last digits of the card.",
        ],
      },
      {
        heading: "Why we use it, and our legal basis",
        items: [
          "To take, deliver and support your orders, and to handle returns and refunds (performing a contract).",
          "To run your account and keep it secure, to prevent fraud and abuse, and to find and fix faults (our legitimate interests).",
          "To meet tax, accounting, sanctions and consumer-law obligations (legal obligation).",
          "To send you marketing email only if you opt in, which you can withdraw at any time (consent). Order and security messages are not marketing.",
        ],
      },
      {
        heading: "Who we share it with",
        items: [
          "Our payment provider or merchant of record, to take payment, prevent fraud and handle chargebacks.",
          "Carriers and delivery partners, who need your name, address and contact details to deliver.",
          "Hosting, database, email and security providers acting on our instructions.",
          "Authorities, courts and payment networks where the law requires or to protect against fraud and illegal activity.",
          "Store staff, who only see what their role needs. Revenue, reports and settings are visible to the owner alone.",
          "We do not sell your personal data and do not use it for third-party advertising.",
        ],
      },
      {
        heading: "International transfers",
        paragraphs: [
          "Because customers and providers are in different countries, your data may be processed outside your country. Where the law requires, we rely on an approved transfer mechanism such as adequacy decisions or standard contractual clauses.",
        ],
      },
      {
        heading: "How long we keep it",
        items: [
          "Account data: while your account is open, then deleted or anonymised after you close it, unless we must keep some of it.",
          "Order and invoice records: for the period tax and accounting law requires.",
          "Sessions: up to 30 days, or until you sign out. Guest carts: up to 30 days.",
          "Security and audit logs: only as long as needed to investigate misuse and meet our legal duties.",
        ],
      },
      {
        heading: "Your rights",
        paragraphs: [
          "Depending on where you live (for example under the GDPR, the UK GDPR, the CCPA/CPRA, Nigeria’s NDPA, or similar laws) you may have the right to access, correct, delete, restrict or object to our use of your data, to receive a portable copy, to withdraw consent, and to complain to your data protection authority. Write to " + b.privacyEmail + " and we will respond within the time the law requires. We may need to verify your identity first.",
        ],
      },
      {
        heading: "Children",
        paragraphs: [
          "The store is not directed at children under 16 and we do not knowingly collect their data. If you believe a child has given us data, contact us and we will delete it.",
        ],
      },
      {
        heading: "Security and breaches",
        paragraphs: [
          "We protect data as described in our Security policy. If a breach is likely to put your rights at risk, we will tell you and the relevant authority within the legal deadlines.",
        ],
      },
      {
        heading: "Changes",
        paragraphs: ["If we change this policy in a material way we will say so on the site or by email before it applies."],
      },
    ],
  },
  {
    slug: "cookies",
    title: "Cookies policy",
    summary: "The small files this site stores in your browser, and why. We use only the ones the store needs to work.",
    sections: [
      {
        heading: "What we use",
        items: [
          "Sign-in cookie: keeps you signed in. It is HTTP-only, SameSite and, in production, Secure. It lasts up to 30 days or until you sign out.",
          "Cart cookie: remembers your bag if you are not signed in. It is HTTP-only and lasts up to 30 days.",
          "Session storage: a flag in your browser tab so the welcome animation plays once per visit. It holds no personal data and clears when you close the tab.",
        ],
      },
      {
        heading: "What we do not use",
        paragraphs: [
          "We do not currently use advertising, cross-site tracking or third-party analytics cookies. If we add any, we will ask for your consent first where the law requires it and update this page.",
        ],
      },
      {
        heading: "Your choices",
        paragraphs: ["You can delete or block cookies in your browser settings, but sign-in and the shopping bag will not work without the cookies above."],
      },
    ],
  },
  {
    slug: "shipping",
    title: "Shipping, customs and international trade",
    summary: "Where we deliver, how long it takes, who pays duties, and the trade rules that limit what we can ship and to whom.",
    sections: [
      {
        heading: "Where and how we ship",
        paragraphs: [
          "Delivery destinations, carriers, rates and timings are shown at checkout before you pay. Dispatch times are estimates, not guarantees. We will tell you if an order is delayed.",
          "You are responsible for a correct and complete delivery address. If a parcel is returned because of an address error, we may charge reshipping.",
        ],
      },
      {
        heading: "International orders, duties and taxes",
        items: [
          "Cross-border parcels may be subject to import duties, VAT/GST and customs handling fees set by the destination country.",
          "Where we or our merchant of record collect these at checkout, the price you see is final. Where they are not collected, the importer of record (normally you) pays them to the carrier or customs on delivery.",
          "Refusing a parcel to avoid charges does not cancel the order; the return costs and any non-recoverable charges may be deducted from your refund.",
          "You must declare accurately and may not ask us to mark goods with a false value or description.",
        ],
      },
      {
        heading: "Goods we cannot ship everywhere",
        paragraphs: [
          "Some items are restricted or banned in some countries. Examples include certain foods, plant and animal products, liquids and aerosols (some bodycare and household items), and goods that fall under labelling or ingredient rules in the destination country. We may decline or cancel an order to a destination where we cannot lawfully ship the item.",
          "Perishable food is only shipped where we can deliver it safely within its shelf life. Orders that cannot be delivered safely will be cancelled and refunded.",
        ],
      },
      {
        heading: "Sanctions and export controls",
        paragraphs: [
          "We comply with the economic sanctions and export control laws that apply to us and our providers, including those of the United Nations, the United States, the European Union and the United Kingdom, and the laws of the country where we are registered.",
          "We do not sell or ship to anyone in, or ordinarily resident in, a comprehensively sanctioned country or territory, to anyone on a government restricted-party list, or for any use that breaches these laws. We may screen orders, cancel any order, and refund it, without notice, to stay compliant.",
        ],
      },
      {
        heading: "Damaged, lost or delayed parcels",
        paragraphs: [
          "Check your parcel on arrival. If it is damaged, incorrect or missing, contact us within 14 days of the delivery date (or expected delivery date) with your order number and, for damage, a photo. We will replace, redeliver or refund, and deal with the carrier ourselves.",
        ],
      },
    ],
  },
  {
    slug: "returns",
    title: "Returns and refunds",
    summary: "How to return an item, which goods are excluded for safety or hygiene, and how and when you get your money back.",
    sections: [
      {
        heading: "Change of mind",
        paragraphs: [
          "You can return most unused items in their original condition and packaging within 14 days of receiving them, unless your local law gives you a longer period, in which case that longer period applies. Contact us at " + b.email + " first to start the return and get the address.",
          "Unless the item is faulty or we sent the wrong thing, you pay the cost of returning it. We recommend a tracked service, because you are responsible for the parcel until we receive it.",
        ],
      },
      {
        heading: "Items that cannot be returned for change of mind",
        items: [
          "Food, groceries and anything perishable, and anything opened or past its seal where that would be unsafe to resell.",
          "Bodycare and other personal-care products that have been opened, used or had a hygiene seal removed.",
          "Underwear, swimwear, socks and other clothing or footwear sold as hygiene-sensitive, if the hygiene seal has been broken.",
          "Custom, personalised or made-to-order goods.",
          "Gift cards and digital goods.",
        ],
      },
      {
        heading: "Faulty, damaged or wrongly described goods",
        paragraphs: [
          "If an item arrives faulty, damaged, unsafe, wrongly described or not what you ordered, you may return it for a repair, replacement or refund, as the law provides. We pay for the return shipping. Report it with your order number and photos. Where the law gives you the right to a remedy, it applies regardless of this policy.",
        ],
      },
      {
        heading: "Refunds",
        items: [
          "We refund within 14 days of receiving and checking the return, or sooner. We refund to the original payment method; we do not refund in cash.",
          "We refund the item price and the original standard shipping charge for faulty or wrong goods. For change-of-mind returns we keep the original shipping cost that is not refundable by law.",
          "We may deduct a reasonable amount if the item comes back used or damaged beyond what is needed to inspect it.",
          "Duties and taxes collected by customs or a carrier are refunded by that authority, not by us, where such a refund is possible.",
          "A refund can take several more days to appear, depending on your bank or card issuer.",
        ],
      },
      {
        heading: "Cancelling before dispatch",
        paragraphs: ["Contact us as soon as you can. If the order has not left us, we cancel it and refund in full."],
      },
      {
        heading: "Chargebacks and abuse",
        paragraphs: [
          "Please contact us before disputing a payment so we can fix it faster. We contest chargebacks that are fraudulent or unfounded, and we may refuse future orders from accounts with a pattern of abusive returns or disputes.",
        ],
      },
    ],
  },
  {
    slug: "warranty",
    title: "Warranty policy",
    summary: "What we guarantee for each kind of product, how long it lasts, and what it does not cover. It adds to your legal rights; it does not replace them.",
    sections: [
      {
        heading: "How this works",
        paragraphs: [
          "This is a limited warranty from " + b.legalName + " for goods bought directly from us. It is in addition to the legal guarantees that consumer law gives you, which we cannot and do not limit. Some products carry a manufacturer’s own warranty; where they do, it is stated on the product page and the manufacturer’s terms apply to that warranty.",
        ],
      },
      {
        heading: "Cover by category",
        items: [
          "Clothing: 30 days from delivery against manufacturing defects such as failed seams, faulty zips or fastenings, and material faults that were not shown.",
          "Footwear: 90 days from delivery against defects such as sole separation, stitching failure and faulty fastenings, when worn normally.",
          "Household goods: 12 months from delivery against defects in materials and workmanship, unless the product page states a different period. Electrical items sold, if any, state their warranty and safety marking on the page.",
          "Bodycare: no wear warranty, but we replace or refund any product that arrives damaged, leaking, tampered with, or that is past or too close to its expiry date on delivery.",
          "Food and groceries: no warranty period. We replace or refund anything spoiled, damaged, mislabelled or past its date on delivery. Contact us within 48 hours with a photo, and keep the packaging and batch code.",
        ],
      },
      {
        heading: "What we will do",
        paragraphs: ["If a covered defect is confirmed we will, at our choice and as the law allows, repair, replace or refund the item. A replacement continues the original warranty period. We pay reasonable return shipping for covered claims."],
      },
      {
        heading: "What is not covered",
        items: [
          "Normal wear and tear, fading, stretching, pilling, and the natural ageing of materials.",
          "Damage from misuse, wrong washing or care, accidents, modification or repair by anyone else.",
          "Items used commercially, or bought from someone other than us.",
          "Slight natural variation of handmade or natural products, which is not a defect.",
          "Allergic or sensitivity reactions to ingredients that were correctly listed (see Product safety).",
        ],
      },
      {
        heading: "How to claim",
        paragraphs: [
          `Email ${b.email} with your order number, a description of the problem and clear photos. Keep the item and packaging until we reply. We may ask you to return the item for inspection.`,
        ],
      },
    ],
  },
  {
    slug: "product-safety",
    title: "Product safety and recalls",
    summary: "How we handle ingredients, allergens, labelling and safety notices for food, bodycare, household goods, clothing and footwear.",
    sections: [
      {
        heading: "Food and groceries",
        items: [
          "We list ingredients and allergens as supplied by the producer. Products may be made in places that handle nuts, gluten, milk, eggs, soy, sesame, fish or shellfish. If you have an allergy, always read the physical label before use. The label on the pack takes priority over the website.",
          "Best-before and use-by dates are shown on the pack. We do not knowingly sell food past its date.",
        ],
      },
      {
        heading: "Bodycare",
        items: [
          "Ingredients are listed on the product page and pack. Do a patch test before first use, and stop using a product that causes irritation.",
          "Bodycare items are for external use unless stated. We do not make medical claims. Seek advice from a healthcare professional for any medical condition, pregnancy or breastfeeding.",
          "We only sell items that meet the cosmetic safety and labelling rules of the market we sell them into.",
        ],
      },
      {
        heading: "Household goods, clothing and footwear",
        paragraphs: [
          "We list materials and care instructions where we have them. Follow cleaning and care instructions, and keep chemical products out of the reach of children and pets. Small parts and cords can be hazards; follow any age or safety markings.",
        ],
      },
      {
        heading: "Recalls and safety notices",
        paragraphs: [
          "If a supplier or authority recalls a product we sold, we will contact affected customers using their order details and publish a notice on this site. Stop using the product and follow the instructions in the notice. Recalled items are refunded or replaced at no cost to you.",
          `To report a safety concern, a reaction, or a suspected counterfeit, write to ${b.email}. Include the product, batch or lot number, and photos where you can.`,
        ],
      },
    ],
  },
  {
    slug: "acceptable-use",
    title: "Acceptable use policy",
    summary: "What you may and may not do on this site, and what we do when someone breaks the rules.",
    sections: [
      {
        heading: "Use the store fairly",
        paragraphs: ["This policy applies to everyone who visits or uses the site, including customers, reviewers and staff. You agree not to do any of the following."],
      },
      {
        heading: "Illegal and harmful activity",
        items: [
          "Break any law or regulation, or help anyone else to do so, including laws on sanctions, export controls, money laundering, consumer protection and data protection.",
          "Use the store to buy or sell stolen, counterfeit, prohibited or illegally imported goods.",
          "Post content that is unlawful, defamatory, threatening, hateful, sexually explicit, or that infringes someone’s rights or privacy.",
        ],
      },
      {
        heading: "Fraud and misuse of accounts",
        items: [
          "Use a stolen or unauthorised payment method, or try to avoid or reverse payment dishonestly.",
          "Give false identity, address or contact details, or create accounts to abuse promotions, reviews or returns.",
          "Share your login, access another person’s account, or use a staff account for anything other than the work it was given for.",
          "Resell our goods in a way that misleads buyers, or use the store to launder funds.",
        ],
      },
      {
        heading: "Technical abuse",
        items: [
          "Probe, scan or test the site for weaknesses without our written permission (see the Security policy for responsible disclosure).",
          "Try to bypass authentication, permissions, rate limits or other protections.",
          "Send automated requests, scrape personal data, or overload the service.",
          "Introduce malware, or attempt to inject code or content into the site.",
        ],
      },
      {
        heading: "Reviews and community content",
        items: [
          "Reviews must be honest, based on real experience, and free of private information about others.",
          "No paid, fake or incentivised reviews that are not disclosed, and no reviews of competitors’ goods.",
        ],
      },
      {
        heading: "What we may do",
        paragraphs: [
          "If we think this policy has been broken, we may remove content, cancel orders, restrict or close accounts, refuse future orders and withhold refunds only where the law allows. We keep records of such actions. Where we suspect a crime, we may report it to the police, regulators, payment providers and affected parties and share the information the law allows.",
          `To report a breach of this policy, write to ${b.email}.`,
        ],
      },
    ],
  },
  {
    slug: "security",
    title: "Security policy",
    summary: "How we protect the store and your information, and how to report a vulnerability responsibly.",
    sections: [
      {
        heading: "Our approach",
        paragraphs: [
          "We aim to protect customer data with sensible, current measures, and to limit who can see what. No online service is perfectly secure, so we also plan for things going wrong.",
        ],
      },
      {
        heading: "What we do",
        items: [
          "Passwords are stored only as salted scrypt hashes. We never store them in readable form.",
          "Sign-in sessions use random tokens kept in HTTP-only, SameSite cookies (Secure in production). Only a hash of the token is kept in our database, and sessions expire after 30 days.",
          "Sign-in attempts are rate-limited to slow down guessing attacks.",
          "State-changing requests from other websites are rejected, and the site sends security headers, including a content security policy.",
          "Access is role-based and enforced on our servers: customers see their own data; staff can run the store but cannot see revenue, reports, store settings or the team; only the owner can.",
          "Administrative actions such as adding or disabling staff are written to an audit log. Disabling a staff account signs it out at once.",
          "We never store your full card number. Payment details are handled by a PCI DSS-compliant payment provider.",
          "Inputs are validated on the server, and database access goes through parameterised queries.",
        ],
      },
      {
        heading: "What we ask of you",
        items: [
          "Use a long, unique password and do not share it. Staff must change temporary passwords as soon as that is available and never reuse them.",
          "Sign out on shared devices, and keep your devices and browser up to date.",
          "Be wary of messages asking for your password or payment details. We will never ask for your password.",
        ],
      },
      {
        heading: "Reporting a vulnerability",
        paragraphs: [
          `If you find a security problem, email ${b.securityEmail} with what you found, how to reproduce it, and how to contact you. We will acknowledge your report, keep you informed and fix confirmed issues as quickly as we can.`,
        ],
        items: [
          "Please give us reasonable time to fix a problem before you tell anyone else.",
          "Do not access, change or delete other people’s data, disrupt the service, or use social engineering or physical attacks. Test only against your own account.",
          "If you act in good faith and follow these rules we will not pursue legal action against you for your research.",
        ],
      },
      {
        heading: "If something goes wrong",
        paragraphs: [
          "If we confirm a breach of personal data, we contain it, investigate, and notify affected people and regulators within the deadlines set by law, explaining what happened and what you can do.",
        ],
      },
    ],
  },
  {
    slug: "fraud-and-compliance",
    title: "Fraud prevention and legal compliance",
    summary: "How we guard against fraud, money laundering and illegal trade, what we may check, and how we work with the authorities.",
    sections: [
      {
        heading: "Why this matters",
        paragraphs: [
          "We are a small business and want customers to buy safely. We take steps to stop fraud, to avoid being used for illegal trade, and to meet the laws that apply to us, to our payment provider and merchant of record, and to the countries we ship to.",
        ],
      },
      {
        heading: "Checks we may carry out",
        items: [
          "Verifying that a payment is genuine and the buyer is authorised to use the payment method, including checks by our payment provider.",
          "Reviewing unusual orders, such as very large, repeated, high-value or mismatched billing and delivery, or addresses that look like forwarding or reshipping points.",
          "Screening names and destinations against sanctions and restricted-party lists.",
          "Asking for proof of identity or address before shipping or refunding where the risk requires it.",
        ],
      },
      {
        heading: "What we may do",
        paragraphs: [
          "We may delay, hold, refuse or cancel an order, and refund it to the original payment method, if we reasonably suspect fraud, a sanctions issue or any other illegality. We are not required to explain the detail of a security or legal check if doing so would weaken it or break the law.",
        ],
      },
      {
        heading: "Prohibited trade",
        items: [
          "We do not sell and will not ship counterfeit, stolen, unlicensed, banned or illegally sourced goods.",
          "We source from suppliers who we believe operate lawfully, and do not knowingly accept goods made with forced or child labour, and we remove suppliers where we find that they do.",
          "We do not support the sale of goods to be used in unlawful activity.",
        ],
      },
      {
        heading: "Intellectual property",
        paragraphs: [
          `If you think a listing infringes your copyright, trademark or other rights, send ${b.email} the product link, proof that you own the rights, and your contact details. We review notices promptly and remove or correct listings where the claim is valid.`,
        ],
      },
      {
        heading: "Records and cooperation",
        paragraphs: [
          "We keep the order, payment, refund and audit records the law requires. We cooperate with lawful requests from police, regulators, customs, tax authorities and payment networks, and may share only the information they are entitled to.",
        ],
      },
      {
        heading: "Tax",
        paragraphs: [
          "We charge, collect and report sales tax, VAT or GST where the law requires, or the merchant of record does so for us. We keep invoices and tax records for the legally required period.",
        ],
      },
    ],
  },
];

export function findPolicy(slug: string | null): Policy | undefined {
  return policies.find((policy) => policy.slug === slug);
}
