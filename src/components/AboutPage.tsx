import { ArrowRight } from "lucide-react";

export default function AboutPage() {
  return (
    <main id="main" className="shop-page shell mx-auto about-page">
      <h1>About Radiant Hope</h1>
      <section className="story-grid" aria-labelledby="about-story">
        <div className="story-grid__lead">
          <h2 id="about-story">A store built on a new beginning</h2>
          <blockquote className="story-quote">
            My journey of overcoming and beginning life again with renewed hope. Each new day is an opportunity to <strong>begin again</strong>.
          </blockquote>
        </div>
        <div className="story-grid__body">
          <p>
            Radiant Hope Store offers carefully selected products that help people feel confident, comfortable and
            special. Every item is chosen with love, quality and affordability in mind.
          </p>
          <p>
            Based in Liberia, we bring together Liberian and international food and groceries with international
            clothing, bodycare, household goods and footwear.
          </p>
          <a className="btn btn--primary" href="/?view=shop">
            Shop products <ArrowRight aria-hidden="true" className="m-arrow" size={17} />
          </a>
        </div>
      </section>
    </main>
  );
}
