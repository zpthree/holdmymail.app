import { connectMongo, closeMongo } from "../db/mongo";
import { senders } from "../db";
import { downloadFavicon, sourceFavicon } from "../sourceFavicon";

export interface RefreshFaviconsSummary {
  total: number;
  refreshed: number;
  failed: number;
  skipped: number;
}

const CONCURRENCY = 5;

export async function refreshAllFavicons(): Promise<RefreshFaviconsSummary> {
  const all = await senders.listAllFaviconSources();
  const summary: RefreshFaviconsSummary = {
    total: all.length,
    refreshed: 0,
    failed: 0,
    skipped: 0,
  };

  let index = 0;
  async function worker() {
    while (index < all.length) {
      const source = all[index++];
      const url = sourceFavicon(source.email, source.faviconUrl);
      if (!url) {
        summary.skipped++;
        continue;
      }

      const downloaded = await downloadFavicon(url).catch(() => null);
      const image = downloaded?.image ?? null;
      const resolvedUrl = downloaded?.url ?? (source.faviconUrl?.trim() || url);
      const cacheImage =
        image ?? (source.faviconCache?.url === url ? source.faviconCache.image : null);

      await senders.saveFavicon(source, url, cacheImage, resolvedUrl);

      if (image) {
        summary.refreshed++;
        console.log(`✓ ${source.name || source.email} -> ${resolvedUrl}`);
      } else {
        summary.failed++;
        console.log(`✗ ${source.name || source.email} (${resolvedUrl})`);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, all.length) }, () => worker()),
  );

  return summary;
}

if (import.meta.main) {
  try {
    await connectMongo();
    const summary = await refreshAllFavicons();
    console.log("Summary:", JSON.stringify(summary));
  } finally {
    await closeMongo();
  }
}
