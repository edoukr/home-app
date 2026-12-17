import { avatarUrl, initialOf } from "@/lib/me";

/** A person's round photo (their Google photo), or the first letter of their name when there is none. */
export function Avatar({ name, image, size = "small" }: { name: string; image: string | null | undefined; size?: "small" | "large" }) {
  const src = avatarUrl(image);
  return src ? (
    // Google photos refuse requests that carry a referrer from another site. A plain img: no image optimizer to pay for.
    // eslint-disable-next-line @next/next/no-img-element
    <img className="avatar" data-size={size} src={src} alt="" referrerPolicy="no-referrer" data-testid="avatar-photo" />
  ) : (
    <span className="avatar avatar-letter" data-size={size} aria-hidden="true" data-testid="avatar-letter">
      {initialOf(name)}
    </span>
  );
}
