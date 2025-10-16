import Image from "next/image";

interface AuthSideImageProps {
  src?: string;
  alt?: string;
  className?: string;
}

export default function AuthSideImage({
  src = "/images/auth-side.png",
  alt = "Stethoscope with a red heart on white background",
  className = "",
}: AuthSideImageProps) {
  return (
    <div
      className={`relative h-56 sm:h-72 md:h-auto md:min-h-screen ${className}`}
    >
      <Image
        src={src}
        alt={alt}
        fill
        priority
        className="object-cover"
        sizes="(min-width: 768px) 50vw, 100vw"
      />
    </div>
  );
}
