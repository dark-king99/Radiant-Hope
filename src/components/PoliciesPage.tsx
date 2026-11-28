import { ArrowRight } from "lucide-react";
import { Fragment } from "react";
import { POLICIES_REVIEWED, POLICIES_UPDATED, findPolicy, policies } from "../data/policies";

const policyHref = (slug: string) => `/?view=policy&slug=${slug}`;

// Anything in [square brackets] is a business detail still to be confirmed.
function Text({ children }: { children: string }) {
  return (
    <>
      {children.split(/(\[[^\]]+\])/g).map((part, index) =>
        part.startsWith("[") && part.endsWith("]") ? <mark key={index}>{part}</mark> : <Fragment key={index}>{part}</Fragment>,
      )}
    </>
  );
}

function ReviewNotice() {
  if (POLICIES_REVIEWED) return null;
  return (
    <p className="policy-notice" role="note">
      Draft for legal review. Highlighted details are still to be confirmed and must be completed before the store opens.
    </p>
  );
}

export default function PoliciesPage({ slug }: { slug: string | null }) {
  const policy = findPolicy(slug);

  if (!policy) {
    return (
      <main id="main" className="shop-page shell mx-auto policy-index">
        <h1>Store policies</h1>
        <p className="policy-lede">How we run the store, look after your information, and treat you fairly. Last updated {POLICIES_UPDATED}.</p>
        <ReviewNotice />
        <ul className="policy-list">
          {policies.map((item, index) => (
            <li key={item.slug} data-reveal="rise" style={{ transitionDelay: `${(index % 3) * 80}ms` }}>
              <a href={policyHref(item.slug)}>
                <span className="policy-list__title">{item.title}</span>
                <span className="policy-list__summary">{item.summary}</span>
                <ArrowRight aria-hidden="true" className="policy-list__arrow" size={20} />
              </a>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const position = policies.findIndex((item) => item.slug === policy.slug);
  const next = policies[(position + 1) % policies.length];

  return (
    <main id="main" className="shell mx-auto policy-page">
      <a className="back-link" href={policyHref("")} data-back>
        <ArrowRight aria-hidden="true" className="back-link__icon" size={16} /> All policies
      </a>
      <div className="policy-layout">
        <nav className="policy-toc" aria-label="Policies">
          {policies.map((item) => (
            <a href={policyHref(item.slug)} key={item.slug} aria-current={item.slug === policy.slug ? "page" : undefined}>
              {item.title}
            </a>
          ))}
        </nav>
        <article className="policy-body">
          <h1>{policy.title}</h1>
          <p className="policy-lede"><Text>{policy.summary}</Text></p>
          <p className="policy-meta">Last updated {POLICIES_UPDATED}</p>
          <ReviewNotice />
          {policy.sections.map((section, index) => (
            <section key={section.heading} className="policy-section" data-reveal="rise" aria-labelledby={`p-${index}`}>
              <h2 id={`p-${index}`}><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>{section.heading}</h2>
              {section.paragraphs?.map((paragraph) => <p key={paragraph}><Text>{paragraph}</Text></p>)}
              {section.items && (
                <ul>
                  {section.items.map((item) => <li key={item}><Text>{item}</Text></li>)}
                </ul>
              )}
            </section>
          ))}
          <a className="policy-next" href={policyHref(next.slug)}>
            <span>Next policy</span>
            <strong>{next.title}</strong>
            <ArrowRight aria-hidden="true" size={22} />
          </a>
        </article>
      </div>
    </main>
  );
}
