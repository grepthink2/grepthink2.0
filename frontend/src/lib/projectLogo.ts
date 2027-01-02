import { supabase } from './supabaseClient';

/** Uploads a project's logo to the public `project` bucket, over the one before, and answers its address. */
export async function uploadProjectLogo(projectId: string, file: File): Promise<string> {
  const ext = file.name.split('.').pop() ?? 'jpg';
  const path = `${projectId}/logo.${ext}`;
  const bucket = supabase.storage.from('project');
  const { error } = await bucket.upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}
