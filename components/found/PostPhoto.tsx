"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { CategoryIcon } from "./CategoryIcon";

// A 4:3 photo box that never jumps. While the photo loads, the box shows a quiet
// paper panel with the category icon, and the photo fades in over it. If there's
// no photo, or it fails to load, the icon stays.
export function PostPhoto({
  src,
  alt,
  icon,
  sizes,
  priority = false,
  className = "",
  imageClassName = "",
  iconClassName = "size-14",
  children,
}: {
  src: string | null;
  alt: string;
  icon: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  imageClassName?: string;
  /** The category icon's size while there's no photo. */
  iconClassName?: string;
  children?: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  // undefined until hydration, so a photo that arrived with the HTML is never hidden.
  const [loaded, setLoaded] = useState<boolean | undefined>(undefined);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    // A server-rendered image can fail before hydration, when onError has no listener yet.
    if (img.complete) {
      if (img.naturalWidth === 0) setFailed(true);
    } else {
      setLoaded(false);
    }
  }, []);

  const showPhoto = Boolean(src) && !failed;

  return (
    <div className={`relative aspect-[4/3] overflow-hidden bg-paper-deep ${className}`}>
      {(!showPhoto || loaded === false) && (
        <div className="absolute inset-0 flex items-center justify-center text-stone/70">
          <CategoryIcon icon={icon} className={iconClassName} />
        </div>
      )}
      {showPhoto && src && (
        <Image
          ref={imgRef}
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          data-loaded={loaded === false ? "false" : undefined}
          className={`photo-fade object-cover ${imageClassName}`}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
      {children}
    </div>
  );
}
