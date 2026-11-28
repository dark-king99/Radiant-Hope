import Slideshow from "./store/Slideshow";
import { imageSets } from "../data/imageSets";
import { ArrowIcon } from "./store/ui";

export default function AboutPage() {
  return (
    <main id="main">
      <section className="cat-hero sunrise" data-hour="dawn" aria-labelledby="about-title" style={{ paddingBottom: 0 }}>
        <div className="shell" style={{ display: "grid", gap: 32 }}>
          <div className="horizon" aria-hidden="true" />
          <h1 id="about-title" className="display display--hero" style={{ maxWidth: "12ch" }}>
            <span className="sunrise__line"><span>Second</span> </span>
            <span className="sunrise__line" style={{ "--i": 1 } as React.CSSProperties}><span><em>sunrise.</em></span></span>
          </h1>
          <p className="lead sunrise__fade">The story behind Radiant Hope Store — and why every product here is chosen the way it is.</p>
          <Slideshow slides={[imageSets.story[3], ...imageSets.story.filter((_, index) => index !== 3)]} label="Scenes from home" sizes="100vw" priority controls="full" className="sunrise__media" style={{ aspectRatio: "16 / 7", marginTop: 24, borderRadius: "var(--radius) var(--radius) 0 0" }} />
        </div>
      </section>
      <section className="section story" data-hour="noon" aria-labelledby="about-story">
        <div className="shell story__grid">
          <div className="story__text">
            <h2 id="about-story" className="display display--section" data-reveal>A store built on <em>a new beginning.</em></h2>
            <p className="story__quote" data-reveal>“My journey of overcoming and beginning life again with renewed hope. Each new day is an opportunity to begin again.”</p>
          </div>
          <div style={{ display: "grid", gap: 22, fontSize: "1.1rem" }}>
            <p data-reveal>Radiant Hope Store was inspired by a personal journey of overcoming challenges and beginning life again with renewed hope. That experience taught its founder to appreciate courage, gratitude, and the small things that bring happiness.</p>
            <p data-reveal>The store offers carefully selected products that help people feel confident, comfortable, and special. Every product is chosen with love, quality, and affordability in mind.</p>
            <p data-reveal>Based in Liberia, we bring together Liberian and international food and groceries with international clothing, bodycare, household goods and footwear.</p>
            <p data-reveal>Radiant Hope is more than a shopping destination. It stands for hope, strength, confidence, fresh beginnings — and the beauty of everyday life.</p>
            <p data-reveal><a className="btn btn--primary" href="/shop" style={{ ["--t-action" as string]: "var(--forest)", ["--t-action-ink" as string]: "var(--paper)" }}>Begin with something new <ArrowIcon /></a></p>
          </div>
        </div>
      </section>
    </main>
  );
}
