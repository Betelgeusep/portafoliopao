const CHANNEL_ID = "UC_Zg3Kay3WkhT2llOxRUdPA";
const FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;

function extract(tagRegex, source) {
  const match = source.match(tagRegex);
  return match ? match[1] : "";
}

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"');
}

export default async function handler(req, res) {
  try {
    const feedRes = await fetch(FEED_URL);
    if (!feedRes.ok) {
      throw new Error(`YouTube feed responded with ${feedRes.status}`);
    }
    const xml = await feedRes.text();
    const entries = xml.split("<entry>").slice(1);

    const videos = entries.slice(0, 4).map((entry) => {
      const id = extract(/<yt:videoId>([^<]+)<\/yt:videoId>/, entry);
      const title = decodeEntities(extract(/<title>([^<]+)<\/title>/, entry));
      const published = extract(/<published>([^<]+)<\/published>/, entry);
      const date = published
        ? new Date(published).toLocaleDateString("en-US", {
            month: "short",
            year: "numeric",
          })
        : "";
      return { id, title, date };
    });

    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).json({ videos });
  } catch (err) {
    res.status(502).json({ error: "Failed to fetch videos", videos: [] });
  }
}
