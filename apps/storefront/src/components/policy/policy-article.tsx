import { useId } from "react";

import { Container } from "../ui";

export type PolicySection = {
  heading: string | null;
  paragraphs: readonly string[];
};

export type PolicyArticleProps = {
  heading: string;
  sections: readonly PolicySection[];
};

const paragraphClassName =
  "mt-5 whitespace-pre-line break-words text-lg text-foreground-muted first:mt-0";

function SectionBody({ paragraphs }: { paragraphs: readonly string[] }) {
  return paragraphs.map((paragraph, index) => (
    <p key={index} className={paragraphClassName}>
      {paragraph}
    </p>
  ));
}

function HeadedSection({
  heading,
  paragraphs,
}: {
  heading: string;
  paragraphs: readonly string[];
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-12">
      <h2 id={id} className="mb-5 font-display text-2xl sm:text-3xl">
        {heading}
      </h2>
      <SectionBody paragraphs={paragraphs} />
    </section>
  );
}

export function PolicyArticle({ heading, sections }: PolicyArticleProps) {
  return (
    <article>
      <div className="bg-ink">
        <Container className="py-14 sm:py-16">
          <h1 className="max-w-2xl break-words font-display text-4xl text-off-white sm:text-5xl">
            {heading}
          </h1>
        </Container>
      </div>
      <Container className="py-12 sm:py-16">
        <div className="max-w-2xl">
          {sections.map((section, index) =>
            section.heading ? (
              <HeadedSection
                key={index}
                heading={section.heading}
                paragraphs={section.paragraphs}
              />
            ) : (
              <div key={index}>
                <SectionBody paragraphs={section.paragraphs} />
              </div>
            ),
          )}
        </div>
      </Container>
    </article>
  );
}
