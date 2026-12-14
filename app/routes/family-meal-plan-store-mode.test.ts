import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/auth.server", async () => {
  const { mockAuthWithRequireUser } = await import("../test/mock-require-user");

  return mockAuthWithRequireUser();
});

vi.mock("../lib/meal-plan-for-date.server", () => ({
  resolveStoreModeAnchorMealPlan: vi.fn(),
}));

vi.mock("../lib/shopping.server", () => {
  return {
    getFamilyStoreModeData: vi.fn(),
    projectCreatedFamilyShoppingItem: vi.fn(),
    projectCreatedManualShoppingItem: vi.fn(),
  };
});

vi.mock("../lib/shopping-check-history.server", () => {
  return {
    listShoppingCheckHistoryForStoreMode: vi.fn(),
  };
});

vi.mock("../lib/store-offer-briefing.server", () => {
  return {
    listStoreOfferBriefingsForStoreMode: vi.fn(),
  };
});

vi.mock("../lib/family-shopping-write.server", () => {
  return {
    createQuickFamilyShoppingItem: vi.fn(),
    parseFamilyShoppingItemValues: vi.fn(),
    parseQuickAddFamilyShoppingItemInput: vi.fn(),
    toggleFamilyShoppingItemChecked: vi.fn(),
    updateFamilyShoppingItem: vi.fn(),
    updateFamilyShoppingItemQuantity: vi.fn(),
  };
});

vi.mock("../lib/shopping-write.server", () => {
  return {
    optInStockShoppingItems: vi.fn(),
    parseManualShoppingItemValues: vi.fn(),
    toggleShoppingItemChecked: vi.fn(),
    updateGeneratedShoppingItemQuantity: vi.fn(),
    updateManualShoppingItem: vi.fn(),
  };
});

vi.mock("../lib/store.server", () => {
  return {
    listIngredientCategories: vi.fn(),
  };
});

vi.mock("../lib/store-mode-trip-revision.server", () => {
  return {
    getStoreModeTripRevision: vi.fn(),
  };
});

vi.mock("../lib/store-write.server", () => {
  return {
    updateSelectedStorePreference: vi.fn(),
  };
});

vi.mock("../lib/store-mode-trip-focus-write.server", () => {
  return {
    parseStoreModeTripFocus: vi.fn(),
    updateStoreModeTripFocus: vi.fn(),
  };
});

vi.mock("../lib/shopping-preference-write.server", () => {
  return {
    parseShoppingGroceryGrouping: vi.fn(),
    parseShowCategoryHeadings: vi.fn(),
    updateShoppingGroceryGrouping: vi.fn(),
    updateShowCategoryHeadings: vi.fn(),
  };
});

import {
  createQuickFamilyShoppingItem,
  parseFamilyShoppingItemValues,
  parseQuickAddFamilyShoppingItemInput,
  updateFamilyShoppingItem,
  updateFamilyShoppingItemQuantity,
} from "../lib/family-shopping-write.server";
import { requireUser } from "../lib/auth.server";
import { resolveStoreModeAnchorMealPlan } from "../lib/meal-plan-for-date.server";
import { listShoppingCheckHistoryForStoreMode } from "../lib/shopping-check-history.server";
import { getNextCalendarWeekBounds } from "../lib/meal-plan-week";
import { listStoreOfferBriefingsForStoreMode } from "../lib/store-offer-briefing.server";
import { getStoreModeTripRevision } from "../lib/store-mode-trip-revision.server";
import {
  getFamilyStoreModeData,
  projectCreatedFamilyShoppingItem,
  projectCreatedManualShoppingItem,
} from "../lib/shopping.server";
import {
  optInStockShoppingItems,
  parseManualShoppingItemValues,
  toggleShoppingItemChecked,
  updateGeneratedShoppingItemQuantity,
  updateManualShoppingItem,
} from "../lib/shopping-write.server";
import { listIngredientCategories } from "../lib/store.server";
import {
  parseStoreModeTripFocus,
  updateStoreModeTripFocus,
} from "../lib/store-mode-trip-focus-write.server";
import {
  parseShoppingGroceryGrouping,
  parseShowCategoryHeadings,
  updateShoppingGroceryGrouping,
  updateShowCategoryHeadings,
} from "../lib/shopping-preference-write.server";
import { updateSelectedStorePreference } from "../lib/store-write.server";
import { serializeSinkFinishedSectionsCookie } from "../lib/shopping-store-mode-client";
import { action, loader } from "./family-meal-plan-store-mode";

const mockUser = {
  displayName: "Ola",
  email: "ola@example.com",
  id: "user-1",
  isGlobalAdmin: false,
};

function buildRequest(
  url = "http://localhost/families/family-1/store-mode",
  formData?: FormData,
) {
  return new Request(url, {
    body: formData,
    method: formData ? "POST" : "GET",
  });
}

describe("family store mode route", () => {
  beforeEach(() => {
    vi.mocked(getStoreModeTripRevision).mockResolvedValue("rev-1");
    vi.mocked(listStoreOfferBriefingsForStoreMode).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("loads and serializes store mode data", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(listIngredientCategories).mockResolvedValue([
      {
        displayName: "Meieri",
        familyId: null,
        id: "category-dairy",
        key: "dairy",
      },
    ]);
    vi.mocked(getFamilyStoreModeData).mockResolvedValue({
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      canFocusNext: true,
      dueSectionGroups: [
        {
          category: {
            id: "category-produce",
            name: "Frukt og gront",
          },
          displayName: "Frukt og gront",
          items: [
            {
              amount: "1",
              category: {
                id: "category-produce",
                name: "Frukt og gront",
              },
              checked: false,
              firstDate: new Date("2026-05-15T00:00:00.000Z"),
              isStockItem: false,
              lastDate: new Date("2026-05-15T00:00:00.000Z"),
              name: "Paprika",
              note: null,
              occurrenceCount: 1,
              recipeCount: 1,
              occurrences: [
                {
                  amount: "1",
                  date: new Date("2026-05-15T00:00:00.000Z"),
                  mealPlanEntryId: "entry-1",
                  quantityLabel: "1 stk",
                  recipeId: "recipe-1",
                  recipeIngredientId: "ingredient-1",
                  recipeTitle: "Taco",
                  unit: "stk",
                },
              ],
              postponedUntilDate: null,
              preferredStore: {
                id: "store-1",
                name: "Meny",
              },
              quantity: null,
              quantityLabel: "1 stk",
              section: {
                displayName: "Frukt og gront",
                sortOrder: 1,
              },
              sourceKey: "entry-1:ingredient-1",
              collaborationVersion: "",
              mealPlanId: "meal-plan-1",
              mealPlanTitle: "Langhelg",
              preferredStoreConflict: false,
              sourceType: "GENERATED",
              unit: "stk",
            },
          ],
        },
      ],
      family: {
        id: "family-1",
        name: "Solberg",
      },
      groceryGrouping: "GROUPED" as const,
      showCategoryHeadings: true,
      includedMealPlans: [
        {
          id: "meal-plan-1",
          status: "DRAFT",
          title: "Langhelg",
        },
      ],
      mealPlan: {
        activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
        endDate: new Date("2026-05-18T00:00:00.000Z"),
        entries: [],
        extraMeals: [],
        id: "meal-plan-1",
        manualShoppingItems: [],
        shoppingOverrides: [],
        startDate: new Date("2026-05-15T00:00:00.000Z"),
        status: "DRAFT",
        title: "Langhelg",
        updatedAt: new Date("2026-05-01T12:00:00.000Z"),
      },
      selectedStore: {
        id: "store-1",
        name: "Meny",
      },
      effectiveTripFocus: "CURRENT",
      tripFocus: "CURRENT",
      stores: [
        {
          id: "store-1",
          name: "Meny",
        },
      ],
      userRole: "ADMIN",
      stockIngredientsForStoreMode: [],
      visibleDates: ["2026-05-15", "2026-05-16", "2026-05-17", "2026-05-18"],
    });
    vi.mocked(listShoppingCheckHistoryForStoreMode).mockResolvedValue([]);

    const result = await loader({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(),
    } as never);

    expect(getFamilyStoreModeData).toHaveBeenCalledWith({
      familyId: "family-1",
      userId: "user-1",
    });
    expect(listShoppingCheckHistoryForStoreMode).toHaveBeenCalledWith({
      familyId: "family-1",
      mealPlanIds: ["meal-plan-1"],
    });
    expect(listIngredientCategories).toHaveBeenCalled();
    expect(result.categories).toEqual([
      {
        displayName: "Meieri",
        familyId: null,
        id: "category-dairy",
        key: "dairy",
      },
    ]);
    expect(result.shoppingHistory).toEqual([]);
    expect(result.activeShoppingDate).toBe("2026-05-16");
    expect(result.mealPlan.activeShoppingDate).toBe("2026-05-16");
    expect(result.includedMealPlans).toEqual([
      {
        id: "meal-plan-1",
        status: "DRAFT",
        title: "Langhelg",
      },
    ]);
    expect(result.tripFocus).toBe("CURRENT");
    expect(result.effectiveTripFocus).toBe("CURRENT");
    expect(result.canFocusNext).toBe(true);
    expect(result.storeOfferBriefing).toEqual({ kind: "hidden" });
    expect(result.sinkFinishedSections).toBe(false);
    const remembered = await loader({
      params: {
        familyId: "family-1",
      },
      request: new Request("http://localhost/families/family-1/store-mode", {
        headers: {
          Cookie: serializeSinkFinishedSectionsCookie(
            null,
            "family-1",
            true,
          ).split(";")[0],
        },
      }),
    } as never);

    expect(remembered.sinkFinishedSections).toBe(true);
    expect(result.dueSectionGroups[0]?.items[0]).toEqual(
      expect.objectContaining({
        firstDate: "2026-05-15",
        lastDate: "2026-05-15",
        mealPlanId: "meal-plan-1",
        mealPlanTitle: "Langhelg",
        name: "Paprika",
      }),
    );
  });

  it("passes shopping history through the store-mode loader", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(listIngredientCategories).mockResolvedValue([]);
    vi.mocked(getFamilyStoreModeData).mockResolvedValue({
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      canFocusNext: false,
      dueSectionGroups: [],
      effectiveTripFocus: "CURRENT",
      family: {
        id: "family-1",
        name: "Solberg",
      },
      groceryGrouping: "GROUPED" as const,
      showCategoryHeadings: true,
      includedMealPlans: [
        {
          id: "meal-plan-1",
          status: "DRAFT",
          title: "Langhelg",
        },
      ],
      mealPlan: {
        activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
        endDate: new Date("2026-05-18T00:00:00.000Z"),
        entries: [],
        extraMeals: [],
        id: "meal-plan-1",
        manualShoppingItems: [],
        shoppingOverrides: [],
        startDate: new Date("2026-05-15T00:00:00.000Z"),
        status: "DRAFT",
        title: "Langhelg",
        updatedAt: new Date("2026-05-01T12:00:00.000Z"),
      },
      selectedStore: {
        id: "store-1",
        name: "Meny",
      },
      stockIngredientsForStoreMode: [],
      stores: [
        {
          id: "store-1",
          name: "Meny",
        },
      ],
      tripFocus: "CURRENT",
      userRole: "ADMIN",
      visibleDates: ["2026-05-15", "2026-05-16"],
    });
    vi.mocked(listShoppingCheckHistoryForStoreMode).mockResolvedValue([
      {
        actorDisplayName: "Sindre",
        checked: true,
        id: "event-1",
        itemName: "Melk",
        occurredAt: "2026-05-16T10:00:00.000Z",
        sourceKey: "family-item-1",
        sourceType: "FAMILY",
      },
    ]);

    const result = await loader({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(),
    } as never);

    expect(result.shoppingHistory).toEqual([
      {
        actorDisplayName: "Sindre",
        checked: true,
        id: "event-1",
        itemName: "Melk",
        occurredAt: "2026-05-16T10:00:00.000Z",
        sourceKey: "family-item-1",
        sourceType: "FAMILY",
      },
    ]);
  });

  it("includes a loud next-week store offer briefing", async () => {
    const nextWeek = getNextCalendarWeekBounds();
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(listIngredientCategories).mockResolvedValue([]);
    vi.mocked(getFamilyStoreModeData).mockResolvedValue({
      activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
      canFocusNext: true,
      dueSectionGroups: [],
      effectiveTripFocus: "CURRENT",
      family: {
        id: "family-1",
        name: "Solberg",
      },
      groceryGrouping: "GROUPED" as const,
      showCategoryHeadings: true,
      includedMealPlans: [
        {
          id: "meal-plan-1",
          status: "DRAFT",
          title: "Langhelg",
        },
      ],
      mealPlan: {
        activeShoppingDate: new Date("2026-05-16T00:00:00.000Z"),
        endDate: new Date("2026-05-18T00:00:00.000Z"),
        entries: [],
        extraMeals: [],
        id: "meal-plan-1",
        manualShoppingItems: [],
        shoppingOverrides: [],
        startDate: new Date("2026-05-15T00:00:00.000Z"),
        status: "DRAFT",
        title: "Langhelg",
        updatedAt: new Date("2026-05-01T12:00:00.000Z"),
      },
      selectedStore: {
        id: "store-1",
        name: "Meny",
      },
      stockIngredientsForStoreMode: [],
      stores: [
        {
          id: "store-1",
          name: "Meny",
        },
      ],
      tripFocus: "CURRENT",
      userRole: "ADMIN",
      visibleDates: ["2026-05-15", "2026-05-16", "2026-05-17", "2026-05-18"],
    });
    vi.mocked(listShoppingCheckHistoryForStoreMode).mockResolvedValue([]);
    vi.mocked(listStoreOfferBriefingsForStoreMode).mockResolvedValue([
      {
        content: "Rema 1000\nLaksefilet uten skinn 500 g, 79,20",
        id: "briefing-1",
        subtitle: "De fleste tilbudene går ut lørdag 17. okt.",
        title: "Rema 1000 er beste hovedbutikk",
        updatedAt: "2026-10-15T10:00:00.000Z",
        weekEnd: nextWeek.weekEnd,
        weekStart: nextWeek.weekStart,
      },
    ]);

    const result = await loader({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(),
    } as never);

    expect(listStoreOfferBriefingsForStoreMode).toHaveBeenCalledWith({
      familyId: "family-1",
      focusedDates: ["2026-05-15", "2026-05-16", "2026-05-17", "2026-05-18"],
    });
    expect(result.storeOfferBriefing).toEqual({
      briefing: {
        content: "Rema 1000\nLaksefilet uten skinn 500 g, 79,20",
        id: "briefing-1",
        subtitle: "De fleste tilbudene går ut lørdag 17. okt.",
        title: "Rema 1000 er beste hovedbutikk",
        updatedAt: "2026-10-15T10:00:00.000Z",
        weekEnd: nextWeek.weekEnd,
        weekStart: nextWeek.weekStart,
      },
      kind: "loud",
    });
  });

  it("redirects to meal plans when the family has none", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(getFamilyStoreModeData).mockResolvedValue(null);

    try {
      await loader({
        params: {
          familyId: "family-1",
        },
        request: buildRequest(),
      } as never);
      expect.fail("Expected redirect");
    } catch (response) {
      expect(response).toBeInstanceOf(Response);
      expect((response as Response).status).toBe(302);
      expect((response as Response).headers.get("Location")).toBe(
        "/families/family-1/meal-plans",
      );
    }
  });

  it("returns quick-add success data without redirecting", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseQuickAddFamilyShoppingItemInput).mockReturnValue({
      catalogItemId: "",
      ingredientId: "ingredient-1",
      name: "Melk",
      quantity: "",
    });
    vi.mocked(createQuickFamilyShoppingItem).mockResolvedValue({
      item: {
        category: { id: "category-dairy", name: "Meieri" },
        checked: false,
        collaborationVersion: "2026-05-31T00:00:00.000Z",
        mealPlanId: null,
        mealPlanTitle: null,
        name: "Melk",
        note: null,
        preferredStore: null,
        quantity: "1",
        quantityLabel: "1",
        section: { displayName: "Meieri", sortOrder: 1 },
        sourceKey: "family-item-1",
        sourceType: "FAMILY",
      },
      status: "CREATED",
    });

    const formData = new FormData();
    formData.set("intent", "quick-add-family-shopping-item");
    formData.set("name", "Melk");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(createQuickFamilyShoppingItem).toHaveBeenCalledWith({
      familyId: "family-1",
      input: {
        catalogItemId: "",
        ingredientId: "ingredient-1",
        name: "Melk",
        quantity: "",
      },
      userId: "user-1",
    });
    expect(result).toEqual({
      intent: "quick-add-family-shopping-item",
      item: {
        category: { id: "category-dairy", name: "Meieri" },
        checked: false,
        collaborationVersion: "2026-05-31T00:00:00.000Z",
        mealPlanId: null,
        mealPlanTitle: null,
        name: "Melk",
        note: null,
        preferredStore: null,
        quantity: "1",
        quantityLabel: "1",
        section: { displayName: "Meieri", sortOrder: 1 },
        sourceKey: "family-item-1",
        sourceType: "FAMILY",
      },
      ok: true,
    });
  });

  it("returns quick-add validation errors without redirecting", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseQuickAddFamilyShoppingItemInput).mockReturnValue({
      catalogItemId: "",
      ingredientId: "",
      name: "",
      quantity: "",
    });
    vi.mocked(createQuickFamilyShoppingItem).mockResolvedValue({
      fieldErrors: {
        name: "Skriv inn et varenavn.",
      },
      formError: "Kunne ikke legge til varen.",
      status: "VALIDATION_ERROR",
      values: {
        categoryId: "",
        name: "",
        note: "",
        preferredStoreId: "",
        quantity: "",
      },
    });

    const formData = new FormData();
    formData.set("intent", "quick-add-family-shopping-item");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(result).toEqual({
      formError: "Kunne ikke legge til varen.",
      intent: "quick-add-family-shopping-item",
    });
  });

  it("updates family item quantity without redirecting", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(updateFamilyShoppingItemQuantity).mockResolvedValue({
      status: "UPDATED",
    });

    const formData = new FormData();
    formData.set("intent", "update-family-shopping-item-quantity");
    formData.set("sourceKey", "family-item-1");
    formData.set("expectedUpdatedAt", "2026-05-10T00:00:00.000Z");
    formData.set("quantity", "4 flasker");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateFamilyShoppingItemQuantity).toHaveBeenCalledWith({
      expectedUpdatedAt: "2026-05-10T00:00:00.000Z",
      familyId: "family-1",
      familyItemId: "family-item-1",
      quantity: "4 flasker",
      userId: "user-1",
    });
    expect(result).toEqual({
      intent: "update-family-shopping-item-quantity",
      ok: true,
    });
  });

  it("updates generated item quantity without redirecting", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(updateGeneratedShoppingItemQuantity).mockResolvedValue({
      status: "UPDATED",
    });

    const formData = new FormData();
    formData.set("intent", "update-generated-shopping-item-quantity");
    formData.set("sourceKey", "entry-1:ingredient-1");
    formData.set("expectedUpdatedAt", "2026-05-10T00:00:00.000Z");
    formData.set("quantity", "4 flasker");
    formData.set("itemMealPlanId", "meal-plan-2");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateGeneratedShoppingItemQuantity).toHaveBeenCalledWith({
      expectedUpdatedAt: "2026-05-10T00:00:00.000Z",
      familyId: "family-1",
      mealPlanId: "meal-plan-2",
      quantity: "4 flasker",
      sourceKey: "entry-1:ingredient-1",
      userId: "user-1",
    });
    expect(result).toEqual({
      intent: "update-generated-shopping-item-quantity",
      ok: true,
    });
  });

  it("updates family item category without redirecting", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseFamilyShoppingItemValues).mockReturnValue({
      categoryId: "category-produce",
      name: "Bananer",
      note: "",
      preferredStoreId: "",
      quantity: "1",
    });
    vi.mocked(updateFamilyShoppingItem).mockResolvedValue({
      status: "UPDATED",
    });
    vi.mocked(projectCreatedFamilyShoppingItem).mockResolvedValue({
      category: { id: "category-produce", name: "Frukt og gront" },
      checked: false,
      collaborationVersion: "2026-05-31T00:00:00.000Z",
      mealPlanId: null,
      mealPlanTitle: null,
      name: "Bananer",
      note: null,
      preferredStore: null,
      quantity: "1",
      quantityLabel: "1",
      section: { displayName: "Frukt og gront", sortOrder: 1 },
      sourceKey: "family-item-1",
      sourceType: "FAMILY",
    });

    const formData = new FormData();
    formData.set("intent", "update-family-shopping-item-category");
    formData.set("sourceKey", "family-item-1");
    formData.set("expectedUpdatedAt", "2026-05-10T00:00:00.000Z");
    formData.set("categoryId", "category-produce");
    formData.set("name", "Bananer");
    formData.set("note", "");
    formData.set("preferredStoreId", "");
    formData.set("quantity", "1");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateFamilyShoppingItem).toHaveBeenCalledWith({
      expectedUpdatedAt: "2026-05-10T00:00:00.000Z",
      familyId: "family-1",
      familyItemId: "family-item-1",
      userId: "user-1",
      values: {
        categoryId: "category-produce",
        name: "Bananer",
        note: "",
        preferredStoreId: "",
        quantity: "1",
      },
    });
    expect(projectCreatedFamilyShoppingItem).toHaveBeenCalledWith({
      familyId: "family-1",
      familyItemId: "family-item-1",
    });
    expect(result).toEqual({
      intent: "update-family-shopping-item-category",
      item: {
        category: { id: "category-produce", name: "Frukt og gront" },
        checked: false,
        collaborationVersion: "2026-05-31T00:00:00.000Z",
        mealPlanId: null,
        mealPlanTitle: null,
        name: "Bananer",
        note: null,
        preferredStore: null,
        quantity: "1",
        quantityLabel: "1",
        section: { displayName: "Frukt og gront", sortOrder: 1 },
        sourceKey: "family-item-1",
        sourceType: "FAMILY",
      },
      ok: true,
    });
  });

  it("updates manual item category without redirecting", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseManualShoppingItemValues).mockReturnValue({
      buyOnDate: "",
      categoryId: "category-produce",
      name: "Bananer",
      note: "",
      preferredStoreId: "",
      quantity: "2 kg",
    });
    vi.mocked(updateManualShoppingItem).mockResolvedValue({
      status: "UPDATED",
    });
    vi.mocked(projectCreatedManualShoppingItem).mockResolvedValue({
      buyOnDate: null,
      category: { id: "category-produce", name: "Frukt og gront" },
      checked: false,
      collaborationVersion: "2026-05-31T00:00:00.000Z",
      mealPlanId: "meal-plan-2",
      mealPlanTitle: "Neste uke",
      name: "Bananer",
      note: null,
      overrideVersion: "",
      preferredStore: null,
      quantity: "2 kg",
      quantityLabel: "2 kg",
      section: { displayName: "Frukt og gront", sortOrder: 1 },
      sourceKey: "manual-item-1",
      sourceType: "MANUAL",
    });

    const formData = new FormData();
    formData.set("intent", "update-manual-shopping-item-category");
    formData.set("sourceKey", "manual-item-1");
    formData.set("expectedUpdatedAt", "2026-05-10T00:00:00.000Z");
    formData.set("categoryId", "category-produce");
    formData.set("name", "Bananer");
    formData.set("note", "");
    formData.set("preferredStoreId", "");
    formData.set("quantity", "2 kg");
    formData.set("buyOnDate", "");
    formData.set("itemMealPlanId", "meal-plan-2");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateManualShoppingItem).toHaveBeenCalledWith({
      expectedUpdatedAt: "2026-05-10T00:00:00.000Z",
      familyId: "family-1",
      manualItemId: "manual-item-1",
      mealPlanId: "meal-plan-2",
      userId: "user-1",
      values: {
        buyOnDate: "",
        categoryId: "category-produce",
        name: "Bananer",
        note: "",
        preferredStoreId: "",
        quantity: "2 kg",
      },
    });
    expect(result).toEqual({
      intent: "update-manual-shopping-item-category",
      item: {
        buyOnDate: null,
        category: { id: "category-produce", name: "Frukt og gront" },
        checked: false,
        collaborationVersion: "2026-05-31T00:00:00.000Z",
        mealPlanId: "meal-plan-2",
        mealPlanTitle: "Neste uke",
        name: "Bananer",
        note: null,
        overrideVersion: "",
        preferredStore: null,
        quantity: "2 kg",
        quantityLabel: "2 kg",
        section: { displayName: "Frukt og gront", sortOrder: 1 },
        sourceKey: "manual-item-1",
        sourceType: "MANUAL",
      },
      ok: true,
    });
  });

  it("persists a note on manual item category update", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseManualShoppingItemValues).mockReturnValue({
      buyOnDate: "",
      categoryId: "category-dairy",
      name: "Melk",
      note: "Tine lettmelk",
      preferredStoreId: "",
      quantity: "1",
    });
    vi.mocked(updateManualShoppingItem).mockResolvedValue({
      status: "UPDATED",
    });
    vi.mocked(projectCreatedManualShoppingItem).mockResolvedValue({
      buyOnDate: null,
      category: { id: "category-dairy", name: "Meieri" },
      checked: false,
      collaborationVersion: "2026-05-31T00:00:00.000Z",
      mealPlanId: "meal-plan-2",
      mealPlanTitle: "Neste uke",
      name: "Melk",
      note: "Tine lettmelk",
      overrideVersion: "",
      preferredStore: null,
      quantity: "1",
      quantityLabel: "1",
      section: { displayName: "Meieri", sortOrder: 1 },
      sourceKey: "manual-item-1",
      sourceType: "MANUAL",
    });

    const formData = new FormData();
    formData.set("intent", "update-manual-shopping-item-category");
    formData.set("sourceKey", "manual-item-1");
    formData.set("expectedUpdatedAt", "2026-05-10T00:00:00.000Z");
    formData.set("categoryId", "category-dairy");
    formData.set("name", "Melk");
    formData.set("note", "Tine lettmelk");
    formData.set("preferredStoreId", "");
    formData.set("quantity", "1");
    formData.set("buyOnDate", "");
    formData.set("itemMealPlanId", "meal-plan-2");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateManualShoppingItem).toHaveBeenCalledWith({
      expectedUpdatedAt: "2026-05-10T00:00:00.000Z",
      familyId: "family-1",
      manualItemId: "manual-item-1",
      mealPlanId: "meal-plan-2",
      userId: "user-1",
      values: {
        buyOnDate: "",
        categoryId: "category-dairy",
        name: "Melk",
        note: "Tine lettmelk",
        preferredStoreId: "",
        quantity: "1",
      },
    });
    expect(result).toEqual({
      intent: "update-manual-shopping-item-category",
      item: {
        buyOnDate: null,
        category: { id: "category-dairy", name: "Meieri" },
        checked: false,
        collaborationVersion: "2026-05-31T00:00:00.000Z",
        mealPlanId: "meal-plan-2",
        mealPlanTitle: "Neste uke",
        name: "Melk",
        note: "Tine lettmelk",
        overrideVersion: "",
        preferredStore: null,
        quantity: "1",
        quantityLabel: "1",
        section: { displayName: "Meieri", sortOrder: 1 },
        sourceKey: "manual-item-1",
        sourceType: "MANUAL",
      },
      ok: true,
    });
  });

  it("clears a note on manual item category update", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseManualShoppingItemValues).mockReturnValue({
      buyOnDate: "",
      categoryId: "category-dairy",
      name: "Melk",
      note: "",
      preferredStoreId: "",
      quantity: "1",
    });
    vi.mocked(updateManualShoppingItem).mockResolvedValue({
      status: "UPDATED",
    });
    vi.mocked(projectCreatedManualShoppingItem).mockResolvedValue({
      buyOnDate: null,
      category: { id: "category-dairy", name: "Meieri" },
      checked: false,
      collaborationVersion: "2026-05-31T00:00:00.000Z",
      mealPlanId: "meal-plan-2",
      mealPlanTitle: "Neste uke",
      name: "Melk",
      note: null,
      overrideVersion: "",
      preferredStore: null,
      quantity: "1",
      quantityLabel: "1",
      section: { displayName: "Meieri", sortOrder: 1 },
      sourceKey: "manual-item-1",
      sourceType: "MANUAL",
    });

    const formData = new FormData();
    formData.set("intent", "update-manual-shopping-item-category");
    formData.set("sourceKey", "manual-item-1");
    formData.set("expectedUpdatedAt", "2026-05-10T00:00:00.000Z");
    formData.set("categoryId", "category-dairy");
    formData.set("name", "Melk");
    formData.set("note", "");
    formData.set("preferredStoreId", "");
    formData.set("quantity", "1");
    formData.set("buyOnDate", "");
    formData.set("itemMealPlanId", "meal-plan-2");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateManualShoppingItem).toHaveBeenCalledWith(
      expect.objectContaining({
        values: expect.objectContaining({
          note: "",
        }),
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        intent: "update-manual-shopping-item-category",
        item: expect.objectContaining({
          note: null,
        }),
        ok: true,
      }),
    );
  });

  it("preserves an existing note when changing manual item category", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseManualShoppingItemValues).mockReturnValue({
      buyOnDate: "",
      categoryId: "category-produce",
      name: "Melk",
      note: "Tine lettmelk",
      preferredStoreId: "",
      quantity: "1",
    });
    vi.mocked(updateManualShoppingItem).mockResolvedValue({
      status: "UPDATED",
    });
    vi.mocked(projectCreatedManualShoppingItem).mockResolvedValue({
      buyOnDate: null,
      category: { id: "category-produce", name: "Frukt og gront" },
      checked: false,
      collaborationVersion: "2026-05-31T00:00:00.000Z",
      mealPlanId: "meal-plan-2",
      mealPlanTitle: "Neste uke",
      name: "Melk",
      note: "Tine lettmelk",
      overrideVersion: "",
      preferredStore: null,
      quantity: "1",
      quantityLabel: "1",
      section: { displayName: "Frukt og gront", sortOrder: 1 },
      sourceKey: "manual-item-1",
      sourceType: "MANUAL",
    });

    const formData = new FormData();
    formData.set("intent", "update-manual-shopping-item-category");
    formData.set("sourceKey", "manual-item-1");
    formData.set("expectedUpdatedAt", "2026-05-10T00:00:00.000Z");
    formData.set("categoryId", "category-produce");
    formData.set("name", "Melk");
    formData.set("note", "Tine lettmelk");
    formData.set("preferredStoreId", "");
    formData.set("quantity", "1");
    formData.set("buyOnDate", "");
    formData.set("itemMealPlanId", "meal-plan-2");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateManualShoppingItem).toHaveBeenCalledWith(
      expect.objectContaining({
        values: expect.objectContaining({
          categoryId: "category-produce",
          note: "Tine lettmelk",
        }),
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({
          category: expect.objectContaining({ id: "category-produce" }),
          note: "Tine lettmelk",
        }),
        ok: true,
      }),
    );
  });

  it("persists a note on family item category update", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseFamilyShoppingItemValues).mockReturnValue({
      categoryId: "category-dairy",
      name: "Melk",
      note: "Helmelk",
      preferredStoreId: "",
      quantity: "1",
    });
    vi.mocked(updateFamilyShoppingItem).mockResolvedValue({
      status: "UPDATED",
    });
    vi.mocked(projectCreatedFamilyShoppingItem).mockResolvedValue({
      category: { id: "category-dairy", name: "Meieri" },
      checked: false,
      collaborationVersion: "2026-05-31T00:00:00.000Z",
      mealPlanId: null,
      mealPlanTitle: null,
      name: "Melk",
      note: "Helmelk",
      preferredStore: null,
      quantity: "1",
      quantityLabel: "1",
      section: { displayName: "Meieri", sortOrder: 1 },
      sourceKey: "family-item-1",
      sourceType: "FAMILY",
    });

    const formData = new FormData();
    formData.set("intent", "update-family-shopping-item-category");
    formData.set("sourceKey", "family-item-1");
    formData.set("expectedUpdatedAt", "2026-05-10T00:00:00.000Z");
    formData.set("categoryId", "category-dairy");
    formData.set("name", "Melk");
    formData.set("note", "Helmelk");
    formData.set("preferredStoreId", "");
    formData.set("quantity", "1");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateFamilyShoppingItem).toHaveBeenCalledWith({
      expectedUpdatedAt: "2026-05-10T00:00:00.000Z",
      familyId: "family-1",
      familyItemId: "family-item-1",
      userId: "user-1",
      values: {
        categoryId: "category-dairy",
        name: "Melk",
        note: "Helmelk",
        preferredStoreId: "",
        quantity: "1",
      },
    });
    expect(result).toEqual(
      expect.objectContaining({
        intent: "update-family-shopping-item-category",
        item: expect.objectContaining({
          note: "Helmelk",
        }),
        ok: true,
      }),
    );
  });

  it("uses itemMealPlanId when toggling meal-plan shopping items", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(toggleShoppingItemChecked).mockResolvedValue({
      status: "UPDATED",
    });

    const formData = new FormData();
    formData.set("intent", "toggle-shopping-item-checked");
    formData.set("sourceKey", "entry-2:ingredient-2");
    formData.set("sourceType", "GENERATED");
    formData.set("checked", "true");
    formData.set("expectedUpdatedAt", "2026-05-10T00:00:00.000Z");
    formData.set("itemMealPlanId", "meal-plan-2");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(toggleShoppingItemChecked).toHaveBeenCalledWith({
      checked: true,
      expectedUpdatedAt: "2026-05-10T00:00:00.000Z",
      familyId: "family-1",
      mealPlanId: "meal-plan-2",
      sourceKey: "entry-2:ingredient-2",
      sourceType: "GENERATED",
      userId: "user-1",
    });
    expect(result).toEqual({
      intent: "toggle-shopping-item-checked",
      ok: true,
    });
  });

  it("opts one staple into the meal plan that owns it", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(optInStockShoppingItems).mockResolvedValue({
      status: "UPDATED",
    });

    const formData = new FormData();
    formData.set("intent", "opt-in-stock-shopping-item");
    formData.append("memberMealPlanId", "meal-plan-2");
    formData.append("memberSourceKey", "entry-2:ingredient-2");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(optInStockShoppingItems).toHaveBeenCalledWith({
      familyId: "family-1",
      targets: [
        {
          mealPlanId: "meal-plan-2",
          sourceKey: "entry-2:ingredient-2",
        },
      ],
      userId: "user-1",
    });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).headers.get("Location")).toBe(
      "/families/family-1/store-mode?notice=stock-shopping-items-opted-in",
    );
  });

  it("opts staples from two meal plans into the shopping list together", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(optInStockShoppingItems).mockResolvedValue({
      status: "UPDATED",
    });

    const formData = new FormData();
    formData.set("intent", "opt-in-stock-shopping-items");
    formData.append("memberMealPlanId", "meal-plan-1");
    formData.append("memberSourceKey", "entry-1:ingredient-1");
    formData.append("memberMealPlanId", "meal-plan-2");
    formData.append("memberSourceKey", "entry-2:ingredient-2");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(optInStockShoppingItems).toHaveBeenCalledWith({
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
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).headers.get("Location")).toBe(
      "/families/family-1/store-mode?notice=stock-shopping-items-opted-in",
    );
  });

  it("redirects after updating the selected store", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(updateSelectedStorePreference).mockResolvedValue({
      status: "UPDATED",
    });

    const formData = new FormData();
    formData.set("intent", "update-selected-store");
    formData.set("selectedStoreId", "store-2");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateSelectedStorePreference).toHaveBeenCalledWith({
      familyId: "family-1",
      selectedStoreId: "store-2",
      userId: "user-1",
    });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).headers.get("Location")).toBe(
      "/families/family-1/store-mode?notice=selected-store-updated",
    );
    expect(toggleShoppingItemChecked).not.toHaveBeenCalled();
  });

  it("redirects after updating store-mode trip focus", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseStoreModeTripFocus).mockReturnValue("NEXT");
    vi.mocked(updateStoreModeTripFocus).mockResolvedValue({
      status: "UPDATED",
    });

    const formData = new FormData();
    formData.set("intent", "update-store-mode-trip-focus");
    formData.set("tripFocus", "NEXT");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(parseStoreModeTripFocus).toHaveBeenCalledWith("NEXT");
    expect(updateStoreModeTripFocus).toHaveBeenCalledWith({
      familyId: "family-1",
      tripFocus: "NEXT",
      userId: "user-1",
    });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).headers.get("Location")).toBe(
      "/families/family-1/store-mode?notice=store-mode-trip-focus-updated",
    );
  });

  it("redirects after updating grocery grouping", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(parseShoppingGroceryGrouping).mockReturnValue("GROUPED");
    vi.mocked(updateShoppingGroceryGrouping).mockResolvedValue({
      status: "UPDATED",
    });

    const formData = new FormData();
    formData.set("intent", "update-shopping-grocery-grouping");
    formData.set("groceryGrouping", "GROUPED");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(parseShoppingGroceryGrouping).toHaveBeenCalledWith("GROUPED");
    expect(updateShoppingGroceryGrouping).toHaveBeenCalledWith({
      familyId: "family-1",
      groceryGrouping: "GROUPED",
      userId: "user-1",
    });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).headers.get("Location")).toBe(
      "/families/family-1/store-mode?notice=shopping-grocery-grouping-updated",
    );
  });

  it("saves hidden category headings without redirecting", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(parseShowCategoryHeadings).mockReturnValue(false);
    vi.mocked(updateShowCategoryHeadings).mockResolvedValue({
      status: "UPDATED",
    });

    const formData = new FormData();
    formData.set("intent", "update-show-category-headings");
    formData.set("showCategoryHeadings", "false");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(parseShowCategoryHeadings).toHaveBeenCalledWith("false");
    expect(updateShowCategoryHeadings).toHaveBeenCalledWith({
      familyId: "family-1",
      showCategoryHeadings: false,
      userId: "user-1",
    });
    expect(result).toEqual({
      intent: "update-show-category-headings",
      ok: true,
      showCategoryHeadings: false,
    });
  });

  it("rejects an invalid category heading preference", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(parseShowCategoryHeadings).mockReturnValue(null);

    const formData = new FormData();
    formData.set("intent", "update-show-category-headings");
    formData.set("showCategoryHeadings", "maybe");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(updateShowCategoryHeadings).not.toHaveBeenCalled();
    expect(result).toEqual({
      formError: "Ugyldig visning for kategorier.",
      intent: "update-show-category-headings",
    });
  });

  it("rejects an unknown store-mode action", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });

    const formData = new FormData();
    formData.set("intent", "not-a-real-intent");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(result).toEqual({
      formError: "Ukjent handling.",
    });
    expect(createQuickFamilyShoppingItem).not.toHaveBeenCalled();
    expect(updateSelectedStorePreference).not.toHaveBeenCalled();
  });

  it("does not write when suggesting categories and the trip is missing", async () => {
    vi.mocked(requireUser).mockResolvedValue(mockUser);
    vi.mocked(resolveStoreModeAnchorMealPlan).mockResolvedValue({
      id: "meal-plan-1",
    });
    vi.mocked(getFamilyStoreModeData).mockResolvedValue(null);

    const formData = new FormData();
    formData.set("intent", "suggest-annet-categories");

    const result = await action({
      params: {
        familyId: "family-1",
      },
      request: buildRequest(undefined, formData),
    } as never);

    expect(result).toEqual({
      formError: "Fant ikke handlelisten.",
      intent: "suggest-annet-categories",
    });
    expect(updateFamilyShoppingItem).not.toHaveBeenCalled();
    expect(updateManualShoppingItem).not.toHaveBeenCalled();
  });
});
