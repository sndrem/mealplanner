import { useEffect, useState } from "react";

import {
  annetCategoryBatchSummary,
  annetReviewHasLocalEdits,
  rowsReadyToApply,
  type AnnetCategoryApplyResultRow,
  type AnnetCategoryApplyRow,
  type AnnetCategoryReview,
  type AnnetCategoryReviewDraft,
} from "../lib/annet-category-suggestions";
import { storeModeSurfaceCardClass } from "../lib/store-mode-theme";

interface StoreModeAnnetCategoriesProps {
  applyPending: boolean;
  applyResults: AnnetCategoryApplyResultRow[] | null;
  itemCount: number;
  onApply: (rows: AnnetCategoryApplyRow[]) => void;
  onClose: () => void;
  onSuggest: () => void;
  review: AnnetCategoryReview | null;
  reviewToken: number;
  suggestError: string | null;
  suggestPending: boolean;
}

export function StoreModeAnnetCategories({
  applyPending,
  applyResults,
  itemCount,
  onApply,
  onClose,
  onSuggest,
  review,
  reviewToken,
  suggestError,
  suggestPending,
}: StoreModeAnnetCategoriesProps) {
  const [rows, setRows] = useState<AnnetCategoryReviewDraft[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [confirmRetry, setConfirmRetry] = useState(false);
  const annetCategoryId =
    review?.categories.find((category) => category.key === "other")?.id ?? "";
  const readyRows = rowsReadyToApply(rows, annetCategoryId);
  const summary = review
    ? annetCategoryBatchSummary({
        omittedGeneratedCount: review.omittedGeneratedCount,
        remainderCount: review.remainderCount,
        shownCount: review.items.length,
      })
    : [];

  useEffect(() => {
    if (!review) {
      return;
    }

    setRows(
      review.items.map((item) => ({
        ...item,
        dropped: false,
        suggestedCategoryId: item.categoryId,
      })),
    );
    setRowErrors({});
    setConfirmRetry(false);
  }, [review, reviewToken]);

  useEffect(() => {
    if (!review) {
      return;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !applyPending && !suggestPending) {
        onClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [applyPending, onClose, review, suggestPending]);

  useEffect(() => {
    if (!applyResults) {
      return;
    }

    const succeeded = new Set(
      applyResults.filter((result) => result.ok).map((result) => result.sourceKey),
    );
    const errors = Object.fromEntries(
      applyResults
        .filter((result) => !result.ok && result.error)
        .map((result) => [result.sourceKey, result.error as string]),
    );

    setRows((current) => current.filter((row) => !succeeded.has(row.sourceKey)));
    setRowErrors(errors);
  }, [applyResults]);

  function requestSuggest() {
    if (rows.length > 0 && annetReviewHasLocalEdits(rows)) {
      setConfirmRetry(true);
      return;
    }

    onSuggest();
  }

  return (
    <>
      {itemCount > 0 ? (
        <section className={`${storeModeSurfaceCardClass} p-5`}>
          <h2 className="text-lg font-semibold tracking-tight text-store-ink">
            Foreslå kategorier
          </h2>
          <p className="mt-2 text-sm leading-6 text-store-muted">
            {itemCount === 1
              ? "1 vare ligger i Annet."
              : `${itemCount} varer ligger i Annet.`}{" "}
            Vi kan foreslå kategori, og du ser over dem før noe flyttes.
          </p>
          {suggestError && !review ? (
            <p className="mt-3 text-sm text-red-700" role="alert">
              {suggestError}
            </p>
          ) : null}
          <button
            className="mt-4 rounded-2xl bg-store-accent px-4 py-3 text-sm font-medium text-white transition hover:bg-store-accent-deep disabled:cursor-not-allowed disabled:opacity-60"
            disabled={suggestPending}
            onClick={onSuggest}
            type="button"
          >
            {suggestPending ? "Foreslår kategorier…" : "Foreslå kategorier for Annet"}
          </button>
        </section>
      ) : null}
      {review ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-band/40 p-0 sm:items-center sm:p-4"
          role="presentation"
        >
          <div
            aria-labelledby="annet-category-review-title"
            aria-modal="true"
            className="flex max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] bg-store-surface shadow-xl ring-1 ring-store-line sm:max-h-[85dvh] sm:rounded-[28px]"
            role="dialog"
          >
            <div className="overflow-y-auto px-5 py-5">
              <h2
                className="text-lg font-semibold tracking-tight text-store-ink"
                id="annet-category-review-title"
              >
                Forslag for Annet
              </h2>
              <p className="mt-2 text-sm leading-6 text-store-muted">
                Endre kategori, la en vare stå, eller avvis hele forslaget.
                Ingenting flyttes før du godkjenner. Varer som fortsatt er
                Annet blir ikke flyttet.
              </p>
              {summary.map((line) => (
                <p className="mt-2 text-sm leading-6 text-store-muted" key={line}>
                  {line}
                </p>
              ))}
              {suggestError ? (
                <p className="mt-3 text-sm text-red-700" role="alert">
                  {suggestError}
                </p>
              ) : null}
              <div className="mt-5 grid gap-3">
                {rows.map((row) => (
                  <div
                    className={`rounded-2xl border border-store-line bg-store-bg p-4 ${
                      row.dropped ? "opacity-60" : ""
                    }`}
                    key={row.sourceKey}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-base font-medium text-store-ink">
                        {row.name}
                        {row.quantity ? (
                          <span className="ml-2 font-normal text-store-muted">
                            {row.quantity}
                          </span>
                        ) : null}
                      </p>
                      <button
                        className="shrink-0 text-sm font-medium text-store-muted underline-offset-4 hover:underline"
                        onClick={() =>
                          setRows((current) =>
                            current.map((item) =>
                              item.sourceKey === row.sourceKey
                                ? { ...item, dropped: !item.dropped }
                                : item,
                            ),
                          )
                        }
                        type="button"
                      >
                        {row.dropped ? "Ta med" : "La stå"}
                      </button>
                    </div>
                    <label className="mt-3 block text-sm font-medium text-store-muted">
                      Kategori
                      <select
                        className="mt-2 w-full rounded-2xl border border-store-line bg-store-surface px-4 py-3 text-base text-store-ink outline-none transition focus:border-store-accent focus:ring-4 focus:ring-store-accent/30"
                        disabled={row.dropped || applyPending}
                        onChange={(event) =>
                          setRows((current) =>
                            current.map((item) =>
                              item.sourceKey === row.sourceKey
                                ? { ...item, categoryId: event.target.value }
                                : item,
                            ),
                          )
                        }
                        value={row.categoryId}
                      >
                        {review.categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.displayName}
                          </option>
                        ))}
                      </select>
                    </label>
                    {rowErrors[row.sourceKey] ? (
                      <p className="mt-2 text-sm text-red-700" role="alert">
                        {rowErrors[row.sourceKey]}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-store-line px-5 py-4">
              {confirmRetry ? (
                <p className="w-full text-sm leading-6 text-store-muted">
                  Forslagene blir byttet ut, og endringene dine forsvinner.
                </p>
              ) : null}
              <button
                className="rounded-2xl bg-store-accent px-4 py-3 text-sm font-medium text-white transition hover:bg-store-accent-deep disabled:cursor-not-allowed disabled:opacity-60"
                disabled={applyPending || suggestPending || readyRows.length === 0}
                onClick={() => onApply(readyRows)}
                type="button"
              >
                {applyPending ? "Flytter varer…" : "Godkjenn"}
              </button>
              <button
                className="rounded-2xl border border-store-line px-4 py-3 text-sm font-medium text-store-ink transition hover:bg-store-bg disabled:cursor-not-allowed disabled:opacity-60"
                disabled={applyPending || suggestPending}
                onClick={() => {
                  if (confirmRetry) {
                    setConfirmRetry(false);
                    onSuggest();
                    return;
                  }

                  requestSuggest();
                }}
                type="button"
              >
                {suggestPending ? "Foreslår kategorier…" : confirmRetry ? "Bytt ut forslagene" : "Prøv igjen"}
              </button>
              <button
                className="rounded-2xl px-4 py-3 text-sm font-medium text-store-muted transition hover:bg-store-bg disabled:cursor-not-allowed disabled:opacity-60"
                disabled={applyPending || suggestPending}
                onClick={() => {
                  if (confirmRetry) {
                    setConfirmRetry(false);
                    return;
                  }

                  onClose();
                }}
                type="button"
              >
                {confirmRetry ? "Behold endringene" : "Avbryt"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
