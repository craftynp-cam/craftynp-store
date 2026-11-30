import { render, screen } from "@testing-library/react";

import { PolicyArticle } from "@/components";

describe("PolicyArticle", () => {
  it("gives a headed section its own h2 and labels the region by it", () => {
    render(
      <PolicyArticle
        heading="Return policy"
        sections={[
          { heading: null, paragraphs: ["Returns within 30 days."] },
          {
            heading: "Custom and personalized items",
            paragraphs: ["Custom pieces are final sale."],
          },
        ]}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Return policy" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Custom and personalized items" }),
    ).toHaveTextContent("Custom pieces are final sale.");
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
  });
});
