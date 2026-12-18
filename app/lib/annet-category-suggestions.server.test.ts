import { afterEach, describe, expect, it, vi } from "vitest";

import { COLLABORATION_CONFLICT_MESSAGE } from "./collaboration.server";
import { annetCategoryMessages } from "./annet-category-suggestions";

const {
  dbMock,
  getFamilyStoreModeDataMock,
  listIngredientCategoriesMock,
  updateFamilyShoppingItemMock,
  updateManualShoppingItemMock,
} = vi.hoisted(() => ({
  dbMock: {
    familyShoppingItem: {
      findFirst: vi.fn(),
    },
    manualShoppingItem: {
      findFirst: vi.fn(),
    },
  },
  getFamilyStoreModeDataMock: vi.fn(),
  listIngredientCategoriesMock: vi.fn(),
  updateFamilyShoppingItemMock: vi.fn(),
  updateManualShoppingItemMock: vi.fn(),
}));

vi.mock("./db.server", () => ({
  db: dbMock,
}));

vi.mock("./shopping.server", () => ({
  getFamilyStoreModeData: getFamilyStoreModeDataMock,
}));

vi.mock("./store.server", () => ({
  listIngredientCategories: listIngredientCategoriesMock,
}));

vi.mock("./family-shopping-write.server", () => ({
  updateFamilyShoppingItem: updateFamilyShoppingItemMock,
}));

vi.mock("./shopping-write.server", () => ({
  updateManualShoppingItem: updateManualShoppingItemMock,
}));

import {
  applyAnnetCategorySuggestions,
  suggestAnnetCategories,
} from "./annet-category-suggestions.server";

const categories = [
  { displayName: "Meieri", familyId: null, id: "cat-dairy", key: "dairy" },
  { displayName: "Annet", familyId: null, id: "cat-other", key: "other" },
];

const updatedAt = new Date("2026-05-01T00:00:00.000Z");

describe("suggestAnnetCategories", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("asks Gemini about the current trip's classifiable Annet items and does not write", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    getFamilyStoreModeDataMock.mockResolvedValue({
      dueSectionGroups: [
        {
          items: [
            annetItem({
              name: "Melk",
              sourceKey: "manual-1",
              sourceType: "MANUAL",
            }),
            annetItem({
              name: "Kylling",
              sourceKey: "generated-1",
              sourceType: "GENERATED",
            }),
            annetItem({
              category: { id: "cat-dairy", key: "dairy", name: "Meieri" },
              name: "Ost",
              sourceKey: "manual-2",
              sourceType: "MANUAL",
            }),
          ],
        },
      ],
    });
    listIngredientCategoriesMock.mockResolvedValue(categories);
    const fetchMock = vi.fn().mockResolvedValue({
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    items: [{ categoryId: "cat-dairy", id: "manual-1" }],
                  }),
                },
              ],
            },
          },
        ],
      }),
      ok: true,
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await suggestAnnetCategories({
      familyId: "family-1",
      userId: "user-1",
    });

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));

    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "gemini-3.5-flash-lite",
    );
    expect(body.generationConfig.thinkingConfig).toEqual({
      thinkingLevel: "MINIMAL",
    });
    expect(body.contents[0].parts[0].text).toContain("manual-1: Melk");
    expect(body.contents[0].parts[0].text).not.toContain("Kylling");
    expect(body.contents[0].parts[0].text).not.toContain("Ost");
    expect(listIngredientCategoriesMock).toHaveBeenCalledWith("family-1");
    expect(updateFamilyShoppingItemMock).not.toHaveBeenCalled();
    expect(updateManualShoppingItemMock).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: true,
      review: {
        categories: [
          { displayName: "Meieri", id: "cat-dairy", key: "dairy" },
          { displayName: "Annet", id: "cat-other", key: "other" },
        ],
        items: [
          {
            categoryId: "cat-dairy",
            collaborationVersion: updatedAt.toISOString(),
            mealPlanId: "plan-1",
            name: "Melk",
            quantity: "1 L",
            sourceKey: "manual-1",
            sourceType: "MANUAL",
          },
        ],
        omittedGeneratedCount: 1,
        remainderCount: 0,
      },
    });
  });

  it("returns an error and skips Gemini when the key is missing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    getFamilyStoreModeDataMock.mockResolvedValue({
      dueSectionGroups: [
        {
          items: [
            annetItem({
              name: "Melk",
              sourceKey: "manual-1",
              sourceType: "MANUAL",
            }),
          ],
        },
      ],
    });
    listIngredientCategoriesMock.mockResolvedValue(categories);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      suggestAnnetCategories({ familyId: "family-1", userId: "user-1" }),
    ).resolves.toEqual({
      error: annetCategoryMessages.geminiMissing,
      ok: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(updateManualShoppingItemMock).not.toHaveBeenCalled();
  });

  it("does not log grocery names when Gemini fails", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    getFamilyStoreModeDataMock.mockResolvedValue({
      dueSectionGroups: [
        {
          items: [
            annetItem({
              name: "hemmelig melk",
              sourceKey: "manual-1",
              sourceType: "MANUAL",
            }),
          ],
        },
      ],
    });
    listIngredientCategoriesMock.mockResolvedValue(categories);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      }),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      suggestAnnetCategories({ familyId: "family-1", userId: "user-1" }),
    ).resolves.toEqual({
      error: annetCategoryMessages.geminiFailed,
      ok: false,
    });
    expect(errorSpy).toHaveBeenCalledWith("Gemini annet category error:", 503);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("hemmelig melk");
  });
});

describe("applyAnnetCategorySuggestions", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("updates category only for in-family Annet rows and reports the others", async () => {
    listIngredientCategoriesMock.mockResolvedValue(categories);
    dbMock.familyShoppingItem.findFirst.mockResolvedValue({
      category: { key: "other" },
      name: "Såpe",
      note: "bad",
      preferredStoreId: null,
      quantity: "1",
      updatedAt,
    });
    dbMock.manualShoppingItem.findFirst.mockImplementation(
      async ({ where }: { where: { id: string } }) => {
        if (where.id === "manual-moved") {
          return {
            buyOnDate: null,
            category: { key: "dairy" },
            mealPlanId: "plan-1",
            name: "Melk",
            note: null,
            preferredStoreId: null,
            quantity: "1 L",
            updatedAt,
          };
        }

        if (where.id === "manual-stale") {
          return {
            buyOnDate: null,
            category: { key: "other" },
            mealPlanId: "plan-1",
            name: "Brød",
            note: null,
            preferredStoreId: "store-1",
            quantity: "1",
            updatedAt: new Date("2026-05-02T00:00:00.000Z"),
          };
        }

        return null;
      },
    );
    updateFamilyShoppingItemMock.mockResolvedValue({ status: "UPDATED" });

    const result = await applyAnnetCategorySuggestions({
      familyId: "family-1",
      rows: [
        {
          categoryId: "cat-dairy",
          expectedUpdatedAt: updatedAt.toISOString(),
          mealPlanId: null,
          sourceKey: "family-1",
          sourceType: "FAMILY",
        },
        {
          categoryId: "cat-dairy",
          expectedUpdatedAt: updatedAt.toISOString(),
          mealPlanId: "plan-1",
          sourceKey: "manual-moved",
          sourceType: "MANUAL",
        },
        {
          categoryId: "cat-dairy",
          expectedUpdatedAt: updatedAt.toISOString(),
          mealPlanId: "plan-1",
          sourceKey: "manual-stale",
          sourceType: "MANUAL",
        },
        {
          categoryId: "cat-other",
          expectedUpdatedAt: updatedAt.toISOString(),
          mealPlanId: "plan-1",
          sourceKey: "manual-annet",
          sourceType: "MANUAL",
        },
        {
          categoryId: "cat-foreign",
          expectedUpdatedAt: updatedAt.toISOString(),
          mealPlanId: "plan-1",
          sourceKey: "manual-foreign",
          sourceType: "MANUAL",
        },
      ],
      userId: "user-1",
    });

    expect(updateFamilyShoppingItemMock).toHaveBeenCalledWith({
      expectedUpdatedAt: updatedAt.toISOString(),
      familyId: "family-1",
      familyItemId: "family-1",
      userId: "user-1",
      values: {
        categoryId: "cat-dairy",
        name: "Såpe",
        note: "bad",
        preferredStoreId: "",
        quantity: "1",
      },
    });
    expect(updateManualShoppingItemMock).not.toHaveBeenCalled();
    expect(result.results).toEqual([
      { ok: true, sourceKey: "family-1" },
      {
        error: annetCategoryMessages.notAnnet,
        ok: false,
        sourceKey: "manual-moved",
      },
      {
        error: COLLABORATION_CONFLICT_MESSAGE,
        ok: false,
        sourceKey: "manual-stale",
      },
      {
        error: annetCategoryMessages.stillAnnet,
        ok: false,
        sourceKey: "manual-annet",
      },
      {
        error: annetCategoryMessages.badCategory,
        ok: false,
        sourceKey: "manual-foreign",
      },
    ]);
  });

  it("updates a manual row's category and keeps the other fields", async () => {
    listIngredientCategoriesMock.mockResolvedValue(categories);
    dbMock.manualShoppingItem.findFirst.mockResolvedValue({
      buyOnDate: new Date("2026-05-03T00:00:00.000Z"),
      category: { key: "other" },
      mealPlanId: "plan-1",
      name: "Melk",
      note: null,
      preferredStoreId: "store-1",
      quantity: "1 L",
      updatedAt,
    });
    updateManualShoppingItemMock.mockResolvedValue({ status: "UPDATED" });

    const result = await applyAnnetCategorySuggestions({
      familyId: "family-1",
      rows: [
        {
          categoryId: "cat-dairy",
          expectedUpdatedAt: updatedAt.toISOString(),
          mealPlanId: "plan-1",
          sourceKey: "manual-1",
          sourceType: "MANUAL",
        },
      ],
      userId: "user-1",
    });

    expect(updateManualShoppingItemMock).toHaveBeenCalledWith({
      expectedUpdatedAt: updatedAt.toISOString(),
      familyId: "family-1",
      manualItemId: "manual-1",
      mealPlanId: "plan-1",
      userId: "user-1",
      values: {
        buyOnDate: "2026-05-03",
        categoryId: "cat-dairy",
        name: "Melk",
        note: "",
        preferredStoreId: "store-1",
        quantity: "1 L",
      },
    });
    expect(result.results).toEqual([{ ok: true, sourceKey: "manual-1" }]);
  });
});

function annetItem({
  category = { id: "cat-other", key: "other", name: "Annet" },
  name,
  sourceKey,
  sourceType,
}: {
  category?: { id: string; key: string; name: string };
  name: string;
  sourceKey: string;
  sourceType: "FAMILY" | "GENERATED" | "MANUAL";
}) {
  return {
    category,
    collaborationVersion: updatedAt.toISOString(),
    mealPlanId: sourceType === "FAMILY" ? null : "plan-1",
    name,
    note: null,
    quantity: "1 L",
    quantityLabel: "1 L",
    sourceKey,
    sourceType,
  };
}
