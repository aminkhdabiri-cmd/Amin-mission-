// Next.js inlines this value into both the HTML metadata and browser bundle.
// Keep application assets inside this project's GitHub Pages subdirectory.
export const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function publicAsset(path: string): string {
  return `${basePath}/${path.replace(/^\/+/, "")}`;
}
