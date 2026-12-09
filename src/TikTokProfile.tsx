import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import firstCover from "./assets/tiktok-7716696865843989781.webp";
import secondCover from "./assets/tiktok-7715986934866119942.webp";
import thirdCover from "./assets/tiktok-7714866886336466197.webp";

type Clip = { id: string; cover: string; title: string };
const previews: Clip[] = [
  { id: "7716696865843989781", cover: firstCover, title: "" },
  { id: "7715986934866119942", cover: secondCover, title: "" },
  { id: "7714866886336466197", cover: thirdCover, title: "" },
];

export default function TikTokProfile() {
  const [clips, setClips] = useState(previews);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch("/.netlify/functions/tiktok-videos", { signal: controller.signal });
        if (!response.ok) return;
        const items: Clip[] = await response.json();
        if (Array.isArray(items) && !controller.signal.aborted) setClips(items);
      } catch { /* Retain the last available covers while offline. */ }
    };
    void refresh();
    const timer = window.setInterval(refresh, 900000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  return <div className="tiktok-profile" role="group" aria-label="Videos recientes de TikTok">
    {clips.map((clip, index) => <a key={clip.id} href={`https://www.tiktok.com/@almacen501/video/${clip.id}`}
      target="_blank" rel="noopener noreferrer" aria-label={`Ver video ${index + 1} en TikTok${clip.title ? ": " + clip.title : ""}`}>
      <img src={previews.find(item => item.id === clip.id)?.cover ?? clip.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
      <span aria-hidden="true"><Play size={15} fill="currentColor" /></span>
    </a>)}
  </div>;
}
