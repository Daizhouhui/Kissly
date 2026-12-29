/**
 * Recommended channels for the "add subscription" page: language profiles,
 * category blueprints and per-learning-language query derivation.
 *
 * Matching material lives in `recommendations.data.ts` (pure keyword data);
 * this module only wires profiles and blueprints into derived categories.
 */

import {
  CATEGORY_BLUEPRINTS,
  LANGUAGE_PROFILES,
  type Category,
  type CategoryBlueprint,
  type LanguageProfile,
} from './recommendations.data';

export type { Category, CategoryBlueprint, LanguageProfile };
export { CATEGORY_BLUEPRINTS, LANGUAGE_PROFILES };

export function profileFor(learningLang: string): LanguageProfile {
  return LANGUAGE_PROFILES[learningLang] ?? LANGUAGE_PROFILES.en;
}

export function buildCategories(learningLang: string): Category[] {
  const profile = profileFor(learningLang);
  return CATEGORY_BLUEPRINTS.map((item) => {
    const languageLearning = item.id === 'all' || item.id === 'education';
    const queries =
      item.id === 'vlog'
        ? profile.vlogQueries
        : item.queries.map((query) => query.replace(/\{lang\}/g, profile.name));
    return {
      ...item,
      queries,
      // All / education must match both the target language and learning
      // terms; other categories rely on query + locale context only.
      keywords: languageLearning ? item.keywords : undefined,
      keywordGroups: languageLearning ? [profile.languageTokens, profile.learningTerms] : undefined,
      excludeNonLatinTitle: profile.latinTitle,
      allowKeywordFallback: languageLearning && profile.code !== 'en',
    };
  });
}
