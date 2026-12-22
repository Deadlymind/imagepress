"use client";
import { type FormEvent, type KeyboardEvent, useRef, useState } from "react";
import { plural, t } from "@/i18n";
import { save, toast } from "@/kit";
import { recipes as shelf } from "@/lib/dock/stores";
import { recipeText } from "@/lib/dock/words";
import { applyRecipe, BUILT_IN, cleanRecipeName, mergeRecipes, MOST_RECIPES, readRecipes, recipeOf, restoreRecipe, sameSettings, writeRecipes } from "@/lib/image/recipes";
import { useStored } from "@/lib/stored";
import { useLocale } from "@/use-locale";
import { Group } from "./fields";
import type { Dock } from "./use-dock";

const newId = () => crypto.randomUUID();

/** Settings under a name: a few to start from, and your own. */
export function Recipes({ dock }: { dock: Dock }) {
  const { settings, replace } = dock;
  const lang = useLocale();
  const own = useStored(shelf);
  const field = useRef<HTMLInputElement>(null);
  const group = useRef<HTMLElement>(null);
  /** The form for a name: for a new recipe, or for the one with this id. */
  const [naming, setNaming] = useState<{ id: string | null; name: string } | null>(null);
  const active = settings.recipe;
  const mine = own.find((recipe) => recipe.id === active);
  const known = mine !== undefined || BUILT_IN.some((recipe) => recipe.id === active);

  /** What had the focus is about to go, so the first of the links that take its place gets it. */
  const passFocus = () => {
    requestAnimationFrame(() => group.current?.querySelector<HTMLElement>(".group-links button")?.focus());
  };
  const closeForm = () => {
    setNaming(null);
    passFocus();
  };
  const byKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    // On a phone the settings would close as well.
    event.preventDefault();
    closeForm();
  };
  const keep = (event: FormEvent) => {
    event.preventDefault();
    const name = cleanRecipeName(naming?.name ?? "");
    if (!naming || !name) return;
    if (naming.id) shelf.set(own.map((recipe) => (recipe.id === naming.id ? { ...recipe, name } : recipe)));
    else {
      const recipe = recipeOf(newId(), name, settings);
      shelf.set([...own, recipe]);
      replace((now) => ({ ...now, recipe: recipe.id }));
    }
    closeForm();
  };
  const remove = () => {
    if (!mine) return;
    const at = own.indexOf(mine);
    shelf.set(own.filter((recipe) => recipe !== mine));
    replace((now) => ({ ...now, recipe: null }));
    passFocus();
    toast.info("Recipe deleted", {
      id: "recipe",
      action: {
        label: "Undo",
        onClick: () => {
          const kept = shelf.get();
          const restored = restoreRecipe(kept, mine, at);
          if (restored === kept) {
            toast.error(t("There is room for {count} recipes. Delete one first.", { count: MOST_RECIPES }));
            return;
          }
          shelf.set(restored);
          // Settings that were changed since then are no longer those of the recipe.
          replace((now) => (sameSettings(now, mine.settings) ? { ...now, recipe: mine.id } : now));
        },
      },
    });
  };
  const bringIn = async (file: File) => {
    try {
      const found = readRecipes(JSON.parse(await file.text()));
      if (!found.length) throw new Error("No recipes");
      const { recipes, added, left } = mergeRecipes(shelf.get(), found, newId);
      shelf.set(recipes);
      const full = left ? t("There is room for {count} recipes. Delete one first.", { count: MOST_RECIPES }) : undefined;
      if (added) toast.success(plural(added, "{count} recipe added", "{count} recipes added"), { description: full });
      else if (full) toast.error(full);
      else toast.info("You have these recipes already.");
    } catch {
      toast.error("This file holds no recipes.", { description: "Choose a file that was exported here." });
    }
  };

  return (
    <Group ref={group} title={t("Recipes")}>
      <div className="chips" role="group" aria-label={t("Recipes")}>
        {BUILT_IN.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={active === id} onClick={() => replace((now) => applyRecipe(now, id, own))}>
            {name}
          </button>
        ))}
        {own.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={active === id} data-user-content="" onClick={() => replace((now) => applyRecipe(now, id, own))}>
            {name}
          </button>
        ))}
      </div>
      {known ? <p className="hint nums">{recipeText(settings, lang)}</p> : null}
      {naming ? (
        <form className="naming" onSubmit={keep} onKeyDown={byKey}>
          <label className="field-label" htmlFor="recipe-name">
            Name of the recipe
          </label>
          <input id="recipe-name" type="text" autoFocus autoComplete="off" maxLength={40} value={naming.name} onChange={(event) => setNaming({ ...naming, name: event.target.value })} />
          <div className="group-doors">
            <button type="submit" className="btn" disabled={!cleanRecipeName(naming.name)}>
              Save
            </button>
            <button type="button" className="text-btn" onClick={closeForm}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="group-links">
          {mine ? (
            <>
              <button type="button" className="text-btn" onClick={() => setNaming({ id: mine.id, name: mine.name })}>
                Rename
              </button>
              <button type="button" className="text-btn" onClick={remove}>
                Delete
              </button>
            </>
          ) : known ? null : (
            <button type="button" className="text-btn" disabled={own.length >= MOST_RECIPES} title={own.length >= MOST_RECIPES ? t("There is room for {count} recipes. Delete one first.", { count: MOST_RECIPES }) : undefined} onClick={() => setNaming({ id: null, name: "" })}>
              Save as a recipe
            </button>
          )}
          <button type="button" className="text-btn" onClick={() => field.current?.click()}>
            Import
          </button>
          {own.length ? (
            <button type="button" className="text-btn" onClick={() => save(new Blob([writeRecipes(own)], { type: "application/json" }), "imagepress-recipes.json", { next: [] })}>
              Export
            </button>
          ) : null}
          <input
            ref={field}
            type="file"
            hidden
            accept=".json,application/json"
            aria-label={t("Import recipes")}
            onChange={(event) => {
              const [file] = event.currentTarget.files ?? [];
              event.currentTarget.value = "";
              if (file) void bringIn(file);
            }}
          />
        </div>
      )}
    </Group>
  );
}
