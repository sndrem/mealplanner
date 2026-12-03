// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { StoreModeActionData } from "./store-mode-action-data";
import { useOptimisticStockOptIn } from "./use-optimistic-stock-opt-in";

const salt = { sourceKey: "entry-1:ingredient-salt" };

interface OptInHookProps {
  actionData?: StoreModeActionData;
  navigation: {
    formData?: FormData | null;
    state: string;
  };
  stockIngredients: Array<{ sourceKey: string }>;
}

function optInNavigation(sourceKey: string) {
  const formData = new FormData();
  formData.set("intent", "opt-in-stock-shopping-item");
  formData.set("memberMealPlanId", "meal-plan-1");
  formData.set("memberSourceKey", sourceKey);

  return {
    formData,
    state: "submitting",
  };
}

describe("useOptimisticStockOptIn", () => {
  it("keeps the staple opted in until the loader drops it", async () => {
    const revalidate = vi.fn();
    const { result, rerender } = renderOptInHook(revalidate, {
      actionData: undefined,
      navigation: optInNavigation(salt.sourceKey),
      stockIngredients: [salt],
    });

    expect(result.current.optedInSourceKeys).toEqual([salt.sourceKey]);

    rerender({
      actionData: undefined,
      navigation: { state: "idle" },
      stockIngredients: [salt],
    });

    await waitFor(() => {
      expect(revalidate).toHaveBeenCalledTimes(1);
    });
    expect(result.current.optedInSourceKeys).toEqual([salt.sourceKey]);

    rerender({
      actionData: undefined,
      navigation: { state: "idle" },
      stockIngredients: [],
    });

    await waitFor(() => {
      expect(result.current.optedInSourceKeys).toEqual([]);
    });
  });

  it("puts the staple back when the action returns an error", async () => {
    const revalidate = vi.fn();
    const { result, rerender } = renderOptInHook(revalidate, {
      actionData: undefined,
      navigation: optInNavigation(salt.sourceKey),
      stockIngredients: [salt],
    });

    rerender({
      actionData: {
        formError: "En eller flere basisvarer finnes ikke i ukeplanen.",
        intent: "opt-in-stock-shopping-item",
      },
      navigation: { state: "idle" },
      stockIngredients: [salt],
    });

    await waitFor(() => {
      expect(result.current.optedInSourceKeys).toEqual([]);
    });
    expect(revalidate).not.toHaveBeenCalled();
  });
});

function renderOptInHook(
  revalidate: () => void,
  initialProps: OptInHookProps,
) {
  return renderHook(
    (props: OptInHookProps) =>
      useOptimisticStockOptIn({
        ...props,
        revalidate,
      }),
    { initialProps },
  );
}
