import { COLLABORATION_CONFLICT_MESSAGE, matchesExpectedUpdatedAt } from "./collaboration.server";
import { db } from "./db.server";
import { updateFamilyShoppingItem } from "./family-shopping-write.server";
import { formatDateOnly } from "./meal-plan-dates";
import {
  annetCategoryMessages,
  buildAnnetCategoryPrompt,
  mergeAnnetCategorySuggestions,
  parseAnnetCategoryModelJson,
  selectAnnetCategoryBatch,
  type AnnetCategoryApplyResultRow,
  type AnnetCategoryApplyRow,
  type AnnetCategoryCandidate,
  type AnnetCategoryOption,
  type AnnetCategoryReview,
} from "./annet-category-suggestions";
import { getFamilyStoreModeData } from "./shopping.server";
import { updateManualShoppingItem } from "./shopping-write.server";
import { listIngredientCategories } from "./store.server";

const GEMINI_MODEL = "gemini-3.6-flash";
const GEMINI_TIMEOUT_MS = 20_000;

export async function suggestAnnetCategories({
  familyId,
  userId,
}: {
  familyId: string;
  userId: string;
}) {
  const trip = await getFamilyStoreModeData({ familyId, userId });

  if (!trip) {
    return { error: annetCategoryMessages.noTrip, ok: false as const };
  }

  const categories = await listIngredientCategories(familyId);
  const categoryOptions = categories.map(toCategoryOption);
  const annetCategoryId = categoryOptions.find(
    (category) => category.key === "other",
  )?.id;

  if (!annetCategoryId || categoryOptions.length === 0) {
    return { error: annetCategoryMessages.noCategories, ok: false as const };
  }

  const batch = selectAnnetCategoryBatch(
    trip.dueSectionGroups.flatMap((section) =>
      section.items.map(toCandidate),
    ),
  );

  if (batch.items.length === 0) {
    return { error: annetCategoryMessages.noItems, ok: false as const };
  }

  const interpreted = await requestAnnetCategorySuggestions({
    categories: categoryOptions,
    items: batch.items,
  });

  if (!interpreted.ok) {
    return interpreted;
  }

  const review: AnnetCategoryReview = {
    categories: categoryOptions,
    items: mergeAnnetCategorySuggestions({
      allowedCategoryIds: new Set(categoryOptions.map((category) => category.id)),
      annetCategoryId,
      items: batch.items,
      modelItems: interpreted.items,
    }),
    omittedGeneratedCount: batch.omittedGeneratedCount,
    remainderCount: batch.remainderCount,
  };

  return { ok: true as const, review };
}

export async function applyAnnetCategorySuggestions({
  familyId,
  rows,
  userId,
}: {
  familyId: string;
  rows: readonly AnnetCategoryApplyRow[];
  userId: string;
}) {
  const categories = await listIngredientCategories(familyId);
  const allowedCategoryIds = new Set(categories.map((category) => category.id));
  const annetCategoryId =
    categories.find((category) => category.key === "other")?.id ?? null;
  const results: AnnetCategoryApplyResultRow[] = [];

  for (const row of rows) {
    results.push(
      await applyAnnetCategoryRow({
        allowedCategoryIds,
        annetCategoryId,
        familyId,
        row,
        userId,
      }),
    );
  }

  return { results };
}

async function applyAnnetCategoryRow({
  allowedCategoryIds,
  annetCategoryId,
  familyId,
  row,
  userId,
}: {
  allowedCategoryIds: ReadonlySet<string>;
  annetCategoryId: string | null;
  familyId: string;
  row: AnnetCategoryApplyRow;
  userId: string;
}): Promise<AnnetCategoryApplyResultRow> {
  if (!allowedCategoryIds.has(row.categoryId)) {
    return rowError(row.sourceKey, annetCategoryMessages.badCategory);
  }

  if (annetCategoryId && row.categoryId === annetCategoryId) {
    return rowError(row.sourceKey, annetCategoryMessages.stillAnnet);
  }

  if (row.sourceType === "FAMILY") {
    return applyFamilyRow({ familyId, row, userId });
  }

  return applyManualRow({ familyId, row, userId });
}

async function applyFamilyRow({
  familyId,
  row,
  userId,
}: {
  familyId: string;
  row: AnnetCategoryApplyRow;
  userId: string;
}) {
  const item = await db.familyShoppingItem.findFirst({
    select: {
      category: { select: { key: true } },
      name: true,
      note: true,
      preferredStoreId: true,
      quantity: true,
      updatedAt: true,
    },
    where: {
      familyId,
      id: row.sourceKey,
    },
  });

  if (!item) {
    return rowError(row.sourceKey, annetCategoryMessages.notFound);
  }

  if (item.category.key !== "other") {
    return rowError(row.sourceKey, annetCategoryMessages.notAnnet);
  }

  if (!matchesExpectedUpdatedAt(row.expectedUpdatedAt, item.updatedAt)) {
    return rowError(row.sourceKey, COLLABORATION_CONFLICT_MESSAGE);
  }

  const result = await updateFamilyShoppingItem({
    expectedUpdatedAt: row.expectedUpdatedAt,
    familyId,
    familyItemId: row.sourceKey,
    userId,
    values: {
      categoryId: row.categoryId,
      name: item.name,
      note: item.note ?? "",
      preferredStoreId: item.preferredStoreId ?? "",
      quantity: item.quantity ?? "",
    },
  });

  return rowFromUpdate(row.sourceKey, result);
}

async function applyManualRow({
  familyId,
  row,
  userId,
}: {
  familyId: string;
  row: AnnetCategoryApplyRow;
  userId: string;
}) {
  const item = await db.manualShoppingItem.findFirst({
    select: {
      buyOnDate: true,
      category: { select: { key: true } },
      mealPlanId: true,
      name: true,
      note: true,
      preferredStoreId: true,
      quantity: true,
      updatedAt: true,
    },
    where: {
      id: row.sourceKey,
      mealPlan: { familyId },
    },
  });

  if (!item || (row.mealPlanId && row.mealPlanId !== item.mealPlanId)) {
    return rowError(row.sourceKey, annetCategoryMessages.notFound);
  }

  if (item.category.key !== "other") {
    return rowError(row.sourceKey, annetCategoryMessages.notAnnet);
  }

  if (!matchesExpectedUpdatedAt(row.expectedUpdatedAt, item.updatedAt)) {
    return rowError(row.sourceKey, COLLABORATION_CONFLICT_MESSAGE);
  }

  const result = await updateManualShoppingItem({
    expectedUpdatedAt: row.expectedUpdatedAt,
    familyId,
    manualItemId: row.sourceKey,
    mealPlanId: item.mealPlanId,
    userId,
    values: {
      buyOnDate: item.buyOnDate ? formatDateOnly(item.buyOnDate) : "",
      categoryId: row.categoryId,
      name: item.name,
      note: item.note ?? "",
      preferredStoreId: item.preferredStoreId ?? "",
      quantity: item.quantity ?? "",
    },
  });

  return rowFromUpdate(row.sourceKey, result);
}

function rowFromUpdate(
  sourceKey: string,
  result: {
    fieldErrors?: { categoryId?: string };
    formError?: string;
    status: string;
  },
): AnnetCategoryApplyResultRow {
  if (result.status === "UPDATED") {
    return { ok: true, sourceKey };
  }

  if (result.status === "CONFLICT") {
    return rowError(
      sourceKey,
      result.formError ?? COLLABORATION_CONFLICT_MESSAGE,
    );
  }

  if (result.status === "NOT_FOUND") {
    return rowError(sourceKey, annetCategoryMessages.notFound);
  }

  return rowError(
    sourceKey,
    result.fieldErrors?.categoryId ??
      result.formError ??
      annetCategoryMessages.badCategory,
  );
}

function rowError(sourceKey: string, error: string): AnnetCategoryApplyResultRow {
  return { error, ok: false, sourceKey };
}

function toCategoryOption(category: {
  displayName: string;
  id: string;
  key: string | null;
}): AnnetCategoryOption {
  return {
    displayName: category.displayName,
    id: category.id,
    key: category.key,
  };
}

function toCandidate(item: {
  category: { key?: string };
  collaborationVersion: string;
  mealPlanId: string | null;
  name: string;
  note: string | null;
  quantity: string | null;
  quantityLabel: string | null;
  sourceKey: string;
  sourceType: "FAMILY" | "GENERATED" | "MANUAL";
}): AnnetCategoryCandidate {
  return {
    categoryKey: item.category.key ?? null,
    collaborationVersion: item.collaborationVersion,
    mealPlanId: item.mealPlanId,
    name: item.name,
    note: item.note,
    quantity: item.quantity ?? item.quantityLabel,
    sourceKey: item.sourceKey,
    sourceType: item.sourceType,
  };
}

async function requestAnnetCategorySuggestions({
  categories,
  items,
}: {
  categories: AnnetCategoryOption[];
  items: AnnetCategoryCandidate[];
}) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return { error: annetCategoryMessages.geminiMissing, ok: false as const };
  }

  const prompt = buildAnnetCategoryPrompt({ categories, items });

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
      {
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              properties: {
                items: {
                  items: {
                    properties: {
                      categoryId: {
                        enum: categories.map((category) => category.id),
                        type: "STRING",
                      },
                      id: { type: "STRING" },
                    },
                    required: ["id", "categoryId"],
                    type: "OBJECT",
                  },
                  type: "ARRAY",
                },
              },
              required: ["items"],
              type: "OBJECT",
            },
          },
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      console.error("Gemini annet category error:", response.status);
      return { error: annetCategoryMessages.geminiFailed, ok: false as const };
    }

    const candidateText = readCandidateText(await response.json());

    if (!candidateText) {
      return { error: annetCategoryMessages.emptyResponse, ok: false as const };
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(candidateText);
    } catch {
      return { error: annetCategoryMessages.badJson, ok: false as const };
    }

    return parseAnnetCategoryModelJson(parsed);
  } catch (error) {
    console.error(
      "Gemini annet category request failed:",
      error instanceof Error ? error.name : "Error",
    );
    return { error: annetCategoryMessages.geminiFailed, ok: false as const };
  }
}

function readCandidateText(value: unknown) {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidates = (value as { candidates?: unknown }).candidates;

  if (!Array.isArray(candidates)) {
    return null;
  }

  const content = (candidates[0] as { content?: unknown } | undefined)?.content;

  if (!content || typeof content !== "object") {
    return null;
  }

  const parts = (content as { parts?: unknown }).parts;

  if (!Array.isArray(parts)) {
    return null;
  }

  const text = (parts[0] as { text?: unknown } | undefined)?.text;
  return typeof text === "string" && text.trim() ? text : null;
}
