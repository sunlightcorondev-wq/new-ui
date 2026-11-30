import { StandardItemCategory } from '../types';
import { getItemCategory, getFoodSubCategory } from '../src/utils/itemCategory';

export interface CategorizedItemResult {
  name: string;
  category: StandardItemCategory;
  subCategory?: string;
}

/**
 * Calls backend Gemini AI endpoint to automatically categorize items when creating requests
 */
export async function categorizeItemsWithGemini(
  items: Array<{ name: string; unit?: string }>
): Promise<CategorizedItemResult[]> {
  if (!items || items.length === 0) return [];

  try {
    const response = await fetch('/api/categorize-item', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ items })
    });

    if (!response.ok) {
      throw new Error(`Server status ${response.status}`);
    }

    const data = await response.json();
    const results: Array<{ name: string; category: string; subCategory?: string }> = data.results || [];

    if (results.length > 0) {
      return items.map(item => {
        const match = results.find(r => r.name.trim().toLowerCase() === item.name.trim().toLowerCase());
        if (match && match.category) {
          const cat = match.category as StandardItemCategory;
          const subCat = match.subCategory && match.subCategory !== 'N/A' ? match.subCategory : undefined;
          return {
            name: item.name,
            category: cat,
            subCategory: subCat || (cat === 'Food' ? getFoodSubCategory({ name: item.name }) : undefined)
          };
        }
        return {
          name: item.name,
          category: getItemCategory({ name: item.name }),
          subCategory: getFoodSubCategory({ name: item.name })
        };
      });
    }
  } catch (err) {
    console.warn("Gemini categorization call failed, using local dictionary fallback:", err);
  }

  // Local fallback if offline or server API key unconfigured
  return items.map(item => ({
    name: item.name,
    category: getItemCategory({ name: item.name }),
    subCategory: getFoodSubCategory({ name: item.name })
  }));
}
