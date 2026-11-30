import { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI } from "@google/genai";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const headerKey = (req.headers['x-gemini-api-key'] as string) || '';
    const apiKey = headerKey.trim() || process.env.GEMINI_API_KEY || process.env.API_KEY || process.env.VITE_GEMINI_API_KEY;
    
    if (!apiKey) {
      console.warn("Categorize API: GEMINI_API_KEY is not configured on server.");
      return res.status(500).json({ error: "GEMINI_API_KEY is not configured." });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const { items } = req.body;
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Missing or invalid items array" });
    }

    const itemsText = items.map((i: any) => `- Name: "${i.name}", Unit: "${i.unit || ''}"`).join('\n');

    const prompt = `You are an expert hotel inventory categorization AI for Sunlight Hotel Resort in the Philippines.
Your job is to accurately categorize each item name into standard hotel requisition categories and sub-categories. Note that names may be in English, Tagalog, or local Philippine market terms (e.g. Upo, Talong, Patola, Kalabasa, Yellow Watermelon, Liempo, Bangus, etc.).

For each item, classify:
- category: MUST be exactly one of: ["Food", "Beverages", "Non-Food", "Office Supplies"].
- subCategory:
  * If category is "Food", MUST be exactly one of: ["Meats", "Produce", "Packed and Canned Foods", "Other Food"].
    - "Meats": fresh/frozen pork, beef, chicken, poultry, steak, bacon, sausage, hotdogs, fish, salmon, tuna, shrimp, squid, crab, seafood.
    - "Produce": fresh vegetables (upo, talong, patola, kalabasa, ampalaya, baguio beans, pechay, kangkong, carrots, onions, potatoes, tomatoes, sayote, etc.), fresh fruits (yellow watermelon, red watermelon, mango, banana, calamansi, etc.), fresh herbs.
    - "Packed and Canned Foods": canned goods, spam, corned beef, tomato paste, evaporated milk, sauces, condiments, cooking oils, rice, flour, pasta, noodles, snacks, spices, sugar, salt.
    - "Other Food": dairy, eggs, bakery, uncategorized food.
  * If category is NOT "Food", set subCategory to "N/A".

Items to classify:
${itemsText}

Return ONLY a valid JSON object formatted as:
{
  "results": [
    {
      "name": "EXACT ITEM NAME",
      "category": "Food | Beverages | Non-Food | Office Supplies",
      "subCategory": "Meats | Produce | Packed and Canned Foods | Other Food | N/A"
    }
  ]
}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    let rawText = response.text || "{}";
    if (rawText.includes("```json")) {
      rawText = rawText.split("```json")[1].split("```")[0];
    } else if (rawText.includes("```")) {
      rawText = rawText.split("```")[1].split("```")[0];
    }

    const parsed = JSON.parse(rawText.trim() || "{}");
    const results = parsed.results || [];
    return res.json({ results });
  } catch (err: any) {
    console.error("Categorize API error:", err);
    return res.status(500).json({ error: err.message || "Failed to categorize items" });
  }
}
