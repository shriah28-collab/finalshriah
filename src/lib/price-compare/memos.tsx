import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-upload";

const bucket = "pc-memos";
const prefix = bucket + "/";

export async function uploadMemo(file: File): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  const pdf = file.type === "application/pdf";
  if (!pdf && !file.type.startsWith("image/")) throw new Error("Select an image or PDF");
  const body = pdf ? file : await compressImage(file);
  const path = data.user.id + "/" + crypto.randomUUID() + (pdf ? ".pdf" : ".jpg");
  const { error } = await supabase.storage.from(bucket).upload(path, body, {
    contentType: pdf ? "application/pdf" : "image/jpeg", cacheControl: "0", upsert: false,
  });
  if (error) throw error;
  return prefix + path;
}

export async function resolveMemo(value: string) {
  if (!value.startsWith(prefix)) {
    if (!/^https?:\/\//i.test(value)) throw new Error("Invalid attachment");
    return value;
  }
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(value.slice(prefix.length), 600);
  if (error) throw error;
  return data.signedUrl;
}

export function useMemoUrl(value?: string | null) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["pc-memo", user?.id, value],
    queryFn: () => resolveMemo(value!),
    enabled: !!user && !!value && value !== "__uploading__",
    staleTime: 480_000, gcTime: 0, refetchInterval: 480_000, retry: 1,
  });
  return query.data;
}

export function MemoThumbnail({ value, className }: { value: string; className: string }) {
  const url = useMemoUrl(value);
  return url ? <img src={url} alt="" className={className} loading="lazy" /> : <span>File</span>;
}

export function MemoLink({ value, label, className }: { value: string; label: string; className: string }) {
  const url = useMemoUrl(value);
  return <a href={url} target="_blank" rel="noreferrer" className={className}>{label}</a>;
}
