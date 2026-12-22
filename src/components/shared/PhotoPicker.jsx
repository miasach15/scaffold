import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { FIELD_TINT } from "../../lib/constants";
import { uid } from "../../lib/id";

const MAX_PHOTOS = 4;
const LONG_EDGE = 2000; // sharp enough for small print and handwriting on a full page

// Photos off a phone are several megabytes each. This redraws one at a size that is still
// readable, as a JPEG, which also turns an iPhone's HEIC into something the AI accepts.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, LONG_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; // a see-through PNG would come out black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// "Add a photo" plus a thumbnail per photo. On a phone the system offers the camera or the
// photo library. Photos stay in memory until the plan is made; none are saved.
// `onChange` takes an updater, like a state setter.
export default function PhotoPicker({ photos, onChange, disabled }) {
  const inputRef = useRef(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const full = photos.length >= MAX_PHOTOS;

  const addFiles = async (files) => {
    if (files.length === 0) return;
    setError(null);
    setLoading(true);
    const room = MAX_PHOTOS - photos.length;
    const results = await Promise.allSettled(files.slice(0, room).map(shrink));
    const added = results.filter((r) => r.status === "fulfilled").map((r) => ({ id: uid(), preview: r.value }));
    if (added.length < results.length) setError("One of those couldn't be opened. Try a JPEG or PNG, or a screenshot of it.");
    else if (files.length > room) setError(`Up to ${MAX_PHOTOS} photos at a time.`);
    onChange((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
    setLoading(false);
  };

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {photos.map((p, i) => (
          <div key={p.id} style={{ position: "relative", width: 52, height: 52 }}>
            <img src={p.preview} alt={`Photo ${i + 1} of the instructions`} style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 10, display: "block" }} />
            <button
              type="button"
              onClick={() => onChange((prev) => prev.filter((x) => x.id !== p.id))}
              disabled={disabled}
              aria-label={`Remove photo ${i + 1}`}
              style={{ position: "absolute", top: -8, right: -8, width: 24, height: 24, borderRadius: "50%", border: "1.5px solid #FDFCFB", background: "#1A1A2E", color: "#FDFCFB", fontSize: 14, lineHeight: "20px", padding: 0, cursor: "pointer" }}
            >
              ×
            </button>
          </div>
        ))}
        {!full && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled || loading}
            className="hoverable"
            style={{
              display: "inline-flex", alignItems: "center", gap: 6, background: FIELD_TINT, border: "none", borderRadius: 10,
              padding: "8px 12px 8px 10px", fontSize: 12, fontWeight: 600, color: "#7B8794", cursor: "pointer",
            }}
          >
            <Camera size={14} strokeWidth={2.2} />
            {loading ? "Adding..." : photos.length > 0 ? "Add another" : "Add a photo of the task sheet"}
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files);
          e.target.value = ""; // so picking the same photo again still counts
          addFiles(files);
        }}
      />
      {error && <div role="alert" style={{ fontSize: 12, color: "#B03A3A", marginTop: 6 }}>{error}</div>}
    </div>
  );
}
