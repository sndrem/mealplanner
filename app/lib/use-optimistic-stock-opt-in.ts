import { useEffect, useMemo, useRef, useState } from "react";

import type { StoreModeActionData } from "./store-mode-action-data";

const OPT_IN_INTENTS = new Set([
  "opt-in-stock-shopping-item",
  "opt-in-stock-shopping-items",
]);

interface NavigationSnapshot {
  formData?: FormData | null;
  state: string;
}

export function readOptInSourceKeys(formData: FormData | null | undefined) {
  if (!formData || !OPT_IN_INTENTS.has(String(formData.get("intent") ?? ""))) {
    return [];
  }

  return uniqueKeys(
    formData
      .getAll("memberSourceKey")
      .map((value) => String(value).trim())
      .filter(Boolean),
  );
}

export function useOptimisticStockOptIn({
  actionData,
  navigation,
  revalidate,
  stockIngredients,
}: {
  actionData?: StoreModeActionData;
  navigation: NavigationSnapshot;
  revalidate: () => void;
  stockIngredients: ReadonlyArray<{ sourceKey: string }>;
}) {
  const [heldSourceKeys, setHeldSourceKeys] = useState<string[]>([]);
  const optInActiveRef = useRef(false);
  const actionDataAtStartRef = useRef(actionData);
  const pendingSourceKeys = readOptInSourceKeys(navigation.formData);
  const pendingKey = pendingSourceKeys.join("\n");
  const pendingSourceKeysRef = useRef(pendingSourceKeys);
  pendingSourceKeysRef.current = pendingSourceKeys;
  const stockSourceKey = stockIngredients
    .map((ingredient) => ingredient.sourceKey)
    .join("\n");
  const optInFailed =
    navigation.state === "idle" &&
    actionData !== actionDataAtStartRef.current &&
    Boolean(actionData?.formError) &&
    OPT_IN_INTENTS.has(actionData?.intent ?? "");

  useEffect(() => {
    const submittedSourceKeys = pendingSourceKeysRef.current;
    const isSubmittingOptIn =
      navigation.state !== "idle" && submittedSourceKeys.length > 0;

    if (isSubmittingOptIn) {
      if (!optInActiveRef.current) {
        actionDataAtStartRef.current = actionData;
        optInActiveRef.current = true;
      }

      setHeldSourceKeys((current) =>
        uniqueKeys([...current, ...submittedSourceKeys]),
      );
      return;
    }

    if (navigation.state !== "idle" || !optInActiveRef.current) {
      return;
    }

    optInActiveRef.current = false;

    const failed =
      actionData !== actionDataAtStartRef.current &&
      Boolean(actionData?.formError) &&
      OPT_IN_INTENTS.has(actionData?.intent ?? "");

    if (failed) {
      setHeldSourceKeys([]);
      return;
    }

    revalidate();
  }, [actionData, navigation.state, pendingKey, revalidate]);

  useEffect(() => {
    const liveSourceKeys = new Set(
      stockSourceKey.split("\n").filter(Boolean),
    );

    setHeldSourceKeys((current) =>
      current.filter((sourceKey) => liveSourceKeys.has(sourceKey)),
    );
  }, [stockSourceKey]);

  const optedInKey = optInFailed
    ? ""
    : uniqueKeys([...heldSourceKeys, ...pendingSourceKeys]).join("\n");
  const optedInSourceKeys = useMemo(
    () => (optedInKey ? optedInKey.split("\n") : []),
    [optedInKey],
  );

  return {
    optedInSourceKeys,
  };
}

function uniqueKeys(sourceKeys: readonly string[]) {
  return [...new Set(sourceKeys)];
}
