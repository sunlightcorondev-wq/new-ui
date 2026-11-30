import { createClient, SupabaseClient } from '@supabase/supabase-js';

let supabaseClient: SupabaseClient | null = null;

function getSupabase() {
  if (!supabaseClient) {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error('Supabase credentials missing');
    }
    supabaseClient = createClient(supabaseUrl, supabaseAnonKey);
  }
  return supabaseClient;
}

export const uploadFile = async (
  file: File,
  bucket: string,
  path: string,
  onProgress?: (progress: number) => void
) => {
  const { data, error } = await getSupabase().storage
    .from(bucket)
    .upload(path, file, {
      upsert: true,
      onUploadProgress: (progress: any) => {
        if (onProgress && progress.total) {
          onProgress(Math.round((progress.loaded / progress.total) * 100));
        }
      }
    } as any);

  if (error) throw error;
  return data;
};

export const getPublicUrl = (bucket: string, path: string) => {
  const { data } = getSupabase().storage
    .from(bucket)
    .getPublicUrl(path);

  return data.publicUrl;
};

export const deleteFile = async (bucket: string, fileUrl: string) => {
  if (!fileUrl) return;
  console.log('Client: Requesting server to delete file:', fileUrl, 'from bucket:', bucket);
  
  try {
    const response = await fetch('/api/delete-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ bucket, fileUrl }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `HTTP error! Status: ${response.status}`);
    }

    const result = await response.json();
    console.log('Client: Successfully deleted file on server:', result);
    return result;
  } catch (err) {
    console.error('Client: Error deleting file through server:', err);
    throw err;
  }
};

export const getBucketUsage = async (bucket: string): Promise<number> => {
  const { data, error } = await getSupabase().storage
    .from(bucket)
    .list();
  
  if (error) throw error;
  
  // Sum sizes. This is a simplified approach, doesn't handle subfolders recursively.
  // Given the current structure, files are in 'requisitions/' subfolder.
  // Need to list recursively or list all.
  // Actually, list() on the root should return files and folders.
  
  let totalSize = 0;
  
  const calculateSize = async (path: string): Promise<number> => {
    const { data: files } = await getSupabase().storage
      .from(bucket)
      .list(path);
      
    if (!files) return 0;
    
    let size = 0;
    for (const file of files) {
      if (file.id === null) { // It's a folder
        size += await calculateSize(path ? `${path}/${file.name}` : file.name);
      } else {
        size += file.metadata?.size || 0;
      }
    }
    return size;
  };
  
  return await calculateSize('');
};
