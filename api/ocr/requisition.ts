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
      console.error("Vercel error: GEMINI_API_KEY is not set in environment variables");
      return res.status(500).json({ 
        error: "GEMINI_API_KEY is not configured in your Vercel Project Environment Variables. Please set GEMINI_API_KEY in Vercel Settings > Environment Variables." 
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const { mode, imageBase64, mimeType, text } = req.body;

    const categorizationInstructions = `Accurately identify item category and subCategory for every item:
- category: MUST be one of ["Food", "Beverages", "Non-Food", "Office Supplies"].
- subCategory (especially if Food): MUST be one of ["Meats", "Produce", "Packed and Canned Foods", "Other Food"].
  * "Meats": fresh/frozen pork, beef, chicken, poultry, steak, bacon, ham, sausage, hotdogs, fish, salmon, tuna, shrimp, squid, crab, seafood, etc.
  * "Produce": fresh vegetables (ampalaya, Baguio beans, bell peppers, broccoli, cabbage, carrots, onions, potatoes, tomatoes, sayote, etc.), fresh fruits, fresh herbs.
  * "Packed and Canned Foods": canned goods, spam, corned beef, tomato paste, tomato sauce, evaporated milk, condensed milk, sauces, condiments, cooking oils, rice, flour, pasta, noodles, snacks, spices, sugar, salt.
  * "Other Food": dairy, eggs, bakery, or uncategorized food.`;

    if (mode === "image") {
      if (!imageBase64) {
        return res.status(400).json({ error: "Missing imageBase64" });
      }

      let cleanBase64 = imageBase64;
      let effectiveMime = mimeType || "image/jpeg";
      if (imageBase64.includes(";base64,")) {
        const parts = imageBase64.split(";base64,");
        effectiveMime = parts[0].replace("data:", "");
        cleanBase64 = parts[1];
      }

      const prompt = `You are an expert document reader and inventory requisition specialist for a luxury hotel resort (Sunlight Hotel).
Your task is to transcribe and extract all requisition line items and a concise request title or reason from this image of a handwritten list, physical requisition slip, order voucher, or invoice.

Carefully inspect the image:
1. Identify all requested item names, their exact quantities, and their units of measurement (UOM).
2. Handwriting handling: Decipher cursive, shorthand abbreviations (e.g., 'kilos'/'kg'/'kgs', 'pcs'/'pc', 'bxs'/'box', 'pks'/'pack', 'dz'/'doz', 'tin'/'can', 'sack'/'bag', 'btl'/'bottle', 'case'/'cs').
3. If quantity is not explicitly stated, default to 1.
4. Normalize standard hotel units into uppercase (e.g., KGS, PCS, BOX, PACK, CAN, SACK, BOTTLE, CASE, ROLL, GALLON, LITERS, UNITS).
5. ${categorizationInstructions}
6. If there are special notes or specifications (e.g. brand, size, cut, 'urgent', cafeteria vs main kitchen), include them in 'notes'.
7. Provide a concise suggestedTitle for this requisition (e.g., 'KITCHEN REPLENISHMENT', 'HOUSEKEEPING SUPPLIES', 'EVENT PROVISIONS').

Return ONLY a valid JSON object with the following structure:
{
  "suggestedTitle": "STRING",
  "items": [
    {
      "name": "STRING",
      "quantity": NUMBER,
      "unit": "STRING",
      "category": "STRING",
      "subCategory": "STRING",
      "notes": "STRING"
    }
  ]
}`;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: effectiveMime,
                data: cleanBase64,
              },
            },
            {
              text: prompt,
            },
          ],
        },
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

      const parsedData = JSON.parse(rawText.trim() || "{}");
      const items = Array.isArray(parsedData) ? parsedData : (parsedData.items || []);
      const suggestedTitle = parsedData.suggestedTitle || "";
      return res.json({ items, suggestedTitle });
    } else if (mode === "text") {
      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Missing text content" });
      }

      const prompt = `You are an expert inventory requisition specialist for a luxury hotel resort (Sunlight Hotel).
Parse the following unformatted text, chat message, or rough notes into structured requisition items and a concise request title/reason.
Text content:
"${text.trim()}"

Identify each requested item, extract quantity and unit of measurement, and normalize:
- Standard units in uppercase (e.g., KGS, PCS, BOX, PACK, CAN, SACK, BOTTLE, CASE, ROLL, GALLON, LITERS, UNITS).
- EXACT SINGLE QUANTITY: Take the exact count or amount stated directly for the item (e.g., "5 kgs onions" -> quantity: 5, unit: "KGS"; "10 pcs apples" -> quantity: 10, unit: "PCS"). NEVER double, square, or multiply the quantity.
- If quantity is omitted, assume 1.
- Clean up any conversational text or filler words.
- Item names in clean uppercase.
- ${categorizationInstructions}
- Provide a concise suggestedTitle for this requisition (e.g., 'KITCHEN REPLENISHMENT', 'CLEANING SUPPLIES', or purpose mentioned in the text).

Return ONLY a valid JSON object with the following structure:
{
  "suggestedTitle": "STRING",
  "items": [
    {
      "name": "STRING",
      "quantity": NUMBER,
      "unit": "STRING",
      "category": "STRING",
      "subCategory": "STRING",
      "notes": "STRING"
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

      const parsedData = JSON.parse(rawText.trim() || "{}");
      const items = Array.isArray(parsedData) ? parsedData : (parsedData.items || []);
      const suggestedTitle = parsedData.suggestedTitle || "";
      return res.json({ items, suggestedTitle });
    } else {
      return res.status(400).json({ error: "Invalid mode. Must be 'image' or 'text'" });
    }
  } catch (err: any) {
    console.error("OCR Requisition error details:", err);
    return res.status(500).json({ error: err.message || "Failed to process OCR/text requisition" });
  }
}
