import { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from "@supabase/supabase-js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { bucket, fileUrl } = req.body;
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

    console.log(`Serverless: Deleting file from bucket [${bucket}] at path [${pathParam}]`);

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

    return res.json({ success: true, deleted: data });
  } catch (err: any) {
    console.error("Serverless exception during delete:", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
}
