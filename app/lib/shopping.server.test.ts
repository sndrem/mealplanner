import { afterEach, describe, expect, it, beforeEach, vi } from "vitest";

const {
  dbMock,
  getFamilyShoppingListModeMock,
  getShoppingGroceryGroupingMock,
  getShowCategoryHeadingsMock,
  getStoreModeShoppingDisplayPreferencesMock,
  getFamilyStockMatchSetMock,
  requireFamilyMembershipMock,
} = vi.hoisted(() => {
    return {
      getFamilyShoppingListModeMock: vi.fn(),
      getShoppingGroceryGroupingMock: vi.fn(),
      getShowCategoryHeadingsMock: vi.fn(),
      getStoreModeShoppingDisplayPreferencesMock: vi.fn(),
      dbMock: {
        familyShoppingItem: {
          findMany: vi.fn(),
        },
        ingredientCategory: {
          findMany: vi.fn(),
        },
        manualShoppingItem: {
          findMany: vi.fn(),
        },
        mealPlan: {
          findFirst: vi.fn(),
          findMany: vi.fn(),
        },
        shoppingItemCheckEvent: {
          findMany: vi.fn(),
        },
        store: {
          findMany: vi.fn(),
        },
        userStorePreference: {
          findUnique: vi.fn(),
        },
      },
      getFamilyStockMatchSetMock: vi.fn(),
      requireFamilyMembershipMock: vi.fn(),
    };
  });

vi.mock("./db.server", () => {
  return {
    db: dbMock,
  };
});

vi.mock("./family.server", () => {
  return {
    requireFamilyMembership: requireFamilyMembershipMock,
  };
});

vi.mock("./stock.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./stock.server")>();

  return {
    ...actual,
    getFamilyStockMatchSet: getFamilyStockMatchSetMock,
  };
});

vi.mock("./shopping-preference.server", () => ({
  getFamilyShoppingListMode: getFamilyShoppingListModeMock,
  getShoppingGroceryGrouping: getShoppingGroceryGroupingMock,
  getShowCategoryHeadings: getShowCategoryHeadingsMock,
  getStoreModeShoppingDisplayPreferences: getStoreModeShoppingDisplayPreferencesMock,
}));

import {
  getFamilyShoppingData,
  getMealPlanShoppingData,
  getMealPlanStoreModeData,
  mergeFamilyAndMealPlanShoppingItems,
  resolveGeneratedStockIdentity,
} from "./shopping.server";

const mockMembership = {
  family: {
    id: "family-1",
    joinCode: "ABC123",
    name: "Solberg",
  },
  familyId: "family-1",
  id: "membership-1",
  role: "ADMIN",
  userId: "user-1",
};

describe("shopping.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireFamilyMembershipMock.mockResolvedValue(mockMembership);
    getShoppingGroceryGroupingMock.mockResolvedValue("GROUPED");
    getShowCategoryHeadingsMock.mockResolvedValue(true);
    getStoreModeShoppingDisplayPreferencesMock.mockResolvedValue({
      groceryGrouping: "GROUPED",
      showCategoryHeadings: true,
    });
    getFamilyStockMatchSetMock.mockResolvedValue({
      displayNameNormalized: new Set(),
      ingredientIds: new Set(),
    });
    dbMock.userStorePreference.findUnique.mockResolvedValue(null);
    dbMock.familyShoppingItem.findMany.mockResolvedValue([]);
    dbMock.shoppingItemCheckEvent.findMany.mockResolvedValue([]);
    dbMock.mealPlan.findMany.mockResolvedValue([
      {
        endDate: new Date("2026-05-18T00:00:00.000Z"),
        startDate: new Date("2026-05-15T00:00:00.000Z"),
      },
    ]);
    dbMock.ingredientCategory.findMany.mockResolvedValue([
      {
        displayName: "Brod",
        id: "category-bakery",
      },
      {
        displayName: "Frukt og gront",
        id: "category-produce",
      },
      {
        displayName: "Meieri",
        id: "category-dairy",
      },
    ]);
  });

  it("projects deterministic generated and manual shopping items with exact-match merge, overrides, and store ordering", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  id: "category-bakery",
                  name: "Brod",
                },
                categoryId: "category-bakery",
                displayName: "Tortillalefser",
                id: "ingredient-1",
                ingredientId: "canonical-tortilla",
                preferredStore: {
                  id: "store-1",
                  name: "Coop Mega",
                },
                preferredStoreId: "store-1",
                sortOrder: 1,
                unit: "pk",
              },
              {
                amount: "1",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "Paprika",
                id: "ingredient-2",
                ingredientId: "canonical-paprika",
                preferredStore: {
                  id: "store-1",
                  name: "Coop Mega",
                },
                preferredStoreId: "store-1",
                sortOrder: 2,
                unit: "stk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "1",
                category: {
                  id: "category-bakery",
                  name: "Brod",
                },
                categoryId: "category-bakery",
                displayName: "Tortillalefser",
                id: "ingredient-3",
                ingredientId: "canonical-tortilla",
                preferredStore: {
                  id: "store-1",
                  name: "Coop Mega",
                },
                preferredStoreId: "store-1",
                sortOrder: 1,
                unit: "pk",
              },
              {
                amount: "1",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "Lime",
                id: "ingredient-4",
                ingredientId: "canonical-lime",
                preferredStore: {
                  id: "store-2",
                  name: "Meny",
                },
                preferredStoreId: "store-2",
                sortOrder: 2,
                unit: "stk",
              },
              {
                amount: "2",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "Tomater",
                id: "ingredient-5",
                ingredientId: "canonical-tomato",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 3,
                unit: "stk",
              },
            ],
            title: "Quesadilla",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [
        {
          buyOnDate: new Date("2026-05-18T00:00:00.000Z"),
          category: {
            displayName: "Meieri",
            id: "category-dairy",
          },
          categoryId: "category-dairy",
          id: "manual-item-1",
          name: "Yoghurt",
          note: "Til frokost",
          preferredStore: {
            id: "store-1",
            name: "Coop Mega",
          },
          preferredStoreId: "store-1",
          quantity: "2 beger",
          updatedAt: new Date("2026-05-15T00:00:00.000Z"),
        },
      ],
      shoppingOverrides: [
        {
          checked: true,
          includeDespiteStock: false,
          note: "Kjøp på tilbud",
          postponedUntilDate: new Date("2026-05-16T00:00:00.000Z"),
          preferredStore: {
            id: "store-2",
            name: "Meny",
          },
          preferredStoreId: "store-2",
          sourceKey: "entry-1:ingredient-1|entry-2:ingredient-3",
          sourceType: "GENERATED",
          updatedAt: new Date("2026-05-15T10:00:00.000Z"),
        },
        {
          checked: true,
          includeDespiteStock: false,
          note: null,
          postponedUntilDate: null,
          preferredStore: null,
          preferredStoreId: null,
          sourceKey: "manual-item-1",
          sourceType: "MANUAL",
          updatedAt: new Date("2026-05-15T11:00:00.000Z"),
        },
      ],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-1",
            sortOrder: 1,
          },
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-2",
            sortOrder: 2,
          },
        ],
      },
      {
        familyId: null,
        id: "store-2",
        name: "Meny",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-3",
            sortOrder: 1,
          },
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-4",
            sortOrder: 2,
          },
        ],
      },
    ]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(requireFamilyMembershipMock).toHaveBeenCalledWith({
      familyId: "family-1",
      userId: "user-1",
    });
    expect(dbMock.mealPlan.findFirst).toHaveBeenCalledWith({
      select: expect.objectContaining({
        endDate: true,
        entries: expect.objectContaining({
          orderBy: [{ date: "asc" }, { id: "asc" }],
          where: {
            mealType: "DINNER",
          },
        }),
      }),
      where: {
        familyId: "family-1",
        id: "meal-plan-1",
      },
    });
    expect(dbMock.store.findMany).toHaveBeenCalledWith({
      orderBy: [{ name: "asc" }],
      select: expect.objectContaining({
        id: true,
        name: true,
        sections: expect.objectContaining({
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        }),
      }),
      where: {
        OR: [{ familyId: null }, { familyId: "family-1" }],
      },
    });
    expect(dbMock.ingredientCategory.findMany).toHaveBeenCalledWith({
      orderBy: [{ displayName: "asc" }],
      select: {
        displayName: true,
        id: true,
        key: true,
      },
    });
    expect(result.categories.map((category) => category.displayName)).toEqual(["Brod", "Frukt og gront", "Meieri"]);
    expect(result.itemCounts).toEqual({
      family: 0,
      generated: 4,
      manual: 1,
      total: 5,
    });
    expect(result.stores).toEqual([
      {
        id: "store-1",
        name: "Coop Mega",
      },
      {
        id: "store-2",
        name: "Meny",
      },
    ]);
    expect(result.visibleDates).toEqual(["2026-05-15", "2026-05-16", "2026-05-17", "2026-05-18"]);
    expect(result.selectableShoppingDates).toEqual([
      "2026-05-15",
      "2026-05-16",
      "2026-05-17",
      "2026-05-18",
    ]);
    expect(result.projectedItems.map((item) => item.name)).toEqual([
      "Paprika",
      "Yoghurt",
      "Lime",
      "Tortillalefser",
      "Tomater",
    ]);

    const manualItem = result.projectedItems[1];
    const mergedItem = result.projectedItems[3];

    expect(manualItem).toEqual(
      expect.objectContaining({
        buyOnDate: new Date("2026-05-18T00:00:00.000Z"),
        category: {
          id: "category-dairy",
          name: "Meieri",
        },
        checked: true,
        name: "Yoghurt",
        note: "Til frokost",
        preferredStore: {
          id: "store-1",
          name: "Coop Mega",
        },
        quantity: "2 beger",
        quantityLabel: "2 beger",
        sourceKey: "manual-item-1",
        sourceType: "MANUAL",
      }),
    );

    expect(mergedItem).toEqual(
      expect.objectContaining({
        checked: true,
        name: "Tortillalefser",
        note: "Kjøp på tilbud",
        occurrenceCount: 2,
        postponedUntilDate: new Date("2026-05-16T00:00:00.000Z"),
        preferredStore: {
          id: "store-2",
          name: "Meny",
        },
        quantityLabel: "2 pk",
        section: {
          displayName: "Brod",
          sortOrder: 2,
        },
        sourceKey: "entry-1:ingredient-1|entry-2:ingredient-3",
        sourceType: "GENERATED",
      }),
    );
    if (mergedItem.sourceType !== "GENERATED") {
      throw new Error("Expected a generated shopping item.");
    }
    expect(mergedItem.occurrences).toEqual([
      {
        amount: "1",
        date: new Date("2026-05-15T00:00:00.000Z"),
        mealPlanEntryId: "entry-1",
        quantityLabel: "1 pk",
        recipeId: "recipe-1",
        recipeIngredientId: "ingredient-1",
        recipeTitle: "Taco",
        unit: "pk",
      },
      {
        amount: "1",
        date: new Date("2026-05-16T00:00:00.000Z"),
        mealPlanEntryId: "entry-2",
        quantityLabel: "1 pk",
        recipeId: "recipe-2",
        recipeIngredientId: "ingredient-3",
        recipeTitle: "Quesadilla",
        unit: "pk",
      },
    ]);
    expect(mergedItem.preferredStoreConflict).toBe(false);
    expect(result.storeGroups).toHaveLength(3);
    expect(result.storeGroups.map((group) => group.store?.name ?? "Ingen valgt butikk")).toEqual([
      "Coop Mega",
      "Meny",
      "Ingen valgt butikk",
    ]);
    expect(
      result.storeGroups[0]?.sections.flatMap((section) => section.items).find((item) => item.sourceKey === "manual-item-1"),
    ).toEqual(
      expect.objectContaining({
        name: "Yoghurt",
        sourceType: "MANUAL",
      }),
    );
    expect(result.storeGroups[1]?.sections.map((section) => section.displayName)).toEqual([
      "Frukt og gront",
      "Brod",
    ]);
  });

  it("merges canonical ingredients across recipes with different amounts", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  id: "category-dairy",
                  name: "Meieri",
                },
                categoryId: "category-dairy",
                displayName: "Yoghurt",
                id: "ingredient-1",
                ingredientId: "canonical-yoghurt",
                preferredStore: {
                  id: "store-1",
                  name: "Coop Mega",
                },
                preferredStoreId: "store-1",
                sortOrder: 1,
                unit: "beger",
              },
            ],
            title: "Frokostbolle",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "2",
                category: {
                  id: "category-dairy",
                  name: "Meieri",
                },
                categoryId: "category-dairy",
                displayName: "Yoghurt",
                id: "ingredient-2",
                ingredientId: "canonical-yoghurt",
                preferredStore: {
                  id: "store-1",
                  name: "Coop Mega",
                },
                preferredStoreId: "store-1",
                sortOrder: 1,
                unit: "beger",
              },
            ],
            title: "Parfait",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-dairy",
            displayName: "Meieri",
            id: "section-1",
            sortOrder: 1,
          },
        ],
      },
    ]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.itemCounts).toEqual({
      family: 0,
      generated: 1,
      manual: 0,
      total: 1,
    });
    expect(result.projectedItems).toHaveLength(1);

    const mergedYoghurt = result.projectedItems[0];

    if (mergedYoghurt.sourceType !== "GENERATED") {
      throw new Error("Expected a generated shopping item.");
    }

    expect(mergedYoghurt).toEqual(
      expect.objectContaining({
        name: "Yoghurt",
        occurrenceCount: 2,
        quantityLabel: "3 beger",
        sourceKey: "entry-1:ingredient-1|entry-2:ingredient-2",
        sourceType: "GENERATED",
      }),
    );
    expect(mergedYoghurt.occurrences.map((occurrence) => occurrence.quantityLabel)).toEqual([
      "1 beger",
      "2 beger",
    ]);
  });

  it("merges canonical ingredients with different ingredient records by normalized name and unit", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "Agurk",
                id: "ingredient-1",
                ingredientId: "canonical-cucumber-a",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "2",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "agurk",
                id: "ingredient-2",
                ingredientId: "canonical-cucumber-b",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Salat",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-1",
            sortOrder: 1,
          },
        ],
      },
    ]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.projectedItems).toHaveLength(1);

    const mergedCucumber = result.projectedItems[0];

    if (mergedCucumber.sourceType !== "GENERATED") {
      throw new Error("Expected a generated shopping item.");
    }

    expect(mergedCucumber).toEqual(
      expect.objectContaining({
        name: "Agurk",
        occurrenceCount: 2,
        quantityLabel: "3 stk",
        recipeCount: 2,
      }),
    );
  });

  it("sums identical units when the same recipe is planned on multiple days", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  displayName: "Frukt og gront",
                  id: "category-produce",
                },
                categoryId: "category-produce",
                displayName: "Løk",
                id: "ingredient-1",
                ingredientId: "canonical-onion",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Lapskaus",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  displayName: "Frukt og gront",
                  id: "category-produce",
                },
                categoryId: "category-produce",
                displayName: "Løk",
                id: "ingredient-2",
                ingredientId: "canonical-onion",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Lapskaus",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.projectedItems).toHaveLength(1);
    expect(result.projectedItems[0]).toEqual(
      expect.objectContaining({
        name: "Løk",
        occurrenceCount: 2,
        quantityLabel: "2 stk",
      }),
    );
  });

  it("merges canonical ingredients with different preferred stores and flags conflict", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "Agurk",
                id: "ingredient-1",
                ingredientId: "canonical-cucumber",
                preferredStore: {
                  id: "store-1",
                  name: "Coop Mega",
                },
                preferredStoreId: "store-1",
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "1",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "Agurk",
                id: "ingredient-2",
                ingredientId: "canonical-cucumber",
                preferredStore: {
                  id: "store-2",
                  name: "Meny",
                },
                preferredStoreId: "store-2",
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Salat",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [],
      },
      {
        familyId: null,
        id: "store-2",
        name: "Meny",
        sections: [],
      },
    ]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.projectedItems).toHaveLength(1);

    const mergedCucumber = result.projectedItems[0];

    if (mergedCucumber.sourceType !== "GENERATED") {
      throw new Error("Expected a generated shopping item.");
    }

    expect(mergedCucumber).toEqual(
      expect.objectContaining({
        name: "Agurk",
        occurrenceCount: 2,
        preferredStoreConflict: true,
        recipeCount: 2,
        sourceKey: "entry-1:ingredient-1|entry-2:ingredient-2",
      }),
    );
  });

  it("merges free-text ingredients with the same display name across recipes", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "Persille",
                id: "ingredient-1",
                ingredientId: null,
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Suppe",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "2",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "Persille",
                id: "ingredient-2",
                ingredientId: null,
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Salat",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.projectedItems).toHaveLength(1);
    expect(result.projectedItems[0]).toEqual(
      expect.objectContaining({
        name: "Persille",
        occurrenceCount: 2,
        quantityLabel: "3 stk",
        recipeCount: 2,
      }),
    );
  });

  it("keeps free-text ingredients separate when display names differ", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  displayName: "Frukt og gront",
                  id: "category-produce",
                },
                categoryId: "category-produce",
                displayName: "Agurk",
                id: "ingredient-1",
                ingredientId: null,
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "1",
                category: {
                  displayName: "Frukt og gront",
                  id: "category-produce",
                },
                categoryId: "category-produce",
                displayName: "Tomat",
                id: "ingredient-2",
                ingredientId: null,
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Salat",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.projectedItems).toHaveLength(2);
    expect(result.projectedItems.map((item) => item.name)).toEqual(["Agurk", "Tomat"]);
  });

  it("applies legacy single-occurrence overrides after merge", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  id: "category-dairy",
                  name: "Meieri",
                },
                categoryId: "category-dairy",
                displayName: "Yoghurt",
                id: "ingredient-1",
                ingredientId: "canonical-yoghurt",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "beger",
              },
            ],
            title: "Frokostbolle",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "2",
                category: {
                  id: "category-dairy",
                  name: "Meieri",
                },
                categoryId: "category-dairy",
                displayName: "Yoghurt",
                id: "ingredient-2",
                ingredientId: "canonical-yoghurt",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "beger",
              },
            ],
            title: "Parfait",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [
        {
          checked: true,
          excludedFromList: false,
          includeDespiteStock: false,
          note: "Kjøp ekstra",
          postponedUntilDate: null,
          preferredStore: null,
          preferredStoreId: null,
          sourceKey: "entry-2:ingredient-2",
          sourceType: "GENERATED",
          updatedAt: new Date("2026-05-16T12:00:00.000Z"),
        },
      ],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.projectedItems).toHaveLength(1);

    const mergedYoghurt = result.projectedItems[0];

    if (mergedYoghurt.sourceType !== "GENERATED") {
      throw new Error("Expected a generated shopping item.");
    }

    expect(mergedYoghurt).toEqual(
      expect.objectContaining({
        checked: true,
        note: "Kjøp ekstra",
        recipeCount: 2,
        sourceKey: "entry-1:ingredient-1|entry-2:ingredient-2",
      }),
    );
  });

  it("uses an override quantity instead of the merged recipe amount", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-dairy", name: "Meieri" },
                categoryId: "category-dairy",
                displayName: "Yoghurt",
                id: "ingredient-1",
                ingredientId: "canonical-yoghurt",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "beger",
              },
            ],
            title: "Frokostbolle",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [
        {
          checked: false,
          excludedFromList: false,
          includeDespiteStock: false,
          note: null,
          postponedUntilDate: null,
          preferredStore: null,
          preferredStoreId: null,
          quantity: " 4 beger ",
          sourceKey: "entry-1:ingredient-1",
          sourceType: "GENERATED",
          updatedAt: new Date("2026-05-16T12:00:00.000Z"),
        },
      ],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.projectedItems[0]).toEqual(
      expect.objectContaining({
        quantity: "4 beger",
        quantityLabel: "4 beger",
        sourceType: "GENERATED",
      }),
    );
  });

  it("keeps an overlapping quantity override after the generated source key changes", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-dairy", name: "Meieri" },
                categoryId: "category-dairy",
                displayName: "Yoghurt",
                id: "ingredient-1",
                ingredientId: "canonical-yoghurt",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "beger",
              },
            ],
            title: "Frokostbolle",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "2",
                category: { id: "category-dairy", name: "Meieri" },
                categoryId: "category-dairy",
                displayName: "Yoghurt",
                id: "ingredient-2",
                ingredientId: "canonical-yoghurt",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "beger",
              },
            ],
            title: "Parfait",
          },
          recipeId: "recipe-2",
        },
        {
          date: new Date("2026-05-17T00:00:00.000Z"),
          id: "entry-3",
          mealType: "DINNER",
          recipe: {
            id: "recipe-3",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-dairy", name: "Meieri" },
                categoryId: "category-dairy",
                displayName: "Yoghurt",
                id: "ingredient-3",
                ingredientId: "canonical-yoghurt",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "beger",
              },
            ],
            title: "Smoothie",
          },
          recipeId: "recipe-3",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [
        {
          checked: false,
          excludedFromList: false,
          includeDespiteStock: false,
          note: null,
          postponedUntilDate: null,
          preferredStore: null,
          preferredStoreId: null,
          quantity: "6 beger",
          sourceKey: "entry-1:ingredient-1|entry-2:ingredient-2",
          sourceType: "GENERATED",
          updatedAt: new Date("2026-05-16T12:00:00.000Z"),
        },
      ],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Langhelg",
    });
    dbMock.store.findMany.mockResolvedValue([]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.projectedItems[0]).toEqual(
      expect.objectContaining({
        quantity: "6 beger",
        quantityLabel: "6 beger",
        sourceKey: "entry-1:ingredient-1|entry-2:ingredient-2|entry-3:ingredient-3",
        sourceType: "GENERATED",
      }),
    );
  });

  it("merges undated extra meals with dinners and keeps extra-only ingredients", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-taco",
            ingredients: [
              {
                amount: "1",
                category: { displayName: "Kjott", id: "category-meat" },
                categoryId: "category-meat",
                displayName: "Kylling",
                id: "ingredient-dinner",
                ingredientId: "canonical-chicken",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-taco",
        },
      ],
      extraMeals: [
        {
          id: "extra-1",
          recipe: {
            id: "recipe-salad",
            ingredients: [
              {
                amount: "1",
                category: { displayName: "Kjott", id: "category-meat" },
                categoryId: "category-meat",
                displayName: "Kylling",
                id: "ingredient-extra",
                ingredientId: "canonical-chicken",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
              {
                amount: "1",
                category: { displayName: "Frukt og gront", id: "category-produce" },
                categoryId: "category-produce",
                displayName: "Salat",
                id: "ingredient-salad",
                ingredientId: "canonical-salad",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 2,
                unit: "stk",
              },
            ],
            title: "Kyllingsalat",
          },
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Ukehandel",
      updatedAt: new Date("2026-05-15T00:00:00.000Z"),
    });
    dbMock.store.findMany.mockResolvedValue([]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });
    const generatedItems = result.projectedItems.filter(
      (item) => item.sourceType === "GENERATED",
    );
    const chicken = generatedItems.find((item) => item.name === "Kylling");
    const salad = generatedItems.find((item) => item.name === "Salat");

    expect(generatedItems.map((item) => item.name).sort()).toEqual([
      "Kylling",
      "Salat",
    ]);
    expect(chicken).toEqual(
      expect.objectContaining({
        firstDate: new Date("2026-05-15T00:00:00.000Z"),
        occurrenceCount: 2,
        sourceKey: "entry-1:ingredient-dinner|extra-1:ingredient-extra",
      }),
    );
    expect(salad).toEqual(
      expect.objectContaining({
        firstDate: null,
        occurrenceCount: 1,
        sourceKey: "extra-1:ingredient-salad",
      }),
    );
    if (salad?.sourceType === "GENERATED") {
      expect(salad.occurrences[0]?.date).toBeNull();
    }
  });

  describe("getMealPlanStoreModeData", () => {
    function registerStoreModePlans(
      anchorPlan: Record<string, unknown>,
      extraPlans: Record<string, unknown>[] = [],
      options: {
        coveringPlan?: Record<string, unknown> | null;
        nextPlan?: Record<string, unknown> | null;
        tripFocus?: "CURRENT" | "NEXT" | "ALL";
      } = {},
    ) {
      const plans = [...extraPlans];

      if (!plans.some((plan) => plan.id === anchorPlan.id)) {
        plans.push(anchorPlan);
      }

      plans.sort((left, right) => {
        const leftStart = (left.startDate as Date).getTime();
        const rightStart = (right.startDate as Date).getTime();

        if (leftStart !== rightStart) {
          return leftStart - rightStart;
        }

        return String(left.id).localeCompare(String(right.id), "nb");
      });

      const coveringPlan =
        options.coveringPlan === undefined ? anchorPlan : options.coveringPlan;
      const nextPlan =
        options.nextPlan === undefined
          ? (extraPlans.find(
              (plan) =>
                (plan.startDate as Date).getTime() >
                new Date("2026-05-14T00:00:00.000Z").getTime(),
            ) ?? null)
          : options.nextPlan;

      dbMock.mealPlan.findFirst.mockImplementation(
        (args: { where?: Record<string, unknown> }) => {
          const where = args.where ?? {};

          if (typeof where.id === "string") {
            return (
              plans.find((plan) => plan.id === where.id) ?? anchorPlan
            );
          }

          const startDateFilter = where.startDate as
            | { gt?: Date; lte?: Date }
            | undefined;

          if (startDateFilter?.lte) {
            return coveringPlan;
          }

          if (startDateFilter?.gt) {
            return nextPlan ? { id: nextPlan.id } : null;
          }

          return anchorPlan;
        },
      );
      dbMock.mealPlan.findMany.mockImplementation(
        (args: { select?: Record<string, unknown> }) => {
          if (args.select && "entries" in args.select) {
            return plans;
          }

          return plans.map((plan) => ({
            endDate: plan.endDate,
            startDate: plan.startDate,
          }));
        },
      );
      dbMock.userStorePreference.findUnique.mockResolvedValue({
        selectedStoreId: null,
        storeModeTripFocus: options.tripFocus ?? "CURRENT",
      });
    }

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-05-14T09:30:45.000Z"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

  it("builds store mode with all due items ordered by the selected store layout", async () => {
    registerStoreModePlans({
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  id: "category-bakery",
                  name: "Brod",
                },
                categoryId: "category-bakery",
                displayName: "Wraps",
                id: "ingredient-1",
                ingredientId: "canonical-wraps",
                preferredStore: {
                  id: "store-1",
                  name: "Coop Mega",
                },
                preferredStoreId: "store-1",
                sortOrder: 1,
                unit: "pk",
              },
              {
                amount: "1",
                category: {
                  id: "category-produce",
                  name: "Frukt og gront",
                },
                categoryId: "category-produce",
                displayName: "Paprika",
                id: "ingredient-2",
                ingredientId: "canonical-paprika",
                preferredStore: {
                  id: "store-2",
                  name: "Meny",
                },
                preferredStoreId: "store-2",
                sortOrder: 2,
                unit: "stk",
              },
            ],
            title: "Tacofredag",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [
        {
          buyOnDate: new Date("2026-05-18T00:00:00.000Z"),
          category: {
            displayName: "Meieri",
            id: "category-dairy",
          },
          categoryId: "category-dairy",
          id: "manual-item-1",
          name: "Yoghurt",
          note: null,
          preferredStore: {
            id: "store-1",
            name: "Coop Mega",
          },
          preferredStoreId: "store-1",
          quantity: "2 beger",
          updatedAt: new Date("2026-05-15T00:00:00.000Z"),
        },
      ],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Helgehandel",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-1",
            sortOrder: 1,
          },
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-2",
            sortOrder: 2,
          },
          {
            categoryId: "category-dairy",
            displayName: "Meieri",
            id: "section-3",
            sortOrder: 3,
          },
        ],
      },
      {
        familyId: "family-1",
        id: "store-2",
        name: "Meny",
        sections: [
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-4",
            sortOrder: 1,
          },
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-5",
            sortOrder: 2,
          },
          {
            categoryId: "category-dairy",
            displayName: "Meieri",
            id: "section-6",
            sortOrder: 3,
          },
        ],
      },
    ]);
    dbMock.userStorePreference.findUnique.mockResolvedValue({
      selectedStoreId: "store-2",
      storeModeTripFocus: "CURRENT",
    });

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(dbMock.userStorePreference.findUnique).toHaveBeenCalledWith({
      select: {
        selectedStoreId: true,
        storeModeTripFocus: true,
      },
      where: {
        userId_familyId: {
          familyId: "family-1",
          userId: "user-1",
        },
      },
    });
    expect(result.selectedStore).toEqual({
      id: "store-2",
      name: "Meny",
    });
    expect(result.activeShoppingDate).toEqual(new Date("2026-05-16T00:00:00.000Z"));
    expect(result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name))).toEqual([
      "Wraps",
      "Paprika",
      "Yoghurt",
    ]);
    expect(result.includedMealPlans).toEqual([
      {
        id: "meal-plan-1",
        status: "DRAFT",
        title: "Helgehandel",
      },
    ]);
    expect(result.dueSectionGroups[0]?.items[0]).toEqual(
      expect.objectContaining({
        mealPlanId: "meal-plan-1",
        mealPlanTitle: "Helgehandel",
      }),
    );
  });

  it("includes items from today through plan end even when the saved shopping date is later", async () => {
    registerStoreModePlans({
      activeShoppingDate: new Date("2026-05-17T00:00:00.000Z"),
      endDate: new Date("2026-05-17T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-bakery", name: "Brod" },
                categoryId: "category-bakery",
                displayName: "Wraps",
                id: "ingredient-1",
                ingredientId: "canonical-wraps",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "pk",
              },
            ],
            title: "Mandag",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-produce", name: "Frukt og gront" },
                categoryId: "category-produce",
                displayName: "Paprika",
                id: "ingredient-2",
                ingredientId: "canonical-paprika",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Tirsdag",
          },
          recipeId: "recipe-2",
        },
        {
          date: new Date("2026-05-17T00:00:00.000Z"),
          id: "entry-3",
          mealType: "DINNER",
          recipe: {
            id: "recipe-3",
            ingredients: [
              {
                amount: "2",
                category: { id: "category-dairy", name: "Meieri" },
                categoryId: "category-dairy",
                displayName: "Yoghurt",
                id: "ingredient-3",
                ingredientId: "canonical-yoghurt",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "beger",
              },
            ],
            title: "Onsdag",
          },
          recipeId: "recipe-3",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Ukehandel",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: "family-1",
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-1",
            sortOrder: 1,
          },
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-2",
            sortOrder: 2,
          },
          {
            categoryId: "category-dairy",
            displayName: "Meieri",
            id: "section-3",
            sortOrder: 3,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual(["Wraps", "Paprika", "Yoghurt"]);
  });

  it("excludes past meals from the trip list", async () => {
    vi.setSystemTime(new Date("2026-05-16T09:30:45.000Z"));

    registerStoreModePlans({
      activeShoppingDate: new Date("2026-05-15T00:00:00.000Z"),
      endDate: new Date("2026-05-17T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-14T00:00:00.000Z"),
          id: "entry-0",
          mealType: "DINNER",
          recipe: {
            id: "recipe-0",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-bakery", name: "Brod" },
                categoryId: "category-bakery",
                displayName: "Gammel wrap",
                id: "ingredient-0",
                ingredientId: "canonical-old-wrap",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "pk",
              },
            ],
            title: "Sondag",
          },
          recipeId: "recipe-0",
        },
        {
          date: new Date("2026-05-16T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-produce", name: "Frukt og gront" },
                categoryId: "category-produce",
                displayName: "Paprika",
                id: "ingredient-1",
                ingredientId: "canonical-paprika",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Tirsdag",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-14T00:00:00.000Z"),
      status: "DRAFT",
      title: "Ukehandel",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: "family-1",
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-1",
            sortOrder: 1,
          },
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-2",
            sortOrder: 2,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual(["Paprika"]);
  });

  it("keeps an opted-in staple on the trip when its recipe date is already past", async () => {
    vi.setSystemTime(new Date("2026-05-16T09:30:45.000Z"));
    getFamilyStockMatchSetMock.mockResolvedValue({
      displayNameNormalized: new Set(),
      ingredientIds: new Set(["canonical-salt"]),
    });

    const saltPlan = {
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-14T00:00:00.000Z"),
          id: "entry-past",
          mealType: "DINNER",
          recipe: {
            id: "recipe-past",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-produce", name: "Frukt og gront" },
                categoryId: "category-produce",
                displayName: "Salt",
                id: "ingredient-salt",
                ingredientId: "canonical-salt",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "ts",
              },
            ],
            title: "Mandag",
          },
          recipeId: "recipe-past",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      startDate: new Date("2026-05-14T00:00:00.000Z"),
      status: "DRAFT",
      title: "Ukehandel",
    };
    const stores = [
      {
        familyId: "family-1",
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-1",
            sortOrder: 1,
          },
        ],
      },
    ];

    registerStoreModePlans({
      ...saltPlan,
      shoppingOverrides: [],
    });
    dbMock.store.findMany.mockResolvedValue(stores);

    const hidden = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      hidden.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual([]);
    expect(hidden.stockIngredientsForStoreMode).toEqual([
      expect.objectContaining({
        mealPlanId: "meal-plan-1",
        name: "Salt",
        sourceKey: "entry-past:ingredient-salt",
      }),
    ]);

    registerStoreModePlans({
      ...saltPlan,
      shoppingOverrides: [
        {
          checked: false,
          excludedFromList: false,
          includeDespiteStock: true,
          note: null,
          postponedUntilDate: null,
          preferredStore: null,
          preferredStoreId: null,
          quantity: null,
          sourceKey: "entry-past:ingredient-salt",
          sourceType: "GENERATED",
          updatedAt: new Date("2026-05-16T08:00:00.000Z"),
        },
      ],
    });
    dbMock.store.findMany.mockResolvedValue(stores);

    const visible = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      visible.dueSectionGroups.flatMap((section) =>
        section.items.map((item) => item.name),
      ),
    ).toEqual(["Salt"]);
    expect(visible.stockIngredientsForStoreMode).toEqual([]);
  });

  it("keeps undated extra meals on the trip after earlier dinners are past", async () => {
    vi.setSystemTime(new Date("2026-05-16T09:30:45.000Z"));

    registerStoreModePlans({
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      endDate: new Date("2026-05-17T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-14T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-taco",
            ingredients: [
              {
                amount: "1",
                category: { displayName: "Kjott", id: "category-meat" },
                categoryId: "category-meat",
                displayName: "Kylling",
                id: "ingredient-dinner",
                ingredientId: "canonical-chicken",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
              {
                amount: "1",
                category: { displayName: "Brod", id: "category-bakery" },
                categoryId: "category-bakery",
                displayName: "Lefse",
                id: "ingredient-lefse",
                ingredientId: "canonical-lefse",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 2,
                unit: "pk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-taco",
        },
      ],
      extraMeals: [
        {
          id: "extra-1",
          recipe: {
            id: "recipe-salad",
            ingredients: [
              {
                amount: "1",
                category: { displayName: "Kjott", id: "category-meat" },
                categoryId: "category-meat",
                displayName: "Kylling",
                id: "ingredient-extra",
                ingredientId: "canonical-chicken",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
              {
                amount: "1",
                category: { displayName: "Frukt og gront", id: "category-produce" },
                categoryId: "category-produce",
                displayName: "Salat",
                id: "ingredient-salad",
                ingredientId: "canonical-salad",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 2,
                unit: "stk",
              },
            ],
            title: "Kyllingsalat",
          },
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-14T00:00:00.000Z"),
      status: "DRAFT",
      title: "Ukehandel",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: "family-1",
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-meat",
            displayName: "Kjott",
            id: "section-1",
            sortOrder: 1,
          },
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-2",
            sortOrder: 2,
          },
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-3",
            sortOrder: 3,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      result.dueSectionGroups
        .flatMap((section) => section.items.map((item) => item.name))
        .sort(),
    ).toEqual(["Kylling", "Salat"]);
  });

  it("includes merged cross-day ingredients through the end of the meal plan", async () => {
    registerStoreModePlans({
      activeShoppingDate: new Date("2026-05-18T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-produce", name: "Frukt og gront" },
                categoryId: "category-produce",
                displayName: "Løk",
                id: "ingredient-1",
                ingredientId: "canonical-onion",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Fredag",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-18T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "2",
                category: { id: "category-produce", name: "Frukt og gront" },
                categoryId: "category-produce",
                displayName: "Løk",
                id: "ingredient-2",
                ingredientId: "canonical-onion",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
              {
                amount: "1",
                category: { id: "category-dairy", name: "Meieri" },
                categoryId: "category-dairy",
                displayName: "Krem",
                id: "ingredient-3",
                ingredientId: "canonical-cream",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 2,
                unit: "dl",
              },
            ],
            title: "Mandag",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Ukehandel",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: "family-1",
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-1",
            sortOrder: 1,
          },
          {
            categoryId: "category-dairy",
            displayName: "Meieri",
            id: "section-2",
            sortOrder: 2,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      result.dueSectionGroups
        .flatMap((section) => section.items.map((item) => item.name))
        .sort(),
    ).toEqual(["Krem", "Løk"]);
  });

  it("includes a postponed generated item when the postponed date is still ahead", async () => {
    registerStoreModePlans({
      activeShoppingDate: new Date("2026-05-18T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-produce", name: "Frukt og gront" },
                categoryId: "category-produce",
                displayName: "Paprika",
                id: "ingredient-1",
                ingredientId: "canonical-paprika",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Fredag",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [
        {
          checked: false,
          excludedFromList: false,
          includeDespiteStock: false,
          note: null,
          postponedUntilDate: new Date("2026-05-18T00:00:00.000Z"),
          preferredStore: null,
          preferredStoreId: null,
          sourceKey: "entry-1:ingredient-1",
          sourceType: "GENERATED",
          updatedAt: new Date("2026-05-15T10:00:00.000Z"),
        },
      ],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Ukehandel",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: "family-1",
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-1",
            sortOrder: 1,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual(["Paprika"]);
  });

  it("keeps merged cross-day ingredients on the trip when today is after the first occurrence", async () => {
    vi.setSystemTime(new Date("2026-05-16T09:30:45.000Z"));

    registerStoreModePlans({
      activeShoppingDate: new Date("2026-05-18T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-produce", name: "Frukt og gront" },
                categoryId: "category-produce",
                displayName: "Løk",
                id: "ingredient-1",
                ingredientId: "canonical-onion",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Fredag",
          },
          recipeId: "recipe-1",
        },
        {
          date: new Date("2026-05-18T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "2",
                category: { id: "category-produce", name: "Frukt og gront" },
                categoryId: "category-produce",
                displayName: "Løk",
                id: "ingredient-2",
                ingredientId: "canonical-onion",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Mandag",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Ukehandel",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: "family-1",
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-1",
            sortOrder: 1,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual(["Løk"]);
  });

  it("does not pull generated items into the trip when all effective dates are in the past", async () => {
    vi.setSystemTime(new Date("2026-05-18T09:30:45.000Z"));

    registerStoreModePlans({
      activeShoppingDate: new Date("2026-05-18T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-produce", name: "Frukt og gront" },
                categoryId: "category-produce",
                displayName: "Løk",
                id: "ingredient-1",
                ingredientId: "canonical-onion",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Fredag",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Ukehandel",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: "family-1",
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-1",
            sortOrder: 1,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual([]);
  });

  it("merges due items from multiple non-past meal plans", async () => {
    const anchorPlan = {
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-17T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-bakery", name: "Brod" },
                categoryId: "category-bakery",
                displayName: "Wraps",
                id: "ingredient-1",
                ingredientId: "canonical-wraps",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "pk",
              },
            ],
            title: "Tacofredag",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Helgehandel",
      updatedAt: new Date("2026-05-01T12:00:00.000Z"),
    };
    const nextWeekPlan = {
      activeShoppingDate: new Date("2026-05-19T00:00:00.000Z"),
      endDate: new Date("2026-05-25T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-19T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-pasta", name: "Pasta" },
                categoryId: "category-pasta",
                displayName: "Spaghetti",
                id: "ingredient-2",
                ingredientId: "canonical-spaghetti",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "pk",
              },
            ],
            title: "Pasta mandag",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-2",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-19T00:00:00.000Z"),
      status: "APPROVED",
      title: "Neste uke",
      updatedAt: new Date("2026-05-02T12:00:00.000Z"),
    };

    registerStoreModePlans(anchorPlan, [nextWeekPlan], {
      coveringPlan: null,
      nextPlan: nextWeekPlan,
      tripFocus: "ALL",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-1",
            sortOrder: 1,
          },
          {
            categoryId: "category-pasta",
            displayName: "Pasta",
            id: "section-2",
            sortOrder: 2,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.effectiveTripFocus).toBe("ALL");
    expect(result.includedMealPlans).toEqual([
      {
        id: "meal-plan-1",
        status: "DRAFT",
        title: "Helgehandel",
      },
      {
        id: "meal-plan-2",
        status: "APPROVED",
        title: "Neste uke",
      },
    ]);
    expect(
      result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual(["Wraps", "Spaghetti"]);
    expect(result.dueSectionGroups.flatMap((section) => section.items)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          mealPlanId: "meal-plan-1",
          mealPlanTitle: "Helgehandel",
          name: "Wraps",
        }),
        expect.objectContaining({
          mealPlanId: "meal-plan-2",
          mealPlanTitle: "Neste uke",
          name: "Spaghetti",
        }),
      ]),
    );
  });

  it("keeps the same grocery on two meal plans as separate cards when grocery grouping is on", async () => {
    getStoreModeShoppingDisplayPreferencesMock.mockResolvedValue({
      groceryGrouping: "GROUPED",
      showCategoryHeadings: true,
    });

    const garlicIngredient = {
      amount: "1",
      category: { id: "category-produce", name: "Frukt og gront" },
      categoryId: "category-produce",
      displayName: "Hvitlok",
      preferredStore: null,
      preferredStoreId: null,
      sortOrder: 1,
    };
    const anchorPlan = {
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-17T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                ...garlicIngredient,
                id: "ingredient-1",
                ingredientId: "canonical-garlic",
                unit: "fedd",
              },
            ],
            title: "Pasta",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Helgehandel",
      updatedAt: new Date("2026-05-01T12:00:00.000Z"),
    };
    const nextWeekPlan = {
      activeShoppingDate: new Date("2026-05-19T00:00:00.000Z"),
      endDate: new Date("2026-05-25T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-19T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                ...garlicIngredient,
                amount: "2",
                id: "ingredient-2",
                ingredientId: "canonical-garlic",
                unit: "stk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-2",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-19T00:00:00.000Z"),
      status: "APPROVED",
      title: "Neste uke",
      updatedAt: new Date("2026-05-02T12:00:00.000Z"),
    };

    registerStoreModePlans(anchorPlan, [nextWeekPlan], {
      coveringPlan: null,
      nextPlan: nextWeekPlan,
      tripFocus: "ALL",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-produce",
            displayName: "Frukt og gront",
            id: "section-1",
            sortOrder: 1,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });
    const garlicItems = result.dueSectionGroups.flatMap((section) =>
      section.items.filter((item) => item.name === "Hvitlok"),
    );

    expect(garlicItems).toHaveLength(2);
    expect(garlicItems.map((item) => item.mealPlanId)).toEqual([
      "meal-plan-1",
      "meal-plan-2",
    ]);
    expect(result.dueSectionGroups.flatMap((section) => section.items)).toHaveLength(2);
  });

  it("limits store mode to the covering meal plan for CURRENT trip focus", async () => {
    const currentPlan = {
      activeShoppingDate: new Date("2026-05-14T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-17T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-bakery", name: "Brod" },
                categoryId: "category-bakery",
                displayName: "Wraps",
                id: "ingredient-1",
                ingredientId: "canonical-wraps",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "pk",
              },
            ],
            title: "Tacofredag",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-12T00:00:00.000Z"),
      status: "DRAFT",
      title: "Denne uken",
      updatedAt: new Date("2026-05-01T12:00:00.000Z"),
    };
    const nextWeekPlan = {
      activeShoppingDate: new Date("2026-05-19T00:00:00.000Z"),
      endDate: new Date("2026-05-25T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-19T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-pasta", name: "Pasta" },
                categoryId: "category-pasta",
                displayName: "Spaghetti",
                id: "ingredient-2",
                ingredientId: "canonical-spaghetti",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "pk",
              },
            ],
            title: "Pasta mandag",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-2",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-19T00:00:00.000Z"),
      status: "APPROVED",
      title: "Neste uke",
      updatedAt: new Date("2026-05-02T12:00:00.000Z"),
    };

    registerStoreModePlans(currentPlan, [nextWeekPlan], {
      coveringPlan: currentPlan,
      nextPlan: nextWeekPlan,
      tripFocus: "CURRENT",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-1",
            sortOrder: 1,
          },
          {
            categoryId: "category-pasta",
            displayName: "Pasta",
            id: "section-2",
            sortOrder: 2,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.effectiveTripFocus).toBe("CURRENT");
    expect(result.canFocusNext).toBe(true);
    expect(result.includedMealPlans).toEqual([
      {
        id: "meal-plan-1",
        status: "DRAFT",
        title: "Denne uken",
      },
    ]);
    expect(result.mealPlan.id).toBe("meal-plan-1");
    expect(
      result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual(["Wraps"]);
  });

  it("limits store mode to the next meal plan for NEXT trip focus", async () => {
    const currentPlan = {
      activeShoppingDate: new Date("2026-05-14T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-17T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-bakery", name: "Brod" },
                categoryId: "category-bakery",
                displayName: "Wraps",
                id: "ingredient-1",
                ingredientId: "canonical-wraps",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "pk",
              },
            ],
            title: "Tacofredag",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-12T00:00:00.000Z"),
      status: "DRAFT",
      title: "Denne uken",
      updatedAt: new Date("2026-05-01T12:00:00.000Z"),
    };
    const nextWeekPlan = {
      activeShoppingDate: new Date("2026-05-19T00:00:00.000Z"),
      endDate: new Date("2026-05-25T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-19T00:00:00.000Z"),
          id: "entry-2",
          mealType: "DINNER",
          recipe: {
            id: "recipe-2",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-pasta", name: "Pasta" },
                categoryId: "category-pasta",
                displayName: "Spaghetti",
                id: "ingredient-2",
                ingredientId: "canonical-spaghetti",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "pk",
              },
            ],
            title: "Pasta mandag",
          },
          recipeId: "recipe-2",
        },
      ],
      id: "meal-plan-2",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-19T00:00:00.000Z"),
      status: "APPROVED",
      title: "Neste uke",
      updatedAt: new Date("2026-05-02T12:00:00.000Z"),
    };

    registerStoreModePlans(currentPlan, [nextWeekPlan], {
      coveringPlan: currentPlan,
      nextPlan: nextWeekPlan,
      tripFocus: "NEXT",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-bakery",
            displayName: "Brod",
            id: "section-1",
            sortOrder: 1,
          },
          {
            categoryId: "category-pasta",
            displayName: "Pasta",
            id: "section-2",
            sortOrder: 2,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.effectiveTripFocus).toBe("NEXT");
    expect(result.includedMealPlans).toEqual([
      {
        id: "meal-plan-2",
        status: "APPROVED",
        title: "Neste uke",
      },
    ]);
    expect(result.mealPlan.id).toBe("meal-plan-2");
    expect(result.activeShoppingDate).toEqual(
      new Date("2026-05-19T00:00:00.000Z"),
    );
    expect(
      result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual(["Spaghetti"]);
  });

  it("dedupes meal-plan items against family items in merged store mode", async () => {
    registerStoreModePlans({
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-17T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: { id: "category-dairy", name: "Meieri" },
                categoryId: "category-dairy",
                displayName: "Melk",
                id: "ingredient-1",
                ingredientId: "canonical-milk",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "l",
              },
            ],
            title: "Frokost",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Helgehandel",
      updatedAt: new Date("2026-05-01T12:00:00.000Z"),
    });
    dbMock.familyShoppingItem.findMany.mockResolvedValue([
      {
        category: {
          displayName: "Meieri",
          id: "category-dairy",
        },
        categoryId: "category-dairy",
        checked: false,
        id: "family-item-1",
        name: "Melk",
        note: null,
        preferredStore: null,
        preferredStoreId: null,
        quantity: "1",
        updatedAt: new Date("2026-05-10T00:00:00.000Z"),
      },
    ]);
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [
          {
            categoryId: "category-dairy",
            displayName: "Meieri",
            id: "section-1",
            sortOrder: 1,
          },
        ],
      },
    ]);

    const result = await getMealPlanStoreModeData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(
      result.dueSectionGroups.flatMap((section) => section.items.map((item) => item.name)),
    ).toEqual(["Melk"]);
    expect(result.dueSectionGroups.flatMap((section) => section.items)[0]?.sourceType).toBe(
      "FAMILY",
    );
  });
  });

  it("excludes stock ingredients from generated shopping items and exposes a stock summary", async () => {
    getFamilyStockMatchSetMock.mockResolvedValue({
      displayNameNormalized: new Set(),
      ingredientIds: new Set(["canonical-lime"]),
    });

    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  displayName: "Frukt og gront",
                  id: "category-produce",
                },
                categoryId: "category-produce",
                displayName: "Lime",
                id: "ingredient-1",
                ingredientId: "canonical-lime",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
              {
                amount: "1",
                category: {
                  displayName: "Brod",
                  id: "category-bakery",
                },
                categoryId: "category-bakery",
                displayName: "Tortillalefser",
                id: "ingredient-2",
                ingredientId: "canonical-tortilla",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 2,
                unit: "pk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Uke 20",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [],
      },
    ]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.itemCounts.generated).toBe(1);
    expect(result.projectedItems.map((item) => item.name)).toEqual(["Tortillalefser"]);
    expect(result.stockIngredientCount).toBe(1);
    expect(result.stockIngredientsForPlan[0]).toMatchObject({
      isOptedIn: false,
      name: "Lime",
      sourceKey: "entry-1:ingredient-1",
    });
  });

  it("includes opted-in stock ingredients in generated shopping items", async () => {
    getFamilyStockMatchSetMock.mockResolvedValue({
      displayNameNormalized: new Set(),
      ingredientIds: new Set(["canonical-lime"]),
    });

    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  displayName: "Frukt og gront",
                  id: "category-produce",
                },
                categoryId: "category-produce",
                displayName: "Lime",
                id: "ingredient-1",
                ingredientId: "canonical-lime",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [
        {
          checked: false,
          excludedFromList: false,
          includeDespiteStock: true,
          note: null,
          postponedUntilDate: null,
          preferredStore: null,
          preferredStoreId: null,
          sourceKey: "entry-1:ingredient-1",
          sourceType: "GENERATED",
          updatedAt: new Date("2026-05-15T10:00:00.000Z"),
        },
      ],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Uke 20",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [],
      },
    ]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.itemCounts.generated).toBe(1);
    expect(result.projectedItems[0]?.name).toBe("Lime");
    expect(result.stockIngredientCount).toBe(0);
  });

  it("omits generated shopping items marked as excluded from the list", async () => {
    getFamilyStockMatchSetMock.mockResolvedValue({
      displayNameNormalized: new Set(),
      ingredientIds: new Set(),
    });

    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [
        {
          date: new Date("2026-05-15T00:00:00.000Z"),
          id: "entry-1",
          mealType: "DINNER",
          recipe: {
            id: "recipe-1",
            ingredients: [
              {
                amount: "1",
                category: {
                  displayName: "Frukt og gront",
                  id: "category-produce",
                },
                categoryId: "category-produce",
                displayName: "Lime",
                id: "ingredient-1",
                ingredientId: "canonical-lime",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 1,
                unit: "stk",
              },
              {
                amount: "1",
                category: {
                  displayName: "Brod",
                  id: "category-bakery",
                },
                categoryId: "category-bakery",
                displayName: "Tortillalefser",
                id: "ingredient-2",
                ingredientId: "canonical-tortilla",
                preferredStore: null,
                preferredStoreId: null,
                sortOrder: 2,
                unit: "pk",
              },
            ],
            title: "Taco",
          },
          recipeId: "recipe-1",
        },
      ],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [
        {
          checked: false,
          excludedFromList: true,
          includeDespiteStock: false,
          note: null,
          postponedUntilDate: null,
          preferredStore: null,
          preferredStoreId: null,
          sourceKey: "entry-1:ingredient-1",
          sourceType: "GENERATED",
          updatedAt: new Date("2026-05-15T10:00:00.000Z"),
        },
      ],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Uke 20",
    });
    dbMock.store.findMany.mockResolvedValue([
      {
        familyId: null,
        id: "store-1",
        name: "Coop Mega",
        sections: [],
      },
    ]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.itemCounts.generated).toBe(1);
    expect(result.projectedItems.map((item) => item.name)).toEqual(["Tortillalefser"]);
    expect(result.excludedGeneratedItems.map((item) => item.name)).toEqual(["Lime"]);
    expect(result.excludedGeneratedCount).toBe(1);
  });

  it("throws a not-found response when the meal plan is outside the family scope", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue(null);

    await expect(
      getMealPlanShoppingData({
        familyId: "family-1",
        mealPlanId: "meal-plan-404",
        userId: "user-1",
      }),
    ).rejects.toMatchObject({
      status: 404,
      statusText: "Not Found",
    });

    expect(dbMock.store.findMany).not.toHaveBeenCalled();
    expect(dbMock.ingredientCategory.findMany).not.toHaveBeenCalled();
  });

  it("includes unchecked family items in meal plan shopping data", async () => {
    dbMock.mealPlan.findFirst.mockResolvedValue({
      activeShoppingDate: null,
      endDate: new Date("2026-05-18T00:00:00.000Z"),
      entries: [],
      id: "meal-plan-1",
      manualShoppingItems: [],
      shoppingOverrides: [],
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      status: "DRAFT",
      title: "Uke 20",
    });
    dbMock.familyShoppingItem.findMany.mockResolvedValue([
      {
        category: {
          displayName: "Annet",
          id: "category-other",
        },
        categoryId: "category-other",
        checked: false,
        id: "family-item-1",
        name: "Batterier",
        note: null,
        preferredStore: null,
        preferredStoreId: null,
        quantity: "1 pk",
        updatedAt: new Date("2026-05-10T00:00:00.000Z"),
      },
    ]);

    const result = await getMealPlanShoppingData({
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result.familyStoreGroups).toHaveLength(1);
    expect(
      result.familyStoreGroups[0]?.sections[0]?.items.map((item) => item.name),
    ).toEqual(["Batterier"]);
    expect(result.itemCounts.family).toBe(1);
  });

  it("dedupes meal-plan items that overlap with family items in combined mode", () => {
    const familyItems = [
      {
        category: { id: "category-dairy", name: "Meieri" },
        checked: false,
        collaborationVersion: "v1",
        mealPlanId: null,
        mealPlanTitle: null,
        name: "Melk",
        note: null,
        preferredStore: null,
        quantity: "1",
        quantityLabel: "1",
        section: { displayName: "Meieri", sortOrder: 1 },
        sourceKey: "family-1",
        sourceType: "FAMILY" as const,
      },
    ];
    const mealPlanItems = [
      {
        amount: "1",
        buyOnDate: null,
        category: { id: "category-dairy", name: "Meieri" },
        checked: false,
        collaborationVersion: "v2",
        firstDate: new Date("2026-05-16T00:00:00.000Z"),
        isStockItem: false,
        lastDate: new Date("2026-05-16T00:00:00.000Z"),
        mealPlanId: "meal-plan-1",
        mealPlanTitle: "Uke 20",
        name: "Melk",
        note: null,
        occurrenceCount: 1,
        occurrences: [],
        postponedUntilDate: null,
        preferredStore: null,
        preferredStoreConflict: false,
        quantity: null,
        quantityLabel: "1 l",
        recipeCount: 1,
        section: { displayName: "Meieri", sortOrder: 1 },
        sourceKey: "generated-1",
        sourceType: "GENERATED" as const,
        unit: "l",
      },
      {
        buyOnDate: null,
        category: { id: "category-other", name: "Annet" },
        checked: false,
        collaborationVersion: "v3",
        mealPlanId: "meal-plan-1",
        mealPlanTitle: "Uke 20",
        name: "Lime",
        note: null,
        overrideVersion: "",
        preferredStore: null,
        quantity: "2",
        quantityLabel: "2",
        section: { displayName: "Annet", sortOrder: 2 },
        sourceKey: "manual-1",
        sourceType: "MANUAL" as const,
      },
    ];

    const merged = mergeFamilyAndMealPlanShoppingItems({
      familyItems,
      mealPlanItems,
    });

    expect(merged.map((item) => item.name)).toEqual(["Melk", "Lime"]);
    expect(merged).toHaveLength(2);
  });

  it("returns combined family shopping data when mode and meal plan are available", async () => {
    getFamilyShoppingListModeMock.mockResolvedValue("COMBINED");
    dbMock.familyShoppingItem.findMany.mockResolvedValue([
      {
        category: {
          displayName: "Annet",
          id: "category-other",
        },
        categoryId: "category-other",
        checked: false,
        id: "family-item-1",
        name: "Batterier",
        note: null,
        preferredStore: null,
        preferredStoreId: null,
        quantity: "1",
        updatedAt: new Date("2026-05-10T00:00:00.000Z"),
      },
    ]);
    dbMock.mealPlan.findFirst.mockImplementation(
      (args: { where: { id?: string } }) => {
        if (args.where.id) {
          return {
            activeShoppingDate: null,
            endDate: new Date("2026-05-18T00:00:00.000Z"),
            entries: [],
            id: "meal-plan-1",
            manualShoppingItems: [
              {
                buyOnDate: null,
                category: {
                  displayName: "Annet",
                  id: "category-other",
                },
                categoryId: "category-other",
                id: "manual-1",
                name: "Lime",
                note: null,
                preferredStore: null,
                preferredStoreId: null,
                quantity: "2",
                updatedAt: new Date("2026-05-10T00:00:00.000Z"),
              },
            ],
            shoppingOverrides: [],
            startDate: new Date("2026-05-15T00:00:00.000Z"),
            status: "DRAFT",
            title: "Uke 20",
          };
        }

        return {
          endDate: new Date("2026-05-18T00:00:00.000Z"),
          id: "meal-plan-1",
          startDate: new Date("2026-05-15T00:00:00.000Z"),
          status: "DRAFT",
          title: "Uke 20",
        };
      },
    );
    dbMock.store.findMany.mockResolvedValue([]);

    const result = await getFamilyShoppingData({
      familyId: "family-1",
      referenceDate: new Date("2026-05-16T00:00:00.000Z"),
      userId: "user-1",
    });

    expect(result.activeListMode).toBe("COMBINED");
    expect(result.canOfferCombined).toBe(true);
    expect(result.todayMealPlan).toEqual({
      id: "meal-plan-1",
      status: "DRAFT",
      title: "Uke 20",
    });
    expect(result.itemCounts.family).toBe(1);
    expect(result.itemCounts.mealPlan).toBe(1);
    expect(result.itemCounts.total).toBe(2);
    expect(result.projectedItems.map((item) => item.name).sort()).toEqual([
      "Batterier",
      "Lime",
    ]);
  });
});

function generatedLine({
  displayName,
  id,
  ingredientId,
}: {
  displayName: string;
  id: string;
  ingredientId: string | null;
}) {
  return {
    amount: "1",
    category: {
      displayName: "Tørrvarer",
      id: "category-dry",
    },
    categoryId: "category-dry",
    displayName,
    id,
    ingredientId,
    preferredStore: null,
    preferredStoreId: null,
    sortOrder: 1,
    unit: "ts",
  };
}

describe("resolveGeneratedStockIdentity", () => {
  it("resolves a linked generated line by its merged source key", () => {
    const identity = resolveGeneratedStockIdentity({
      mealPlan: {
        entries: [
          {
            date: new Date("2026-05-15T00:00:00.000Z"),
            id: "entry-1",
            mealType: "DINNER",
            recipe: {
              id: "recipe-1",
              ingredients: [
                generatedLine({
                  displayName: "Salt",
                  id: "line-1",
                  ingredientId: "ingredient-salt",
                }),
              ],
              title: "Taco",
            },
            recipeId: "recipe-1",
          },
        ],
      } as Parameters<typeof resolveGeneratedStockIdentity>[0]["mealPlan"],
      sourceKey: "entry-1:line-1",
    });

    expect(identity).toEqual({
      displayName: "Salt",
      ingredientId: "ingredient-salt",
    });
  });

  it("resolves an unlinked generated line by display name", () => {
    const identity = resolveGeneratedStockIdentity({
      mealPlan: {
        entries: [
          {
            date: new Date("2026-05-15T00:00:00.000Z"),
            id: "entry-1",
            mealType: "DINNER",
            recipe: {
              id: "recipe-1",
              ingredients: [
                generatedLine({
                  displayName: "Olivenolje",
                  id: "line-2",
                  ingredientId: null,
                }),
              ],
              title: "Taco",
            },
            recipeId: "recipe-1",
          },
        ],
      } as Parameters<typeof resolveGeneratedStockIdentity>[0]["mealPlan"],
      sourceKey: "entry-1:line-2",
    });

    expect(identity).toEqual({
      displayName: "Olivenolje",
      ingredientId: null,
    });
  });

  it("returns null when the source key is not on the plan", () => {
    const identity = resolveGeneratedStockIdentity({
      mealPlan: {
        entries: [],
      } as unknown as Parameters<
        typeof resolveGeneratedStockIdentity
      >[0]["mealPlan"],
      sourceKey: "missing",
    });

    expect(identity).toBeNull();
  });
});
