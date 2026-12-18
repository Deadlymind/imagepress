"use client";

import { useRouter } from "next/navigation";
import { Dropzone } from "@/components/tool/dropzone";
import { setPendingFiles } from "@/lib/pending-files";

/** Dropzone on the landing page: hands the files to the compressor and opens it. */
export function HeroDropzone() {
  const router = useRouter();
  return (
    <Dropzone
      className="border-border/80"
      onFiles={(files) => {
        setPendingFiles(files);
        router.push("/compress/");
      }}
      onSamples={() => router.push("/compress/?sample=1")}
    />
  );
}
