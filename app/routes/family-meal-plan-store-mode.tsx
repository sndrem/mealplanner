import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  redirect,
  useFetcher,
  useNavigation,
  useRevalidator,
  type MetaFunction,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import { FamilyUnexpectedError } from "../components/family-page";
import { StoreModeAnnetCategories } from "../components/store-mode-annet-categories";
import { StoreModeBottomChrome } from "../components/store-mode-bottom-chrome";
import { StoreModeDueList } from "../components/store-mode-due-list";
import { StoreModeHistory } from "../components/store-mode-history";
import { StoreModeScanBar } from "../components/store-mode-scan-bar";
import { StoreModeStatusBanners } from "../components/store-mode-status-banners";
import { StoreModeSyncOverlay } from "../components/store-mode-sync-overlay";
import { StoreModeTripPanel } from "../components/store-mode-trip-panel";
import {
  annetCategoryMessages,
  countClassifiableAnnetItems,
  type AnnetCategoryApplyResultRow,
  type AnnetCategoryApplyRow,
  type AnnetCategoryReview,
} from "../lib/annet-category-suggestions";
import { requireUser } from "../lib/auth.server";
import { formatDateOnly } from "../lib/meal-plan-dates";
import {
  getNextCalendarWeekBounds,
  getTodayDateOnly,
} from "../lib/meal-plan-week";
import { requireFamilyId } from "../lib/require-family-id";
import { listShoppingCheckHistoryForStoreMode } from "../lib/shopping-check-history.server";
import { applyOptimisticStockOptIn } from "../lib/shopping-list-client";
import { serializeProjectedShoppingItem } from "../lib/shopping-serialize";
import { getFamilyStoreModeData } from "../lib/shopping.server";
import {
  getStoreModeTripFocusScanLabel,
  readSinkFinishedSectionsCookie,
} from "../lib/shopping-store-mode-client";
import type { StoreModeActionData } from "../lib/store-mode-action-data";
import { runStoreModeAction } from "../lib/store-mode-action.server";
import {
  getStoreModeNotice,
  readStoreModeNoticeContent,
} from "../lib/store-mode-notice";
import {
  getStoreModePageClass,
  isStoreModeRevalidatePaused,
  resolveStoreModeFormFeedback,
  resolveStoreModePendingNavigation,
  resolveStoreModeScanState,
} from "../lib/store-mode-route-state";
import { selectStoreOfferBriefing } from "../lib/store-offer-briefing";
import { listStoreOfferBriefingsForStoreMode } from "../lib/store-offer-briefing.server";
import {
  shouldReloadStoreModeTrip,
  shouldRevalidateStoreModeAfterAction,
} from "../lib/store-mode-revalidation";
import { getStoreModeTripRevision } from "../lib/store-mode-trip-revision.server";
import {
  storeModePageClass,
  storeModeSurfaceCardClass,
} from "../lib/store-mode-theme";
import { listIngredientCategories } from "../lib/store.server";
import { useDebouncedRevalidate } from "../lib/use-debounced-revalidate";
import { useOptimisticStockOptIn } from "../lib/use-optimistic-stock-opt-in";
import { useStoreModeDueList } from "../lib/use-store-mode-due-list";
import { useStoreModePreferences } from "../lib/use-store-mode-preferences";
import { useStoreModeShoppingView } from "../lib/use-store-mode-shopping-view";
import { useStoreModeToggleSync } from "../lib/use-store-mode-toggle-sync";
import { useStoreModeUndoCheck } from "../lib/use-store-mode-undo-check";
import { useVisibleIntervalRevalidate } from "../lib/use-visible-interval-revalidate";
import type { Route } from "./+types/family-meal-plan-store-mode";

interface FamilyMealPlanStoreModeRouteProps {
  actionData?: StoreModeActionData;
  loaderData: Awaited<ReturnType<typeof loader>>;
}

export const meta: MetaFunction = () => {
  return [
    { title: "Butikkmodus | Mealplanner" },
    {
      name: "description",
      content: "Kompakt butikkmodus for handlelisten i Mealplanner.",
    },
  ];
};

export async function loader({ params, request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const familyId = requireFamilyId(params.familyId);
  const storeModeDataPromise = getFamilyStoreModeData({
    familyId,
    userId: user.id,
  });
  const [result, categories] = await Promise.all([
    storeModeDataPromise,
    listIngredientCategories(familyId),
  ]);

  if (!result) {
    throw redirect(`/families/${familyId}/meal-plans`);
  }

  const [shoppingHistory, storeOfferBriefings, revision] = await Promise.all([
    listShoppingCheckHistoryForStoreMode({
      familyId,
      mealPlanIds: result.includedMealPlans.map((plan) => plan.id),
    }),
    listStoreOfferBriefingsForStoreMode({
      familyId,
      focusedDates: result.visibleDates,
    }),
    getStoreModeTripRevision(familyId),
  ]);

  return {
    activeShoppingDate: formatDateOnly(result.activeShoppingDate),
    canFocusNext: result.canFocusNext,
    categories,
    dueSectionGroups: result.dueSectionGroups.map((section) => ({
      ...section,
      items: section.items.map(serializeProjectedShoppingItem),
    })),
    effectiveTripFocus: result.effectiveTripFocus,
    family: result.family,
    groceryGrouping: result.groceryGrouping,
    showCategoryHeadings: result.showCategoryHeadings,
    includedMealPlans: result.includedMealPlans,
    mealPlan: {
      ...result.mealPlan,
      activeShoppingDate: result.mealPlan.activeShoppingDate
        ? formatDateOnly(result.mealPlan.activeShoppingDate)
        : null,
      endDate: formatDateOnly(result.mealPlan.endDate),
      entries: undefined,
      manualShoppingItems: undefined,
      shoppingOverrides: undefined,
      startDate: formatDateOnly(result.mealPlan.startDate),
      updatedAt: result.mealPlan.updatedAt.toISOString(),
    },
    notice: getStoreModeNotice(request),
    revision,
    selectedStore: result.selectedStore,
    shoppingHistory,
    sinkFinishedSections: readSinkFinishedSectionsCookie(
      request.headers.get("Cookie"),
      familyId,
    ),
    stockIngredientsForStoreMode: result.stockIngredientsForStoreMode,
    storeOfferBriefing: selectStoreOfferBriefing({
      briefings: storeOfferBriefings,
      focusedDates: result.visibleDates,
      nextWeek: getNextCalendarWeekBounds(),
      today: getTodayDateOnly(),
    }),
    stores: result.stores,
    tripFocus: result.tripFocus,
    userRole: result.userRole,
    visibleDates: result.visibleDates,
  };
}

export async function action({ params, request }: Route.ActionArgs) {
  return runStoreModeAction({ params, request });
}

export function shouldRevalidate({
  currentUrl,
  defaultShouldRevalidate,
  formMethod,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  return shouldRevalidateStoreModeAfterAction({
    currentPathname: currentUrl.pathname,
    defaultShouldRevalidate,
    formMethod,
    nextPathname: nextUrl.pathname,
  });
}

export default function FamilyMealPlanStoreModeRoute({
  actionData,
  loaderData,
}: FamilyMealPlanStoreModeRouteProps) {
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const scheduleRevalidate = useDebouncedRevalidate(revalidator.revalidate);
  const toggleFetcher = useFetcher<StoreModeActionData>();
  const quantityFetcher = useFetcher<StoreModeActionData>();
  const categoryFetcher = useFetcher<StoreModeActionData>();
  const categoryHeadingsFetcher = useFetcher<StoreModeActionData>();
  const annetFetcher = useFetcher<StoreModeActionData>();
  const revisionFetcher = useFetcher<{ revision: string }>();
  const pending = resolveStoreModePendingNavigation(navigation);
  const dueList = useStoreModeDueList({
    categories: loaderData.categories,
    categoryFetcher,
    initialSections: loaderData.dueSectionGroups,
    quantityFetcher,
    scheduleRevalidate,
  });
  const [annetReview, setAnnetReview] = useState<AnnetCategoryReview | null>(null);
  const [annetReviewToken, setAnnetReviewToken] = useState(0);
  const [annetSuggestError, setAnnetSuggestError] = useState<string | null>(null);
  const [annetApplyResults, setAnnetApplyResults] =
    useState<AnnetCategoryApplyResultRow[] | null>(null);
  const pendingAnnetMovesRef = useRef<string[]>([]);
  const handledAnnetDataRef = useRef<StoreModeActionData | null>(null);
  const annetItemCount = countClassifiableAnnetItems(
    dueList.dueSectionGroups.flatMap((section) => section.items),
  );
  const annetIntent = annetFetcher.formData?.get("intent");
  const suggestAnnetPending =
    annetFetcher.state !== "idle" && annetIntent === "suggest-annet-categories";
  const applyAnnetPending =
    annetFetcher.state !== "idle" &&
    annetIntent === "apply-annet-category-suggestions";
  const restoreCategoryMoves = dueList.restoreCategoryMoves;
  const moveCategories = dueList.moveCategories;

  const submitAnnetSuggest = useCallback(() => {
    const formData = new FormData();
    formData.set("intent", "suggest-annet-categories");
    annetFetcher.submit(formData, { method: "post" });
  }, [annetFetcher]);

  const submitAnnetApply = useCallback(
    (rows: AnnetCategoryApplyRow[]) => {
      pendingAnnetMovesRef.current = rows.map((row) => row.sourceKey);
      moveCategories(
        rows.map((row) => ({
          categoryId: row.categoryId,
          sourceKey: row.sourceKey,
        })),
        annetReview?.categories ?? loaderData.categories,
      );
      const formData = new FormData();
      formData.set("intent", "apply-annet-category-suggestions");
      formData.set("items", JSON.stringify(rows));
      annetFetcher.submit(formData, { method: "post" });
    },
    [annetFetcher, annetReview?.categories, loaderData.categories, moveCategories],
  );

  const closeAnnetReview = useCallback(() => {
    setAnnetReview(null);
    setAnnetSuggestError(null);
    setAnnetApplyResults(null);
  }, []);

  useEffect(() => {
    if (annetFetcher.state !== "idle" || !annetFetcher.data) {
      return;
    }

    if (handledAnnetDataRef.current === annetFetcher.data) {
      return;
    }

    handledAnnetDataRef.current = annetFetcher.data;
    const data = annetFetcher.data;

    if (data.intent === "suggest-annet-categories") {
      if (data.ok && data.annetCategoryReview) {
        setAnnetReview(data.annetCategoryReview);
        setAnnetReviewToken((token) => token + 1);
        setAnnetSuggestError(null);
        setAnnetApplyResults(null);
        return;
      }

      setAnnetSuggestError(data.formError ?? annetCategoryMessages.geminiFailed);
      return;
    }

    if (data.intent !== "apply-annet-category-suggestions") {
      return;
    }

    const results = data.annetCategoryResults ?? [];
    const failedKeys = results
      .filter((result) => !result.ok)
      .map((result) => result.sourceKey);
    restoreCategoryMoves(
      results.length === 0 ? pendingAnnetMovesRef.current : failedKeys,
    );

    if (results.length === 0) {
      setAnnetSuggestError(data.formError ?? annetCategoryMessages.badCategory);
      setAnnetApplyResults(null);
      return;
    }

    setAnnetApplyResults(results);

    if (results.some((result) => result.ok)) {
      scheduleRevalidate();
    }

    if (results.length > 0 && results.every((result) => result.ok)) {
      setAnnetReview(null);
      setAnnetSuggestError(null);
    }
  }, [
    annetFetcher.data,
    annetFetcher.state,
    restoreCategoryMoves,
    scheduleRevalidate,
  ]);

  const stockOptIn = useOptimisticStockOptIn({
    actionData,
    navigation,
    revalidate: revalidator.revalidate,
    stockIngredients: loaderData.stockIngredientsForStoreMode,
  });
  const stockOptInView = useMemo(
    () =>
      applyOptimisticStockOptIn({
        optedInSourceKeys: stockOptIn.optedInSourceKeys,
        sections: dueList.dueSectionGroups,
        stockIngredients: loaderData.stockIngredientsForStoreMode,
      }),
    [
      dueList.dueSectionGroups,
      loaderData.stockIngredientsForStoreMode,
      stockOptIn.optedInSourceKeys,
    ],
  );
  const preferences = useStoreModePreferences({
    familyId: loaderData.family.id,
    initialSinkFinishedSections: loaderData.sinkFinishedSections,
    mealPlanId: loaderData.mealPlan.id,
  });
  const { displayItemsBySourceKey, handleToggle, syncBannerMessage } =
    useStoreModeToggleSync({
      activeShoppingDate: loaderData.activeShoppingDate,
      familyId: loaderData.family.id,
      loaderItems: dueList.loaderDueItems,
      revalidate: revalidator.revalidate,
      toggleFetcher,
    });
  const shoppingView = useStoreModeShoppingView({
    categoryHeadingsFetcher,
    deprioritizeBought: preferences.deprioritizeBought,
    displayItemsBySourceKey,
    dueSectionGroups: stockOptInView.sections,
    pendingMarkAsStockSourceKey: pending.pendingMarkAsStockSourceKey,
    showCategoryHeadings: loaderData.showCategoryHeadings,
    sinkFinishedSections: preferences.sinkFinishedSections,
  });
  const undo = useStoreModeUndoCheck({
    displayItemsBySourceKey,
    handleToggle,
  });

  const reloadRequestedForRef = useRef<string | null>(null);

  useVisibleIntervalRevalidate({
    paused: isStoreModeRevalidatePaused({
      categoryFetcher,
      categoryHeadingsFetcher,
      navigation,
      quantityFetcher,
      revalidator,
      revisionFetcher,
      toggleFetcher,
    }),
    revalidate: () => {
      void revisionFetcher.load(
        `/families/${loaderData.family.id}/store-mode/revision`,
      );
    },
  });

  useEffect(() => {
    const nextRevision = revisionFetcher.data?.revision;

    if (revalidator.state !== "idle" || revisionFetcher.state !== "idle") {
      return;
    }

    if (
      !shouldReloadStoreModeTrip({
        currentRevision: loaderData.revision,
        nextRevision,
      })
    ) {
      reloadRequestedForRef.current = null;
      return;
    }

    if (!nextRevision || reloadRequestedForRef.current === nextRevision) {
      return;
    }

    reloadRequestedForRef.current = nextRevision;
    revalidator.revalidate();
  }, [
    loaderData.revision,
    revisionFetcher.data?.revision,
    revisionFetcher.state,
    revalidator,
  ]);

  const scan = resolveStoreModeScanState({
    actionData,
    effectiveTripFocus: loaderData.effectiveTripFocus,
    navigation,
    selectedStore: loaderData.selectedStore,
    stores: loaderData.stores,
  });
  const formFeedback = resolveStoreModeFormFeedback({
    actionData,
    categoryFetcher,
    categoryHeadingsFetcher,
    quantityFetcher,
  });

  return (
    <main
      className={getStoreModePageClass({
        isCelebrating: shoppingView.isCelebrating,
        showUndoBar: undo.lastCheckedAction !== null,
      })}
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-5">
        <StoreModeScanBar
          checkedCount={shoppingView.progress.checkedCount}
          focusLabel={getStoreModeTripFocusScanLabel(scan.scanTripFocus)}
          isCelebrating={shoppingView.isCelebrating}
          simpleView={preferences.simpleView}
          storeName={scan.scanStoreName}
          totalCount={shoppingView.progress.totalCount}
        >
          <StoreModeTripPanel
            canFocusNext={loaderData.canFocusNext}
            deprioritizeBought={preferences.deprioritizeBought}
            familyId={loaderData.family.id}
            groceryGrouping={loaderData.groceryGrouping}
            includedMealPlans={loaderData.includedMealPlans}
            isSavingStore={pending.isSavingStore}
            isSavingTripFocus={pending.isSavingTripFocus}
            mealPlanTitle={loaderData.mealPlan.title}
            onDeprioritizeBoughtChange={
              preferences.handleDeprioritizeBoughtChange
            }
            onRecipeUrgencyChange={preferences.handleRecipeUrgencyChange}
            onShoppingViewChange={preferences.handleShoppingViewChange}
            onSinkFinishedSectionsChange={
              preferences.handleSinkFinishedSectionsChange
            }
            onShowCategoryHeadingsChange={
              shoppingView.handleShowCategoryHeadingsChange
            }
            onSimpleViewChange={preferences.handleSimpleViewChange}
            scanTripFocus={scan.scanTripFocus}
            selectedStoreFieldError={scan.selectedStoreFieldError}
            selectedStoreValue={scan.selectedStoreValue}
            shoppingView={preferences.shoppingView}
            showCategoryHeadings={shoppingView.showCategoryHeadings}
            showRecipeUrgency={preferences.showRecipeUrgency}
            simpleView={preferences.simpleView}
            showViewControls={shoppingView.sectionCount > 0}
            sinkFinishedSections={preferences.sinkFinishedSections}
            stores={loaderData.stores}
            tripFocusFieldError={scan.tripFocusFieldError}
            tripFocusValue={scan.tripFocusValue}
          />
        </StoreModeScanBar>
        <Link
          className="self-start text-sm font-medium text-store-muted underline-offset-4 hover:text-store-ink hover:underline"
          to={`/families/${loaderData.family.id}/shopping/paste`}
        >
          Lim inn notat
        </Link>
        <StoreModeStatusBanners
          familyId={loaderData.family.id}
          formError={formFeedback.generalFormError}
          notice={readStoreModeNoticeContent(loaderData.notice)}
          storeOfferBriefing={loaderData.storeOfferBriefing}
        />
        <StoreModeDueList
          activeSections={shoppingView.activeSections}
          canMarkAsStock={loaderData.userRole === "ADMIN"}
          categories={loaderData.categories}
          categoryFetcherError={formFeedback.categoryFetcherError}
          categoryInteractionSourceKey={
            formFeedback.categoryInteractionSourceKey
          }
          deprioritizeBought={preferences.deprioritizeBought}
          displaySectionCount={shoppingView.sectionCount}
          hasUncheckedDueItems={shoppingView.hasUncheckedDueItems}
          hasUnusedStockIngredients={
            stockOptInView.stockIngredients.length > 0
          }
          hiddenHeadingLists={shoppingView.hiddenHeadingLists}
          isCelebrating={shoppingView.isCelebrating}
          isOptingInAllStockItems={pending.isOptingInAllStockItems}
          isSavingCategorySourceKey={formFeedback.isSavingCategorySourceKey}
          layout={preferences.shoppingView}
          onDismissStockReminder={preferences.handleDismissStockReminder}
          onQuickAddFromCard={dueList.handleQuickAddFromCard}
          onRestoreStockReminder={preferences.handleRestoreStockReminder}
          onToggleItem={undo.handleToggleWithUndoFeedback}
          onUpdateCategory={dueList.handleUpdateCategory}
          onUpdateQuantity={dueList.handleUpdateQuantity}
          optingInStockSourceKey={pending.optingInStockSourceKey}
          pendingMarkAsStockSourceKey={pending.pendingMarkAsStockSourceKey}
          recentlyAddedSourceKey={dueList.recentlyAddedSourceKey}
          selectedStoreId={loaderData.selectedStore?.id}
          showCategoryHeadings={shoppingView.showCategoryHeadings}
          showRecipeUrgency={preferences.showRecipeUrgency}
          simpleView={preferences.simpleView}
          stockIngredients={stockOptInView.stockIngredients}
          stockReminderDismissed={preferences.stockReminderDismissed}
        />
        <StoreModeAnnetCategories
          applyPending={applyAnnetPending}
          applyResults={annetApplyResults}
          itemCount={annetItemCount}
          onApply={submitAnnetApply}
          onClose={closeAnnetReview}
          onSuggest={submitAnnetSuggest}
          review={annetReview}
          reviewToken={annetReviewToken}
          suggestError={annetSuggestError}
          suggestPending={suggestAnnetPending}
        />
        <StoreModeHistory events={loaderData.shoppingHistory} />
      </div>
      <StoreModeSyncOverlay message={syncBannerMessage} />
      <StoreModeBottomChrome
        familyId={loaderData.family.id}
        isCelebrating={shoppingView.isCelebrating}
        lastCheckedName={undo.lastCheckedAction?.name}
        onDismissLastCheck={undo.handleDismissLastCheck}
        onQuickAddError={dueList.handleQuickAddError}
        onQuickAddSubmit={dueList.handleQuickAddSubmit}
        onQuickAddSuccess={dueList.handleQuickAddSuccess}
        onUndoLastCheck={undo.handleUndoLastCheck}
        prefillRequest={dueList.quickAddPrefillRequest}
        showUndoBar={undo.lastCheckedAction !== null}
      />
    </main>
  );
}

export function ErrorBoundary({ error }: { error: unknown }) {
  return (
    <FamilyUnexpectedError
      cardClassName={`mx-auto max-w-2xl ${storeModeSurfaceCardClass} p-8`}
      error={error}
      fallbackMessage="Vi klarte ikke å laste butikkmodus akkurat nå."
      messageClassName="mt-3 text-sm leading-6 text-store-muted"
      notFoundTitle="Fant ikke ukeplanen"
      pageClassName={`${storeModePageClass} py-16`}
      titleClassName="text-2xl font-semibold text-store-ink"
    />
  );
}
