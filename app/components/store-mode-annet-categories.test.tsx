// @vitest-environment jsdom

import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AnnetCategoryReview } from "../lib/annet-category-suggestions";
import { renderWithRouter } from "../test/render-with-router";
import { StoreModeAnnetCategories } from "./store-mode-annet-categories";

const review: AnnetCategoryReview = {
  categories: [
    { displayName: "Annet", id: "cat-other", key: "other" },
    { displayName: "Meieri", id: "cat-dairy", key: "dairy" },
  ],
  items: [
    {
      categoryId: "cat-dairy",
      collaborationVersion: "2026-05-01T00:00:00.000Z",
      mealPlanId: "plan-1",
      name: "Melk",
      quantity: "1 L",
      sourceKey: "manual-1",
      sourceType: "MANUAL",
    },
    {
      categoryId: "cat-other",
      collaborationVersion: "2026-05-01T00:00:00.000Z",
      mealPlanId: null,
      name: "Ukjent",
      quantity: null,
      sourceKey: "family-1",
      sourceType: "FAMILY",
    },
  ],
  omittedGeneratedCount: 1,
  remainderCount: 0,
};

describe("StoreModeAnnetCategories", () => {
  it("hides the button when Annet has no classifiable items", () => {
    renderWithRouter(
      <StoreModeAnnetCategories
        applyPending={false}
        applyResults={null}
        itemCount={0}
        onApply={vi.fn()}
        onClose={vi.fn()}
        onSuggest={vi.fn()}
        review={null}
        reviewToken={0}
        suggestError={null}
        suggestPending={false}
      />,
    );

    expect(screen.queryByRole("button", { name: "Foreslå kategorier for Annet" })).not.toBeInTheDocument();
  });

  it("approves edited rows, drops a row, and leaves Annet suggestions out", () => {
    const onApply = vi.fn();
    renderWithRouter(
      <StoreModeAnnetCategories
        applyPending={false}
        applyResults={null}
        itemCount={2}
        onApply={onApply}
        onClose={vi.fn()}
        onSuggest={vi.fn()}
        review={review}
        reviewToken={1}
        suggestError={null}
        suggestPending={false}
      />,
    );

    expect(screen.getByText("Oppskriftsvarer i Annet tas ikke med.")).toBeInTheDocument();
    fireEvent.change(screen.getAllByLabelText("Kategori")[1], {
      target: { value: "cat-dairy" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "La stå" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Godkjenn" }));

    expect(onApply).toHaveBeenCalledWith([
      {
        categoryId: "cat-dairy",
        expectedUpdatedAt: "2026-05-01T00:00:00.000Z",
        mealPlanId: null,
        sourceKey: "family-1",
        sourceType: "FAMILY",
      },
    ]);
  });

  it("closes without applying, and confirms before replacing local edits", () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    const onSuggest = vi.fn();
    renderWithRouter(
      <StoreModeAnnetCategories
        applyPending={false}
        applyResults={null}
        itemCount={2}
        onApply={onApply}
        onClose={onClose}
        onSuggest={onSuggest}
        review={review}
        reviewToken={1}
        suggestError={null}
        suggestPending={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Avbryt" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.change(screen.getAllByLabelText("Kategori")[0], {
      target: { value: "cat-other" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Prøv igjen" }));
    expect(onSuggest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Bytt ut forslagene" }));
    expect(onSuggest).toHaveBeenCalledTimes(1);
  });
});
