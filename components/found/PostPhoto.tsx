"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { CategoryIcon } from "./CategoryIcon";

// A 4:3 photo box that never jumps. If there's no photo, or it fails to load,
// the category icon shows instead.
export function PostPhoto({
  src,
  alt,
  icon,
  sizes,
  priority = false,
  className = "",
  children,
}: {
  src: string | null;
  alt: string;
  icon: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // A server-rendered image can fail before hydration, when onError has no listener yet.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  return (
    <div className={`relative aspect-[4/3] overflow-hidden bg-line ${className}`}>
      {src && !failed ? (
        <Image
          ref={imgRef}
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          className="object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-stone">
          <CategoryIcon icon={icon} className="size-14" />
        </div>
      )}
      {children}
    </div>
  );
}
