import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { createClient } from "@supabase/supabase-js";
import { GoogleGenAI } from "@google/genai";

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

// API route for AI-powered Requisition Intake (Image OCR & Unformatted Text parsing)
app.post("/api/ocr/requisition", async (req, res) => {
  try {
    const headerKey = (req.headers['x-gemini-api-key'] as string) || '';
    const apiKey = headerKey.trim() || process.env.GEMINI_API_KEY || process.env.API_KEY || process.env.VITE_GEMINI_API_KEY;
    
    if (!apiKey) {
      console.error("Server error: GEMINI_API_KEY / API_KEY is not configured");
      return res.status(500).json({ error: "AI API key is not configured on the server environment." });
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
});

// API route for AI Item Categorization using Google Gemini API
app.post("/api/categorize-item", async (req, res) => {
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
});

// API route to delete files using Supabase Service Role Key (development only)
if (process.env.NODE_ENV !== "production") {
  app.post("/api/delete-file", async (req, res) => {
    console.log("Server: Received request to /api/delete-file");
    try {
      const { bucket, fileUrl } = req.body;
      console.log("Server: bucket:", bucket, "fileUrl:", fileUrl);
      if (!bucket || !fileUrl) {
        return res.status(400).json({ error: "Missing bucket or fileUrl" });
      }

      const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const serviceKey = process.env.SUPABASE_SECRET_KEY;

      if (!supabaseUrl || !serviceKey) {
        console.error("Missing server-side Supabase credentials");
        return res.status(500).json({ error: "Server-side Supabase credentials missing" });
      }

      // Parse the path from fileUrl
      const rawPath = fileUrl.split(`${bucket}/`)[1];
      if (!rawPath) {
        return res.status(400).json({ error: "Could not parse file path from URL" });
      }

      // Decode path to handle spaces and special characters
      let pathParam = decodeURIComponent(rawPath);
      if (pathParam.includes('?')) {
        pathParam = pathParam.split('?')[0];
      }

      console.log(`Server: Deleting file from bucket [${bucket}] at path [${pathParam}]`);

      const supabase = createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false }
      });

      const { data, error } = await supabase.storage
        .from(bucket)
        .remove([pathParam]);

      if (error) {
        console.error("Supabase removal error:", error);
        return res.status(500).json({ error: error.message });
      }

      console.log("Server: Delete result:", data);
      return res.json({ success: true, deleted: data });
    } catch (err: any) {
      console.error("Server exception during delete:", err);
      return res.status(500).json({ error: err.message || "Internal server error" });
    }
  });
}

// Vite middleware integration
async function setupVite() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*all", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

setupVite();
