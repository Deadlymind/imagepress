"use client";
import { ArrowDownToLine, Ban, MapPin, MapPinOff, RotateCw, X } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, memo, useCallback, useSyncExternalStore } from "react";
import { plural, rtl, t } from "@/i18n";
import { formatBytes, formatChange, formatMark, imageError, percentSaved } from "@/lib/format";
import { FORMAT_LABEL } from "@/lib/image/formats";
import { displayName } from "@/lib/image/samples";
import { savedBytes, savedFiles } from "@/lib/image/weight";
import { type Order, ORDERS } from "@/lib/dock/order";
import { marks } from "@/lib/dock/ruler";
import type { DockItem, DockStore } from "@/lib/dock/store";
import { canSave } from "@/lib/dock/totals";
import { listOf, pixels, strengthOf } from "@/lib/dock/words";
import { useLocale } from "@/use-locale";
import { imageCount } from "./use-dock";

export interface RowActions {
  onSelect: (id: string) => void;
  onDownload: (id: string) => void;
  onRemove: (id: string) => void;
}

/** A name keeps its direction inside a sentence of another direction. */
const inSentence = (name: string) => (rtl() ? `\u2068${name}\u2069` : name);

/** Up and down move through the list, as in every list of files. */
function byArrows(event: KeyboardEvent<HTMLUListElement>): void {
  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (!step || !(event.target instanceof HTMLElement) || !event.target.matches(".row-main")) return;
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>(".row-main")];
  const next = all[all.indexOf(event.target) + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.click();
}

interface RowProps extends RowActions {
  store: DockStore;
  item: DockItem;
  chosen: boolean;
  /** The weight that is as long as the whole scale. */
  most: number;
  /** The name it will be saved under. */
  saveAs: string | null;
}

const Row = memo(function Row({ store, item: { id, own }, chosen, most, saveAs, onSelect, onDownload, onRemove }: RowProps) {
  const lang = useLocale();
  const row = useSyncExternalStore(store.subscribe, () => store.row(id));
  const source = store.source(id);
  if (!source) return null;
  const { file, format } = source;
  const name = displayName(file);
  const output = row.result?.output ?? null;
  const working = row.status === "waiting" || row.status === "working";
  const weight = output ? savedBytes(output) : 0;
  const percent = output ? percentSaved(file.size, weight) : 0;
  const heavier = output !== null && weight > file.size;
  const resized = output !== null && (output.width !== output.srcWidth || output.height !== output.srcHeight);
  const facts = output
    ? [output.format === format ? FORMAT_LABEL[format] : t("{from} to {to}", { from: FORMAT_LABEL[format], to: FORMAT_LABEL[output.format] }), resized ? t("{from} to {to}", { from: pixels(output.srcWidth, output.srcHeight), to: pixels(output.width, output.height) }) : pixels(output.width, output.height), ...(output.widths.length ? [plural(savedFiles(output).length, "{count} file", "{count} files")] : [])]
    : [FORMAT_LABEL[format], formatBytes(file.size, lang)];
  const shareText = output ? formatChange(file.size, weight, lang) : "";
  const shareSaid = percent > 0 ? t("{percent} percent smaller", { percent }) : percent < 0 ? t("{percent} percent larger", { percent: -percent }) : weight === file.size ? t("As heavy as the original") : t("About as heavy as the original");
  const thumb = store.url(id, output?.thumb ?? row.thumb);
  const again = row.stale ? t("Compress with current settings") : t("Try again");
  const place = output?.after?.place ? "there" : output?.before?.place ? "gone" : null;

  return (
    <li className="row" data-chosen={chosen || undefined} data-status={row.status}>
      <button
        type="button"
        id={`row-${id}`}
        className="row-main"
        aria-current={chosen || undefined}
        onClick={() => onSelect(id)}
        onKeyDown={(event) => {
          if (event.key !== "Delete" && event.key !== "Backspace") return;
          event.preventDefault();
          onRemove(id);
        }}
      >
        <span className="row-picture">{thumb ? <img src={thumb} alt="" /> : <i aria-hidden="true">{FORMAT_LABEL[format]}</i>}</span>
        <span className="row-words">
          <strong data-user-content="" title={name}>
            <bdi>{name}</bdi>
          </strong>
          <span className="nums">{listOf(facts, lang)}</span>
          {row.status === "waiting" ? (
            <span>Waiting…</span>
          ) : row.status === "working" ? (
            <span className="nums">{t("Compressing… {percent}%", { percent: Math.round(row.progress * 100) })}</span>
          ) : row.status === "failed" ? (
            <span className="row-bad">{imageError(row.error)}</span>
          ) : row.status === "stopped" ? (
            <span>Cancelled</span>
          ) : output ? (
            <span className="nums">{strengthOf(output, own !== undefined, lang)}</span>
          ) : null}
        </span>
      </button>
      <div className="row-weight">
        <p className="bar bar-before" style={{ "--share": file.size / most } as CSSProperties}>
          <i aria-hidden="true" />
          <span className="plain">Original</span>
          <span className="nums">{formatBytes(file.size, lang)}</span>
        </p>
        {working ? (
          <p className="bar bar-work" style={{ "--share": file.size / most, "--done": row.progress } as CSSProperties}>
            <i role="progressbar" aria-label={t("Progress for {name}", { name: inSentence(name) })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(row.progress * 100)} />
          </p>
        ) : output ? (
          <p className="bar bar-after" style={{ "--share": weight / most, "--wdth": 124 - 0.62 * Math.max(0, percent) } as CSSProperties}>
            <i aria-hidden="true" />
            <span className="plain">Pressed</span>
            <b className="nums" data-weight={weight}>
              {formatBytes(weight, lang)}
            </b>
            <span className="bar-share nums" data-heavier={heavier || undefined} aria-hidden="true" dir="ltr">
              {shareText}
            </span>
          </p>
        ) : null}
        {output && !working ? (
          <p className="row-notes">
            {place === "gone" ? (
              <span>
                <MapPinOff size={16} strokeWidth={1.9} aria-hidden="true" />
                <span>Place removed</span>
              </span>
            ) : place === "there" ? (
              <span className="row-bad">
                <MapPin size={16} strokeWidth={1.9} aria-hidden="true" />
                <span>Still says where it was taken</span>
              </span>
            ) : null}
            {output.animation === "moves" && !output.kept ? <span>Still moves</span> : null}
            {format === "svg" ? <span>A drawing became pixels</span> : null}
            {output.wanted ? <span>{t("Too small for {size} px", { size: pixels(output.wanted.width, output.wanted.height) })}</span> : null}
            {heavier ? <span className="row-bad">Heavier than the original</span> : null}
            {output.animation === "lost" ? <span className="row-bad">Only the first frame was kept</span> : null}
            {output.missed ? <span className="row-bad">{output.missed === "size" ? "Over target" : "Below the wanted score"}</span> : null}
            {row.stale ? <span className="row-bad">Old settings</span> : null}
          </p>
        ) : null}
      </div>
      <p className="row-share nums" data-heavier={heavier || undefined}>
        {output && !working ? (
          <>
            <span className="share-sign" aria-hidden="true" dir="ltr">
              {shareText}
            </span>
            <span className="plain">{shareSaid}</span>
          </>
        ) : null}
      </p>
      <div className="row-actions">
        {working ? (
          <button type="button" className="icon-btn" aria-label={t("Cancel")} title={t("Cancel")} onClick={() => store.stop(id)}>
            <Ban size={19} strokeWidth={1.9} aria-hidden="true" />
          </button>
        ) : (
          <>
            {row.status === "failed" || row.status === "stopped" || row.stale ? (
              <button type="button" className="icon-btn" aria-label={again} title={again} onClick={() => store.retry(id)}>
                <RotateCw size={19} strokeWidth={1.9} aria-hidden="true" />
              </button>
            ) : null}
            {canSave(row) && saveAs ? (
              <button type="button" className="icon-btn" aria-label={t("Download {name}", { name: inSentence(saveAs) })} title={t("Download {name}", { name: saveAs })} onClick={(event) => (event.detail > 1 ? undefined : onDownload(id))}>
                <ArrowDownToLine size={20} strokeWidth={1.9} aria-hidden="true" />
              </button>
            ) : null}
          </>
        )}
        <button type="button" className="icon-btn" aria-label={t("Remove {name}", { name: inSentence(name) })} title={t("Remove {name}", { name })} onClick={() => onRemove(id)}>
          <X size={20} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
});

interface RowsProps extends RowActions {
  store: DockStore;
  list: readonly DockItem[];
  chosen: string | null;
  names: ReadonlyMap<string, string>;
  most: number;
  onSort: (order: Order) => void;
}

/** The batch: every image with its old and its new weight on one scale. */
export function Rows({ store, list, chosen, names, most, onSort, onSelect, onDownload, onRemove }: RowsProps) {
  const lang = useLocale();
  // The focus goes on to the row that moves up, so the keyboard does not start over at the top of the page.
  const remove = useCallback(
    (id: string) => {
      const row = document.activeElement?.closest(".row");
      const heir = (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector<HTMLElement>(".row-main");
      onRemove(id);
      if (row) (heir ?? document.querySelector<HTMLElement>(".dock-tools .btn"))?.focus();
    },
    [onRemove],
  );
  return (
    <section className="rows" aria-labelledby="rows-title">
      <header className="rows-head">
        <h2 id="rows-title" className="h3 nums">
          {imageCount(list.length)}
        </h2>
        <div className="ruler nums" aria-hidden="true">
          {marks(most).map((mark) => (
            <span key={mark} style={{ "--at": mark / most } as CSSProperties}>
              {mark ? formatMark(mark, lang) : "0"}
            </span>
          ))}
        </div>
        {/* Choosing an order is something to do, not a state, so it always says the same. */}
        {list.length > 1 ? (
          <select className="sorter" aria-label={t("Sort the list")} value="" onChange={(event) => onSort(event.target.value as Order)}>
            <option value="" disabled hidden>
              Sort
            </option>
            {ORDERS.map(({ order, label }) => (
              <option key={order} value={order}>
                {label}
              </option>
            ))}
          </select>
        ) : null}
      </header>
      <ul className="rows-list" aria-label={t("Images")} onKeyDown={byArrows}>
        {list.map((item) => (
          <Row key={item.id} store={store} item={item} chosen={item.id === chosen} most={most} saveAs={names.get(item.id) ?? null} onSelect={onSelect} onDownload={onDownload} onRemove={remove} />
        ))}
      </ul>
    </section>
  );
}
