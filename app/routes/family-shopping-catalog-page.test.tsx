// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import FamilyShoppingCatalogRoute from "./family-shopping-catalog";

const OriginalRequest = globalThis.Request;

beforeAll(() => {
  class TestRequest extends OriginalRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      if (!init || !("signal" in init)) {
        super(input, init);
        return;
      }

      const nextInit = { ...init };
      delete nextInit.signal;

      if (Object.keys(nextInit).length === 0) {
        super(input);
        return;
      }

      super(input, nextInit);
    }
  }

  globalThis.Request = TestRequest;
});

afterAll(() => {
  globalThis.Request = OriginalRequest;
});

const categories = [
  { displayName: "Annet", familyId: null, id: "category-other", key: "other" },
  { displayName: "Meieri", familyId: null, id: "category-dairy", key: "dairy" },
];

function catalogItem({
  categoryId,
  categoryName,
  id,
  name,
}: {
  categoryId: string;
  categoryName: string;
  id: string;
  name: string;
}) {
  return {
    defaultCategory: {
      displayName: categoryName,
      id: categoryId,
    },
    defaultCategoryId: categoryId,
    defaultQuantity: "1 pk",
    displayName: name,
    id,
    lastUsedAt: new Date("2026-08-18T00:00:00.000Z"),
    nameNormalized: name.toLowerCase(),
  };
}

const loaderData = {
  catalogItems: [
    catalogItem({
      categoryId: "category-other",
      categoryName: "Annet",
      id: "catalog-towel",
      name: "Tørkerull",
    }),
    catalogItem({
      categoryId: "category-dairy",
      categoryName: "Meieri",
      id: "catalog-milk",
      name: "Melk",
    }),
  ],
  categories,
  family: {
    id: "family-1",
    name: "Solberg",
  },
  notice: null,
  userRole: "MEMBER" as const,
};

function renderCatalog(initialEntry: string) {
  let submitted: FormData | URLSearchParams | null = null;
  let releaseAction = () => {};
  const actionGate = new Promise<void>((resolve) => {
    releaseAction = resolve;
  });
  const router = createMemoryRouter(
    [
      {
        action: async ({ request }) => {
          const contentType = request.headers.get("content-type") ?? "";
          // jsdom's Request labels URLSearchParams bodies as text/plain.
          submitted = contentType.includes("text/plain")
            ? new URLSearchParams(await request.text())
            : await request.formData();
          await actionGate;

          return {
            intent: "update-catalog-category" as const,
            targetCatalogItemId: String(submitted.get("catalogItemId") ?? ""),
          };
        },
        element: (
          <FamilyShoppingCatalogRoute
            loaderData={
              loaderData as ComponentProps<
                typeof FamilyShoppingCatalogRoute
              >["loaderData"]
            }
          />
        ),
        path: "/families/:familyId/shopping-catalog",
      },
    ],
    { initialEntries: [initialEntry] },
  );

  render(<RouterProvider router={router} />);

  return {
    getSubmitted: () => submitted,
    releaseAction,
    router,
  };
}

function expectCatalogItemVisible(name: string, visible: boolean) {
  const item = screen.getByDisplayValue(name).closest("li");

  expect(item).not.toBeNull();

  if (visible) {
    expect(item).not.toHaveAttribute("hidden");
    return;
  }

  expect(item).toHaveAttribute("hidden");
}

describe("family shopping catalog page", () => {
  it("filters the list to one store category and keeps the choice in the address", async () => {
    const { router } = renderCatalog("/families/family-1/shopping-catalog");
    const filter = screen.getByRole("combobox", { name: "Filtrer på kategori" });

    expect(filter).toHaveClass("text-base");
    expect(screen.getByDisplayValue("Tørkerull")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Melk")).toBeInTheDocument();

    fireEvent.change(filter, { target: { value: "category-other" } });

    await waitFor(() => {
      expect(router.state.location.search).toBe("?category=category-other");
    });
    expect(router.state.historyAction).toBe("REPLACE");
    expect(screen.getByText("1 handlevare i Annet.")).toBeInTheDocument();
    expectCatalogItemVisible("Tørkerull", true);
    expectCatalogItemVisible("Melk", false);
  });

  it("opens on the category in the address and ignores an unknown category", () => {
    const filtered = renderCatalog(
      "/families/family-1/shopping-catalog?category=category-other",
    );

    expect(
      screen.getByRole("combobox", { name: "Filtrer på kategori" }),
    ).toHaveValue("category-other");
    expectCatalogItemVisible("Melk", false);

    filtered.router.dispose();
    cleanup();
    renderCatalog("/families/family-1/shopping-catalog?category=missing");

    expect(
      screen.getByRole("combobox", { name: "Filtrer på kategori" }),
    ).toHaveValue("");
    expect(screen.getByDisplayValue("Melk")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Tørkerull")).toBeInTheDocument();
  });

  it("saves a new category as soon as the select changes", async () => {
    const { getSubmitted, releaseAction } = renderCatalog(
      "/families/family-1/shopping-catalog?category=category-other",
    );
    const category = screen.getByRole("combobox", {
      name: "Kategori for Tørkerull",
    });

    expect(category).toHaveClass("text-base");

    fireEvent.change(category, { target: { value: "category-dairy" } });

    await waitFor(() => {
      expect(getSubmitted()?.get("intent")).toBe("update-catalog-category");
    });
    expect(getSubmitted()?.get("catalogItemId")).toBe("catalog-towel");
    expect(getSubmitted()?.get("categoryId")).toBe("category-dairy");
    expectCatalogItemVisible("Tørkerull", false);
    expect(screen.getByText("Ingen handlevarer i Annet.")).toBeInTheDocument();

    releaseAction();
  });
});
