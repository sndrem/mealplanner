import { ShoppingItemSource } from "@prisma/client";

import {
  buildActorUpdate,
  COLLABORATION_CONFLICT_MESSAGE,
  matchesExpectedUpdatedAt,
} from "./collaboration.server";
import { db } from "./db.server";
import { requireFamilyAdmin, requireFamilyMembership } from "./family.server";
import { parseDateOnly } from "./meal-plan-dates";
import { LIVE_MEAL_PLAN_STATUS_FILTER } from "./meal-plan-status.server";
import { normalizeIngredientCanonicalName } from "./ingredient-normalize";
import {
  recordShoppingCheckEvent,
  resolveMealPlanShoppingItemName,
} from "./shopping-check-history.server";
import {
  getStockIngredientsForMealPlan,
  loadShoppingMealPlan,
  resolveGeneratedStockIdentity,
} from "./shopping.server";
import {
  findCanonicalIngredientByNormalizedName,
  getFamilyShoppingCatalogItemByNormalizedName,
  getFamilyShoppingCatalogItemForFamily,
} from "./shopping-catalog.server";
import { getFamilyStockMatchSet } from "./stock.server";
import { ensureFamilyStockIngredient } from "./stock-write.server";
import { logCollaborationFailure, logCollaborationWrite } from "./write-observability.server";

export interface ManualShoppingItemValues {
  buyOnDate: string;
  categoryId: string;
  name: string;
  note: string;
  preferredStoreId: string;
  quantity: string;
}

export interface ManualShoppingItemFieldErrors {
  buyOnDate?: string;
  categoryId?: string;
  name?: string;
  preferredStoreId?: string;
}

export interface QuickAddManualShoppingItemInput {
  catalogItemId?: string;
  ingredientId?: string;
  name?: string;
  quantity?: string;
}

export function parseManualShoppingItemValues(
  formData: FormData,
): ManualShoppingItemValues {
  return {
    buyOnDate: String(formData.get("buyOnDate") ?? ""),
    categoryId: String(formData.get("categoryId") ?? ""),
    name: String(formData.get("name") ?? ""),
    note: String(formData.get("note") ?? ""),
    preferredStoreId: String(formData.get("preferredStoreId") ?? ""),
    quantity: String(formData.get("quantity") ?? ""),
  };
}

const OTHER_INGREDIENT_CATEGORY_KEY = "other";
const QUICK_ADD_DEFAULT_QUANTITY = "1";

export async function updateManualShoppingItem({
  expectedUpdatedAt,
  familyId,
  manualItemId,
  mealPlanId,
  userId,
  values,
}: {
  expectedUpdatedAt: string;
  familyId: string;
  manualItemId: string;
  mealPlanId: string;
  userId: string;
  values: ManualShoppingItemValues;
}) {
  const mealPlan = await getScopedMealPlan({
    familyId,
    mealPlanId,
    userId,
  });

  if (!mealPlan) {
    return {
      status: "NOT_FOUND" as const,
    };
  }

  const existingItem = await db.manualShoppingItem.findFirst({
    select: {
      id: true,
      updatedAt: true,
    },
    where: {
      id: manualItemId,
      mealPlanId: mealPlan.id,
    },
  });

  if (!existingItem) {
    return {
      status: "NOT_FOUND" as const,
    };
  }

  if (!matchesExpectedUpdatedAt(expectedUpdatedAt, existingItem.updatedAt)) {
    return buildShoppingConflictResult({
      action: "update-manual-shopping-item",
      entityId: existingItem.id,
      entityType: "manual-shopping-item",
      familyId,
      mealPlanId: mealPlan.id,
      userId,
    });
  }

  const validation = await validateManualShoppingItemValues({
    familyId,
    mealPlan,
    values,
  });

  if (!validation.ok) {
    logCollaborationWrite({
      action: "update-manual-shopping-item",
      domain: "shopping",
      entityId: existingItem.id,
      entityType: "manual-shopping-item",
      familyId,
      mealPlanId: mealPlan.id,
      outcome: "VALIDATION_ERROR",
      userId,
    });

    return {
      fieldErrors: validation.fieldErrors,
      status: "VALIDATION_ERROR" as const,
      values: validation.values,
    };
  }

  try {
    const updateResult = await db.manualShoppingItem.updateMany({
      data: {
        buyOnDate: validation.buyOnDate,
        categoryId: validation.values.categoryId,
        name: validation.values.name,
        note: validation.values.note || null,
        preferredStoreId: validation.preferredStoreId,
        quantity: validation.values.quantity || null,
        ...buildActorUpdate(userId),
      },
      where: {
        id: existingItem.id,
        updatedAt: existingItem.updatedAt,
      },
    });

    if (updateResult.count === 0) {
      return buildShoppingConflictResult({
        action: "update-manual-shopping-item",
        entityId: existingItem.id,
        entityType: "manual-shopping-item",
        familyId,
        mealPlanId: mealPlan.id,
        userId,
      });
    }

    logCollaborationWrite({
      action: "update-manual-shopping-item",
      domain: "shopping",
      entityId: existingItem.id,
      entityType: "manual-shopping-item",
      familyId,
      mealPlanId: mealPlan.id,
      outcome: "UPDATED",
      userId,
    });

    return {
      status: "UPDATED" as const,
    };
  } catch (error) {
    logCollaborationFailure({
      action: "update-manual-shopping-item",
      domain: "shopping",
      entityId: existingItem.id,
      entityType: "manual-shopping-item",
      error,
      familyId,
      mealPlanId: mealPlan.id,
      outcome: "VALIDATION_ERROR",
      userId,
    });

    throw error;
  }
}

export async function toggleShoppingItemChecked({
  checked,
  expectedUpdatedAt,
  familyId,
  mealPlanId,
  sourceKey,
  sourceType,
  userId,
}: {
  checked: boolean;
  expectedUpdatedAt: string;
  familyId: string;
  mealPlanId: string;
  sourceKey: string;
  sourceType: ShoppingItemSource;
  userId: string;
}) {
  const mealPlan = await getScopedMealPlan({
    familyId,
    mealPlanId,
    userId,
  });

  if (!mealPlan) {
    return {
      status: "NOT_FOUND" as const,
    };
  }

  if (sourceType === ShoppingItemSource.MANUAL) {
    const existingItem = await db.manualShoppingItem.findFirst({
      select: {
        id: true,
      },
      where: {
        id: sourceKey,
        mealPlanId: mealPlan.id,
      },
    });

    if (!existingItem) {
      return {
        status: "NOT_FOUND" as const,
      };
    }
  }

  const existingOverride = await db.shoppingItemOverride.findUnique({
    select: {
      checked: true,
      excludedFromList: true,
      id: true,
      includeDespiteStock: true,
      note: true,
      postponedUntilDate: true,
      preferredStoreId: true,
      quantity: true,
      sourceType: true,
      updatedAt: true,
    },
    where: {
      mealPlanId_sourceType_sourceKey: {
        mealPlanId: mealPlan.id,
        sourceKey,
        sourceType,
      },
    },
  });

  if (!matchesExpectedUpdatedAt(expectedUpdatedAt, existingOverride?.updatedAt)) {
    return buildShoppingConflictResult({
      action: "toggle-shopping-item-checked",
      entityId: existingOverride?.id ?? sourceKey,
      entityType: "shopping-item-override",
      familyId,
      mealPlanId: mealPlan.id,
      userId,
    });
  }

  try {
    if (!checked) {
      if (!existingOverride) {
        return {
          status: "UPDATED" as const,
        };
      }

      const outcome = await db.$transaction(async (tx) => {
        if (shouldDeleteOverrideAfterUnchecked(existingOverride)) {
          const deleteResult = await tx.shoppingItemOverride.deleteMany({
            where: {
              id: existingOverride.id,
              updatedAt: existingOverride.updatedAt,
            },
          });

          if (deleteResult.count === 0) {
            return {
              status: "CONFLICT" as const,
            };
          }
        } else {
          const updateResult = await tx.shoppingItemOverride.updateMany({
            data: {
              checked: false,
              ...buildActorUpdate(userId),
            },
            where: {
              id: existingOverride.id,
              updatedAt: existingOverride.updatedAt,
            },
          });

          if (updateResult.count === 0) {
            return {
              status: "CONFLICT" as const,
            };
          }
        }

        const itemName = await resolveMealPlanShoppingItemName(tx, {
          mealPlanId: mealPlan.id,
          sourceKey,
          sourceType,
        });

        await recordShoppingCheckEvent(tx, {
          actorUserId: userId,
          checked: false,
          familyId,
          itemName,
          mealPlanId: mealPlan.id,
          sourceType,
          targetKey: sourceKey,
          targetType: "MEAL_PLAN_ITEM",
        });

        return {
          status: "UPDATED" as const,
        };
      });

      if (outcome.status === "CONFLICT") {
        return buildShoppingConflictResult({
          action: "toggle-shopping-item-checked",
          entityId: existingOverride.id,
          entityType: "shopping-item-override",
          familyId,
          mealPlanId: mealPlan.id,
          userId,
        });
      }

      logCollaborationWrite({
        action: "toggle-shopping-item-checked",
        domain: "shopping",
        entityId: existingOverride.id,
        entityType: "shopping-item-override",
        familyId,
        mealPlanId: mealPlan.id,
        outcome: "UPDATED",
        userId,
      });

      return {
        status: "UPDATED" as const,
      };
    }

    const outcome = await db.$transaction(async (tx) => {
      if (existingOverride) {
        const updateResult = await tx.shoppingItemOverride.updateMany({
          data: {
            checked: true,
            ...buildActorUpdate(userId),
          },
          where: {
            id: existingOverride.id,
            updatedAt: existingOverride.updatedAt,
          },
        });

        if (updateResult.count === 0) {
          return {
            status: "CONFLICT" as const,
          };
        }
      } else {
        await tx.shoppingItemOverride.create({
          data: {
            checked: true,
            mealPlanId: mealPlan.id,
            sourceKey,
            sourceType,
            ...buildActorUpdate(userId),
          },
        });
      }

      const itemName = await resolveMealPlanShoppingItemName(tx, {
        mealPlanId: mealPlan.id,
        sourceKey,
        sourceType,
      });

      await recordShoppingCheckEvent(tx, {
        actorUserId: userId,
        checked: true,
        familyId,
        itemName,
        mealPlanId: mealPlan.id,
        sourceType,
        targetKey: sourceKey,
        targetType: "MEAL_PLAN_ITEM",
      });

      return {
        status: "UPDATED" as const,
      };
    });

    if (outcome.status === "CONFLICT") {
      return buildShoppingConflictResult({
        action: "toggle-shopping-item-checked",
        entityId: existingOverride?.id ?? sourceKey,
        entityType: "shopping-item-override",
        familyId,
        mealPlanId: mealPlan.id,
        userId,
      });
    }

    logCollaborationWrite({
      action: "toggle-shopping-item-checked",
      domain: "shopping",
      entityId: existingOverride?.id ?? sourceKey,
      entityType: "shopping-item-override",
      familyId,
      mealPlanId: mealPlan.id,
      outcome: "UPDATED",
      userId,
    });

    return {
      status: "UPDATED" as const,
    };
  } catch (error) {
    logCollaborationFailure({
      action: "toggle-shopping-item-checked",
      domain: "shopping",
      entityId: existingOverride?.id ?? sourceKey,
      entityType: "shopping-item-override",
      error,
      familyId,
      mealPlanId: mealPlan.id,
      outcome: "VALIDATION_ERROR",
      userId,
    });

    throw error;
  }
}

export async function optInStockShoppingItems({
  familyId,
  targets,
  userId,
}: {
  familyId: string;
  targets: Array<{
    mealPlanId: string;
    sourceKey: string;
  }>;
  userId: string;
}) {
  await requireFamilyMembership({
    familyId,
    userId,
  });

  const targetsByMealPlan = groupOptInTargets(targets);

  if (targetsByMealPlan.size === 0) {
    return {
      status: "VALIDATION_ERROR" as const,
      formError: "Velg minst en basisvare som skal legges til i handlelisten.",
    };
  }

  const stockMatchSet = await getFamilyStockMatchSet(familyId);
  const mealPlans = new Map<
    string,
    NonNullable<Awaited<ReturnType<typeof loadShoppingMealPlan>>>
  >();

  for (const [mealPlanId, sourceKeys] of targetsByMealPlan) {
    const mealPlan = await loadShoppingMealPlan({
      familyId,
      mealPlanId,
    });

    if (!mealPlan) {
      return {
        status: "NOT_FOUND" as const,
      };
    }

    const includeDespiteStockKeys = new Set(
      mealPlan.shoppingOverrides
        .filter(
          (override) =>
            override.sourceType === ShoppingItemSource.GENERATED &&
            override.includeDespiteStock,
        )
        .map((override) => override.sourceKey),
    );
    const allowedSourceKeys = new Set(
      getStockIngredientsForMealPlan({
        includeDespiteStockKeys,
        mealPlan,
        stockMatchSet,
      }).map((ingredient) => ingredient.sourceKey),
    );
    const invalidSourceKeys = sourceKeys.filter(
      (sourceKey) => !allowedSourceKeys.has(sourceKey),
    );

    if (invalidSourceKeys.length > 0) {
      return {
        status: "VALIDATION_ERROR" as const,
        formError: "En eller flere basisvarer finnes ikke i ukeplanen.",
      };
    }

    mealPlans.set(mealPlanId, mealPlan);
  }

  let activeMealPlanId = targetsByMealPlan.keys().next().value ?? "";

  try {
    for (const [mealPlanId, sourceKeys] of targetsByMealPlan) {
      const mealPlan = mealPlans.get(mealPlanId);

      if (!mealPlan) {
        return {
          status: "NOT_FOUND" as const,
        };
      }

      activeMealPlanId = mealPlan.id;

      for (const sourceKey of sourceKeys) {
        await optInGeneratedShoppingItem({
          mealPlanId: mealPlan.id,
          sourceKey,
          userId,
        });
      }

      logCollaborationWrite({
        action: "opt-in-stock-shopping-items",
        domain: "shopping",
        entityId: mealPlan.id,
        entityType: "meal-plan",
        familyId,
        mealPlanId: mealPlan.id,
        outcome: "UPDATED",
        userId,
      });
    }

    return {
      status: "UPDATED" as const,
    };
  } catch (error) {
    logCollaborationFailure({
      action: "opt-in-stock-shopping-items",
      domain: "shopping",
      entityId: activeMealPlanId,
      entityType: "meal-plan",
      error,
      familyId,
      mealPlanId: activeMealPlanId,
      outcome: "VALIDATION_ERROR",
      userId,
    });

    throw error;
  }
}

function groupOptInTargets(
  targets: Array<{
    mealPlanId: string;
    sourceKey: string;
  }>,
) {
  const groups = new Map<string, string[]>();

  for (const target of targets) {
    const mealPlanId = target.mealPlanId.trim();
    const sourceKey = target.sourceKey.trim();

    if (!mealPlanId || !sourceKey) {
      continue;
    }

    const sourceKeys = groups.get(mealPlanId) ?? [];

    if (!sourceKeys.includes(sourceKey)) {
      sourceKeys.push(sourceKey);
      groups.set(mealPlanId, sourceKeys);
    }
  }

  return groups;
}

async function optInGeneratedShoppingItem({
  mealPlanId,
  sourceKey,
  userId,
}: {
  mealPlanId: string;
  sourceKey: string;
  userId: string;
}) {
  const existingOverride = await db.shoppingItemOverride.findUnique({
    select: {
      checked: true,
      excludedFromList: true,
      id: true,
      note: true,
      postponedUntilDate: true,
      preferredStoreId: true,
      quantity: true,
    },
    where: {
      mealPlanId_sourceType_sourceKey: {
        mealPlanId,
        sourceKey,
        sourceType: ShoppingItemSource.GENERATED,
      },
    },
  });

  await db.shoppingItemOverride.upsert({
    create: {
      checked: existingOverride?.checked ?? false,
      excludedFromList: existingOverride?.excludedFromList ?? false,
      includeDespiteStock: true,
      mealPlanId,
      note: existingOverride?.note ?? null,
      postponedUntilDate: existingOverride?.postponedUntilDate ?? null,
      preferredStoreId: existingOverride?.preferredStoreId ?? null,
      quantity: existingOverride?.quantity ?? null,
      sourceKey,
      sourceType: ShoppingItemSource.GENERATED,
      ...buildActorUpdate(userId),
    },
    update: {
      includeDespiteStock: true,
      ...buildActorUpdate(userId),
    },
    where: {
      mealPlanId_sourceType_sourceKey: {
        mealPlanId,
        sourceKey,
        sourceType: ShoppingItemSource.GENERATED,
      },
    },
  });
}

export async function markGeneratedShoppingItemsAsStock({
  familyId,
  targets,
  userId,
}: {
  familyId: string;
  targets: Array<{
    mealPlanId: string;
    sourceKey: string;
  }>;
  userId: string;
}) {
  await requireFamilyAdmin({
    familyId,
    userId,
  });

  if (targets.length === 0) {
    return {
      formError: "Vi fant ikke varelinjen som skulle merkes som basisvare.",
      status: "VALIDATION_ERROR" as const,
    };
  }

  const identities: Array<{
    displayName: string;
    ingredientId: string | null;
  }> = [];
  const mealPlans = new Map<
    string,
    NonNullable<Awaited<ReturnType<typeof loadShoppingMealPlan>>>
  >();

  for (const target of targets) {
    const mealPlanId = target.mealPlanId.trim();
    const sourceKey = target.sourceKey.trim();

    if (!mealPlanId || !sourceKey) {
      return {
        formError: "Vi fant ikke varelinjen som skulle merkes som basisvare.",
        status: "VALIDATION_ERROR" as const,
      };
    }

    let mealPlan = mealPlans.get(mealPlanId);

    if (!mealPlan) {
      const loadedMealPlan = await loadShoppingMealPlan({
        familyId,
        mealPlanId,
      });

      if (!loadedMealPlan) {
        return {
          status: "NOT_FOUND" as const,
        };
      }

      mealPlan = loadedMealPlan;
      mealPlans.set(mealPlanId, loadedMealPlan);
    }

    const identity = resolveGeneratedStockIdentity({
      mealPlan,
      sourceKey,
    });

    if (!identity) {
      return {
        status: "NOT_FOUND" as const,
      };
    }

    identities.push(identity);
  }

  const ingredientIds = [
    ...new Set(
      identities.flatMap((identity) =>
        identity.ingredientId ? [identity.ingredientId] : [],
      ),
    ),
  ];
  const sharesIngredientId =
    ingredientIds.length === 1 &&
    identities.every(
      (identity) => identity.ingredientId === ingredientIds[0],
    );
  const displayName =
    identities.find((identity) => identity.displayName.trim())?.displayName ??
    "";
  const result = await ensureFamilyStockIngredient({
    familyId,
    userId,
    values: {
      displayName: sharesIngredientId ? "" : displayName,
      ingredientId: sharesIngredientId ? ingredientIds[0]! : "",
      note: "",
    },
  });

  if (result.status === "VALIDATION_ERROR") {
    return {
      formError:
        result.fieldErrors.displayName ??
        result.fieldErrors.ingredientId ??
        "Kunne ikke merke varen som basisvare.",
      status: "VALIDATION_ERROR" as const,
    };
  }

  return {
    status: result.status,
    stockIngredientId: result.stockIngredientId,
  };
}

export async function markFamilyShoppingItemAsStock({
  expectedUpdatedAt,
  familyId,
  familyItemId,
  userId,
}: {
  expectedUpdatedAt: string;
  familyId: string;
  familyItemId: string;
  userId: string;
}) {
  const item = await db.familyShoppingItem.findFirst({
    select: {
      id: true,
      name: true,
      updatedAt: true,
    },
    where: {
      familyId,
      id: familyItemId,
    },
  });

  if (!item) {
    return {
      status: "NOT_FOUND" as const,
    };
  }

  if (!matchesExpectedUpdatedAt(expectedUpdatedAt, item.updatedAt)) {
    return {
      formError: COLLABORATION_CONFLICT_MESSAGE,
      status: "CONFLICT" as const,
    };
  }

  const stockResult = await ensureFamilyStockIngredient({
    familyId,
    userId,
    values: {
      displayName: item.name,
      ingredientId: "",
      note: "",
    },
  });

  if (stockResult.status === "VALIDATION_ERROR") {
    return {
      formError:
        stockResult.fieldErrors.displayName ??
        stockResult.fieldErrors.ingredientId ??
        "Kunne ikke merke varen som basisvare.",
      status: "VALIDATION_ERROR" as const,
    };
  }

  const deleteResult = await db.familyShoppingItem.deleteMany({
    where: {
      familyId,
      id: item.id,
      updatedAt: item.updatedAt,
    },
  });

  if (deleteResult.count === 0) {
    return {
      formError: COLLABORATION_CONFLICT_MESSAGE,
      status: "CONFLICT" as const,
    };
  }

  return {
    status: stockResult.status,
    stockIngredientId: stockResult.stockIngredientId,
  };
}

export async function updateGeneratedShoppingItemQuantity({
  expectedUpdatedAt,
  familyId,
  mealPlanId,
  quantity,
  sourceKey,
  userId,
}: {
  expectedUpdatedAt: string;
  familyId: string;
  mealPlanId: string;
  quantity: string;
  sourceKey: string;
  userId: string;
}) {
  const mealPlan = await getScopedMealPlan({
    familyId,
    mealPlanId,
    userId,
  });

  if (!mealPlan) {
    return {
      status: "NOT_FOUND" as const,
    };
  }

  const existingOverride = await findGeneratedShoppingItemOverrideForWrite({
    mealPlanId: mealPlan.id,
    sourceKey,
  });

  if (!matchesExpectedUpdatedAt(expectedUpdatedAt, existingOverride?.updatedAt)) {
    return buildShoppingConflictResult({
      action: "update-generated-shopping-item-quantity",
      entityId: existingOverride?.id ?? sourceKey,
      entityType: "shopping-item-override",
      familyId,
      mealPlanId: mealPlan.id,
      userId,
    });
  }

  const nextData = {
    checked: existingOverride?.checked ?? false,
    excludedFromList: existingOverride?.excludedFromList ?? false,
    includeDespiteStock: existingOverride?.includeDespiteStock ?? false,
    note: existingOverride?.note ?? null,
    postponedUntilDate: existingOverride?.postponedUntilDate ?? null,
    preferredStoreId: existingOverride?.preferredStoreId ?? null,
    quantity: normalizeOverrideQuantity(quantity),
    sourceKey,
  };

  try {
    if (isOverrideEmpty(nextData)) {
      if (existingOverride) {
        const deleteResult = await db.shoppingItemOverride.deleteMany({
          where: {
            id: existingOverride.id,
            updatedAt: existingOverride.updatedAt,
          },
        });

        if (deleteResult.count === 0) {
          return buildShoppingConflictResult({
            action: "update-generated-shopping-item-quantity",
            entityId: existingOverride.id,
            entityType: "shopping-item-override",
            familyId,
            mealPlanId: mealPlan.id,
            userId,
          });
        }
      }

      logCollaborationWrite({
        action: "update-generated-shopping-item-quantity",
        domain: "shopping",
        entityId: existingOverride?.id ?? sourceKey,
        entityType: "shopping-item-override",
        familyId,
        mealPlanId: mealPlan.id,
        outcome: "UPDATED",
        userId,
      });

      return {
        status: "UPDATED" as const,
      };
    }

    if (existingOverride) {
      const updateResult = await db.shoppingItemOverride.updateMany({
        data: {
          ...nextData,
          ...buildActorUpdate(userId),
        },
        where: {
          id: existingOverride.id,
          updatedAt: existingOverride.updatedAt,
        },
      });

      if (updateResult.count === 0) {
        return buildShoppingConflictResult({
          action: "update-generated-shopping-item-quantity",
          entityId: existingOverride.id,
          entityType: "shopping-item-override",
          familyId,
          mealPlanId: mealPlan.id,
          userId,
        });
      }
    } else {
      await db.shoppingItemOverride.create({
        data: {
          ...nextData,
          mealPlanId: mealPlan.id,
          sourceType: ShoppingItemSource.GENERATED,
          ...buildActorUpdate(userId),
        },
      });
    }

    logCollaborationWrite({
      action: "update-generated-shopping-item-quantity",
      domain: "shopping",
      entityId: existingOverride?.id ?? sourceKey,
      entityType: "shopping-item-override",
      familyId,
      mealPlanId: mealPlan.id,
      outcome: "UPDATED",
      userId,
    });

    return {
      status: "UPDATED" as const,
    };
  } catch (error) {
    logCollaborationFailure({
      action: "update-generated-shopping-item-quantity",
      domain: "shopping",
      entityId: existingOverride?.id ?? sourceKey,
      entityType: "shopping-item-override",
      error,
      familyId,
      mealPlanId: mealPlan.id,
      outcome: "VALIDATION_ERROR",
      userId,
    });

    throw error;
  }
}

export async function updateActiveShoppingDate({
  activeShoppingDate,
  expectedMealPlanUpdatedAt,
  familyId,
  mealPlanId,
  userId,
}: {
  activeShoppingDate: string;
  expectedMealPlanUpdatedAt: string;
  familyId: string;
  mealPlanId: string;
  userId: string;
}) {
  const mealPlan = await getScopedMealPlan({
    familyId,
    mealPlanId,
    userId,
  });

  if (!mealPlan) {
    return {
      status: "NOT_FOUND" as const,
    };
  }

  if (!matchesExpectedUpdatedAt(expectedMealPlanUpdatedAt, mealPlan.updatedAt)) {
    return buildShoppingConflictResult({
      action: "update-active-shopping-date",
      entityId: mealPlan.id,
      entityType: "meal-plan",
      familyId,
      mealPlanId: mealPlan.id,
      userId,
    });
  }

  const normalizedDate = activeShoppingDate.trim();
  const validation = await validateOptionalDateInFamilyMealPlans({
    familyId,
    invalidMessage: "Velg en gyldig handledato.",
    value: normalizedDate,
  });

  if (!validation.ok) {
    return {
      fieldErrors: {
        activeShoppingDate: validation.fieldError,
      },
      status: "VALIDATION_ERROR" as const,
      values: {
        activeShoppingDate: normalizedDate,
      },
    };
  }

  try {
    const updateResult = await db.mealPlan.updateMany({
      data: {
        activeShoppingDate: validation.date ?? mealPlan.startDate,
        ...buildActorUpdate(userId),
      },
      where: {
        id: mealPlan.id,
        updatedAt: mealPlan.updatedAt,
      },
    });

    if (updateResult.count === 0) {
      return buildShoppingConflictResult({
        action: "update-active-shopping-date",
        entityId: mealPlan.id,
        entityType: "meal-plan",
        familyId,
        mealPlanId: mealPlan.id,
        userId,
      });
    }

    logCollaborationWrite({
      action: "update-active-shopping-date",
      domain: "shopping",
      entityId: mealPlan.id,
      entityType: "meal-plan",
      familyId,
      mealPlanId: mealPlan.id,
      outcome: "UPDATED",
      userId,
    });

    return {
      status: "UPDATED" as const,
    };
  } catch (error) {
    logCollaborationFailure({
      action: "update-active-shopping-date",
      domain: "shopping",
      entityId: mealPlan.id,
      entityType: "meal-plan",
      error,
      familyId,
      mealPlanId: mealPlan.id,
      outcome: "VALIDATION_ERROR",
      userId,
    });

    throw error;
  }
}

function buildShoppingConflictResult({
  action,
  entityId,
  entityType,
  familyId,
  mealPlanId,
  userId,
}: {
  action: string;
  entityId: string;
  entityType: string;
  familyId: string;
  mealPlanId: string;
  userId: string;
}) {
  logCollaborationWrite({
    action,
    domain: "shopping",
    entityId,
    entityType,
    familyId,
    mealPlanId,
    outcome: "CONFLICT",
    userId,
  });

  return {
    formError: COLLABORATION_CONFLICT_MESSAGE,
    status: "CONFLICT" as const,
  };
}

async function getScopedMealPlan({
  familyId,
  mealPlanId,
  userId,
}: {
  familyId: string;
  mealPlanId: string;
  userId: string;
}) {
  await requireFamilyMembership({
    familyId,
    userId,
  });

  return db.mealPlan.findFirst({
    select: {
      endDate: true,
      id: true,
      startDate: true,
      updatedAt: true,
    },
    where: {
      familyId,
      id: mealPlanId,
    },
  });
}

async function validateManualShoppingItemValues({
  familyId,
  mealPlan: _mealPlan,
  values,
}: {
  familyId: string;
  mealPlan: {
    endDate: Date;
    id: string;
    startDate: Date;
  };
  values: ManualShoppingItemValues;
}) {
  const normalizedValues = normalizeManualShoppingItemValues(values);
  const fieldErrors: ManualShoppingItemFieldErrors = {};

  if (!normalizedValues.name) {
    fieldErrors.name = "Skriv inn et varenavn.";
  }

  if (!normalizedValues.categoryId) {
    fieldErrors.categoryId = "Velg en kategori.";
  }

  const buyOnDateValidation = await validateOptionalDateInFamilyMealPlans({
    familyId,
    invalidMessage: "Velg en gyldig handledato.",
    value: normalizedValues.buyOnDate,
  });

  if (!buyOnDateValidation.ok) {
    fieldErrors.buyOnDate = buyOnDateValidation.fieldError;
  }

  if (fieldErrors.name || fieldErrors.categoryId || fieldErrors.buyOnDate) {
    return {
      fieldErrors,
      ok: false as const,
      values: normalizedValues,
    };
  }

  const [matchingCategory, matchingStore] = await Promise.all([
    db.ingredientCategory.findUnique({
      select: {
        id: true,
      },
      where: {
        id: normalizedValues.categoryId,
      },
    }),
    resolveScopedStoreId(normalizedValues.preferredStoreId, familyId),
  ]);

  if (!matchingCategory) {
    fieldErrors.categoryId = "Velg en gyldig kategori.";
  }

  if (normalizedValues.preferredStoreId && !matchingStore) {
    fieldErrors.preferredStoreId = "Velg en gyldig butikk for familien.";
  }

  if (fieldErrors.categoryId || fieldErrors.preferredStoreId) {
    return {
      fieldErrors,
      ok: false as const,
      values: normalizedValues,
    };
  }

  return {
    buyOnDate: buyOnDateValidation.date,
    ok: true as const,
    preferredStoreId: matchingStore,
    values: normalizedValues,
  };
}

function normalizeManualShoppingItemValues(values: ManualShoppingItemValues): ManualShoppingItemValues {
  return {
    buyOnDate: values.buyOnDate.trim(),
    categoryId: values.categoryId.trim(),
    name: values.name.trim(),
    note: values.note.trim(),
    preferredStoreId: values.preferredStoreId.trim(),
    quantity: values.quantity.trim(),
  };
}

function buildEmptyManualShoppingItemValues(): ManualShoppingItemValues {
  return {
    buyOnDate: "",
    categoryId: "",
    name: "",
    note: "",
    preferredStoreId: "",
    quantity: "",
  };
}

function buildQuickAddManualShoppingItemValues({
  categoryId,
  name,
  quantity = QUICK_ADD_DEFAULT_QUANTITY,
}: {
  categoryId: string;
  name: string;
  quantity?: string;
}): ManualShoppingItemValues {
  return {
    buyOnDate: "",
    categoryId,
    name,
    note: "",
    preferredStoreId: "",
    quantity,
  };
}

async function resolveOtherCategoryId() {
  const category = await db.ingredientCategory.findUnique({
    select: {
      id: true,
    },
    where: {
      key: OTHER_INGREDIENT_CATEGORY_KEY,
    },
  });

  return category?.id ?? null;
}

export async function resolveQuickAddManualShoppingItemValues({
  familyId,
  input,
}: {
  familyId: string;
  input: QuickAddManualShoppingItemInput;
}) {
  const otherCategoryId = await resolveOtherCategoryId();

  if (!otherCategoryId) {
    return {
      fieldErrors: {
        categoryId: "Standardkategorien Annet mangler i systemet.",
      },
      formError: "Kunne ikke legge til varelinjen.",
      ok: false as const,
      values: buildEmptyManualShoppingItemValues(),
    };
  }

  const ingredientId = input.ingredientId?.trim();
  const catalogItemId = input.catalogItemId?.trim();
  const requestedQuantity = input.quantity?.trim();
  const quantity = requestedQuantity || QUICK_ADD_DEFAULT_QUANTITY;

  if (ingredientId) {
    const ingredient = await db.ingredient.findUnique({
      select: {
        canonicalName: true,
        defaultCategoryId: true,
      },
      where: {
        id: ingredientId,
      },
    });

    if (ingredient) {
      return {
        ok: true as const,
        resolvedIngredientId: ingredientId,
        values: buildQuickAddManualShoppingItemValues({
          categoryId: ingredient.defaultCategoryId ?? otherCategoryId,
          name: ingredient.canonicalName,
          quantity,
        }),
      };
    }
  }

  if (catalogItemId) {
    const catalogItem = await getFamilyShoppingCatalogItemForFamily({
      catalogItemId,
      familyId,
    });

    if (catalogItem) {
      const registerOverride = await findRegisterOverrideForOtherCatalog({
        catalogCategoryId: catalogItem.defaultCategoryId,
        name: catalogItem.displayName,
        otherCategoryId,
      });

      if (registerOverride) {
        return {
          ok: true as const,
          resolvedIngredientId: registerOverride.id,
          values: buildQuickAddManualShoppingItemValues({
            categoryId: registerOverride.defaultCategoryId ?? otherCategoryId,
            name: registerOverride.canonicalName,
            quantity:
              requestedQuantity ||
              catalogItem.defaultQuantity?.trim() ||
              QUICK_ADD_DEFAULT_QUANTITY,
          }),
        };
      }

      return {
        ok: true as const,
        values: buildQuickAddManualShoppingItemValues({
          categoryId: catalogItem.defaultCategoryId,
          name: catalogItem.displayName,
          quantity:
            requestedQuantity ||
            catalogItem.defaultQuantity?.trim() ||
            QUICK_ADD_DEFAULT_QUANTITY,
        }),
      };
    }
  }

  const name = input.name?.trim() ?? "";
  const fieldErrors: ManualShoppingItemFieldErrors = {};

  if (!name) {
    fieldErrors.name = "Skriv inn et varenavn.";
  }

  if (fieldErrors.name) {
    return {
      fieldErrors,
      ok: false as const,
      values: buildQuickAddManualShoppingItemValues({
        categoryId: otherCategoryId,
        name,
        quantity,
      }),
    };
  }

  const nameNormalized = normalizeIngredientCanonicalName(name);
  const [catalogItem, ingredient] = await Promise.all([
    getFamilyShoppingCatalogItemByNormalizedName({
      familyId,
      nameNormalized,
    }),
    findCanonicalIngredientByNormalizedName(nameNormalized),
  ]);

  if (
    catalogItem &&
    catalogItem.defaultCategoryId !== otherCategoryId
  ) {
    return {
      ok: true as const,
      values: buildQuickAddManualShoppingItemValues({
        categoryId: catalogItem.defaultCategoryId,
        name: catalogItem.displayName,
        quantity:
          requestedQuantity ||
          catalogItem.defaultQuantity?.trim() ||
          QUICK_ADD_DEFAULT_QUANTITY,
      }),
    };
  }

  if (ingredient) {
    const registerCategoryId =
      ingredient.defaultCategoryId &&
      ingredient.defaultCategoryId !== otherCategoryId
        ? ingredient.defaultCategoryId
        : (catalogItem?.defaultCategoryId ?? otherCategoryId);

    return {
      ok: true as const,
      resolvedIngredientId: ingredient.id,
      values: buildQuickAddManualShoppingItemValues({
        categoryId: registerCategoryId,
        name: ingredient.canonicalName,
        quantity:
          requestedQuantity ||
          catalogItem?.defaultQuantity?.trim() ||
          QUICK_ADD_DEFAULT_QUANTITY,
      }),
    };
  }

  if (catalogItem) {
    return {
      ok: true as const,
      values: buildQuickAddManualShoppingItemValues({
        categoryId: catalogItem.defaultCategoryId,
        name: catalogItem.displayName,
        quantity:
          requestedQuantity ||
          catalogItem.defaultQuantity?.trim() ||
          QUICK_ADD_DEFAULT_QUANTITY,
      }),
    };
  }

  return {
    ok: true as const,
    values: buildQuickAddManualShoppingItemValues({
      categoryId: otherCategoryId,
      name,
      quantity,
    }),
  };
}

async function findRegisterOverrideForOtherCatalog({
  catalogCategoryId,
  name,
  otherCategoryId,
}: {
  catalogCategoryId: string;
  name: string;
  otherCategoryId: string;
}) {
  if (catalogCategoryId !== otherCategoryId) {
    return null;
  }

  const ingredient = await findCanonicalIngredientByNormalizedName(
    normalizeIngredientCanonicalName(name),
  );

  if (
    !ingredient?.defaultCategoryId ||
    ingredient.defaultCategoryId === otherCategoryId
  ) {
    return null;
  }

  return ingredient;
}

const generatedOverrideWriteSelect = {
  checked: true,
  excludedFromList: true,
  id: true,
  includeDespiteStock: true,
  note: true,
  postponedUntilDate: true,
  preferredStoreId: true,
  quantity: true,
  sourceKey: true,
  sourceType: true,
  updatedAt: true,
} as const;

async function findGeneratedShoppingItemOverrideForWrite({
  mealPlanId,
  sourceKey,
}: {
  mealPlanId: string;
  sourceKey: string;
}) {
  const exact = await db.shoppingItemOverride.findUnique({
    select: generatedOverrideWriteSelect,
    where: {
      mealPlanId_sourceType_sourceKey: {
        mealPlanId,
        sourceKey,
        sourceType: ShoppingItemSource.GENERATED,
      },
    },
  });

  if (exact) {
    return exact;
  }

  const occurrenceKeySet = new Set(sourceKey.split("|").filter(Boolean));

  if (occurrenceKeySet.size === 0) {
    return null;
  }

  const overrides = await db.shoppingItemOverride.findMany({
    select: generatedOverrideWriteSelect,
    where: {
      mealPlanId,
      sourceType: ShoppingItemSource.GENERATED,
    },
  });

  return (
    overrides
      .filter((override) =>
        override.sourceKey
          .split("|")
          .some((part) => occurrenceKeySet.has(part)),
      )
      .sort(
        (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime(),
      )[0] ?? null
  );
}

function normalizeOverrideQuantity(quantity: string | null | undefined) {
  const trimmed = quantity?.trim() ?? "";
  return trimmed || null;
}

async function resolveScopedStoreId(preferredStoreId: string, familyId: string) {
  if (!preferredStoreId) {
    return null;
  }

  const store = await db.store.findFirst({
    select: {
      id: true,
    },
    where: {
      id: preferredStoreId,
      OR: [{ familyId: null }, { familyId }],
    },
  });

  return store?.id ?? null;
}

async function validateOptionalDateInFamilyMealPlans({
  familyId,
  invalidMessage,
  value,
}: {
  familyId: string;
  invalidMessage: string;
  value: string;
}) {
  if (!value) {
    return {
      date: null,
      ok: true as const,
    };
  }

  const parsedDate = parseDateOnly(value);

  if (!parsedDate) {
    return {
      fieldError: invalidMessage,
      ok: false as const,
    };
  }

  const mealPlans = await db.mealPlan.findMany({
    select: {
      endDate: true,
      startDate: true,
    },
    where: {
      familyId,
      status: LIVE_MEAL_PLAN_STATUS_FILTER,
    },
  });

  const isWithinAnyPlan = mealPlans.some(
    (plan) =>
      parsedDate.getTime() >= plan.startDate.getTime() &&
      parsedDate.getTime() <= plan.endDate.getTime(),
  );

  if (!isWithinAnyPlan) {
    return {
      fieldError: "Datoen må ligge innenfor en av familiens ukeplaner.",
      ok: false as const,
    };
  }

  return {
    date: parsedDate,
    ok: true as const,
  };
}

function shouldDeleteOverrideAfterUnchecked(existingOverride: {
  excludedFromList: boolean;
  includeDespiteStock: boolean;
  note: string | null;
  postponedUntilDate: Date | null;
  preferredStoreId: string | null;
  quantity?: string | null;
  sourceType: ShoppingItemSource;
}) {
  if (existingOverride.sourceType === ShoppingItemSource.MANUAL) {
    return true;
  }

  return (
    !existingOverride.excludedFromList &&
    !existingOverride.includeDespiteStock &&
    !existingOverride.note &&
    !existingOverride.postponedUntilDate &&
    !existingOverride.preferredStoreId &&
    !existingOverride.quantity
  );
}

function isOverrideEmpty(values: {
  checked: boolean;
  excludedFromList: boolean;
  includeDespiteStock: boolean;
  note: string | null;
  postponedUntilDate: Date | null;
  preferredStoreId: string | null;
  quantity?: string | null;
}) {
  return (
    !values.checked &&
    !values.excludedFromList &&
    !values.includeDespiteStock &&
    !values.note &&
    !values.postponedUntilDate &&
    !values.preferredStoreId &&
    !values.quantity
  );
}
