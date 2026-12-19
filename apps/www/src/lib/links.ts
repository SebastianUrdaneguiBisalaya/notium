export const repository = "https://github.com/SebastianUrdaneguiBisalaya/notium";
export const releases = `${repository}/releases`;
// Asset names come from `releaseAssetNamePattern` in the release workflow.
const latestAsset = `${releases}/latest/download/Notium_`;
export const downloads = {
  appleSilicon: `${latestAsset}macos-apple-silicon.dmg`,
  appleIntel: `${latestAsset}macos-intel.dmg`,
  windows: `${latestAsset}windows-x64.exe`,
};
export const authorWebsite = "https://sebastianurdanegui.com";

/** Anchor props that open links leaving the landing page in a new tab. */
export function externalLinkProps(href: string) {
  return href.startsWith("https://") ? { target: "_blank", rel: "noreferrer" } : {};
}
export const siteUrl = "https://notium.sebastianurdanegui.com";
