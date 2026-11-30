import { RequisitionItem, InventoryItem, StandardItemCategory } from '../../types';

export const STANDARD_ITEM_CATEGORIES: StandardItemCategory[] = [
  'Food',
  'Beverages',
  'Non-Food',
  'Office Supplies'
];

export type FoodSubCategory = 'Meats' | 'Produce' | 'Packed and Canned Foods' | 'Other Food';

export const CATEGORY_ORDER: Record<string, number> = {
  'FOOD': 1,
  'BEVERAGES': 2,
  'BEVERAGE': 2,
  'NON-FOOD': 3,
  'NON FOOD': 3,
  'NONFOOD': 3,
  'OFFICE SUPPLIES': 4,
  'OFFICE SUPPLY': 4,
  'OFFICE': 4,
  'OTHER': 5
};

/**
 * Normalizes item names for clean grouping, comparison and deduplication:
 * - Trims whitespace and non-breaking spaces
 * - Replaces multiple spaces with a single space
 * - Converts to uppercase
 */
export function normalizeItemName(name: string | undefined | null): string {
  if (!name) return '';
  return name
    .replace(/[\u00A0\u1680\u180e\u2000-\u200b\u202f\u205f\u3000\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/**
 * Normalizes measurement units for deduplication
 */
export function normalizeUnit(unit: string | undefined | null): string {
  if (!unit) return 'UNITS';
  const raw = unit.trim().toUpperCase().replace(/\./g, '');
  
  if (['KG', 'KGS', 'KILO', 'KILOS', 'KILOGRAM', 'KILOGRAMS'].includes(raw)) return 'KG';
  if (['G', 'GM', 'GMS', 'GRAM', 'GRAMS'].includes(raw)) return 'G';
  if (['PC', 'PCS', 'PIECE', 'PIECES'].includes(raw)) return 'PCS';
  if (['PK', 'PKS', 'PKT', 'PACK', 'PACKS', 'PACKAGE', 'PACKAGES'].includes(raw)) return 'PACK';
  if (['BX', 'BOX', 'BOXES'].includes(raw)) return 'BOX';
  if (['BTL', 'BTLS', 'BOTTLE', 'BOTTLES'].includes(raw)) return 'BOTTLES';
  if (['CAN', 'CANS', 'TIN', 'TINS'].includes(raw)) return 'CANS';
  if (['BAG', 'BAGS', 'SACK', 'SACKS'].includes(raw)) return 'BAGS';
  if (['ROLL', 'ROLLS', 'RL'].includes(raw)) return 'ROLLS';
  if (['SET', 'SETS'].includes(raw)) return 'SETS';
  if (['L', 'LTR', 'LTRS', 'LITER', 'LITERS', 'LITRE'].includes(raw)) return 'LITERS';
  if (['ML', 'MLS', 'MILLILITER', 'MILLILITERS'].includes(raw)) return 'ML';
  if (['TUBE', 'TUBES'].includes(raw)) return 'TUBES';
  if (['JAR', 'JARS'].includes(raw)) return 'JARS';
  if (['BAR', 'BARS'].includes(raw)) return 'BARS';
  if (['PAIR', 'PAIRS', 'PR'].includes(raw)) return 'PAIRS';
  if (['SHEET', 'SHEETS', 'SHT'].includes(raw)) return 'SHEETS';
  if (['PAD', 'PADS'].includes(raw)) return 'PADS';
  if (['REAM', 'REAMS', 'RM'].includes(raw)) return 'REAMS';
  if (['GALLON', 'GALLONS', 'GAL', 'GL'].includes(raw)) return 'GALLONS';
  if (['CASE', 'CASES', 'CS'].includes(raw)) return 'CASE';
  if (['BUNDLE', 'BUNDLES', 'BDL'].includes(raw)) return 'BUNDLE';
  if (['TRAY', 'TRAYS'].includes(raw)) return 'TRAY';

  return raw || 'UNITS';
}

/**
 * Flexible warehouse item matching helper to find inventory items.
 * Handles non-breaking spaces, multi-spaces, case differences, stripped punctuation, and partial matches.
 */
export function findWarehouseMatch<T extends { id?: string; name: string; sku?: string }>(
  target: string | { name: string; id?: string; sku?: string },
  inventory: T[]
): T | undefined {
  if (!inventory || inventory.length === 0) return undefined;

  const targetObj = typeof target === 'string' ? { name: target } : target;
  const targetId = targetObj.id?.trim();
  const targetSku = targetObj.sku?.trim().toUpperCase();
  const rawTargetName = targetObj.name || '';
  const cleanTargetName = normalizeItemName(rawTargetName);

  if (!cleanTargetName && !targetId && !targetSku) return undefined;

  // 1. Direct ID match
  if (targetId) {
    const idMatch = inventory.find(i => i.id === targetId);
    if (idMatch) return idMatch;
  }

  // 2. Direct SKU match
  if (targetSku) {
    const skuMatch = inventory.find(i => i.sku && i.sku.trim().toUpperCase() === targetSku);
    if (skuMatch) return skuMatch;
  }

  // 3. Exact normalized name match (handles spaces & non-breaking spaces)
  const normMatch = inventory.find(i => normalizeItemName(i.name) === cleanTargetName);
  if (normMatch) return normMatch;

  // 4. Stripped non-alphanumeric character match (ignores spaces, brackets, hyphens, parentheses)
  const stripChars = (s: string) => s.replace(/[^A-Z0-9]/g, '');
  const strippedTarget = stripChars(cleanTargetName);

  if (strippedTarget.length > 3) {
    const strippedMatch = inventory.find(i => stripChars(normalizeItemName(i.name)) === strippedTarget);
    if (strippedMatch) return strippedMatch;
  }

  // 5. Substring containment match for long item names (e.g. if one contains the other)
  if (cleanTargetName.length >= 5) {
    const substringMatch = inventory.find(i => {
      const invNorm = normalizeItemName(i.name);
      return invNorm.length >= 5 && (invNorm.includes(cleanTargetName) || cleanTargetName.includes(invNorm));
    });
    if (substringMatch) return substringMatch;
  }

  // 6. Token overlap / similarity match (handles word reordering or slight description differences)
  const targetWords = cleanTargetName.split(/\s+/).filter(w => w.length > 1);
  if (targetWords.length > 0) {
    let bestMatch: T | undefined = undefined;
    let maxOverlap = 0;
    for (const i of inventory) {
      const invNorm = normalizeItemName(i.name);
      const invWords = invNorm.split(/\s+/).filter(w => w.length > 1);
      if (invWords.length === 0) continue;
      const common = targetWords.filter(w => invWords.includes(w));
      const overlapRatio = common.length / Math.max(targetWords.length, invWords.length);
      if (overlapRatio > maxOverlap && overlapRatio >= 0.5) {
        maxOverlap = overlapRatio;
        bestMatch = i;
      }
    }
    if (bestMatch) return bestMatch;
  }

  return undefined;
}

const LS_CLEARED_MASTER_ITEMS = 'sunlight_cleared_master_items';
const LS_MASTERLIST_CLEARED_TIMESTAMP = 'sunlight_masterlist_cleared_timestamp';

export function getMasterlistClearedTimestamp(): number {
  try {
    const raw = localStorage.getItem(LS_MASTERLIST_CLEARED_TIMESTAMP);
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

export function setMasterlistClearedTimestamp(ts: number): void {
  try {
    localStorage.setItem(LS_MASTERLIST_CLEARED_TIMESTAMP, String(ts));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('sunlight_masterlist_updated'));
    }
  } catch (e) {
    console.warn("Failed to save masterlist cleared timestamp:", e);
  }
}

export function resetMasterlistClearedTimestamp(): void {
  try {
    localStorage.removeItem(LS_MASTERLIST_CLEARED_TIMESTAMP);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('sunlight_masterlist_updated'));
    }
  } catch (e) {}
}

export function getClearedMasterItemNames(): Set<string> {
  try {
    const raw = localStorage.getItem(LS_CLEARED_MASTER_ITEMS);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(s => normalizeItemName(s)) : []);
  } catch {
    return new Set();
  }
}

export function saveClearedMasterItemNames(names: Set<string> | string[]): void {
  try {
    const arr = Array.from(names).map(s => normalizeItemName(s));
    localStorage.setItem(LS_CLEARED_MASTER_ITEMS, JSON.stringify(arr));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('sunlight_masterlist_updated'));
    }
  } catch (e) {
    console.warn("Failed to save cleared master items:", e);
  }
}

export function resetClearedMasterList(): void {
  localStorage.removeItem(LS_CLEARED_MASTER_ITEMS);
  resetMasterlistClearedTimestamp();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('sunlight_masterlist_updated'));
  }
}

// ==========================================
// COMPREHENSIVE CATEGORIZATION DICTIONARIES
// ==========================================

// FOOD SUB-CATEGORY: 1. MEATS (Pork, Beef, Chicken, Poultry, Seafood, Fish, Lamb, Processed Meats in English & Tagalog)
const MEATS_FOOD_KEYWORDS = [
  'beef', 'ground beef', 'minced beef', 'beef shank', 'bulalo', 'tenderloin', 
  'ribeye', 'sirloin', 'brisket', 'short ribs', 'oxtail', 'steak', 'steaks', 
  'wagyu', 'angus', 'pork', 'pork belly', 'liempo', 'pork chop', 'pork loin', 
  'ground pork', 'pork ribs', 'kasim', 'pigu', 'pata', 'maskara', 'tenga', 'bacon', 
  'ham', 'sausage', 'sausages', 'frankfurter', 'hotdog', 'hotdogs', 'longganisa', 
  'tocino', 'pepperoni', 'salami', 'prosciutto', 'chorizo', 'chicken', 'chicken breast', 
  'chicken leg', 'chicken thigh', 'chicken wings', 'drumstick', 'whole chicken', 
  'ground chicken', 'turkey', 'duck', 'quail', 'lamb', 'lamb chop', 'mutton', 'meat', 'meats',
  'fish', 'salmon', 'tuna', 'tilapia', 'bangus', 'milkfish', 'lapu-lapu', 'lapulapu', 'grouper', 
  'sea bass', 'snapper', 'maya-maya', 'mayamaya', 'mahi-mahi', 'tanigue', 'mackerel', 'sardine', 
  'sardines', 'anchovy', 'dilis', 'cod', 'squid', 'pusit', 'octopus', 'calamari', 
  'shrimp', 'shrimps', 'prawn', 'prawns', 'hipon', 'sugpo', 'crab', 'crabs', 
  'alimango', 'alimasag', 'lobster', 'mussel', 'mussels', 'tahong', 'clam', 
  'clams', 'halaan', 'oyster', 'oysters', 'talaba', 'scallop', 'scallops', 'seafood',
  'patty', 'patties', 'nugget', 'nuggets', 'siomai', 'baboy', 'baka', 'manok', 'papak', 
  'itik', 'pugo', 'galunggong', 'gg', 'hasa-hasa', 'hasahasa', 'sapsap', 'bisugo', 
  'tambakol', 'tulingan', 'espada', 'matangbaka', 'biya', 'dalagang bukid', 'suahe', 'chicharon', 'sitsaron'
];

// FOOD SUB-CATEGORY: 2. PRODUCE (Fresh Vegetables, Fruits including Watermelon/Yellow Watermelon, Greens & Herbs in English & Tagalog/Filipino)
const PRODUCE_FOOD_KEYWORDS = [
  'watermelon', 'yellow watermelon', 'red watermelon', 'pakwan', 'melon', 'cantaloupe', 'honeydew',
  'upo', 'talong', 'patola', 'kalabasa', 'kamatis', 'sibuyas', 'bawang', 'luya', 
  'labanos', 'singkamas', 'sitaw', 'bataw', 'pechay', 'mustasa', 'kangkong', 
  'saluyot', 'malunggay', 'repolyo', 'pipino', 'sayote', 'chayote', 'ampalaya', 
  'baguio beans', 'bitter melon', 'okra', 'bamboo shoot', 'labong', 'gabi', 
  'kamote', 'ube', 'kasava', 'kamoteng kahoy', 'langka', 'puso ng saging', 
  'saba', 'manga', 'mangga', 'lasona', 'tanglad', 'pandan', 
  'linga', 'niyog', 'buko', 'patani', 'munggo', 'monggo', 'togue', 'kintsay', 
  'wansoy', 'siling labuyo', 'siling haba', 'siling sigang', 'alugbati', 'pako', 
  'sigarilyas', 'kulitis', 'saging', 'calamansi', 'calamandarin', 'dalandan', 
  'suha', 'pomelo', 'rambutan', 'lanzones', 'lanson', 'litchi', 'lychee', 'marang', 
  'durian', 'guyabano', 'santol', 'chico', 'siniguelas', 'atis', 'sampalok', 
  'tamarind', 'kamias', 'batuan', 'dayap', 'brocolli', 'broccoli', 'brocoli', 
  'cauliflower', 'cabbage', 'lettuce', 'romaine', 'iceberg lettuce', 'spinach', 'bok choy', 'celery', 
  'asparagus', 'kale', 'zucchini', 'cucumber', 'eggplant', 'squash', 'pumpkin', 
  'carrot', 'carrots', 'radish', 'turnip', 'beet', 'beetroot', 'onion', 'onions', 
  'garlic', 'shallots', 'shallot', 'leek', 'leeks', 'scallion', 'scallions', 
  'spring onion', 'chives', 'ginger', 'turmeric', 'galangal', 'lemongrass', 
  'tomato', 'tomatoes', 'potato', 'potatoes', 'patatas', 'sweet potato', 'corn', 
  'mushroom', 'mushrooms', 'shiitake', 'bell pepper', 'capsicum', 'chili', 'sili', 
  'jalapeno', 'jalapeño', 'avocado', 'green beans', 'string beans', 'peas', 
  'green peas', 'chickpeas', 'garbanzos', 'lentils', 'bean sprouts', 'bean', 'beans',
  'apple', 'apples', 'orange', 'oranges', 'banana', 'bananas', 'mango', 'mangoes', 
  'pineapple', 'pineapples', 'grape', 
  'grapes', 'strawberry', 'strawberries', 'blueberry', 'blueberries', 'raspberry', 
  'blackberry', 'berry', 'berries', 'kiwi', 'papaya', 'lemon', 'lemons', 'lime', 
  'limes', 'grapefruit', 'coconut', 'dragonfruit', 'guava', 'passion fruit', 
  'peach', 'plum', 'pear', 'pears', 'cherry', 'cherries', 'raisin', 'raisins', 'prunes',
  'basil', 'cilantro', 'parsley', 'rosemary', 'thyme', 'mint', 'oregano', 'watercress', 'water spinach'
];

// FOOD SUB-CATEGORY: 3. PACKED AND CANNED FOODS (Canned Goods, Condiments, Sauces, Oils, Grains, Pasta, Groceries in English & Tagalog)
const PACKED_AND_CANNED_FOOD_KEYWORDS = [
  'patis', 'toyo', 'suka', 'bagoong', 'bagoong alamang', 'bagoong isda', 'atsara', 
  'atchara', 'knorr', 'maggi', 'ajinomoto', 'sinigang mix', 'sampalok mix', 'gata',
  'canned', 'can', 'cans', 'tin', 'tins', 'spam', 'corned beef', 'luncheon meat',
  'tomato paste', 'tomato sauce', 'evaporated milk', 'condensed milk', 'heavy cream', 
  'whipping cream', 'cooking cream', 'all-purpose cream', 'coconut milk', 
  'coconut cream', 'oyster sauce', 'soy sauce', 'vinegar', 'fish sauce', 
  'ketchup', 'mayonnaise', 'mayo', 'mustard', 'hot sauce', 'tabasco', 
  'sriracha', 'sweet chili sauce', 'cooking oil', 'vegetable oil', 'canola oil', 
  'olive oil', 'sesame oil', 'palm oil', 'coconut oil', 'lard', 'sugar', 'white sugar', 
  'brown sugar', 'washed sugar', 'muscovado', 'icing sugar', 'honey', 'maple syrup', 
  'salt', 'rock salt', 'iodized salt', 'sea salt', 'black pepper', 'white pepper', 
  'ground pepper', 'peppercorn', 'paminta', 'flour', 'all-purpose flour', 'bread flour', 
  'cake flour', 'cornstarch', 'corn starch', 'baking powder', 'baking soda', 'yeast', 
  'rice', 'jasmine rice', 'sinandomeng', 'dinorado', 'basmati', 'glutinous rice', 'malagkit', 
  'pasta', 'spaghetti', 'penne', 'macaroni', 'fettuccine', 'linguine', 'lasagna', 
  'fusilli', 'noodle', 'noodles', 'bihon', 'sotanghon', 'canton', 'miki', 'ramen', 
  'udon', 'soba', 'oats', 'oatmeal', 'cereal', 'cornflakes', 'granola', 'pancake mix', 
  'curry powder', 'curry paste', 'bouillon', 'broth', 'stock', 'msg', 
  'seasoning', 'bbq sauce', 'barbecue sauce', 'teriyaki', 'hoisin', 'peanut butter', 
  'jam', 'jelly', 'cocoa', 'cocoa powder', 'chocolate', 'vanilla', 'cinnamon', 
  'nutmeg', 'oregano', 'paprika', 'cayenne', 'cumin', 'coriander', 'herb', 'herbs', 
  'spice', 'spices', 'french fries', 'hash brown', 'lumpia', 'spring roll', 'chips', 
  'biscuit', 'biscuits', 'cookie', 'cookies', 'cracker', 'crackers', 'snack', 'snacks'
];

const FOOD_ALL_KEYWORDS = [
  ...PRODUCE_FOOD_KEYWORDS,
  ...MEATS_FOOD_KEYWORDS,
  ...PACKED_AND_CANNED_FOOD_KEYWORDS,
  'tokwa', 'tofu', 'taho', 'egg', 'eggs', 'egg white', 'egg yolk', 'quail egg', 'salted egg', 'century egg', 
  'fresh milk', 'whole milk', 'sour cream', 'yogurt', 'yoghurt', 'butter', 'unsalted butter', 
  'salted butter', 'margarine', 'cheese', 'cheddar', 'mozzarella', 'parmesan', 'cream cheese', 
  'ricotta', 'gouda', 'brie', 'feta', 'swiss cheese', 'quickmelt', 'bread', 'loaf', 
  'baguette', 'sourdough', 'pandesal', 'bun', 'buns', 'croissant', 'muffin', 'bagel', 
  'tortilla', 'wrap', 'pita', 'pastry', 'pastries', 'dough', 'crust', 'soup', 'salad'
];

const BEVERAGE_EXACT_OR_PHRASES = [
  'mineral water', 'bottled water', 'drinking water', 'distilled water', 
  'sparkling water', 'soda water', 'tonic water', 'club soda', 'ice cube', 'tube ice', 
  'coke', 'coca-cola', 'coca cola', 'sprite', 'royal', 'pepsi', '7up', 'mountain dew', 
  'ginger ale', 'root beer', 'red bull', 'sting', 'gatorade', 'pocari sweat', 
  'juice', 'orange juice', 'apple juice', 'pineapple juice', 'mango juice', 
  'calamansi juice', 'lemonade', 'iced tea', 'nestea', 'lipton', 'fruit punch', 
  'cranberry juice', 'grape juice', 'yakult', 'energy drink', 'soft drink', 'soda', 
  'coffee', 'ground coffee', 'coffee bean', 'coffee beans', 'espresso', 'brewed coffee', 
  'instant coffee', 'decaf', 'nescafe', 'cappuccino', 'latte', 'macchiato', 'tea', 
  'green tea', 'black tea', 'earl grey', 'chamomile', 'jasmine tea', 'matcha', 
  'coffee creamer', 'beer', 'san miguel', 'pilsen', 'pale pilsen', 'red horse', 
  'heineken', 'corona', 'budweiser', 'asahi', 'sapporo', 'smirnoff', 'wine', 
  'red wine', 'white wine', 'sparkling wine', 'prosecco', 'champagne', 'moet', 
  'moët', 'chandon', 'merlot', 'chardonnay', 'cabernet', 'sauvignon', 'vodka', 
  'gin', 'rum', 'bacardi', 'tanduay', 'tequila', 'jose cuervo', 'whiskey', 
  'whisky', 'johnnie walker', 'black label', 'chivas', 'jack daniel', 'jameson', 
  'brandy', 'fundador', 'emperador', 'cognac', 'hennessy', 'liqueur', 'baileys', 
  'kahlua', 'jagermeister', 'cocktail', 'margarita', 'grenadine', 'bar syrup', 
  'monin', 'torani', 'drink', 'beverage', 'beverages', 'liquor', 'water'
];

const OFFICE_SUPPLIES_EXACT_OR_PHRASES = [
  'bond paper', 'copy paper', 'a4 paper', 'a4', 'legal paper', 'short bond', 
  'coupon bond', 'paper roll', 'thermal paper', 'pos roll', 'receipt roll', 
  'carbon paper', 'notepad', 'sticky note', 'post-it', 'memo pad', 'notebook', 
  'logbook', 'column book', 'record book', 'voucher', 'petty cash', 'receipt', 
  'ballpen', 'sign pen', 'gel pen', 'roller pen', 'pencil', 'lead pencil', 
  'permanent marker', 'whiteboard marker', 'dry erase', 'highlighter', 'eraser', 
  'correction tape', 'liquid paper', 'folder', 'expanded folder', 'clear book', 
  'envelope', 'brown envelope', 'white envelope', 'mailing envelope', 'plastic envelope', 
  'expanding envelope', 'binder', 'ring binder', 'arch file', 'lever arch', 
  'paper clip', 'gem clip', 'binder clip', 'bulldog clip', 'fastener', 'paper fastener', 
  'staple wire', 'stapler', 'staple', 'staples', 'heavy duty stapler', 'staple remover', 
  'puncher', 'hole punch', 'scotch tape', 'packaging tape', 'masking tape', 
  'double-sided tape', 'duct tape', 'tape dispenser', 'scissors', 'cutter', 
  'utility knife', 'cutter blade', 'ruler', 'rubber band', 'glue stick', 'liquid glue', 
  'push pin', 'thumbtacks', 'stamp pad', 'stamp ink', 'date stamp', 'calculator', 
  'laminating pouch', 'thermal pouch', 'lanyard', 'id lace', 'id badge', 'badge holder', 
  'toner', 'toner cartridge', 'ink cartridge', 'printer ribbon', 'stationery', 'office supply'
];

const NON_FOOD_EXACT_OR_PHRASES = [
  'bed linen', 'bedsheet', 'fitted sheet', 'flat sheet', 'pillow', 'pillowcase', 
  'duvet', 'duvet cover', 'duvet filler', 'blanket', 'bed runner', 'mattress protector', 
  'towel', 'bath towel', 'hand towel', 'face towel', 'pool towel', 'beach towel', 
  'bath mat', 'bathrobe', 'slippers', 'hotel slippers',
  'dental kit', 'toothbrush', 'toothpaste', 'shaving kit', 'razor', 'shaver', 
  'comb', 'shower cap', 'vanity kit', 'cotton buds', 'soap', 'guest soap', 
  'bar soap', 'liquid soap', 'hand soap', 'shampoo', 'conditioner', 'body wash', 
  'shower gel', 'body lotion', 'sanitary bag', 'sewing kit', 'loofah', 
  'facial tissue', 'bathroom tissue', 'toilet paper', 'paper towel', 'table napkin',
  'detergent', 'laundry detergent', 'detergent powder', 'fabric conditioner', 
  'fabric softener', 'downy', 'bleach', 'zonrox', 'clorox', 'disinfectant', 
  'lysol', 'sanitizer', 'alcohol', 'isopropyl alcohol', 'ethyl alcohol', 
  'all-purpose cleaner', 'multi-purpose cleaner', 'glass cleaner', 'toilet bowl cleaner', 
  'muriatic acid', 'floor cleaner', 'floor wax', 'air freshener', 'room spray', 
  'insect spray', 'insecticide', 'baygon', 'deodorizer', 'urinal cake',
  'mop', 'mop head', 'mop handle', 'broom', 'walis', 'dustpan', 'trash can', 
  'garbage can', 'trash bag', 'garbage bag', 'black bag', 'yellow bag', 'bucket', 
  'pail', 'sponge', 'scotch brite', 'scouring pad', 'steel wool', 'microfiber cloth', 
  'wiping cloth', 'rag', 'basahan', 'scrub brush', 'toilet brush', 'squeegee', 
  'plunger', 'duster', 'rubber gloves', 'disposable gloves', 'latex gloves', 'nitrile gloves',
  'dinner plate', 'salad plate', 'bowl', 'soup bowl', 'cup', 'saucer', 'coffee cup', 
  'tea cup', 'mug', 'glassware', 'highball', 'rock glass', 'shot glass', 'wine glass', 
  'champagne flute', 'spoon', 'fork', 'dinner fork', 'dinner knife', 'table spoon', 
  'tea spoon', 'ladle', 'tongs', 'spatula', 'whisk', 'cutting board', 'chopping board', 
  'stockpot', 'frying pan', 'skillet', 'wok', 'baking pan', 'serving tray', 
  'chafing dish', 'chaffing dish', 'sternocel', 'sterno', 'chafing fuel', 
  'cling wrap', 'plastic wrap', 'aluminum foil', 'baking paper', 'parchment paper', 
  'food pan', 'gastronorm', 'takeaway box', 'paper straw', 'toothpick', 'toothpicks', 
  'skewer', 'skewers', 'candle',
  'light bulb', 'bulb', 'led bulb', 'fluorescent', 'ballast', 'battery', 'aa battery', 
  'aaa battery', 'cable', 'wire', 'extension cord', 'plug', 'switch', 'pvc pipe', 
  'pipe', 'fittings', 'valve', 'teflon tape', 'sealant', 'silicone', 'wd-40', 
  'lubricant', 'paint', 'thinner', 'paint brush', 'roller', 'sandpaper', 'cement', 
  'screw', 'nail', 'bolt', 'nut', 'padlock', 'lock', 'pool chemical', 'chlorine',
  'uniform', 'apron', 'chef jacket', 'chef coat', 'hairnet', 'hair net', 'toque', 
  'face mask', 'safety shoes', 'raincoat', 'umbrella',
  // Automotive, mechanical, workshop, maintenance & POMEC fluids
  'break fluid', 'brake fluid', 'motor oil', 'engine oil', 'transmission fluid', 'transmission oil',
  'power steering fluid', 'coolant', 'radiator coolant', 'grease', 'hydraulic oil', 'hydraulic fluid',
  'chain lube', 'carb cleaner', 'brake cleaner', 'penetrating oil', 'gear oil', 'fuel', 'diesel', 'gasoline'
];

/**
 * Word boundary helper: checks if searchWord occurs as a distinct token or compound.
 * Enforces strict boundary matching so single words like "water" do NOT match inside "watermelon".
 */
function matchesKeyword(text: string, keyword: string): boolean {
  if (!text || !keyword) return false;

  // Multi-word phrases like "mineral water", "yellow watermelon", "black pepper"
  if (keyword.includes(' ')) {
    return text.includes(keyword);
  }

  // Single word keywords MUST match as a distinct word boundary!
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(^|\\W)${escaped}($|\\W)`, 'i');
  return regex.test(text);
}

/**
 * Automatically detects and returns the proper StandardItemCategory for any item.
 * Explicit item.category set by the user or system ALWAYS has highest priority.
 */
export function getItemCategory(
  item: { name: string; category?: string },
  inventory?: InventoryItem[],
  department?: string
): StandardItemCategory {
  // 0. Explicit Category (Manual User Selection or Pre-assigned Category) ALWAYS TAKES PRECEDENCE!
  if (item.category && typeof item.category === 'string') {
    const raw = item.category.trim().toUpperCase();
    if (raw === 'NON-FOOD' || raw === 'NON FOOD' || raw.includes('NON-FOOD') || raw.includes('NON FOOD') || raw.includes('HOUSEKEEPING') || raw.includes('POMEC')) {
      return 'Non-Food';
    }
    if (raw === 'BEVERAGES' || raw === 'BEVERAGE' || raw.includes('BEVERAGE') || raw.includes('DRINK') || raw.includes('BAR')) {
      return 'Beverages';
    }
    if (raw === 'OFFICE SUPPLIES' || raw === 'OFFICE SUPPLY' || raw.includes('OFFICE') || raw.includes('STATIONERY')) {
      return 'Office Supplies';
    }
    if (raw === 'FOOD' || (raw.includes('FOOD') && !raw.includes('NON'))) {
      return 'Food';
    }
  }

  const cleanName = normalizeItemName(item.name).toLowerCase();
  if (!cleanName) return 'Non-Food';

  // 1. Direct High-Confidence Name Keyword Detection
  // Check Food FIRST so fresh fruits like WATERMELON, YELLOW WATERMELON, GINGER, DRUMSTICK are never categorized as beverages
  if (FOOD_ALL_KEYWORDS.some(k => matchesKeyword(cleanName, k))) {
    return 'Food';
  }

  if (BEVERAGE_EXACT_OR_PHRASES.some(k => matchesKeyword(cleanName, k))) {
    return 'Beverages';
  }

  if (OFFICE_SUPPLIES_EXACT_OR_PHRASES.some(k => matchesKeyword(cleanName, k))) {
    return 'Office Supplies';
  }

  if (NON_FOOD_EXACT_OR_PHRASES.some(k => matchesKeyword(cleanName, k))) {
    return 'Non-Food';
  }

  // 2. Check Matching Warehouse or Department Inventory Item
  if (inventory && inventory.length > 0) {
    const matched = inventory.find(i => normalizeItemName(i.name) === normalizeItemName(item.name));
    if (matched && matched.category) {
      const invCat = matched.category.trim().toUpperCase();
      if (invCat === 'FOOD' || (invCat.includes('FOOD') && !invCat.includes('NON'))) return 'Food';
      if (invCat.includes('BEVERAGE') || invCat.includes('DRINK') || invCat.includes('BAR')) return 'Beverages';
      if (invCat.includes('OFFICE') || invCat.includes('STATIONERY')) return 'Office Supplies';
      if (invCat.includes('NON-FOOD') || invCat.includes('HOUSEKEEPING') || invCat.includes('POMEC')) return 'Non-Food';
    }
  }

  // 3. Department Context Heuristic
  if (department) {
    const deptUpper = department.trim().toUpperCase();
    if (deptUpper.includes('KITCHEN') || deptUpper.includes('CAFETERIA') || deptUpper.includes('F&B')) {
      return 'Food';
    }
    if (deptUpper.includes('BAR')) {
      return 'Beverages';
    }
    if (deptUpper.includes('HOUSEKEEPING') || deptUpper.includes('LAUNDRY') || deptUpper.includes('POMEC') || deptUpper.includes('SECURITY')) {
      return 'Non-Food';
    }
    if (deptUpper.includes('FRONT OFFICE') || deptUpper.includes('FINANCE') || deptUpper.includes('ADMIN') || deptUpper.includes('HR') || deptUpper.includes('RESERVATION')) {
      return 'Office Supplies';
    }
  }

  // 4. Default Fallback
  return 'Food';
}

/**
 * Returns Food Sub-Category: 'Meats' | 'Produce' | 'Packed and Canned Foods' | 'Other Food'
 * strictly adhering to user specification: MEATS > PRODUCE > Packed and Canned foods
 */
export function getFoodSubCategory(
  item: { name: string; category?: string; subCategory?: string }
): FoodSubCategory {
  const normSub = (item.subCategory || '').trim().toUpperCase();
  if (normSub.includes('MEAT') || normSub.includes('POULTRY') || normSub.includes('SEAFOOD') || normSub.includes('FISH')) {
    return 'Meats';
  }
  if (normSub.includes('PRODUCE') || normSub.includes('VEG') || normSub.includes('FRUIT')) {
    return 'Produce';
  }
  if (normSub.includes('PACK') || normSub.includes('CAN') || normSub.includes('GROCERY') || normSub.includes('DRY')) {
    return 'Packed and Canned Foods';
  }

  const cleanName = normalizeItemName(item.name).toLowerCase();
  if (!cleanName) return 'Other Food';

  // Check Canned / Packed keywords FIRST if item explicitly mentions "canned", "can", "pack", "paste", "sauce", "oil"
  if (cleanName.includes('canned') || cleanName.includes('can ') || cleanName.endsWith(' can') || cleanName.includes('pack') || cleanName.includes('paste') || cleanName.includes('sauce') || cleanName.includes('oil')) {
    if (PACKED_AND_CANNED_FOOD_KEYWORDS.some(k => matchesKeyword(cleanName, k))) {
      return 'Packed and Canned Foods';
    }
  }

  // 1. MEATS & FISHES (Pork, Beef, Chicken, Poultry, Seafood, Fish, Lamb, Bacon, Sausage, Hotdogs, etc.)
  if (MEATS_FOOD_KEYWORDS.some(k => matchesKeyword(cleanName, k))) {
    return 'Meats';
  }

  // 2. VEGETABLES AND FRUITS (Fresh Vegetables & Fruits including Watermelon, Yellow Watermelon, Upo, Talong, Patola, Kalabasa, Ampalaya, Baguio Beans, Pechay, Kangkong, Sayote, etc.)
  if (PRODUCE_FOOD_KEYWORDS.some(k => matchesKeyword(cleanName, k))) {
    return 'Produce';
  }

  // 3. GROCERY ITEMS (PACKED AND CANNED FOODS) (Canned Goods, Condiments, Sauces, Oils, Sugar, Salt, Flour, Rice, Pasta, Noodles, Snacks, etc.)
  if (PACKED_AND_CANNED_FOOD_KEYWORDS.some(k => matchesKeyword(cleanName, k))) {
    return 'Packed and Canned Foods';
  }

  return 'Other Food';
}

/**
 * Returns numeric priority rank:
 * 1 = Food
 * 2 = Beverages
 * 3 = Non-Food
 * 4 = Office Supplies
 * 5 = Other
 */
export function getCategoryRank(category: string): number {
  const norm = category.trim().toUpperCase();
  return CATEGORY_ORDER[norm] || 5;
}

/**
 * Sorts requested items according to user specification:
 * 1. FOOD (sorted by MEATS > PRODUCE > Packed and Canned foods > Other Food, then A-Z)
 * 2. BEVERAGES (A to Z)
 * 3. NON-FOOD (A to Z)
 * 4. OFFICE SUPPLIES (A to Z)
 * 5. Other / Uncategorized (A to Z)
 */
export function sortItemsByCategoryAndName<T extends { name: string; category?: string; subCategory?: string }>(
  items: T[],
  inventory?: InventoryItem[],
  department?: string
): T[] {
  return [...items].sort((a, b) => {
    const catA = getItemCategory(a, inventory, department);
    const catB = getItemCategory(b, inventory, department);

    const rankA = getCategoryRank(catA);
    const rankB = getCategoryRank(catB);

    if (rankA !== rankB) {
      return rankA - rankB;
    }

    // IF both items belong to FOOD, sort strictly by FOOD sub-category rank:
    // 1. MEATS
    // 2. PRODUCE
    // 3. PACKED AND CANNED FOODS
    // 4. OTHER FOOD
    if (catA === 'Food' && catB === 'Food') {
      const subCatA = getFoodSubCategory(a);
      const subCatB = getFoodSubCategory(b);

      const subRankMap: Record<FoodSubCategory, number> = {
        'Meats': 1,
        'Produce': 2,
        'Packed and Canned Foods': 3,
        'Other Food': 4
      };

      const subRankA = subRankMap[subCatA] || 2;
      const subRankB = subRankMap[subCatB] || 2;

      if (subRankA !== subRankB) {
        return subRankA - subRankB;
      }
    }

    // Secondary/Tertiary sort: A to Z by normalized item name
    return normalizeItemName(a.name).localeCompare(normalizeItemName(b.name), undefined, { sensitivity: 'base' });
  });
}

/**
 * Returns color-coded badge styling for each category
 */
export function getCategoryBadgeStyle(category: StandardItemCategory | string): {
  badgeClass: string;
  dotClass: string;
} {
  const norm = String(category).trim().toUpperCase();

  if (norm.includes('FOOD') && !norm.includes('NON')) {
    return {
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
      dotClass: 'bg-amber-500'
    };
  }
  if (norm.includes('BEVERAGE') || norm.includes('DRINK')) {
    return {
      badgeClass: 'bg-purple-100 text-purple-900 border-purple-300 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800',
      dotClass: 'bg-purple-500'
    };
  }
  if (norm.includes('NON-FOOD') || norm.includes('NON FOOD')) {
    return {
      badgeClass: 'bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-700',
      dotClass: 'bg-stone-500'
    };
  }
  if (norm.includes('OFFICE')) {
    return {
      badgeClass: 'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800',
      dotClass: 'bg-blue-500'
    };
  }

  return {
    badgeClass: 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700',
    dotClass: 'bg-stone-400'
  };
}
