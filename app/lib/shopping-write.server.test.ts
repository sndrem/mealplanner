import { ShoppingItemSource } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  dbMock,
  getFamilyStockMatchSetMock,
  getStockIngredientsForMealPlanMock,
  loadShoppingMealPlanMock,
  requireFamilyAdminMock,
  requireFamilyMembershipMock,
  resolveGeneratedStockIdentityMock,
  transactionMock,
} = vi.hoisted(() => {
  const transactionMock = {
    manualShoppingItem: {
      delete: vi.fn(),
      findFirst: vi.fn(),
    },
    recipeIngredient: {
      findUnique: vi.fn(),
    },
    shoppingItemCheckEvent: {
      create: vi.fn(),
    },
    shoppingItemOverride: {
      create: vi.fn(),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
  };

  return {
    dbMock: {
      $transaction: vi.fn(),
      ingredient: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
      },
      ingredientCategory: {
        findUnique: vi.fn(),
      },
      manualShoppingItem: {
        create: vi.fn(),
        deleteMany: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      mealPlan: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      shoppingItemOverride: {
        create: vi.fn(),
        delete: vi.fn(),
        deleteMany: vi.fn(),
        findUnique: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        upsert: vi.fn(),
      },
      store: {
        findFirst: vi.fn(),
      },
      familyShoppingCatalogItem: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
      },
      familyShoppingItem: {
        deleteMany: vi.fn(),
        findFirst: vi.fn(),
      },
      familyStockIngredient: {
        create: vi.fn(),
        findUnique: vi.fn(),
      },
    },
    getFamilyStockMatchSetMock: vi.fn(),
    getStockIngredientsForMealPlanMock: vi.fn(),
    loadShoppingMealPlanMock: vi.fn(),
    requireFamilyAdminMock: vi.fn(),
    requireFamilyMembershipMock: vi.fn(),
    resolveGeneratedStockIdentityMock: vi.fn(),
    transactionMock,
  };
});

vi.mock("./db.server", () => {
  return {
    db: dbMock,
  };
});

vi.mock("./family.server", () => {
  return {
    requireFamilyAdmin: requireFamilyAdminMock,
    requireFamilyMembership: requireFamilyMembershipMock,
  };
});

vi.mock("./write-observability.server", () => {
  return {
    logCollaborationFailure: vi.fn(),
    logCollaborationWrite: vi.fn(),
  };
});

vi.mock("./shopping.server", () => {
  return {
    getStockIngredientsForMealPlan: getStockIngredientsForMealPlanMock,
    loadShoppingMealPlan: loadShoppingMealPlanMock,
    resolveGeneratedStockIdentity: resolveGeneratedStockIdentityMock,
  };
});

vi.mock("./stock.server", () => {
  return {
    getFamilyStockMatchSet: getFamilyStockMatchSetMock,
  };
});

import {
  markFamilyShoppingItemAsStock,
  markGeneratedShoppingItemsAsStock,
  optInStockShoppingItems,
  resolveQuickAddManualShoppingItemValues,
  toggleShoppingItemChecked,
  updateActiveShoppingDate,
  updateGeneratedShoppingItemQuantity,
} from "./shopping-write.server";

const mockMealPlan = {
  endDate: new Date("2026-05-18T00:00:00.000Z"),
  id: "meal-plan-1",
  startDate: new Date("2026-05-15T00:00:00.000Z"),
  updatedAt: new Date("2026-05-15T00:00:00.000Z"),
};

describe("shopping-write.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireFamilyMembershipMock.mockResolvedValue({
      familyId: "family-1",
      id: "membership-1",
      role: "ADMIN",
      userId: "user-1",
    });
    requireFamilyAdminMock.mockResolvedValue({
      familyId: "family-1",
      id: "membership-1",
      role: "ADMIN",
      userId: "user-1",
    });
    dbMock.mealPlan.findFirst.mockResolvedValue(mockMealPlan);
    dbMock.mealPlan.findMany.mockResolvedValue([
      {
        endDate: mockMealPlan.endDate,
        startDate: mockMealPlan.startDate,
      },
    ]);
    dbMock.mealPlan.updateMany.mockResolvedValue({ count: 1 });
    dbMock.manualShoppingItem.updateMany.mockResolvedValue({ count: 1 });
    dbMock.manualShoppingItem.deleteMany.mockResolvedValue({ count: 1 });
    dbMock.shoppingItemOverride.updateMany.mockResolvedValue({ count: 1 });
    dbMock.shoppingItemOverride.deleteMany.mockResolvedValue({ count: 1 });
    dbMock.shoppingItemOverride.findMany.mockResolvedValue([]);
    dbMock.familyShoppingCatalogItem.findFirst.mockResolvedValue(null);
    dbMock.familyShoppingCatalogItem.findUnique.mockResolvedValue(null);
    dbMock.ingredient.findFirst.mockResolvedValue(null);
    dbMock.$transaction.mockImplementation(async (callback: (tx: typeof transactionMock) => unknown) =>
      callback(transactionMock),
    );
    transactionMock.shoppingItemOverride.create.mockResolvedValue({
      id: "override-created",
    });
    transactionMock.shoppingItemOverride.deleteMany.mockResolvedValue({
      count: 1,
    });
    transactionMock.shoppingItemOverride.updateMany.mockResolvedValue({
      count: 1,
    });
    transactionMock.shoppingItemCheckEvent.create.mockResolvedValue({
      id: "check-event-1",
    });
    transactionMock.manualShoppingItem.findFirst.mockResolvedValue({
      name: "Kaffe",
    });
    transactionMock.recipeIngredient.findUnique.mockResolvedValue({
      displayName: "Paprika",
    });
  });


  it("resolves quick-add values from a canonical ingredient", async () => {
    dbMock.ingredientCategory.findUnique.mockResolvedValue({
      id: "category-other",
    });
    dbMock.ingredient.findUnique.mockResolvedValue({
      canonicalName: "Melk",
      defaultCategoryId: "category-dairy",
    });

    const result = await resolveQuickAddManualShoppingItemValues({
      familyId: "family-1",
      input: {
        ingredientId: "ingredient-milk",
      },
    });

    expect(result).toEqual({
      ok: true,
      resolvedIngredientId: "ingredient-milk",
      values: {
        buyOnDate: "",
        categoryId: "category-dairy",
        name: "Melk",
        note: "",
        preferredStoreId: "",
        quantity: "1",
      },
    });
  });

  it("uses an explicit quick-add quantity for ingredient matches", async () => {
    dbMock.ingredientCategory.findUnique.mockResolvedValue({
      id: "category-other",
    });
    dbMock.ingredient.findUnique.mockResolvedValue({
      canonicalName: "Melk",
      defaultCategoryId: "category-dairy",
    });

    const result = await resolveQuickAddManualShoppingItemValues({
      familyId: "family-1",
      input: {
        ingredientId: "ingredient-milk",
        quantity: "4 flasker",
      },
    });

    expect(result).toEqual({
      ok: true,
      resolvedIngredientId: "ingredient-milk",
      values: {
        buyOnDate: "",
        categoryId: "category-dairy",
        name: "Melk",
        note: "",
        preferredStoreId: "",
        quantity: "4 flasker",
      },
    });
  });

  it("resolves quick-add values from a family catalog item id", async () => {
    dbMock.ingredientCategory.findUnique.mockResolvedValue({
      id: "category-other",
    });
    dbMock.familyShoppingCatalogItem.findFirst.mockResolvedValue({
      defaultCategoryId: "category-household",
      defaultQuantity: "1 pk",
      displayName: "Tørkerull",
      id: "catalog-1",
    });

    const result = await resolveQuickAddManualShoppingItemValues({
      familyId: "family-1",
      input: {
        catalogItemId: "catalog-1",
      },
    });

    expect(result).toEqual({
      ok: true,
      values: {
        buyOnDate: "",
        categoryId: "category-household",
        name: "Tørkerull",
        note: "",
        preferredStoreId: "",
        quantity: "1 pk",
      },
    });
  });

  it("uses catalog defaults when typing a matching custom name", async () => {
    dbMock.ingredientCategory.findUnique.mockResolvedValue({
      id: "category-other",
    });
    dbMock.familyShoppingCatalogItem.findUnique.mockResolvedValue({
      defaultCategoryId: "category-household",
      defaultQuantity: "2 pk",
      displayName: "Tørkerull",
      id: "catalog-1",
    });

    const result = await resolveQuickAddManualShoppingItemValues({
      familyId: "family-1",
      input: {
        name: "tørkerull",
      },
    });

    expect(result).toEqual({
      ok: true,
      values: {
        buyOnDate: "",
        categoryId: "category-household",
        name: "Tørkerull",
        note: "",
        preferredStoreId: "",
        quantity: "2 pk",
      },
    });
  });

  it("prefers an explicit quantity over catalog default quantity", async () => {
    dbMock.ingredientCategory.findUnique.mockResolvedValue({
      id: "category-other",
    });
    dbMock.familyShoppingCatalogItem.findFirst.mockResolvedValue({
      defaultCategoryId: "category-household",
      defaultQuantity: "1 pk",
      displayName: "Tørkerull",
      id: "catalog-1",
    });

    const result = await resolveQuickAddManualShoppingItemValues({
      familyId: "family-1",
      input: {
        catalogItemId: "catalog-1",
        quantity: "3 pk",
      },
    });

    expect(result).toEqual({
      ok: true,
      values: {
        buyOnDate: "",
        categoryId: "category-household",
        name: "Tørkerull",
        note: "",
        preferredStoreId: "",
        quantity: "3 pk",
      },
    });
  });


  it("places a typed register name in the ingredient category", async () => {
    dbMock.ingredientCategory.findUnique.mockResolvedValue({
      id: "category-other",
    });
    dbMock.ingredient.findFirst.mockResolvedValue({
      canonicalName: "Melk",
      defaultCategoryId: "category-dairy",
      id: "ingredient-milk",
    });

    const result = await resolveQuickAddManualShoppingItemValues({
      familyId: "family-1",
      input: {
        name: "melk",
      },
    });

    expect(result).toEqual({
      ok: true,
      resolvedIngredientId: "ingredient-milk",
      values: {
        buyOnDate: "",
        categoryId: "category-dairy",
        name: "Melk",
        note: "",
        preferredStoreId: "",
        quantity: "1",
      },
    });
  });

  it("prefers a register category when the family catalog row is Annet", async () => {
    dbMock.ingredientCategory.findUnique.mockResolvedValue({
      id: "category-other",
    });
    dbMock.familyShoppingCatalogItem.findUnique.mockResolvedValue({
      defaultCategoryId: "category-other",
      defaultQuantity: "2 l",
      displayName: "Melk",
      id: "catalog-milk",
    });
    dbMock.ingredient.findFirst.mockResolvedValue({
      canonicalName: "Melk",
      defaultCategoryId: "category-dairy",
      id: "ingredient-milk",
    });

    const result = await resolveQuickAddManualShoppingItemValues({
      familyId: "family-1",
      input: {
        name: "Melk",
      },
    });

    expect(result).toEqual({
      ok: true,
      resolvedIngredientId: "ingredient-milk",
      values: {
        buyOnDate: "",
        categoryId: "category-dairy",
        name: "Melk",
        note: "",
        preferredStoreId: "",
        quantity: "2 l",
      },
    });
  });

  it("keeps a custom catalog category ahead of the register", async () => {
    dbMock.ingredientCategory.findUnique.mockResolvedValue({
      id: "category-other",
    });
    dbMock.familyShoppingCatalogItem.findUnique.mockResolvedValue({
      defaultCategoryId: "category-household",
      defaultQuantity: "2 pk",
      displayName: "Tørkerull",
      id: "catalog-1",
    });
    dbMock.ingredient.findFirst.mockResolvedValue({
      canonicalName: "Tørkerull",
      defaultCategoryId: "category-dairy",
      id: "ingredient-towels",
    });

    const result = await resolveQuickAddManualShoppingItemValues({
      familyId: "family-1",
      input: {
        name: "tørkerull",
      },
    });

    expect(result).toEqual({
      ok: true,
      values: {
        buyOnDate: "",
        categoryId: "category-household",
        name: "Tørkerull",
        note: "",
        preferredStoreId: "",
        quantity: "2 pk",
      },
    });
  });

  it("uses the register category when a catalog id is stored as Annet", async () => {
    dbMock.ingredientCategory.findUnique.mockResolvedValue({
      id: "category-other",
    });
    dbMock.familyShoppingCatalogItem.findFirst.mockResolvedValue({
      defaultCategoryId: "category-other",
      defaultQuantity: "2 l",
      displayName: "Melk",
      id: "catalog-milk",
    });
    dbMock.ingredient.findFirst.mockResolvedValue({
      canonicalName: "Melk",
      defaultCategoryId: "category-dairy",
      id: "ingredient-milk",
    });

    const result = await resolveQuickAddManualShoppingItemValues({
      familyId: "family-1",
      input: {
        catalogItemId: "catalog-milk",
      },
    });

    expect(result).toEqual({
      ok: true,
      resolvedIngredientId: "ingredient-milk",
      values: {
        buyOnDate: "",
        categoryId: "category-dairy",
        name: "Melk",
        note: "",
        preferredStoreId: "",
        quantity: "2 l",
      },
    });
  });


  it("removes manual checked overrides when unchecking a manual row", async () => {
    dbMock.manualShoppingItem.findFirst.mockResolvedValue({
      id: "manual-item-1",
    });
    dbMock.shoppingItemOverride.findUnique.mockResolvedValue({
      checked: true,
      id: "override-1",
      note: null,
      postponedUntilDate: null,
      preferredStoreId: null,
      sourceType: ShoppingItemSource.MANUAL,
      updatedAt: new Date("2026-05-15T00:00:00.000Z"),
    });

    const result = await toggleShoppingItemChecked({
      checked: false,
      expectedUpdatedAt: new Date("2026-05-15T00:00:00.000Z").toISOString(),
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      sourceKey: "manual-item-1",
      sourceType: ShoppingItemSource.MANUAL,
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "UPDATED",
    });
    expect(transactionMock.shoppingItemOverride.deleteMany).toHaveBeenCalledWith({
      where: {
        id: "override-1",
        updatedAt: new Date("2026-05-15T00:00:00.000Z"),
      },
    });
    expect(transactionMock.shoppingItemOverride.updateMany).not.toHaveBeenCalled();
    expect(transactionMock.shoppingItemCheckEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorUserId: "user-1",
        checked: false,
        familyId: "family-1",
        itemName: "Kaffe",
        mealPlanId: "meal-plan-1",
        sourceType: ShoppingItemSource.MANUAL,
        targetKey: "manual-item-1",
        targetType: "MEAL_PLAN_ITEM",
      }),
    });
  });

  it("records history when checking a generated shopping item", async () => {
    dbMock.shoppingItemOverride.findUnique.mockResolvedValue(null);

    const result = await toggleShoppingItemChecked({
      checked: true,
      expectedUpdatedAt: "",
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      sourceKey: "entry-1:ingredient-1",
      sourceType: ShoppingItemSource.GENERATED,
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "UPDATED",
    });
    expect(transactionMock.shoppingItemOverride.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        checked: true,
        sourceKey: "entry-1:ingredient-1",
        sourceType: ShoppingItemSource.GENERATED,
      }),
    });
    expect(transactionMock.recipeIngredient.findUnique).toHaveBeenCalledWith({
      select: {
        displayName: true,
      },
      where: {
        id: "ingredient-1",
      },
    });
    expect(transactionMock.shoppingItemCheckEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorUserId: "user-1",
        checked: true,
        itemName: "Paprika",
        sourceType: ShoppingItemSource.GENERATED,
        targetKey: "entry-1:ingredient-1",
        targetType: "MEAL_PLAN_ITEM",
      }),
    });
  });

  it("does not record history for no-op uncheck without an override", async () => {
    dbMock.shoppingItemOverride.findUnique.mockResolvedValue(null);

    const result = await toggleShoppingItemChecked({
      checked: false,
      expectedUpdatedAt: "",
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      sourceKey: "entry-1:ingredient-1",
      sourceType: ShoppingItemSource.GENERATED,
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "UPDATED",
    });
    expect(dbMock.$transaction).not.toHaveBeenCalled();
    expect(transactionMock.shoppingItemCheckEvent.create).not.toHaveBeenCalled();
  });


  it("updates quantity on a generated shopping item", async () => {
    dbMock.shoppingItemOverride.findUnique.mockResolvedValue({
      checked: false,
      excludedFromList: false,
      id: "override-1",
      includeDespiteStock: false,
      note: null,
      postponedUntilDate: null,
      preferredStoreId: null,
      quantity: "2 stk",
      sourceKey: "entry-1:ingredient-1",
      sourceType: ShoppingItemSource.GENERATED,
      updatedAt: new Date("2026-05-15T00:00:00.000Z"),
    });

    const result = await updateGeneratedShoppingItemQuantity({
      expectedUpdatedAt: new Date("2026-05-15T00:00:00.000Z").toISOString(),
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      quantity: " 4 flasker ",
      sourceKey: "entry-1:ingredient-1",
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "UPDATED",
    });
    expect(dbMock.shoppingItemOverride.updateMany).toHaveBeenCalledWith({
      data: {
        checked: false,
        excludedFromList: false,
        includeDespiteStock: false,
        note: null,
        postponedUntilDate: null,
        preferredStoreId: null,
        quantity: "4 flasker",
        sourceKey: "entry-1:ingredient-1",
        updatedByUserId: "user-1",
      },
      where: {
        id: "override-1",
        updatedAt: new Date("2026-05-15T00:00:00.000Z"),
      },
    });
  });

  it("clears a quantity-only generated override", async () => {
    dbMock.shoppingItemOverride.findUnique.mockResolvedValue({
      checked: false,
      excludedFromList: false,
      id: "override-1",
      includeDespiteStock: false,
      note: null,
      postponedUntilDate: null,
      preferredStoreId: null,
      quantity: "4 flasker",
      sourceKey: "entry-1:ingredient-1",
      sourceType: ShoppingItemSource.GENERATED,
      updatedAt: new Date("2026-05-15T00:00:00.000Z"),
    });

    const result = await updateGeneratedShoppingItemQuantity({
      expectedUpdatedAt: new Date("2026-05-15T00:00:00.000Z").toISOString(),
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      quantity: "  ",
      sourceKey: "entry-1:ingredient-1",
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "UPDATED",
    });
    expect(dbMock.shoppingItemOverride.deleteMany).toHaveBeenCalledWith({
      where: {
        id: "override-1",
        updatedAt: new Date("2026-05-15T00:00:00.000Z"),
      },
    });
    expect(dbMock.shoppingItemOverride.updateMany).not.toHaveBeenCalled();
  });

  it("keeps a quantity-only override when unchecking a generated item", async () => {
    dbMock.shoppingItemOverride.findUnique.mockResolvedValue({
      checked: true,
      excludedFromList: false,
      id: "override-1",
      includeDespiteStock: false,
      note: null,
      postponedUntilDate: null,
      preferredStoreId: null,
      quantity: "4 flasker",
      sourceType: ShoppingItemSource.GENERATED,
      updatedAt: new Date("2026-05-15T00:00:00.000Z"),
    });

    const result = await toggleShoppingItemChecked({
      checked: false,
      expectedUpdatedAt: new Date("2026-05-15T00:00:00.000Z").toISOString(),
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      sourceKey: "entry-1:ingredient-1",
      sourceType: ShoppingItemSource.GENERATED,
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "UPDATED",
    });
    expect(transactionMock.shoppingItemOverride.updateMany).toHaveBeenCalledWith({
      data: {
        checked: false,
        updatedByUserId: "user-1",
      },
      where: {
        id: "override-1",
        updatedAt: new Date("2026-05-15T00:00:00.000Z"),
      },
    });
    expect(transactionMock.shoppingItemOverride.deleteMany).not.toHaveBeenCalled();
  });

  it("migrates an overlapping generated quantity override onto the current source key", async () => {
    dbMock.shoppingItemOverride.findUnique.mockResolvedValue(null);
    dbMock.shoppingItemOverride.findMany.mockResolvedValue([
      {
        checked: false,
        excludedFromList: false,
        id: "override-1",
        includeDespiteStock: false,
        note: null,
        postponedUntilDate: null,
        preferredStoreId: null,
        quantity: "4 flasker",
        sourceKey: "entry-1:ingredient-1|entry-2:ingredient-2",
        sourceType: ShoppingItemSource.GENERATED,
        updatedAt: new Date("2026-05-15T00:00:00.000Z"),
      },
    ]);

    const result = await updateGeneratedShoppingItemQuantity({
      expectedUpdatedAt: new Date("2026-05-15T00:00:00.000Z").toISOString(),
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      quantity: "6 flasker",
      sourceKey: "entry-1:ingredient-1|entry-2:ingredient-2|entry-3:ingredient-3",
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "UPDATED",
    });
    expect(dbMock.shoppingItemOverride.updateMany).toHaveBeenCalledWith({
      data: {
        checked: false,
        excludedFromList: false,
        includeDespiteStock: false,
        note: null,
        postponedUntilDate: null,
        preferredStoreId: null,
        quantity: "6 flasker",
        sourceKey: "entry-1:ingredient-1|entry-2:ingredient-2|entry-3:ingredient-3",
        updatedByUserId: "user-1",
      },
      where: {
        id: "override-1",
        updatedAt: new Date("2026-05-15T00:00:00.000Z"),
      },
    });
  });

  it("opts stock ingredients into the generated shopping list", async () => {
    loadShoppingMealPlanMock.mockResolvedValue({
      id: "meal-plan-1",
      shoppingOverrides: [],
    });
    getFamilyStockMatchSetMock.mockResolvedValue({
      displayNameNormalized: new Set(),
      ingredientIds: new Set(["ingredient-salt"]),
    });
    getStockIngredientsForMealPlanMock.mockReturnValue([
      {
        isOptedIn: false,
        name: "Salt",
        sourceKey: "entry-1:ingredient-1",
      },
    ]);
    dbMock.shoppingItemOverride.findUnique.mockResolvedValue(null);
    dbMock.shoppingItemOverride.upsert.mockResolvedValue({
      id: "override-stock-1",
    });

    const result = await optInStockShoppingItems({
      familyId: "family-1",
      targets: [
        {
          mealPlanId: "meal-plan-1",
          sourceKey: "entry-1:ingredient-1",
        },
      ],
      userId: "user-1",
    });

    expect(result.status).toBe("UPDATED");
    expect(dbMock.shoppingItemOverride.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          includeDespiteStock: true,
          mealPlanId: "meal-plan-1",
          sourceKey: "entry-1:ingredient-1",
        }),
        update: expect.objectContaining({
          includeDespiteStock: true,
        }),
      }),
    );
  });

  it("rejects a staple that is not on the meal plan that owns the target", async () => {
    loadShoppingMealPlanMock.mockImplementation(
      async ({ mealPlanId }: { mealPlanId: string }) => ({
        id: mealPlanId,
        shoppingOverrides: [],
      }),
    );
    getFamilyStockMatchSetMock.mockResolvedValue({
      displayNameNormalized: new Set(),
      ingredientIds: new Set(["ingredient-salt"]),
    });
    getStockIngredientsForMealPlanMock.mockImplementation(
      ({ mealPlan }: { mealPlan: { id: string } }) =>
        mealPlan.id === "meal-plan-1"
          ? [
              {
                isOptedIn: false,
                name: "Salt",
                sourceKey: "entry-1:ingredient-1",
              },
            ]
          : [],
    );

    const result = await optInStockShoppingItems({
      familyId: "family-1",
      targets: [
        {
          mealPlanId: "meal-plan-2",
          sourceKey: "entry-1:ingredient-1",
        },
      ],
      userId: "user-1",
    });

    expect(result).toEqual({
      formError: "En eller flere basisvarer finnes ikke i ukeplanen.",
      status: "VALIDATION_ERROR",
    });
    expect(dbMock.shoppingItemOverride.upsert).not.toHaveBeenCalled();
  });

  it("updates the meal plan active shopping date within range", async () => {
    const result = await updateActiveShoppingDate({
      activeShoppingDate: "2026-05-17",
      expectedMealPlanUpdatedAt: mockMealPlan.updatedAt.toISOString(),
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "UPDATED",
    });
    expect(dbMock.mealPlan.updateMany).toHaveBeenCalledWith({
      data: {
        activeShoppingDate: new Date("2026-05-17T00:00:00.000Z"),
        updatedByUserId: "user-1",
      },
      where: {
        id: "meal-plan-1",
        updatedAt: mockMealPlan.updatedAt,
      },
    });
  });

  it("accepts an active shopping date from another family meal plan range", async () => {
    dbMock.mealPlan.findMany.mockResolvedValue([
      {
        endDate: new Date("2026-05-18T00:00:00.000Z"),
        startDate: new Date("2026-05-15T00:00:00.000Z"),
      },
      {
        endDate: new Date("2026-05-25T00:00:00.000Z"),
        startDate: new Date("2026-05-22T00:00:00.000Z"),
      },
    ]);

    const result = await updateActiveShoppingDate({
      activeShoppingDate: "2026-05-23",
      expectedMealPlanUpdatedAt: mockMealPlan.updatedAt.toISOString(),
      familyId: "family-1",
      mealPlanId: "meal-plan-1",
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "UPDATED",
    });
    expect(dbMock.mealPlan.updateMany).toHaveBeenCalledWith({
      data: expect.objectContaining({
        activeShoppingDate: new Date("2026-05-23T00:00:00.000Z"),
      }),
      where: {
        id: "meal-plan-1",
        updatedAt: mockMealPlan.updatedAt,
      },
    });
  });

  it("marks a linked generated line as one canonical basisvare", async () => {
    loadShoppingMealPlanMock.mockResolvedValue({ id: "meal-plan-1" });
    resolveGeneratedStockIdentityMock.mockReturnValue({
      displayName: "Salt",
      ingredientId: "ingredient-salt",
    });
    dbMock.ingredient.findUnique.mockResolvedValue({ id: "ingredient-salt" });
    dbMock.familyStockIngredient.findUnique.mockResolvedValue(null);
    dbMock.familyStockIngredient.create.mockResolvedValue({ id: "stock-1" });

    const result = await markGeneratedShoppingItemsAsStock({
      familyId: "family-1",
      targets: [
        {
          mealPlanId: "meal-plan-1",
          sourceKey: "entry-1:ingredient-1",
        },
      ],
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "CREATED",
      stockIngredientId: "stock-1",
    });
    expect(dbMock.familyStockIngredient.create).toHaveBeenCalledWith({
      data: {
        familyId: "family-1",
        ingredientId: "ingredient-salt",
        note: null,
      },
      select: {
        id: true,
      },
    });
  });

  it("marks a family shopping item as a basisvare and removes it from the list", async () => {
    const updatedAt = new Date("2026-05-01T12:00:00.000Z");
    dbMock.familyShoppingItem.findFirst.mockResolvedValue({
      id: "family-milk",
      name: "Melk",
      updatedAt,
    });
    dbMock.familyStockIngredient.findUnique.mockResolvedValue(null);
    dbMock.familyStockIngredient.create.mockResolvedValue({ id: "stock-milk" });
    dbMock.familyShoppingItem.deleteMany.mockResolvedValue({ count: 1 });

    const result = await markFamilyShoppingItemAsStock({
      expectedUpdatedAt: updatedAt.toISOString(),
      familyId: "family-1",
      familyItemId: "family-milk",
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "CREATED",
      stockIngredientId: "stock-milk",
    });
    expect(dbMock.familyStockIngredient.create).toHaveBeenCalledWith({
      data: {
        displayNameNormalized: "melk",
        familyId: "family-1",
        note: null,
      },
      select: {
        id: true,
      },
    });
    expect(dbMock.familyShoppingItem.deleteMany).toHaveBeenCalledWith({
      where: {
        familyId: "family-1",
        id: "family-milk",
        updatedAt,
      },
    });
  });

  it("marks an unlinked generated line by normalized display name", async () => {
    loadShoppingMealPlanMock.mockResolvedValue({ id: "meal-plan-1" });
    resolveGeneratedStockIdentityMock.mockReturnValue({
      displayName: "Olivenolje",
      ingredientId: null,
    });
    dbMock.familyStockIngredient.findUnique.mockResolvedValue(null);
    dbMock.familyStockIngredient.create.mockResolvedValue({ id: "stock-2" });

    const result = await markGeneratedShoppingItemsAsStock({
      familyId: "family-1",
      targets: [
        {
          mealPlanId: "meal-plan-1",
          sourceKey: "entry-1:ingredient-2",
        },
      ],
      userId: "user-1",
    });

    expect(result.status).toBe("CREATED");
    expect(dbMock.familyStockIngredient.create).toHaveBeenCalledWith({
      data: {
        displayNameNormalized: "olivenolje",
        familyId: "family-1",
        note: null,
      },
      select: {
        id: true,
      },
    });
  });

  it("marks a grouped card with different ingredient ids by display name", async () => {
    loadShoppingMealPlanMock.mockResolvedValue({ id: "meal-plan-1" });
    resolveGeneratedStockIdentityMock
      .mockReturnValueOnce({
        displayName: "Hvitløk",
        ingredientId: "ingredient-garlic-a",
      })
      .mockReturnValueOnce({
        displayName: "Hvitløk",
        ingredientId: "ingredient-garlic-b",
      });
    dbMock.familyStockIngredient.findUnique.mockResolvedValue(null);
    dbMock.familyStockIngredient.create.mockResolvedValue({ id: "stock-3" });

    const result = await markGeneratedShoppingItemsAsStock({
      familyId: "family-1",
      targets: [
        {
          mealPlanId: "meal-plan-1",
          sourceKey: "entry-1:ingredient-1",
        },
        {
          mealPlanId: "meal-plan-2",
          sourceKey: "entry-2:ingredient-2",
        },
      ],
      userId: "user-1",
    });

    expect(result.status).toBe("CREATED");
    expect(dbMock.familyStockIngredient.create).toHaveBeenCalledTimes(1);
    expect(dbMock.familyStockIngredient.create).toHaveBeenCalledWith({
      data: {
        displayNameNormalized: "hvitløk",
        familyId: "family-1",
        note: null,
      },
      select: {
        id: true,
      },
    });
  });

  it("returns not found when the generated line is missing", async () => {
    loadShoppingMealPlanMock.mockResolvedValue({ id: "meal-plan-1" });
    resolveGeneratedStockIdentityMock.mockReturnValue(null);

    const result = await markGeneratedShoppingItemsAsStock({
      familyId: "family-1",
      targets: [
        {
          mealPlanId: "meal-plan-1",
          sourceKey: "missing",
        },
      ],
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "NOT_FOUND",
    });
    expect(dbMock.familyStockIngredient.create).not.toHaveBeenCalled();
  });

  it("treats an already marked generated line as success", async () => {
    loadShoppingMealPlanMock.mockResolvedValue({ id: "meal-plan-1" });
    resolveGeneratedStockIdentityMock.mockReturnValue({
      displayName: "Salt",
      ingredientId: "ingredient-salt",
    });
    dbMock.ingredient.findUnique.mockResolvedValue({ id: "ingredient-salt" });
    dbMock.familyStockIngredient.findUnique.mockResolvedValue({ id: "stock-1" });

    const result = await markGeneratedShoppingItemsAsStock({
      familyId: "family-1",
      targets: [
        {
          mealPlanId: "meal-plan-1",
          sourceKey: "entry-1:ingredient-1",
        },
      ],
      userId: "user-1",
    });

    expect(result).toEqual({
      status: "ALREADY_EXISTS",
      stockIngredientId: "stock-1",
    });
    expect(dbMock.familyStockIngredient.create).not.toHaveBeenCalled();
  });
});
