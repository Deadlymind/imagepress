/** What the visitor collects over time: own recipes, and the weight taken off so far. */
import { RECIPES_KEY, readRecipes, type Recipe } from "../image/recipes";
import { EMPTY_TALLY, readTally, TALLY_KEY } from "../image/tally";
import { stored } from "../stored";

const none: readonly Recipe[] = [];
export const recipes = stored<readonly Recipe[]>(RECIPES_KEY, readRecipes, none);
export const tally = stored(TALLY_KEY, readTally, EMPTY_TALLY);
