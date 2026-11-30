import { useCallback, useEffect, useRef, useState } from "react";
import {
  Form,
  Link,
  redirect,
  useFetcher,
  useNavigation,
  useSearchParams,
} from "react-router";

import {
  FamilyFormErrorBanner,
  FamilyLoadError,
  FamilyNoticeBanner,
  FamilyPageHeader,
  familyBandLinkClassName,
  familyBandPrimaryLinkClassName,
  familyPageMeta,
} from "../components/family-page";
import { listFamilyShoppingCatalogItems } from "../lib/shopping-catalog.server";
import {
  addFamilyShoppingCatalogItem,
  deleteFamilyShoppingCatalogItem,
  updateFamilyShoppingCatalogItem,
  updateFamilyShoppingCatalogItemCategory,
  type FamilyShoppingCatalogItemFieldErrors,
  type FamilyShoppingCatalogItemValues,
} from "../lib/shopping-catalog-write.server";
import { listIngredientCategories } from "../lib/store.server";
import {
  readFamilyRouteForm,
  requireFamilyRouteUser,
  type FamilyRouteArgs,
} from "../lib/family-route.server";

type CatalogNotice =
  | "catalog-item-added"
  | "catalog-item-removed"
  | "catalog-item-updated";

const CATALOG_CATEGORY_FILTER_PARAM = "category";

type CatalogIntent =
  | "add-catalog-item"
  | "remove-catalog-item"
  | "update-catalog-category"
  | "update-catalog-item";

interface CatalogActionData {
  addFieldErrors?: FamilyShoppingCatalogItemFieldErrors;
  addValues?: FamilyShoppingCatalogItemValues;
  formError?: string;
  intent?: CatalogIntent;
  targetCatalogItemId?: string;
  updateFieldErrors?: FamilyShoppingCatalogItemFieldErrors;
  updateValues?: FamilyShoppingCatalogItemValues;
}

interface FamilyShoppingCatalogRouteProps {
  actionData?: CatalogActionData;
  loaderData: Awaited<ReturnType<typeof loader>>;
}

type ShoppingCatalogLoaderData = Awaited<ReturnType<typeof loader>>;
type ShoppingCatalogItem = ShoppingCatalogLoaderData["catalogItems"][number];
type ShoppingCatalogCategory = ShoppingCatalogLoaderData["categories"][number];

export const meta = familyPageMeta(
  "Handlevarer | Mealplanner",
  "Administrer familiens gjenbrukbare varenavn for hurtig utfylling i handlelisten.",
);

export async function loader({ params, request }: FamilyRouteArgs) {
  const { familyId, user } = await requireFamilyRouteUser({ params, request });
  const [result, categories] = await Promise.all([
    listFamilyShoppingCatalogItems({
      familyId,
      userId: user.id,
    }),
    listIngredientCategories(),
  ]);

  return {
    catalogItems: result.catalogItems,
    categories,
    family: result.family,
    notice: getCatalogNotice(request),
    userRole: result.userRole,
  };
}

export async function action({ params, request }: FamilyRouteArgs) {
  const { familyId, formData, intent, user } = await readFamilyRouteForm({
    params,
    request,
  });

  if (intent === "add-catalog-item") {
    const result = await addFamilyShoppingCatalogItem({
      familyId,
      userId: user.id,
      values: parseCatalogItemValues(formData),
    });

    if (result.status === "VALIDATION_ERROR") {
      return {
        addFieldErrors: result.fieldErrors,
        addValues: result.values,
        intent,
      } satisfies CatalogActionData;
    }

    return buildCatalogRedirect({
      familyId,
      notice: "catalog-item-added",
      request,
    });
  }

  if (intent === "update-catalog-item") {
    const catalogItemId = String(formData.get("catalogItemId") ?? "").trim();

    if (!catalogItemId) {
      return {
        formError: "Fant ikke varen som skulle oppdateres.",
        intent,
      } satisfies CatalogActionData;
    }

    const result = await updateFamilyShoppingCatalogItem({
      catalogItemId,
      familyId,
      userId: user.id,
      values: parseCatalogItemValues(formData),
    });

    if (result.status === "NOT_FOUND") {
      return {
        formError: "Fant ikke varen som skulle oppdateres.",
        intent,
        targetCatalogItemId: catalogItemId,
      } satisfies CatalogActionData;
    }

    if (result.status === "VALIDATION_ERROR") {
      return {
        intent,
        targetCatalogItemId: catalogItemId,
        updateFieldErrors: result.fieldErrors,
        updateValues: result.values,
      } satisfies CatalogActionData;
    }

    return buildCatalogRedirect({
      familyId,
      notice: "catalog-item-updated",
      request,
    });
  }

  if (intent === "update-catalog-category") {
    const catalogItemId = String(formData.get("catalogItemId") ?? "").trim();

    if (!catalogItemId) {
      return {
        formError: "Fant ikke varen som skulle oppdateres.",
        intent,
      } satisfies CatalogActionData;
    }

    const result = await updateFamilyShoppingCatalogItemCategory({
      catalogItemId,
      categoryId: String(formData.get("categoryId") ?? ""),
      familyId,
      userId: user.id,
    });

    if (result.status === "NOT_FOUND") {
      return {
        formError: "Fant ikke varen som skulle oppdateres.",
        intent,
        targetCatalogItemId: catalogItemId,
      } satisfies CatalogActionData;
    }

    if (result.status === "VALIDATION_ERROR") {
      return {
        intent,
        targetCatalogItemId: catalogItemId,
        updateFieldErrors: result.fieldErrors,
      } satisfies CatalogActionData;
    }

    return {
      intent,
      targetCatalogItemId: catalogItemId,
    } satisfies CatalogActionData;
  }

  if (intent === "remove-catalog-item") {
    const catalogItemId = String(formData.get("catalogItemId") ?? "").trim();

    if (!catalogItemId) {
      return {
        formError: "Fant ikke varen som skulle fjernes.",
        intent,
      } satisfies CatalogActionData;
    }

    const result = await deleteFamilyShoppingCatalogItem({
      catalogItemId,
      familyId,
      userId: user.id,
    });

    if (result.status === "NOT_FOUND") {
      return {
        formError: "Fant ikke varen som skulle fjernes.",
        intent,
        targetCatalogItemId: catalogItemId,
      } satisfies CatalogActionData;
    }

    return buildCatalogRedirect({
      familyId,
      notice: "catalog-item-removed",
      request,
    });
  }

  return {
    formError: "Ukjent handling.",
  } satisfies CatalogActionData;
}

export default function FamilyShoppingCatalogRoute({
  actionData,
  loaderData,
}: FamilyShoppingCatalogRouteProps) {
  const navigation = useNavigation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [pendingCategoryByItemId, setPendingCategoryByItemId] = useState<
    Record<string, string>
  >({});
  const setPendingCategory = useCallback(
    (catalogItemId: string, categoryId: string | null) => {
      setPendingCategoryByItemId((current) => {
        if (!categoryId) {
          if (!(catalogItemId in current)) {
            return current;
          }

          const next = { ...current };
          delete next[catalogItemId];
          return next;
        }

        if (current[catalogItemId] === categoryId) {
          return current;
        }

        return {
          ...current,
          [catalogItemId]: categoryId,
        };
      });
    },
    [],
  );
  const noticeContent = loaderData.notice
    ? getCatalogNoticeContent(loaderData.notice)
    : null;
  const pendingIntent = navigation.formData?.get("intent");
  const addValues =
    actionData?.intent === "add-catalog-item" && actionData.addValues
      ? actionData.addValues
      : {
          categoryId: "",
          name: "",
          quantity: "",
        };
  const pendingCatalogItemId = String(
    navigation.formData?.get("catalogItemId") ?? "",
  );
  const isPendingCatalog =
    navigation.state !== "idle" && navigation.formData != null;
  const displayCatalogItems = (() => {
    if (!isPendingCatalog || !navigation.formData) {
      return loaderData.catalogItems;
    }

    if (pendingIntent === "remove-catalog-item" && pendingCatalogItemId) {
      return loaderData.catalogItems.filter(
        (item) => item.id !== pendingCatalogItemId,
      );
    }

    if (pendingIntent === "update-catalog-item" && pendingCatalogItemId) {
      const name = String(navigation.formData.get("name") ?? "").trim();
      const categoryId = String(
        navigation.formData.get("categoryId") ?? "",
      ).trim();
      const quantity = String(navigation.formData.get("quantity") ?? "").trim();
      const category =
        loaderData.categories.find((entry) => entry.id === categoryId) ?? null;

      return loaderData.catalogItems.map((item) =>
        item.id === pendingCatalogItemId
          ? {
              ...item,
              defaultCategory: category ?? item.defaultCategory,
              defaultCategoryId: categoryId || item.defaultCategoryId,
              defaultQuantity: quantity || null,
              displayName: name || item.displayName,
            }
          : item,
      );
    }

    if (pendingIntent === "add-catalog-item") {
      const name = String(navigation.formData.get("name") ?? "").trim();

      if (!name) {
        return loaderData.catalogItems;
      }

      const categoryId = String(
        navigation.formData.get("categoryId") ?? "",
      ).trim();
      const quantity = String(navigation.formData.get("quantity") ?? "").trim();
      const category =
        loaderData.categories.find((entry) => entry.id === categoryId) ?? {
          displayName: "",
          id: categoryId,
        };

      return [
        {
          defaultCategory: category,
          defaultCategoryId: categoryId,
          defaultQuantity: quantity || null,
          displayName: name,
          id: "optimistic:pending-add",
          lastUsedAt: new Date(),
          nameNormalized: name.toLowerCase(),
        },
        ...loaderData.catalogItems,
      ];
    }

    return loaderData.catalogItems;
  })();
  const displayCatalogItemsWithPendingCategory = displayCatalogItems.map(
    (item) => {
      const pendingCategoryId = pendingCategoryByItemId[item.id];

      if (!pendingCategoryId) {
        return item;
      }

      const category =
        loaderData.categories.find((entry) => entry.id === pendingCategoryId) ??
        null;

      if (!category) {
        return item;
      }

      return {
        ...item,
        defaultCategory: {
          displayName: category.displayName,
          id: category.id,
        },
        defaultCategoryId: category.id,
      };
    },
  );
  const selectedCategoryId =
    searchParams.get(CATALOG_CATEGORY_FILTER_PARAM)?.trim() ?? "";
  const selectedCategory =
    loaderData.categories.find((category) => category.id === selectedCategoryId) ??
    null;
  const visibleCatalogItems = selectedCategory
    ? displayCatalogItemsWithPendingCategory.filter(
        (item) => item.defaultCategoryId === selectedCategory.id,
      )
    : displayCatalogItemsWithPendingCategory;
  const visibleCatalogItemIds = new Set(
    visibleCatalogItems.map((item) => item.id),
  );
  const savedCategoryByItemId = new Map(
    loaderData.catalogItems.map((item) => [item.id, item.defaultCategoryId]),
  );

  return (
    <main className="min-h-screen bg-page px-4 py-12 text-ink">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <FamilyPageHeader
          actions={
            <>
              <Link
                className={familyBandPrimaryLinkClassName}
                to={`/families/${loaderData.family.id}/store-mode`}
              >
                Åpne handleliste
              </Link>
              <Link
                className={familyBandLinkClassName}
                to={`/families/${loaderData.family.id}/stock-ingredients`}
              >
                Basisvarer
              </Link>
            </>
          }
          description="Gjenbrukbare varenavn som ikke kommer fra oppskrifter, for eksempel husholdningsvarer. Når dere legger til et nytt navn i handlelisten, lagres det her så det kan søkes opp neste uke. Dette er ikke det samme som basisvarer, som holdes utenfor handlelisten fordi dere vanligvis har dem hjemme."
          kicker="Handlevarer"
          title={loaderData.family.name}
        />

        {noticeContent ? (
          <FamilyNoticeBanner
            description={noticeContent.description}
            title={noticeContent.title}
          />
        ) : null}

        {actionData?.formError ? (
          <FamilyFormErrorBanner
            message={actionData.formError}
            title="Kunne ikke oppdatere handlevarene"
          />
        ) : null}

        <section className="rounded-[28px] bg-surface p-6 shadow-sm ring-1 ring-line">
          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold text-ink">
              Legg til handlevare
            </h2>
            <p className="text-sm leading-6 text-muted">
              Gi varen et navn, en standardmengde og en kategori. Den dukker opp
              når dere skriver i hurtigfeltet på handlelisten.
            </p>
          </div>

          <Form className="mt-6 grid gap-4 sm:grid-cols-2" method="post">
            <input name="intent" type="hidden" value="add-catalog-item" />
            <label className="block text-sm font-medium text-muted sm:col-span-2">
              Navn
              <input
                className="mt-2 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
                defaultValue={addValues.name}
                name="name"
                placeholder="For eksempel tørkerull"
                type="text"
              />
            </label>
            {actionData?.addFieldErrors?.name ? (
              <p className="text-sm text-rose-600 sm:col-span-2">
                {actionData.addFieldErrors.name}
              </p>
            ) : null}
            <label className="block text-sm font-medium text-muted">
              Standardmengde
              <input
                className="mt-2 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
                defaultValue={addValues.quantity}
                name="quantity"
                placeholder="For eksempel 1 pk"
                type="text"
              />
            </label>
            <label className="block text-sm font-medium text-muted">
              Kategori
              <select
                className="mt-2 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
                defaultValue={addValues.categoryId}
                name="categoryId"
              >
                <option value="">Velg kategori</option>
                {loaderData.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.displayName}
                  </option>
                ))}
              </select>
            </label>
            {actionData?.addFieldErrors?.categoryId ? (
              <p className="text-sm text-rose-600 sm:col-span-2">
                {actionData.addFieldErrors.categoryId}
              </p>
            ) : null}
            <button
              className="inline-flex w-full items-center justify-center rounded-2xl bg-accent px-5 py-3 text-sm font-medium text-white transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2"
              disabled={
                navigation.state !== "idle" &&
                pendingIntent === "add-catalog-item"
              }
              type="submit"
            >
              {navigation.state !== "idle" &&
              pendingIntent === "add-catalog-item"
                ? "Legger til..."
                : "Legg til handlevare"}
            </button>
          </Form>
        </section>

        <section className="rounded-[28px] bg-surface p-6 shadow-sm ring-1 ring-line">
          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold text-ink">
              Familiens handlevarer
            </h2>
            <p className="text-sm leading-6 text-muted">
              {getCatalogListSummary({
                categoryName: selectedCategory?.displayName ?? null,
                totalCount: displayCatalogItemsWithPendingCategory.length,
                visibleCount: visibleCatalogItems.length,
              })}
            </p>
          </div>

          {displayCatalogItemsWithPendingCategory.length > 0 ? (
            <label className="mt-6 block max-w-sm text-sm font-medium text-muted">
              Filtrer på kategori
              <select
                className="mt-2 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
                onChange={(event) => {
                  const next = new URLSearchParams(searchParams);
                  next.delete("notice");
                  const categoryId = event.currentTarget.value;

                  if (categoryId) {
                    next.set(CATALOG_CATEGORY_FILTER_PARAM, categoryId);
                  } else {
                    next.delete(CATALOG_CATEGORY_FILTER_PARAM);
                  }

                  setSearchParams(next, {
                    preventScrollReset: true,
                    replace: true,
                  });
                }}
                value={selectedCategory?.id ?? ""}
              >
                <option value="">Alle kategorier</option>
                {loaderData.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.displayName}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {displayCatalogItemsWithPendingCategory.length > 0 ? (
            <ul
              className={
                visibleCatalogItems.length > 0 ? "mt-6 grid gap-4" : "hidden"
              }
            >
              {displayCatalogItemsWithPendingCategory.map((item) => (
                <CatalogItemCard
                  actionData={actionData}
                  categories={loaderData.categories}
                  hidden={
                    selectedCategory != null &&
                    !visibleCatalogItemIds.has(item.id)
                  }
                  isRemoving={
                    navigation.state !== "idle" &&
                    pendingIntent === "remove-catalog-item" &&
                    pendingCatalogItemId === item.id
                  }
                  isUpdating={
                    navigation.state !== "idle" &&
                    pendingIntent === "update-catalog-item" &&
                    pendingCatalogItemId === item.id
                  }
                  item={item}
                  key={item.id}
                  onPendingCategory={setPendingCategory}
                  savedCategoryId={
                    savedCategoryByItemId.get(item.id) ?? item.defaultCategoryId
                  }
                />
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </main>
  );
}

export function ErrorBoundary({ error }: { error: unknown }) {
  return (
    <FamilyLoadError
      error={error}
      fallbackMessage="Noe gikk galt under lasting av handlevarene."
    />
  );
}

function CatalogItemCard({
  actionData,
  categories,
  hidden,
  isRemoving,
  isUpdating,
  item,
  onPendingCategory,
  savedCategoryId,
}: {
  actionData?: CatalogActionData;
  categories: ShoppingCatalogCategory[];
  hidden: boolean;
  isRemoving: boolean;
  isUpdating: boolean;
  item: ShoppingCatalogItem;
  onPendingCategory: (catalogItemId: string, categoryId: string | null) => void;
  savedCategoryId: string;
}) {
  const categoryFetcher = useFetcher<CatalogActionData>();
  const submittedCategoryIdRef = useRef<string | null>(null);
  const wasSavingCategoryRef = useRef(false);
  const isSavingCategory = categoryFetcher.state !== "idle";
  const updateValues =
    actionData?.intent === "update-catalog-item" &&
    actionData.targetCatalogItemId === item.id &&
    actionData.updateValues
      ? actionData.updateValues
      : {
          categoryId: item.defaultCategoryId,
          name: item.displayName,
          quantity: item.defaultQuantity ?? "",
        };
  const updateFieldErrors =
    actionData?.intent === "update-catalog-item" &&
    actionData.targetCatalogItemId === item.id
      ? actionData.updateFieldErrors
      : undefined;
  const categorySaveError =
    categoryFetcher.state === "idle" &&
    categoryFetcher.data?.intent === "update-catalog-category" &&
    categoryFetcher.data.targetCatalogItemId === item.id
      ? categoryFetcher.data.updateFieldErrors?.categoryId ??
        categoryFetcher.data.formError
      : undefined;
  const categoryError = updateFieldErrors?.categoryId ?? categorySaveError;

  useEffect(() => {
    if (categoryFetcher.state === "idle") {
      return;
    }

    wasSavingCategoryRef.current = true;
    const categoryId = String(
      categoryFetcher.formData?.get("categoryId") ?? "",
    ).trim();

    if (categoryId) {
      onPendingCategory(item.id, categoryId);
    }
  }, [
    categoryFetcher.formData,
    categoryFetcher.state,
    item.id,
    onPendingCategory,
  ]);

  useEffect(() => {
    if (categoryFetcher.state !== "idle" || !wasSavingCategoryRef.current) {
      return;
    }

    wasSavingCategoryRef.current = false;

    if (!categorySaveError) {
      return;
    }

    submittedCategoryIdRef.current = null;
    onPendingCategory(item.id, null);
  }, [
    categoryFetcher.state,
    categorySaveError,
    item.id,
    onPendingCategory,
  ]);

  useEffect(() => {
    const submittedCategoryId = submittedCategoryIdRef.current;

    if (
      !submittedCategoryId ||
      categoryFetcher.state !== "idle" ||
      savedCategoryId !== submittedCategoryId
    ) {
      return;
    }

    submittedCategoryIdRef.current = null;
    onPendingCategory(item.id, null);
  }, [
    categoryFetcher.state,
    item.id,
    onPendingCategory,
    savedCategoryId,
  ]);

  return (
    <li
      className="rounded-[24px] border border-line bg-page p-5"
      hidden={hidden}
    >
      <Form className="grid gap-4" method="post">
        <input name="intent" type="hidden" value="update-catalog-item" />
        <input name="catalogItemId" type="hidden" value={item.id} />
        <label className="block text-sm font-medium text-muted">
          Navn
          <input
            className="mt-2 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
            defaultValue={updateValues.name}
            name="name"
            type="text"
          />
        </label>
        {updateFieldErrors?.name ? (
          <p className="text-sm text-rose-600">{updateFieldErrors.name}</p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-muted">
            Standardmengde
            <input
              className="mt-2 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
              defaultValue={updateValues.quantity}
              name="quantity"
              type="text"
            />
          </label>
          <label className="block text-sm font-medium text-muted">
            Kategori
            <select
              aria-busy={isSavingCategory}
              aria-label={`Kategori for ${item.displayName}`}
              className="mt-2 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
              defaultValue={updateValues.categoryId}
              disabled={isSavingCategory || isUpdating || isRemoving}
              key={`${updateValues.categoryId}:${categoryError ?? ""}`}
              name="categoryId"
              onChange={(event) => {
                const nextCategoryId = event.currentTarget.value;

                if (
                  nextCategoryId === updateValues.categoryId ||
                  isSavingCategory ||
                  isUpdating ||
                  isRemoving
                ) {
                  return;
                }

                submittedCategoryIdRef.current = nextCategoryId;

                if (nextCategoryId) {
                  onPendingCategory(item.id, nextCategoryId);
                }

                void categoryFetcher.submit(
                  {
                    catalogItemId: item.id,
                    categoryId: nextCategoryId,
                    intent: "update-catalog-category",
                  },
                  { method: "post" },
                );
              }}
            >
              <option value="">Velg kategori</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.displayName}
                </option>
              ))}
            </select>
          </label>
        </div>
        {categoryError ? (
          <p className="text-sm text-rose-600">{categoryError}</p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <button
            className="rounded-2xl border border-line bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isUpdating || isRemoving || isSavingCategory}
            type="submit"
          >
            {isUpdating ? "Lagrer..." : "Lagre endringer"}
          </button>
        </div>
      </Form>
      <Form className="mt-3" method="post">
        <input name="intent" type="hidden" value="remove-catalog-item" />
        <input name="catalogItemId" type="hidden" value={item.id} />
        <button
          className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isUpdating || isRemoving || isSavingCategory}
          type="submit"
        >
          {isRemoving ? "Fjerner..." : "Fjern"}
        </button>
      </Form>
    </li>
  );
}

function parseCatalogItemValues(
  formData: FormData,
): FamilyShoppingCatalogItemValues {
  return {
    categoryId: String(formData.get("categoryId") ?? ""),
    name: String(formData.get("name") ?? ""),
    quantity: String(formData.get("quantity") ?? ""),
  };
}

function getCatalogNotice(request: Request): CatalogNotice | null {
  const notice = new URL(request.url).searchParams.get("notice");

  if (
    notice === "catalog-item-added" ||
    notice === "catalog-item-updated" ||
    notice === "catalog-item-removed"
  ) {
    return notice;
  }

  return null;
}

function getCatalogNoticeContent(notice: CatalogNotice) {
  switch (notice) {
    case "catalog-item-added":
      return {
        description: "Handlevaren ble lagt til.",
        title: "Lagret",
      };
    case "catalog-item-updated":
      return {
        description: "Handlevaren ble oppdatert.",
        title: "Oppdatert",
      };
    case "catalog-item-removed":
      return {
        description: "Handlevaren ble fjernet.",
        title: "Fjernet",
      };
  }
}

function getCatalogListSummary({
  categoryName,
  totalCount,
  visibleCount,
}: {
  categoryName: string | null;
  totalCount: number;
  visibleCount: number;
}) {
  if (totalCount === 0) {
    return "Ingen handlevarer er registrert ennå. De opprettes også automatisk når dere skriver inn et nytt navn i handlelisten.";
  }

  if (!categoryName) {
    return `${catalogItemCountLabel(totalCount)} er registrert.`;
  }

  if (visibleCount === 0) {
    return `Ingen handlevarer i ${categoryName}.`;
  }

  return `${catalogItemCountLabel(visibleCount)} i ${categoryName}.`;
}

function catalogItemCountLabel(count: number) {
  return count === 1 ? "1 handlevare" : `${count} handlevarer`;
}

function buildCatalogRedirect({
  familyId,
  notice,
  request,
}: {
  familyId: string;
  notice: CatalogNotice;
  request: Request;
}) {
  const currentUrl = new URL(request.url);
  const searchParams = new URLSearchParams();
  searchParams.set("notice", notice);
  const categoryId = currentUrl.searchParams.get(CATALOG_CATEGORY_FILTER_PARAM);

  if (categoryId) {
    searchParams.set(CATALOG_CATEGORY_FILTER_PARAM, categoryId);
  }

  return redirect(
    `/families/${familyId}/shopping-catalog?${searchParams.toString()}`,
  );
}
