"use client";
import { t } from "@/i18n";
import type { Fact } from "@/lib/image/facts";

/** What a file says besides the picture, and what is left of it after pressing. */
export function Notes({ before, after, busy }: { before: readonly Fact[]; after: readonly Fact[]; busy?: boolean }) {
  const left = new Map(after.map((fact) => [fact.id, fact.value]));
  return (
    <table className="manifest" aria-busy={busy}>
      <thead>
        <tr>
          <th scope="col">
            <span className="plain">{t("Note")}</span>
          </th>
          <th scope="col">In the original</th>
          <th scope="col">After pressing</th>
        </tr>
      </thead>
      <tbody>
        {before.map(({ id, label, value }) => (
          <tr key={id}>
            <th scope="row">{label}</th>
            <td data-user-content="">{value}</td>
            <td data-gone={!left.has(id) || undefined}>{left.get(id) ?? t("Gone")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
