import Image from "next/image";

export function Brand() {
  return (
    <a
      href="#top"
      className="-ml-1.5 inline-flex items-center gap-1.5 text-lg font-bold tracking-tight whitespace-nowrap text-foreground"
    >
      <Image src="/notium-logo.png" width={36} height={36} alt="" className="invert" />
      notium
    </a>
  );
}
